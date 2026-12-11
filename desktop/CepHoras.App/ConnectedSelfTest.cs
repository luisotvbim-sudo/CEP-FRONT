#if DEBUG || CEP_LOCAL
using System.Diagnostics;
using System.Text.Json;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Toolkit.Uwp.Notifications;

namespace CepHoras.App;

/// <summary>Prova conectada da variante local/Debug. Nenhuma credencial ou token vai para o relatório.</summary>
internal static class ConnectedSelfTest
{
    private sealed record Step(string Name, bool Ok, int? Http, long Milliseconds, string? Error = null);

    internal static async Task<int> RunAsync(App app, string path)
    {
        Directory.CreateDirectory(path);
        var steps = new List<Step>();
        var storage = Path.Combine(Path.GetTempPath(), "cep-selftest-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(storage);
        ApiSession? session = null;
        MainWindow? window = null;
        var email = Environment.GetEnvironmentVariable("CEP_SELFTEST_EMAIL");
        var password = Environment.GetEnvironmentVariable("CEP_SELFTEST_PASSWORD");
        var fixture = Environment.GetEnvironmentVariable("CEP_SELFTEST_FIXTURE") == "1";
        async Task<T?> Check<T>(string name, Func<Task<T>> action)
        {
            var watch = Stopwatch.StartNew();
            try
            {
                var value = await action();
                steps.Add(new Step(name, true, session?.LastHttpStatus, watch.ElapsedMilliseconds));
                return value;
            }
            catch (Exception error)
            {
                steps.Add(new Step(name, false, error is HttpRequestException http && http.StatusCode is { } status ? (int)status : session?.LastHttpStatus,
                    watch.ElapsedMilliseconds, error.GetType().Name + ": " + error.Message));
                return default;
            }
        }
        async Task<bool> CheckAction(string name, Func<Task> action)
        {
            var result = await Check(name, async () => { await action(); return true; });
            return result;
        }
        try
        {
            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrEmpty(password))
                throw new InvalidOperationException("Defina CEP_SELFTEST_EMAIL e CEP_SELFTEST_PASSWORD.");
            session = new ApiSession(ApiAddress.Resolve(), storage, fixture ? new SelfTestFixtureHandler(email) : ApiAddress.CreateHandler());
            if (!await CheckAction("login", () => session.LoginAsync(email, password))) return 1;
            var service = new CurrentTodayService(session);
            var today = await Check("carregar_hoje_e_historico", () => service.LoadAsync());
            if (today is null) return 1;
            window = new MainWindow();
            app.MainWindow = window;
            window.Show();
            window.PreviewDashboard(session.DisplayName ?? "Colaborador", today, [], false);
            Save(window, Path.Combine(path, "hoje.png"));
            steps.Add(new Step("captura_hoje", true, null, 0));
            window.PreviewHistory();
            Save(window, Path.Combine(path, "historico.png"));
            steps.Add(new Step("captura_historico", true, null, 0));
            var date = CurrentTodayService.SaoPauloToday();
            var selectedPeriod = new HistoryPeriod(date.AddDays(-13), date);
            var history = await Check("carregar_periodo_14_dias", () => service.LoadHistoryAsync(selectedPeriod));
            if (history is not null)
            {
                await CheckAction("conferir_recorte_historico", () =>
                {
                    if (history.Period != selectedPeriod || history.Days.Any(day => day.Date < selectedPeriod.From || day.Date > selectedPeriod.To))
                        throw new InvalidOperationException("O Histórico retornou dias fora do período escolhido.");
                    if (fixture && (history.Days.Count < 6 || history.Days.Max(day => day.Date).DayNumber - history.Days.Min(day => day.Date).DayNumber <= 7))
                        throw new InvalidOperationException("A fixture precisa abranger mais de uma semana.");
                    window.PreviewHistoryPeriod(history);
                    Save(window, Path.Combine(path, "historico-periodo-14-dias.png"));
                    return Task.CompletedTask;
                });
                await CheckAction("preservar_periodo_apos_trocar_aba", () =>
                {
                    window.PreviewDashboard(session.DisplayName ?? "Colaborador", today, [], false);
                    window.PreviewHistory();
                    if (window.PreviewSelectedHistoryPeriod != selectedPeriod)
                        throw new InvalidOperationException("A troca de aba alterou o período do Histórico.");
                    return Task.CompletedTask;
                });
                await CheckAction("preservar_periodo_apos_recarregar", async () =>
                {
                    var reloaded = await service.LoadHistoryAsync(window.PreviewSelectedHistoryPeriod);
                    window.PreviewHistoryPeriod(reloaded);
                    if (window.PreviewSelectedHistoryPeriod != selectedPeriod)
                        throw new InvalidOperationException("A atualização alterou o período do Histórico.");
                    Save(window, Path.Combine(path, "historico-periodo-atualizado.png"));
                });
            }
            while (date.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) date = date.AddDays(-1);
            var time = "08:17";
            if (today.EmploymentType == "clt")
            {
                var created = await CheckAction("incluir_justificativa", () => service.CreateJustificationAsync(date, time));
                if (created)
                {
                    var after = await Check("conferir_justificativa", () => service.LoadAsync());
                    var item = after?.Justifications.FirstOrDefault(x => x.Date == date && x.Time == time &&
                        today.Justifications.All(prior => prior.Id != x.Id));
                    if (item is not null) await CheckAction("remover_justificativa", () => service.DeleteJustificationAsync(item.Id));
                    else steps.Add(new Step("remover_justificativa", false, session.LastHttpStatus, 0, "Horário criado não apareceu na lista."));
                }
            }
            else
            {
                var watch = Stopwatch.StartNew();
                try
                {
                    await service.CreateJustificationAsync(date, time);
                    steps.Add(new Step("recusa_pj", false, session.LastHttpStatus, watch.ElapsedMilliseconds, "API aceitou a inclusão PJ."));
                }
                catch (HttpRequestException error) when (error.StatusCode == System.Net.HttpStatusCode.Forbidden)
                { steps.Add(new Step("recusa_pj", true, 403, watch.ElapsedMilliseconds)); }
            }
            var delivery = new NotificationDelivery(session, storage);
            var notices = await Check("buscar_avisos", () => delivery.RecentAsync());
            window.PreviewDashboard(session.DisplayName ?? "Colaborador", today, notices ?? [], true);
            Save(window, Path.Combine(path, "avisos.png"));
            steps.Add(new Step("captura_avisos", true, null, 0));
            var notice = notices?.FirstOrDefault();
            if (notice is null) steps.Add(new Step("aviso_api", false, session.LastHttpStatus, 0, "Nenhum aviso disponível na API para esta conta."));
            else steps.Add(new Step("aviso_api", true, session.LastHttpStatus, 0));
            // Quando a caixa está vazia, ainda prova a entrega do toast pelo Windows, identificando sua origem.
            var toast = notice ?? new Notice(Guid.NewGuid(), "Teste local do aviso do Windows.", DateTimeOffset.UtcNow, false);
            {
                var watch = Stopwatch.StartNew();
                try
                {
                    window.ShowToast(toast);
                    await Task.Delay(1500);
                    var delivered = ToastNotificationManagerCompat.History.GetHistory().Any(item => item.Tag == toast.Id.ToString("N"));
                    steps.Add(new Step(notice is null ? "toast_teste_windows" : "toast_aviso_api", delivered, null, watch.ElapsedMilliseconds,
                        delivered ? null : "Toast ausente no histórico do Windows."));
                }
                catch (Exception error) { steps.Add(new Step(notice is null ? "toast_teste_windows" : "toast_aviso_api", false, null, watch.ElapsedMilliseconds, error.GetType().Name + ": " + error.Message)); }
            }
            await CheckAction("marcar_todos_lidos", () => delivery.MarkAllReadAsync());
            await CheckAction("sair_da_conta", () => session.LogoutAsync());
        }
        catch (Exception error) { steps.Add(new Step("preparacao", false, session?.LastHttpStatus, 0, error.GetType().Name + ": " + error.Message)); }
        finally
        {
            window?.Close();
            session?.Dispose();
            try { Directory.Delete(storage, recursive: true); } catch (IOException) { }
            await File.WriteAllTextAsync(Path.Combine(path, "selftest.json"), JsonSerializer.Serialize(new
            {
                api = fixture ? "fixture local" : ApiAddress.Resolve().GetLeftPart(UriPartial.Authority),
                date = DateTimeOffset.UtcNow,
                steps
            }, new JsonSerializerOptions { WriteIndented = true }));
        }
        return steps.All(x => x.Ok) ? 0 : 1;
    }

    private static void Save(MainWindow window, string path)
    {
        window.UpdateLayout();
        var source = PresentationSource.FromVisual(window);
        var scale = source?.CompositionTarget?.TransformToDevice.M11 ?? 1;
        var bitmap = new RenderTargetBitmap((int)(window.ActualWidth * scale), (int)(window.ActualHeight * scale), 96 * scale, 96 * scale, PixelFormats.Pbgra32);
        bitmap.Render(window);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(bitmap));
        using var file = File.Create(path);
        encoder.Save(file);
    }
}
#endif

using System.IO;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using System.Security.Cryptography;
using Velopack;
#pragma warning disable WPF0001 // ThemeMode is the .NET 10 WPF Fluent theme API.

namespace CepHoras.App;

public partial class App : System.Windows.Application
{
    private ApiSession? session;
    private FileStream? instanceLock;
#if CEP_LOCAL
    private const string AppDirectoryName = "AppLocal";
#else
    private const string AppDirectoryName = "App";
#endif
    // Tema claro fixo: o app não acompanha o modo escuro do Windows. As cores ficam em Theme.xaml.
    public App() => ThemeMode = System.Windows.ThemeMode.Light;

    [STAThread]
    public static void Main()
    {
#if DEBUG || CEP_LOCAL
        var args = Environment.GetCommandLineArgs();
        var selftestIndex = Array.FindIndex(args, value => value.Equals("--selftest", StringComparison.OrdinalIgnoreCase));
        if (selftestIndex >= 0 && selftestIndex + 1 < args.Length)
        {
            new App { ShutdownMode = ShutdownMode.OnExplicitShutdown }.RunSelfTest(args[selftestIndex + 1]);
            return;
        }
#if DEBUG
        var smokeIndex = Array.FindIndex(args, value => value.Equals("--smoke-local", StringComparison.OrdinalIgnoreCase));
        if (smokeIndex >= 0 && smokeIndex + 3 < args.Length)
        {
            new App { ShutdownMode = ShutdownMode.OnExplicitShutdown }.RunSmoke(args[smokeIndex + 1], args[smokeIndex + 2], args[smokeIndex + 3]);
            return;
        }
#endif
        var previewIndex = Array.FindIndex(args, value => value.Equals("--preview-screens", StringComparison.OrdinalIgnoreCase));
        if (previewIndex >= 0 && previewIndex + 1 < args.Length)
        {
            new App { ShutdownMode = ShutdownMode.OnExplicitShutdown }.RunPreview(args[previewIndex + 1]);
            return;
        }
#endif
        VelopackApp.Build()
            .OnAfterInstallFastCallback(_ => RegisterStartup())
            .OnBeforeUninstallFastCallback(_ => StartupRegistration.Remove())
            .Run();
        var app = new App();
        app.Run();
    }

#if DEBUG || CEP_LOCAL
    private void RunSelfTest(string path)
    {
        Startup += (_, _) => Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, async () =>
        {
            var code = await ConnectedSelfTest.RunAsync(this, path);
            Shutdown(code);
        });
        Run();
    }

#if DEBUG
    private void RunSmoke(string certificatePath, string passwordPath, string capturePath)
    {
        Startup += (_, _) => Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, async () =>
        {
            var directory = Path.Combine(Path.GetTempPath(), "cep-app-smoke-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(directory);
            var exitCode = 0;
            try
            {
                var certificate = System.Security.Cryptography.X509Certificates.X509CertificateLoader.LoadCertificateFromFile(certificatePath);
                var pinned = SHA256.HashData(certificate.RawData);
                using var handler = new HttpClientHandler
                {
                    AllowAutoRedirect = false,
                    ServerCertificateCustomValidationCallback = (_, remote, _, _) =>
                        remote is not null && SHA256.HashData(remote.RawData).SequenceEqual(pinned)
                };
                using var smokeSession = new ApiSession(new Uri("https://localhost:18080"), directory, handler);
                await smokeSession.LoginAsync("alice@exemplo.test", File.ReadAllText(passwordPath).TrimEnd('\r', '\n'));
                var today = await new CurrentTodayService(smokeSession).LoadAsync();
                var notices = await new NotificationDelivery(smokeSession, directory).RecentAsync();
                var window = new MainWindow();
                MainWindow = window;
                window.Show();
                window.PreviewDashboard(smokeSession.DisplayName ?? "Alice", today, notices, false);
                Save(window, capturePath);
                window.Close();
                try { await smokeSession.LogoutAsync(); } catch (HttpRequestException) { }
                File.WriteAllText(Path.ChangeExtension(capturePath, ".ok.txt"), "Login e tela Hoje carregados da API local.");
            }
            catch (Exception error)
            {
                exitCode = 1;
                File.WriteAllText(Path.ChangeExtension(capturePath, ".error.txt"), error.ToString());
            }
            finally
            {
                Directory.Delete(directory, recursive: true);
                Shutdown(exitCode);
            }
        });
        Run();
    }
#endif

    private void RunPreview(string path)
    {
        Directory.CreateDirectory(path);
        Startup += (_, _) => Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, () =>
        {
            var window = new MainWindow();
            MainWindow = window;
            window.Show();
            var now = DateTimeOffset.Now;
            var previewNotices = new[]
            {
                new Notice(Guid.NewGuid(), "Ponto não ajustado em 09/12. Peça o ajuste ao RH.", now.AddMinutes(-8), false, true, DateOnly.FromDateTime(now.Date).AddDays(-1)),
                new Notice(Guid.NewGuid(), "Confira as tarefas do dia e complete o lançamento no Monday.", now.AddHours(-2), true, true, DateOnly.FromDateTime(now.Date))
            };
            var date = CurrentTodayService.SaoPauloToday();
            while (date.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) date = date.AddDays(-1);
            DateOnly PreviousBusinessDay(DateOnly day)
            {
                do { day = day.AddDays(-1); } while (day.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday);
                return day;
            }
            var pending = new PunchJustification(Guid.NewGuid(), date, "08:05", "pendente", now.AddMinutes(-10),
                new DateTimeOffset(date.ToDateTime(new TimeOnly(8, 5)).AddDays(2), TimeSpan.FromHours(-3)));
            var cltDay = new DayView(date, 29880, 30180, -300, "contado", true, 1800,
                [new WorkTask("Revisão do projeto", "08:05–10:25", 8400, false, "https://exemplo.monday.com/boards/100/pulses/101"),
                    new WorkTask("Documentação e detalhamento", "10:25–12:55", 9000, false),
                    new WorkTask("Compatibilização do projeto executivo", "13:55–15:55", 7200, false, "https://exemplo.monday.com/boards/100/pulses/103"),
                    new WorkTask("Alinhamento da equipe", "15:55 · em andamento", 5280, true, "https://exemplo.monday.com/boards/100/pulses/104")],
                [new PointPunch("08:00", false), new PointPunch("12:55", false), new PointPunch("13:55", true), new PointPunch("17:23", false)]);
            var clt = new TodayView(cltDay, "clt", now.AddMinutes(-3), new WeekView(74000, 79000, -5000, true),
                [cltDay with { Date = PreviousBusinessDay(date), MondaySeconds = 24000, ReferenceSeconds = 28500,
                        DeltaSeconds = -4500, Status = "fora_do_limite", Partial = false },
                    cltDay, cltDay with { Date = PreviousBusinessDay(PreviousBusinessDay(date)), MondaySeconds = 27300,
                        ReferenceSeconds = 27000, DeltaSeconds = 300, Status = "contado", Partial = false }], [pending], true);
            var pjDay = new DayView(date, 24000, 28800, -4800, "fora_do_limite", true, 1800,
                [new WorkTask("Projeto executivo", "09:00–12:30", 12600, false, "https://exemplo.monday.com/boards/200/pulses/201"),
                    new WorkTask("Compatibilização", "14:00 · em andamento", 11400, true)], []);
            var pj = new TodayView(pjDay, "pj", now.AddMinutes(-3), new WeekView(76000, 144000, -68000, true),
                [pjDay, pjDay with { Date = PreviousBusinessDay(date), Partial = false }], [], true);
            HistoryView HistoryFixture(HistoryPeriod period)
            {
                var days = new List<DayView>();
                for (var day = period.From; day <= period.To; day = day.AddDays(1))
                {
                    if (day.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday ||
                        (day.Month, day.Day) is (11, 2) or (11, 15) or (11, 20) or (12, 25)) continue;
                    var outside = day.Day % 5 == 0;
                    var folga = day == date.AddDays(-8);
                    var unknown = day == date.AddDays(-10);
                    days.Add(cltDay with { Date = day, MondaySeconds = folga || unknown ? null : outside ? 24000 : 28800,
                        ReferenceSeconds = folga ? null : 28800, DeltaSeconds = folga || unknown ? null : outside ? -4800 : 0,
                        Status = folga ? "folga" : unknown ? "incomplete" : outside ? "fora_do_limite" : "contado",
                        Partial = day == date, Counted = !folga,
                        Tasks = folga || unknown ? [] : cltDay.Tasks, Punches = folga ? [] : cltDay.Punches });
                }
                return new HistoryView(period, "clt", now.AddMinutes(-3), days.OrderByDescending(day => day.Date).ToArray(), true);
            }
            var weekHistory = HistoryFixture(HistoryPeriods.ForPreset(HistoryPreset.ThisWeek, date));
            var monthHistory = HistoryFixture(HistoryPeriods.ForPreset(HistoryPreset.LastMonth, date));
            var customHistory = HistoryFixture(new HistoryPeriod(date.AddDays(-13), date));
            // Reproduz a resposta inconsistente da captura: a API informa igualdade,
            // mas o total do VR está ausente. A apresentação deve impedir a comparação.
            var noVrDay = cltDay with { ReferenceSeconds = null, DeltaSeconds = 0,
                Status = "contado", Punches = [] };
            var noVr = clt with { Day = noVrDay, Days = [noVrDay],
                Week = new WeekView(cltDay.MondaySeconds, null, 0, true) };
            {
                const string suffix = "claro";
                window.PreviewLogin();
                Save(window, Path.Combine(path, $"login-{suffix}.png"));
                window.PreviewLoginError("Não foi possível entrar. Confira seu e-mail e sua senha.");
                Save(window, Path.Combine(path, $"login-erro-{suffix}.png"));
                window.PreviewLogin();
                window.PreviewDashboard("Alice", clt, previewNotices, false);
                Save(window, Path.Combine(path, $"hoje-clt-{suffix}.png"));
                window.PreviewLoading(true);
                Save(window, Path.Combine(path, $"hoje-carregando-{suffix}.png"));
                window.PreviewLoading(false);
                window.PreviewError("Sem resposta do servidor do CEP. Os dados mostrados podem estar desatualizados.");
                Save(window, Path.Combine(path, $"hoje-erro-{suffix}.png"));
                window.PreviewError(null);
                window.TodayPanel.ScrollToEnd();
                Save(window, Path.Combine(path, $"hoje-clt-batidas-{suffix}.png"));
                window.TodayPanel.ScrollToHome();
                window.PreviewDashboard("Hugo", pj, previewNotices, false);
                Save(window, Path.Combine(path, $"hoje-pj-{suffix}.png"));
                window.PreviewDashboard("Alice", clt, previewNotices, false);
                window.PreviewHistoryPeriod(weekHistory, HistoryPreset.ThisWeek);
                Save(window, Path.Combine(path, $"historico-{suffix}.png"));
                Save(window, Path.Combine(path, $"historico-esta-semana-{suffix}.png"));
                window.PreviewHistoryPeriod(monthHistory, HistoryPreset.LastMonth);
                Save(window, Path.Combine(path, $"historico-mes-passado-{suffix}.png"));
                window.PreviewHistoryPeriod(customHistory, HistoryPreset.Custom, true);
                Save(window, Path.Combine(path, $"historico-escolher-periodo-{suffix}.png"));
                window.PreviewHistoryPeriod(weekHistory, HistoryPreset.ThisWeek);
                // Captura alta para conferir o primeiro cartão inteiro com as duas fontes abertas.
                var defaultWidth = window.Width; var defaultHeight = window.Height;
                window.Width = 720; window.Height = 1280;
                window.PreviewHistory();
                Save(window, Path.Combine(path, $"historico-dia-aberto-{suffix}.png"));
                window.Width = defaultWidth; window.Height = defaultHeight;
                window.PreviewJustify();
                Save(window, Path.Combine(path, $"incluir-ponto-{suffix}.png"));
                window.PreviewDashboard("Alice", clt, previewNotices, true);
                Save(window, Path.Combine(path, $"avisos-{suffix}.png"));
                window.PreviewDashboard("Alice", clt, [], true);
                Save(window, Path.Combine(path, $"avisos-vazio-{suffix}.png"));
                // Larguras extremas: janela estreita ao lado de outro app e janela larga.
                foreach (var (width, height, name) in new[] { (360.0, 560.0, "estreita"), (900.0, 720.0, "larga"), (1600.0, 1000.0, "ampla") })
                {
                    window.Width = width; window.Height = height;
                    window.PreviewLogin();
                    Save(window, Path.Combine(path, $"login-{name}-{suffix}.png"));
                    window.PreviewDashboard("Alice Exemplo de Nome Longo", clt, previewNotices, false);
                    Save(window, Path.Combine(path, $"hoje-clt-{name}-{suffix}.png"));
                    window.PreviewHistory();
                    Save(window, Path.Combine(path, $"historico-{name}-{suffix}.png"));
                    if (width == 360)
                    {
                        window.PreviewHistoryPeriod(monthHistory, HistoryPreset.LastMonth);
                        Save(window, Path.Combine(path, $"historico-mes-passado-360-{suffix}.png"));
                        window.PreviewHistoryPeriod(customHistory, HistoryPreset.Custom, true);
                        Save(window, Path.Combine(path, $"historico-escolher-periodo-360-{suffix}.png"));
                        window.PreviewHistoryPeriod(weekHistory, HistoryPreset.ThisWeek);
                    }
                    window.PreviewJustify();
                    Save(window, Path.Combine(path, $"incluir-ponto-{name}-{suffix}.png"));
                    window.PreviewDashboard("Alice", clt, previewNotices, true);
                    Save(window, Path.Combine(path, $"avisos-{name}-{suffix}.png"));
                    window.PreviewDashboard("Alice", clt, [], true);
                    Save(window, Path.Combine(path, $"avisos-vazio-{name}-{suffix}.png"));
                }
                // Aceite T30: as mesmas telas nas duas larguras pedidas, sempre
                // com fixtures identificadas, sem sessão, rede ou dados persistidos.
                foreach (var width in new[] { 440.0, 800.0 })
                {
                    window.Width = width; window.Height = 720;
                    window.PreviewDashboard("Alice", clt, previewNotices, false);
                    window.TodayPanel.ScrollToHome();
                    Save(window, Path.Combine(path, $"hoje-com-dados-{width:0}.png"));
                    window.PreviewDashboard("Alice", noVr, previewNotices, false);
                    window.TodayPanel.ScrollToHome();
                    Save(window, Path.Combine(path, $"hoje-sem-vr-{width:0}.png"));
                    window.PreviewDashboard("Alice", clt, previewNotices, false);
                    window.Height = 1280;
                    window.PreviewHistoryPeriod(weekHistory, HistoryPreset.ThisWeek);
                    window.PreviewHistory();
                    Save(window, Path.Combine(path, $"historico-dia-aberto-{width:0}.png"));
                    window.Height = 720;
                    window.PreviewDashboard("Alice", clt, previewNotices, true);
                    Save(window, Path.Combine(path, $"avisos-{width:0}.png"));
                    window.PreviewJustify();
                    Save(window, Path.Combine(path, $"incluir-ponto-{width:0}.png"));
                    window.PreviewLogin();
                    Save(window, Path.Combine(path, $"login-{width:0}.png"));
                }
            }
            window.Close();
            Shutdown();
        });
        Run();
    }

    private static void Save(MainWindow window, string path)
    {
        window.UpdateLayout();
        // Aguarda bindings, containers virtualizados e o redimensionamento antes
        // de fotografar; evita misturar o layout anterior com o tamanho seguinte.
        window.Dispatcher.Invoke(DispatcherPriority.Render, new Action(() => { }));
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
#endif

    private static void RegisterStartup()
    {
        try
        {
            var directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Conceito", "CepHoras", AppDirectoryName);
            StartupRegistration.Apply(directory, duringInstall: true);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.Security.SecurityException) { }
    }

    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
#if DEBUG || CEP_LOCAL
        if (e.Args.Contains("--preview-screens", StringComparer.OrdinalIgnoreCase)) return;
        if (e.Args.Contains("--selftest", StringComparer.OrdinalIgnoreCase)) return;
#if DEBUG
        if (e.Args.Contains("--smoke-local", StringComparer.OrdinalIgnoreCase)) return;
#endif
#endif
        var directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Conceito", "CepHoras", AppDirectoryName);
        Directory.CreateDirectory(directory);
        try { instanceLock = new FileStream(Path.Combine(directory, "app.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
        catch (IOException) { Shutdown(); return; }
        var api = ApiAddress.Resolve();
        session = new ApiSession(api, directory, ApiAddress.CreateHandler());
        var window = new MainWindow(session, directory);
        MainWindow = window;
        if (!e.Args.Contains("--background", StringComparer.OrdinalIgnoreCase)) window.Show();
    }

    protected override void OnExit(ExitEventArgs e)
    {
        session?.Dispose();
        instanceLock?.Dispose();
        base.OnExit(e);
    }
}

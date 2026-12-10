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
    public App() => ThemeMode = System.Windows.ThemeMode.System;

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
            var date = DateOnly.FromDateTime(now.Date);
            var pending = new PunchJustification(Guid.NewGuid(), date, "08:05", "pendente", now.AddMinutes(-10),
                new DateTimeOffset(date.ToDateTime(new TimeOnly(8, 5)).AddDays(2), TimeSpan.FromHours(-3)));
            var cltDay = new DayView(date, 24000, 28500, -4500, "fora_do_limite", true, 1800,
                [new WorkTask("Revisão do projeto", "09:10–11:30", 8400, false), new WorkTask("Alinhamento da equipe", "13:00 · em andamento", 4500, true)],
                [new PointPunch("08:05", true), new PointPunch("12:00", false), new PointPunch("13:00", false)]);
            var clt = new TodayView(cltDay, "clt", now.AddMinutes(-3), new WeekView(74000, 79000, -5000, true),
                [cltDay, cltDay with { Date = date.AddDays(-1), Status = "contado", Partial = false },
                    cltDay with { Date = date.AddDays(-7), MondaySeconds = 27300, ReferenceSeconds = 27000,
                        DeltaSeconds = 300, Status = "contado", Partial = false }], [pending], true);
            var pjDay = new DayView(date, 24000, 28800, -4800, "fora_do_limite", true, 1800,
                [new WorkTask("Projeto executivo", "09:00–12:30", 12600, false), new WorkTask("Compatibilização", "14:00 · em andamento", 11400, true)], []);
            var pj = new TodayView(pjDay, "pj", now.AddMinutes(-3), new WeekView(76000, 144000, -68000, true),
                [pjDay, pjDay with { Date = date.AddDays(-1), Partial = false }], [], true);
            foreach (var dark in new[] { false, true })
            {
                ThemeMode = dark ? System.Windows.ThemeMode.Dark : System.Windows.ThemeMode.Light;
                window.SetPalette(dark);
                var suffix = dark ? "escuro" : "claro";
                window.PreviewLogin();
                Save(window, Path.Combine(path, $"login-{suffix}.png"));
                window.PreviewDashboard("Alice", clt, previewNotices, false);
                Save(window, Path.Combine(path, $"hoje-clt-{suffix}.png"));
                window.TodayPanel.ScrollToEnd();
                Save(window, Path.Combine(path, $"hoje-clt-batidas-{suffix}.png"));
                window.TodayPanel.ScrollToHome();
                window.PreviewDashboard("Hugo", pj, previewNotices, false);
                Save(window, Path.Combine(path, $"hoje-pj-{suffix}.png"));
                window.PreviewDashboard("Alice", clt, previewNotices, false);
                window.PreviewHistory();
                Save(window, Path.Combine(path, $"historico-{suffix}.png"));
                window.PreviewJustify();
                Save(window, Path.Combine(path, $"incluir-ponto-{suffix}.png"));
                window.PreviewDashboard("Alice", clt, previewNotices, true);
                Save(window, Path.Combine(path, $"avisos-{suffix}.png"));
                window.PreviewDashboard("Alice", clt, [], true);
                Save(window, Path.Combine(path, $"avisos-vazio-{suffix}.png"));
            }
            window.Close();
            Shutdown();
        });
        Run();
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

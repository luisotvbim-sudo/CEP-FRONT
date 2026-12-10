using System.IO;
using System.Windows;
using Velopack;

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

    [STAThread]
    public static void Main()
    {
        VelopackApp.Build()
            .OnAfterInstallFastCallback(_ => RegisterStartup())
            .OnBeforeUninstallFastCallback(_ => StartupRegistration.Remove())
            .Run();
        var app = new App();
        app.Run();
    }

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

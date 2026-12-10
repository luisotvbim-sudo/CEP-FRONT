using Velopack;
using Velopack.Sources;

namespace CepHoras.App;

internal sealed class AppUpdater
{
    private readonly SemaphoreSlim gate = new(1, 1);
    internal async Task CheckAsync()
    {
#if CEP_LOCAL
        // A variante local não se atualiza pelo GitHub.
        await Task.CompletedTask;
        return;
#else
        if (!await gate.WaitAsync(0)) return;
        try
        {
            var manager = new UpdateManager(new GithubSource("https://github.com/luisotvbim-sudo/CEP-FRONT", null, false));
            if (!manager.IsInstalled) return;
            var update = await manager.CheckForUpdatesAsync();
            if (update is null) return;
            await manager.DownloadUpdatesAsync(update);
            manager.ApplyUpdatesAndRestart(update);
        }
        catch (Exception)
        {
            // Network and local packaging errors are retried on the next scheduled check.
        }
        finally { gate.Release(); }
#endif
    }
}

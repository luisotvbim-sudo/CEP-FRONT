using CepHoras.App;
using System.Net.Http;

internal static class LoadingTests
{
    internal static async Task RunAsync()
    {
        DashboardActivity? activity = null;
        var labels = new List<string>();
        activity = new DashboardActivity(() => labels.Add(activity!.Label));

        await activity.LoadAsync(_ => Task.CompletedTask);
        Check(!activity.Busy && activity.Label == "Atualizar" && labels.SequenceEqual(["Carregando…", "Atualizar"]),
            "success restores the button and label before completing");

        foreach (var failure in new Exception[] { new HttpRequestException("offline"), new OperationCanceledException() })
        {
            var gate = NewGate();
            var first = activity.LoadAsync(async _ => { await gate.Task; throw failure; });
            var overlapping = activity.LoadAsync(_ => Task.CompletedTask);
            Check(ReferenceEquals(first, overlapping), "overlapping caller awaits the running load");
            gate.SetResult();
            try { await first; throw new Exception("Expected load failure."); }
            catch (Exception caught) when (caught.GetType() == failure.GetType() ||
                failure is OperationCanceledException && caught is OperationCanceledException) { }
            Check(!activity.Busy && activity.Label == "Atualizar" && !activity.ReloadPending,
                "error/cancellation releases both loading and a queued retry");
            await activity.LoadAsync(_ => Task.CompletedTask);
            Check(!activity.Busy, "a subsequent load can finish after failure");
        }

        var firstRound = NewGate();
        var secondRound = NewGate();
        var secondStarted = NewGate();
        var rounds = 0;
        var pendingLoad = activity.LoadAsync(async _ =>
        {
            if (++rounds == 1) await firstRound.Task;
            else { secondStarted.SetResult(); await secondRound.Task; }
        });
        var secondCaller = activity.LoadAsync(_ => throw new Exception("The active read owns queued rounds."));
        var thirdCaller = activity.LoadAsync(_ => Task.CompletedTask);
        Check(ReferenceEquals(pendingLoad, secondCaller) && ReferenceEquals(secondCaller, thirdCaller),
            "all overlapping readers wait for the same drain task");
        firstRound.SetResult();
        await secondStarted.Task;
        Check(activity.Loading && !pendingLoad.IsCompleted && activity.Label == "Carregando…",
            "busy remains set until the queued current round completes");
        secondRound.SetResult();
        await Task.WhenAll(pendingLoad, secondCaller, thirdCaller);
        Check(rounds == 2 && !activity.Busy && activity.Label == "Atualizar", "queued readers coalesce and finish");

        var refreshGate = NewGate();
        var reloadGate = NewGate();
        var refreshReadStarted = NewGate();
        var writes = 0;
        var refresh = activity.RefreshAsync(async _ =>
        {
            writes++;
            await refreshGate.Task;
            await activity.LoadAsync(async _ => { refreshReadStarted.SetResult(); await reloadGate.Task; });
        });
        var duplicateRefresh = activity.RefreshAsync(_ => throw new Exception("Refresh must not repeat a write."));
        Check(ReferenceEquals(refresh, duplicateRefresh) && activity.Label == "Atualizando…", "refresh shares one write");
        refreshGate.SetResult();
        await refreshReadStarted.Task;
        Check(activity.Loading && activity.Refreshing && activity.Label == "Atualizando…", "refresh includes its final read");
        reloadGate.SetResult();
        await Task.WhenAll(refresh, duplicateRefresh);
        Check(writes == 1 && !activity.Busy && activity.Label == "Atualizar", "refresh and reload release together");

        foreach (var failure in new Exception[] { new HttpRequestException("offline"), new OperationCanceledException() })
        {
            try { await activity.RefreshAsync(_ => Task.FromException(failure)); throw new Exception("Expected refresh failure."); }
            catch (Exception caught) when (caught.GetType() == failure.GetType() ||
                failure is OperationCanceledException && caught is OperationCanceledException) { }
            Check(!activity.Busy && activity.Label == "Atualizar", "refresh failure/cancellation releases the button");
        }

        var oldGate = NewGate();
        var oldEnded = NewGate();
        var oldGeneration = activity.Generation;
        var stale = activity.LoadAsync(async generation =>
        {
            await oldGate.Task;
            Check(!activity.IsCurrent(generation), "logout invalidates old responses");
            oldEnded.SetResult();
        });
        activity.Reset();
        await stale;
        Check(!activity.Busy && activity.Label == "Atualizar" && !activity.IsCurrent(oldGeneration),
            "logout immediately restores idle state");
        var newGate = NewGate();
        var newWork = activity.LoadAsync(_ => newGate.Task);
        oldGate.SetResult();
        await oldEnded.Task;
        Check(activity.Loading && !newWork.IsCompleted, "stale completion cannot clear a newer account's work");
        newGate.SetResult();
        await newWork;
        Check(!activity.Busy && activity.Label == "Atualizar", "new work finishes after a reset");
    }

    private static TaskCompletionSource NewGate() => new(TaskCreationOptions.RunContinuationsAsynchronously);
    private static void Check(bool condition, string message)
    {
        if (!condition) throw new Exception("Dashboard loading: " + message);
    }
}

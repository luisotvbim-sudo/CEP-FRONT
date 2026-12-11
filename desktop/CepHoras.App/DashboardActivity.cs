namespace CepHoras.App;

/// <summary>
/// Owns dashboard work on the UI context. Overlapping reads share one task and
/// request one more round; every terminal path releases the visible busy state.
/// </summary>
internal sealed class DashboardActivity(Action changed)
{
    private sealed class Work(int generation)
    {
        internal readonly TaskCompletionSource Completion = new(TaskCreationOptions.RunContinuationsAsynchronously);
        internal readonly int Generation = generation;
        internal bool Pending;
    }

    private Work? load;
    private Work? refresh;
    internal int Generation { get; private set; }
    internal bool Loading => load is not null;
    internal bool Refreshing => refresh is not null;
    internal bool Busy => Loading || Refreshing;
    internal bool ReloadPending => load?.Pending == true;
    internal string Label => Refreshing ? "Atualizando…" : Loading ? "Carregando…" : "Atualizar";
    internal bool IsCurrent(int generation) => generation == Generation;

    internal Task LoadAsync(Func<int, Task> round)
    {
        if (load is { } active)
        {
            active.Pending = true;
            return active.Completion.Task;
        }
        var work = load = new Work(Generation);
        _ = RunAsync(work, round, isLoad: true);
        return work.Completion.Task;
    }

    internal void RequestReload()
    {
        if (load is { } active) active.Pending = true;
    }

    internal Task RefreshAsync(Func<int, Task> action)
    {
        if (refresh is { } active) return active.Completion.Task;
        var work = refresh = new Work(Generation);
        _ = RunAsync(work, action, isLoad: false);
        return work.Completion.Task;
    }

    internal void Reset()
    {
        Generation++;
        // Existing HTTP calls may finish later. Their generation no longer
        // belongs to this dashboard, and their finally cannot clear new work.
        load?.Completion.TrySetResult();
        refresh?.Completion.TrySetResult();
        load = refresh = null;
        changed();
    }

    private async Task RunAsync(Work work, Func<int, Task> action, bool isLoad)
    {
        Exception? failure = null;
        try
        {
            changed();
            do
            {
                work.Pending = false;
                await action(work.Generation);
            } while (isLoad && work.Pending && IsCurrent(work.Generation));
        }
        catch (Exception error) { failure = error; }
        finally
        {
            if (isLoad && ReferenceEquals(load, work)) load = null;
            if (!isLoad && ReferenceEquals(refresh, work)) refresh = null;
            changed();
        }
        if (failure is OperationCanceledException canceled) work.Completion.TrySetCanceled(canceled.CancellationToken);
        else if (failure is not null) work.Completion.TrySetException(failure);
        else work.Completion.TrySetResult();
    }
}

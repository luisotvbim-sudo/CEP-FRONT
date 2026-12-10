using System.Text.Json;

namespace CepHoras.App;

internal sealed record TodayView(string Summary, string Difference, string Tasks, DateTimeOffset? Cutoff);

internal interface ITodayService
{
    Task<TodayView> LoadAsync();
    Task<bool> RefreshAsync();
}

// Adapter for the pre-T3/T5/T6 snapshot. No person type or task list is present in
// this response; the new API contract must replace this adapter before those views ship.
internal sealed class CurrentTodayService(ApiSession session) : ITodayService
{
    public async Task<TodayView> LoadAsync()
    {
        var root = await session.GetAsync("/me/time-control/overview?period=daily");
        var date = DateOnly.FromDateTime(DateTime.Now).ToString("yyyy-MM-dd");
        var sourceDays = root.GetProperty("availableSourceDays");
        JsonElement day = default;
        if (sourceDays.ValueKind == JsonValueKind.Array)
            foreach (var item in sourceDays.EnumerateArray())
                if (item.GetProperty("day").GetString() == date) { day = item; break; }
        var cutoff = root.TryGetProperty("cutoff", out var cut) && cut.ValueKind == JsonValueKind.String ? cut.GetDateTimeOffset() : (DateTimeOffset?)null;
        if (day.ValueKind != JsonValueKind.Object)
            return new TodayView("Dados de hoje ainda indisponíveis", "Aguardando leitura da API.", "Tarefas do Monday disponíveis após T5.", cutoff);
        static long? Seconds(JsonElement element, string property) => element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.Number ? value.GetInt64() : null;
        var monday = Seconds(day, "mondaySeconds");
        var vr = Seconds(day, "vrSeconds");
        var summary = $"Monday: {Format(monday)}  ·  Ponto: {Format(vr)}";
        var difference = monday is not null && vr is not null ? $"Diferença: {Format(monday - vr)}" : "Diferença indisponível até as duas fontes responderem.";
        return new TodayView(summary, difference, "Tarefas do Monday disponíveis após T5.", cutoff);
    }

    public Task<bool> RefreshAsync() => Task.FromResult(false); // Personal refresh route arrives in T5.

    private static string Format(long? seconds)
    {
        if (seconds is null) return "sem dados";
        var span = TimeSpan.FromSeconds(Math.Abs(seconds.Value));
        return $"{(seconds < 0 ? "−" : "")}{(int)span.TotalHours}h{span.Minutes:00}";
    }
}

internal static class RelativeTime
{
    internal static string Since(DateTimeOffset? updated, DateTimeOffset now)
    {
        if (updated is null) return "Atualização ainda indisponível";
        var minutes = Math.Max(0, (int)Math.Floor((now - updated.Value).TotalMinutes));
        return minutes < 1 ? "Atualizado agora" : minutes == 1 ? "Atualizado há 1 min" : $"Atualizado há {minutes} min";
    }
}

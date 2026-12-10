using System.Text.Json;

namespace CepHoras.App;

internal sealed record TodayView(long? MondaySeconds, long? ReferenceSeconds, long? DeltaSeconds,
    string Status, DateTimeOffset? Cutoff, string ReferenceName = "Ponto", bool IsContractPreview = false);

internal interface ITodayService
{
    Task<TodayView> LoadAsync();
    Task<bool> RefreshAsync();
}

// Adapter for the pre-T3/T5/T6 contract. The overview has daily totals, status,
// analysis delta and cutoff; it has no task, punch, employment type or PJ target fields.
internal sealed class CurrentTodayService(ApiSession session) : ITodayService
{
    public async Task<TodayView> LoadAsync()
    {
        var root = await session.GetAsync("/me/time-control/overview?period=daily");
        string? date = null;
        if (root.TryGetProperty("periods", out var periods) && periods.ValueKind == JsonValueKind.Array)
            foreach (var period in periods.EnumerateArray())
                if (period.TryGetProperty("period", out var kind) && kind.GetString() == "daily" &&
                    period.TryGetProperty("from", out var from))
                { date = from.GetString(); break; }
        var cutoff = root.TryGetProperty("cutoff", out var cut) && cut.ValueKind == JsonValueKind.String
            ? cut.GetDateTimeOffset() : (DateTimeOffset?)null;
        var status = root.TryGetProperty("status", out var state) ? state.GetString() ?? "incomplete" : "incomplete";
        JsonElement sourceDay = default;
        if (root.TryGetProperty("availableSourceDays", out var sources) && sources.ValueKind == JsonValueKind.Array)
            foreach (var item in sources.EnumerateArray())
                if (item.GetProperty("day").GetString() == date) { sourceDay = item; break; }
        long? monday = Seconds(sourceDay, "mondaySeconds");
        long? vr = Seconds(sourceDay, "vrSeconds");
        long? delta = null;
        if (root.TryGetProperty("analysis", out var analysis) && analysis.ValueKind == JsonValueKind.Object &&
            analysis.TryGetProperty("days", out var days) && days.ValueKind == JsonValueKind.Array)
            foreach (var item in days.EnumerateArray())
                if (item.TryGetProperty("day", out var day) && day.GetString() == date)
                { delta = Seconds(item, "deltaSeconds"); break; }
        return new TodayView(monday, vr, delta, status, cutoff);
    }

    public Task<bool> RefreshAsync() => Task.FromResult(false); // Personal refresh arrives in T5.

    private static long? Seconds(JsonElement element, string property) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.Number
            ? value.GetInt64() : null;
}

internal static class TodayPresentation
{
    internal static string Duration(long? seconds)
    {
        if (seconds is null) return "—";
        var value = TimeSpan.FromSeconds(Math.Abs(seconds.Value));
        return $"{(seconds < 0 ? "−" : "")}{(long)value.TotalHours}h{value.Minutes:00}";
    }

    internal static string DifferencePhrase(long? delta, string referenceName = "ponto")
    {
        if (delta is null) return "Diferença indisponível até a análise da API.";
        if (delta == 0) return "Monday e " + referenceName + " estão iguais.";
        var amount = Duration(Math.Abs(delta.Value));
        return delta < 0 ? $"Faltam {amount} lançadas no Monday." : $"Há {amount} a mais no Monday.";
    }

    internal static string StatusLabel(string status) => status switch
    {
        "regular" => "Dentro da tolerância",
        "difference" => "Fora da tolerância",
        "incomplete" => "Dados incompletos",
        "notAssociated" => "Sem associação",
        "inactiveIdentity" => "Identidade inativa",
        _ => "Aguardando dados"
    };

    internal static string StatusColor(string status) => status switch
    {
        "regular" => "green",
        "difference" => "red",
        _ => "amber"
    };
}

internal static class RelativeTime
{
    internal static string Since(DateTimeOffset? updated, DateTimeOffset now)
    {
        if (updated is null) return "Atualização ainda indisponível";
        var minutes = Math.Max(0, (int)Math.Floor((now - updated.Value).TotalMinutes));
        return minutes < 1 ? "Atualizado agora" : minutes == 1 ? "Atualizado há 1 min" : $"Atualizado há {minutes} min";
    }

    internal static string Short(DateTimeOffset when, DateTimeOffset now)
    {
        var minutes = Math.Max(0, (int)Math.Floor((now - when).TotalMinutes));
        if (minutes < 1) return "agora";
        if (minutes < 60) return $"há {minutes} min";
        var hours = minutes / 60;
        return hours < 24 ? $"há {hours} h" : $"há {hours / 24} d";
    }
}

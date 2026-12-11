using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace CepHoras.App;

internal sealed record WorkTask(string Name, string Time, long? Seconds, bool Running, string? Url = null);
internal sealed record PointPunch(string Time, bool Justified);
internal sealed record DayView(DateOnly Date, long? MondaySeconds, long? ReferenceSeconds, long? DeltaSeconds,
    string Status, bool Partial, int ToleranceSeconds, IReadOnlyList<WorkTask> Tasks, IReadOnlyList<PointPunch> Punches,
    bool Counted = true, bool AboveTolerance = false);
internal sealed record WeekView(long? MondaySeconds, long? ReferenceSeconds, long? DeltaSeconds, bool Partial, bool? IncludesToday = null);
internal sealed record PunchJustification(Guid Id, DateOnly Date, string Time, string State, DateTimeOffset CreatedAt, DateTimeOffset ExpiresAt);
internal sealed record TodayView(DayView Day, string EmploymentType, DateTimeOffset? Cutoff, WeekView Week,
    IReadOnlyList<DayView> Days, IReadOnlyList<PunchJustification> Justifications, bool IsContractPreview = false)
{
    internal long? MondaySeconds => Day.MondaySeconds;
    internal long? ReferenceSeconds => Day.ReferenceSeconds;
    internal long? DeltaSeconds => TodayPresentation.ComparisonDelta(Day);
    internal string Status => Day.Status;
    internal string ReferenceName => EmploymentType == "pj" ? "Meta" : "Ponto";
}

internal interface ITodayService
{
    Task<TodayView> LoadAsync(DateOnly? selected = null);
    Task<HistoryView> LoadHistoryAsync(HistoryPeriod period);
    Task RefreshAsync();
    Task CreateJustificationAsync(DateOnly date, string time);
    Task DeleteJustificationAsync(Guid id);
}

internal sealed class CurrentTodayService(ApiSession session) : ITodayService
{
    internal static DateOnly SaoPauloToday() => DateOnly.FromDateTime(
        TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTimeOffset.UtcNow, "E. South America Standard Time").DateTime);

    public async Task<HistoryView> LoadHistoryAsync(HistoryPeriod period)
    {
        if (HistoryPeriods.Validate(period, SaoPauloToday()) is { } error)
            throw new ArgumentException(error, nameof(period));
        var response = await session.GetAsync($"/me/time-control/days?from={period.From:yyyy-MM-dd}&to={period.To:yyyy-MM-dd}")
            .ConfigureAwait(false);
        // week is the current week even when the requested dates are historical;
        // period metrics must come from days, never from that unrelated summary.
        var mapped = TimeDaysMapper.Map(response, default, period.To);
        return new(period, mapped.EmploymentType, mapped.Cutoff,
            mapped.Days.Where(day => day.Date >= period.From && day.Date <= period.To).ToArray());
    }

    public async Task<TodayView> LoadAsync(DateOnly? selected = null)
    {
        var today = SaoPauloToday();
        var start = today.AddDays(-13);
        var end = today;
        if (selected is { } requested && requested < start)
        {
            start = requested;
            if (today.DayNumber - requested.DayNumber > 30) end = requested.AddDays(30);
        }
        // As três leituras são independentes: em paralelo, a tela espera a mais lenta, não a soma.
        var daysTask = session.GetAsync($"/me/time-control/days?from={start:yyyy-MM-dd}&to={end:yyyy-MM-dd}");
        var justificationsTask = session.GetAsync("/me/time-control/punch-justifications");
        var overviewTask = selected is null || selected == today ? LiveOverviewAsync() : Task.FromResult<JsonElement>(default);
        await Task.WhenAll(daysTask, justificationsTask, overviewTask).ConfigureAwait(false);
        return TimeDaysMapper.Map(daysTask.Result, justificationsTask.Result, selected ?? today, overviewTask.Result);
    }
    private async Task<JsonElement> LiveOverviewAsync()
    {
        try { return await session.GetAsync("/me/time-control/overview?period=daily").ConfigureAwait(false); }
        catch (HttpRequestException) { return default; /* Os dias continuam disponíveis sem o resumo ao vivo. */ }
    }
    public async Task RefreshAsync() => await session.PostAsync("/me/time-control/refresh");
    public async Task CreateJustificationAsync(DateOnly date, string time) =>
        await session.PostAsync("/me/time-control/punch-justifications", new { date = date.ToString("yyyy-MM-dd"), time });
    public async Task DeleteJustificationAsync(Guid id) =>
        await session.DeleteAsync($"/me/time-control/punch-justifications/{id:D}");
}

internal static class TimeDaysMapper
{
    internal static TodayView Map(JsonElement response, JsonElement justifications, DateOnly selected, JsonElement overview = default)
    {
        var type = String(response, "type") ?? throw new JsonException("Tipo de vínculo ausente.");
        if (type is not ("clt" or "pj")) throw new JsonException("Tipo de vínculo inválido.");
        var days = Array(response, "days").Select(day => MapDay(day, type)).OrderByDescending(day => day.Date).ToArray();
        var chosen = days.FirstOrDefault(day => day.Date == selected) ??
            new DayView(selected, null, null, null, "incomplete", false, 0, [], []);
        // O resumo diário contém tarefas e totais ao vivo; a lista de dias pode
        // estar fechada no último snapshot persistido.
        var liveDay = Array(Object(overview, "analysis"), "days").FirstOrDefault(item => String(item, "day") == selected.ToString("yyyy-MM-dd"));
        if (liveDay.ValueKind == JsonValueKind.Object)
        {
            chosen = chosen with { MondaySeconds = Number(liveDay, "mondaySeconds") ?? chosen.MondaySeconds,
                DeltaSeconds = Number(liveDay, "deltaSeconds") ?? chosen.DeltaSeconds,
                ReferenceSeconds = type == "clt" && chosen.Punches.Count > 0
                    ? Number(liveDay, "vrSeconds") ?? chosen.ReferenceSeconds : chosen.ReferenceSeconds };
        }
        var persistedDay = Array(response, "days").FirstOrDefault(item => String(item, "day") == selected.ToString("yyyy-MM-dd"));
        var persistedTasks = Array(persistedDay, "mondayTasks").ToArray();
        var liveTasks = Array(overview, "mondayTasks").Select(task => MapLiveTask(task, persistedTasks)).ToArray();
        if (liveTasks.Length > 0) chosen = chosen with { Tasks = liveTasks };
        days = days.Select(day => day.Date == chosen.Date ? chosen : day).ToArray();
        var week = Object(response, "week");
        return new TodayView(chosen, type, Date(response, "atualizadoEm"),
            new WeekView(Number(week, "mondaySeconds"), Number(week, type == "pj" ? "metaSeconds" : "vrSeconds"),
                Number(week, "deltaSeconds"), Bool(week, "partial"), OptionalBool(week, "includesToday")), days,
            justifications.ValueKind == JsonValueKind.Array ? justifications.EnumerateArray().Select(MapJustification).ToArray() : []);
    }
    private static DayView MapDay(JsonElement item, string type)
    {
        var day = DateOnly.ParseExact(String(item, "day")!, "yyyy-MM-dd", CultureInfo.InvariantCulture);
        var vr = Object(item, "vr");
        var tasks = Array(item, "mondayTasks").Select(MapTask).ToArray();
        var punches = Array(vr, "details").Select(punch => new PointPunch(ShortTime(String(punch, "time")), Bool(punch, "justified"))).ToArray();
        return new DayView(day, Number(item, "mondaySeconds"), Number(item, type == "pj" ? "metaSeconds" : "vrSeconds"),
            Number(item, "deltaSeconds"), String(item, "status") ?? "incomplete", Bool(item, "partial"),
            (int)(Number(item, "toleranceSeconds") ?? 0), tasks, type == "pj" ? [] : punches,
            !item.TryGetProperty("counted", out var counted) || counted.ValueKind == JsonValueKind.True,
            Array(item, "issues").Any(issue => issue.ValueKind == JsonValueKind.String && issue.GetString() == "above_tolerance"));
    }
    private static WorkTask MapTask(JsonElement task) => new(
        String(task, "title") ?? "Tarefa sem nome", TimeRange(Date(task, "startedAt"), Date(task, "endedAt")),
        Number(task, "durationSeconds"), Bool(task, "running"), HttpsUrl(String(task, "url")));
    private static WorkTask MapLiveTask(JsonElement item, IReadOnlyList<JsonElement> persistedTasks)
    {
        var task = MapTask(item);
        // Older overview contracts omit url. Reuse it only for one unambiguous
        // matching session, keeping the live duration and running state.
        if (item.TryGetProperty("url", out _) || String(item, "title") is not { } title || Date(item, "startedAt") is not { } start)
            return task;
        var matches = persistedTasks.Where(saved => String(saved, "title") == title &&
            Date(saved, "startedAt") == start && Date(saved, "endedAt") == Date(item, "endedAt")).ToArray();
        return matches.Length == 1 ? task with { Url = HttpsUrl(String(matches[0], "url")) } : task;
    }
    internal static string? HttpsUrl(string? value) =>
        value is not null && value.StartsWith("https://", StringComparison.OrdinalIgnoreCase) &&
        Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps ? value : null;
    private static PunchJustification MapJustification(JsonElement item) => new(
        Guid.Parse(String(item, "id")!), DateOnly.ParseExact(String(item, "date")!, "yyyy-MM-dd", CultureInfo.InvariantCulture),
        String(item, "time") ?? "", String(item, "state") ?? "pendente", Date(item, "createdAt")!.Value, Date(item, "expiraEm")!.Value);
    private static string TimeRange(DateTimeOffset? start, DateTimeOffset? end) =>
        start is null ? "Horário não informado" : $"{SaoPauloTime(start.Value):HH:mm}{(end is null ? " · em andamento" : $"–{SaoPauloTime(end.Value):HH:mm}")}";
    internal static DateTimeOffset SaoPauloTime(DateTimeOffset value) =>
        TimeZoneInfo.ConvertTimeBySystemTimeZoneId(value, "E. South America Standard Time");
    private static string ShortTime(string? value) => TimeOnly.TryParse(value, CultureInfo.InvariantCulture, out var time)
        ? time.ToString("HH:mm", CultureInfo.InvariantCulture) : value ?? "—";
    private static JsonElement Object(JsonElement item, string name) => item.ValueKind == JsonValueKind.Object &&
        item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Object ? value : default;
    private static IEnumerable<JsonElement> Array(JsonElement item, string name) => item.ValueKind == JsonValueKind.Object &&
        item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Array ? value.EnumerateArray() : [];
    private static string? String(JsonElement item, string name) => item.ValueKind == JsonValueKind.Object &&
        item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    private static long? Number(JsonElement item, string name) => item.ValueKind == JsonValueKind.Object &&
        item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number ? value.GetInt64() : null;
    private static bool Bool(JsonElement item, string name) => item.ValueKind == JsonValueKind.Object &&
        item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;
    private static bool? OptionalBool(JsonElement item, string name) => item.ValueKind == JsonValueKind.Object &&
        item.TryGetProperty(name, out var value) && value.ValueKind is JsonValueKind.True or JsonValueKind.False ? value.GetBoolean() : null;
    private static DateTimeOffset? Date(JsonElement item, string name) =>
        DateTimeOffset.TryParse(String(item, name), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var date) ? date : null;
}

internal static class JustificationRules
{
    internal static string? Validate(string type, DateOnly date, string time, DateOnly today, IReadOnlyList<PunchJustification> existing)
    {
        if (type != "clt") return "Apenas pessoas CLT podem incluir ponto.";
        if (date > today || date < today.AddDays(-6)) return "Escolha hoje ou um dos seis dias anteriores.";
        if (date.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) return "Escolha um dia útil.";
        if (!Regex.IsMatch(time, @"^([01][0-9]|2[0-3]):[0-5][0-9]$")) return "Informe a hora no formato HH:mm.";
        if (existing.Any(x => x.Date == date && x.Time == time)) return "Este horário já foi informado para o dia.";
        if (existing.Count(x => x.Date == date) >= 4) return "Este dia já tem quatro horários informados.";
        return null;
    }
    internal static string StateLabel(PunchJustification item) => item.State switch
    {
        "pendente" => $"Aguardando ajuste no VR Mais · até {TimeDaysMapper.SaoPauloTime(item.ExpiresAt):dd/MM HH:mm}",
        "ajustada" => "Ponto ajustado no VR Mais · resolvido",
        "nao_ajustada" => "Prazo encerrado · peça o ajuste ao RH",
        _ => "Estado ainda não disponível"
    };
}

internal static class TodayPresentation
{
    // A delta alone does not establish a comparison: older snapshots/live
    // summaries can carry zero while one of the displayed sources is unknown.
    internal static bool IsRestDay(DayView day) => day.Status is "folga" or "feriado";
    internal static long? ComparisonDelta(DayView day) =>
        day.MondaySeconds is null || day.ReferenceSeconds is null || IsRestDay(day)
            ? null : day.DeltaSeconds;

    internal static string DifferencePhrase(DayView day, string employmentType, bool isToday = true)
    {
        if (day.Status == "folga") return isToday ? "Hoje é dia de folga." : "Dia de folga.";
        if (day.Status == "feriado") return isToday ? "Hoje é feriado." : "Feriado.";
        var suffix = isToday ? " hoje" : " neste dia";
        var pj = employmentType == "pj";
        if (day.MondaySeconds is null && day.ReferenceSeconds is null)
            return $"Ainda sem dados do Monday e {(pj ? "da meta diária" : "do VR Mais")}{suffix}.";
        if (day.ReferenceSeconds is null)
            return pj ? "A meta diária ainda não está disponível." : day.Punches.Count == 0
                ? $"Ainda sem batidas no VR Mais{suffix}."
                : $"As horas do VR Mais ainda não estão disponíveis{suffix}.";
        if (day.MondaySeconds is null) return $"As horas do Monday ainda não estão disponíveis{suffix}.";
        return DifferencePhrase(ComparisonDelta(day), pj ? "meta" : "ponto");
    }

    internal static string StatusLabel(DayView day) => IsRestDay(day) ? StatusLabel(day.Status)
        : ComparisonDelta(day) is null ? "A conferir" : StatusLabel(day.Status);
    internal static string StatusColor(DayView day) => ComparisonDelta(day) is null
        ? "neutral" : StatusColor(day.Status);
    internal static string VrHeader(DayView day)
    {
        var punches = $"{day.Punches.Count} {(day.Punches.Count == 1 ? "batida" : "batidas")}";
        if (day.ReferenceSeconds is null)
            return day.Punches.Count == 0 ? "VR Mais · sem batidas" : $"VR Mais · {punches} · total indisponível";
        return $"VR Mais — {Duration(day.ReferenceSeconds)} · {punches}";
    }

    internal static string Duration(long? seconds)
    {
        if (seconds is null) return "—";
        var value = TimeSpan.FromSeconds(Math.Abs(seconds.Value));
        return $"{(seconds < 0 ? "−" : "")}{(long)value.TotalHours}h{value.Minutes:00}";
    }
    internal static string? RunningNote(DayView day)
    {
        if (!day.Tasks.Any(task => task.Running) || day.MondaySeconds is null) return null;
        var running = day.Tasks.Where(task => task.Running).ToArray();
        if (running.Any(task => task.Seconds is null)) return "Inclui tarefa em andamento.";
        var seconds = running.Sum(task => task.Seconds ?? 0);
        return seconds > 0 ? $"Inclui {Duration(seconds)} em andamento." : "Inclui tarefa em andamento.";
    }
    internal static string DifferencePhrase(long? delta, string referenceName = "ponto")
    {
        if (delta is null) return "Ainda não é possível comparar as horas.";
        if (delta == 0) return "Monday e " + referenceName + " estão iguais.";
        var amount = Duration(Math.Abs(delta.Value));
        return delta < 0 ? $"Faltam {amount} lançadas no Monday." : $"Há {amount} a mais no Monday.";
    }
    internal static string StatusLabel(string status) => status switch
    {
        "contado" => "Dentro da tolerância", "fora_do_limite" => "Fora da tolerância",
        "sem_ponto" => "Sem ponto no VR", "folga" => "Folga", "feriado" => "Feriado",
        "dia_morto" => "Sem horas no Monday", "odd_punches" => "Confira as batidas",
        "running_timer" => "Timer em andamento", "incomplete" => "A conferir",
        _ => "Aguardando dados"
    };
    internal static string StatusColor(string status) => status switch
    { "contado" => "green", "fora_do_limite" or "dia_morto" => "red", _ => "amber" };
}
internal static class RelativeTime
{
    internal static string Since(DateTimeOffset? updated, DateTimeOffset now)
    {
        if (updated is null) return "Horário da última leitura indisponível";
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

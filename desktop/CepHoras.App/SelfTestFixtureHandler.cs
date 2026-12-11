#if DEBUG || CEP_LOCAL
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;

namespace CepHoras.App;

// Used only by --selftest with CEP_SELFTEST_FIXTURE=1 when the Docker API has an older contract.
internal sealed class SelfTestFixtureHandler(string email) : HttpMessageHandler
{
    private readonly bool pj = email.StartsWith("hugo", StringComparison.OrdinalIgnoreCase);
    private readonly Guid personId = Guid.NewGuid();
    private readonly Guid noticeId = Guid.NewGuid();
    private readonly List<object> justifications = [];

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var path = request.RequestUri!.AbsolutePath;
        var today = CurrentTodayService.SaoPauloToday();
        var yesterday = today.AddDays(-1);
        while (yesterday.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) yesterday = yesterday.AddDays(-1);
        var priorDay = yesterday.AddDays(-1);
        while (priorDay.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) priorDay = priorDay.AddDays(-1);
        if (path.EndsWith("/auth/login") || path.EndsWith("/auth/refresh"))
            return Json(new { accessToken = "fixture-access", refreshToken = "fixture-refresh",
                accessTokenExpiresAt = DateTimeOffset.UtcNow.AddHours(1), refreshTokenExpiresAt = DateTimeOffset.UtcNow.AddDays(1),
                user = new { id = personId, displayName = pj ? "Hugo Exemplo" : "Alice Exemplo" } });
        if (path.EndsWith("/time-control/days"))
        {
            var first = pj ? new {
                day = today.ToString("yyyy-MM-dd"), status = "running_timer", partial = true, mondaySeconds = 27120L,
                vrSeconds = (long?)null, metaSeconds = (long?)28800, deltaSeconds = (long?)-1680,
                toleranceSeconds = 3600, mondayTasks = new object[] {
                    Task("Revisar projeto executivo e registrar atividades da equipe", 16440, false, "https://conceito.monday.com/boards/100/pulses/201"),
                    Task("Preparar entregas da semana", 9660, false), Task("Conferir pendências", 1020, true, "https://conceito.monday.com/boards/100/pulses/202") },
                vr = new { details = Array.Empty<object>() }
            } : new {
                day = today.ToString("yyyy-MM-dd"), status = "incomplete", partial = true, mondaySeconds = 29880L,
                vrSeconds = (long?)null, metaSeconds = (long?)null, deltaSeconds = (long?)null,
                toleranceSeconds = 1800, mondayTasks = new object[] {
                    Task("Projeto executivo e revisão das plantas da Conceito", 8940, false, "https://conceito.monday.com/boards/100/pulses/201"),
                    Task("Detalhar projeto", 8940, false, "http://conceito.monday.com/boards/100/pulses/202"),
                    Task("Reunião com a equipe", 5940, false),
                    Task("Conferir lançamentos", 6060, false, "https://conceito.monday.com/boards/100/pulses/204") },
                vr = new { details = new object[] { Punch("08:45:00"), Punch("12:33:00"), Punch("13:39:00"), Punch("18:14:00") } }
            };
            var previous = new { day = yesterday.ToString("yyyy-MM-dd"), status = "contado", partial = false,
                mondaySeconds = 28800L, vrSeconds = pj ? (long?)null : 28800L, metaSeconds = pj ? (long?)28800 : null,
                deltaSeconds = (long?)0, toleranceSeconds = pj ? 3600 : 1800,
                mondayTasks = new object[] { Task("Preparar trabalho anterior", 28800, false, "https://conceito.monday.com/boards/100/pulses/205", yesterday) },
                vr = new { details = pj ? Array.Empty<object>() : new object[] { Punch("08:00:00"), Punch("16:00:00") } } };
            var older = new { day = priorDay.ToString("yyyy-MM-dd"), status = "fora_do_limite", partial = false,
                mondaySeconds = 24000L, vrSeconds = pj ? (long?)null : 28800L, metaSeconds = pj ? (long?)28800 : null,
                deltaSeconds = (long?)-4800, toleranceSeconds = pj ? 3600 : 1800,
                mondayTasks = new object[] { Task("Revisar detalhamento do projeto", 24000, false, "https://conceito.monday.com/boards/100/pulses/206", priorDay) },
                vr = new { details = pj ? Array.Empty<object>() : new object[] { Punch("08:00:00", true), Punch("12:00:00"), Punch("13:00:00"), Punch("17:00:00") } } };
            var query = request.RequestUri.Query.TrimStart('?').Split('&').Select(part => part.Split('=', 2))
                .Where(part => part.Length == 2).ToDictionary(part => part[0], part => part[1]);
            var from = query.TryGetValue("from", out var fromText) && DateOnly.TryParse(fromText, out var fromDate) ? fromDate : today.AddDays(-13);
            var to = query.TryGetValue("to", out var toText) && DateOnly.TryParse(toText, out var toDate) ? toDate : today;
            if (from > to || to.DayNumber - from.DayNumber > 30)
                return Json(new { code = "invalid_period", message = "Escolha um período de até 31 dias." }, HttpStatusCode.BadRequest);
            // A fixture respeita o recorte solicitado, inclusive um mês anterior inteiro.
            // Feriados são omitidos pela API; folga vem sinalizada e dia desconhecido continua nulo.
            var days = new List<object>();
            for (var day = from; day <= to; day = day.AddDays(1))
            {
                if (day.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday || IsFixtureHoliday(day)) continue;
                days.Add(day == today ? first : day == yesterday ? previous : day == priorDay ? older : FixtureDay(day, today));
            }
            return Json(new { type = pj ? "pj" : "clt", atualizadoEm = DateTimeOffset.UtcNow,
                week = new { from = today.AddDays(-((int)today.DayOfWeek + 6) % 7).ToString("yyyy-MM-dd"), to = today.ToString("yyyy-MM-dd"),
                    mondaySeconds = pj ? 27120L : 55440L, vrSeconds = pj ? (long?)null : 56040L,
                    metaSeconds = pj ? (long?)144000 : null, deltaSeconds = (long?)null, partial = true, includesToday = pj },
                days });
        }
        if (path.EndsWith("/time-control/overview"))
            return Json(new { analysis = new { days = new[] { new { day = today.ToString("yyyy-MM-dd"),
                vrSeconds = pj ? (long?)null : 30180L, deltaSeconds = pj ? (long?)null : -300L } } } });
        if (path.EndsWith("/punch-justifications") && request.Method == HttpMethod.Get) return Json(justifications);
        if (path.EndsWith("/punch-justifications") && request.Method == HttpMethod.Post)
        {
            if (pj) return Json(new { code = "pj_vr_forbidden" }, HttpStatusCode.Forbidden);
            using var body = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(cancellationToken));
            var item = new { id = Guid.NewGuid(), date = body.RootElement.GetProperty("date").GetString(),
                time = body.RootElement.GetProperty("time").GetString(), state = "pendente",
                createdAt = DateTimeOffset.UtcNow, expiraEm = DateTimeOffset.UtcNow.AddDays(2) };
            justifications.Add(item);
            return Json(item, HttpStatusCode.Created);
        }
        if (path.Contains("/punch-justifications/", StringComparison.Ordinal) && request.Method == HttpMethod.Delete)
        {
            justifications.Clear();
            return Json(null, HttpStatusCode.NoContent);
        }
        if (path.EndsWith("/notifications") && request.Method == HttpMethod.Get)
            return Json(new { total = 1, items = new[] { new { id = noticeId,
                message = pj ? "Confira as horas da semana." : "Confira o ponto de hoje.",
                createdAt = DateTimeOffset.UtcNow, readAt = (DateTimeOffset?)null,
                analysis = new { hasIssues = true, from = today.ToString("yyyy-MM-dd"),
                    days = new[] { new { day = today.ToString("yyyy-MM-dd"), issues = new[] { "incomplete" } } } } } } });
        if (path.EndsWith("/notifications/read-all") || path.EndsWith("/auth/logout"))
            return Json(null, HttpStatusCode.NoContent);
        return Json(new { code = "fixture_route_unknown" }, HttpStatusCode.NotFound);
    }

    private object FixtureDay(DateOnly day, DateOnly today)
    {
        var folga = day == today.AddDays(-8);
        var unknown = day == today.AddDays(-10);
        var outside = day.Day % 5 == 0;
        long? monday = folga || unknown ? null : outside ? 24000L : 28800L;
        long? reference = folga ? null : 28800L;
        long? delta = monday is null || reference is null ? null : monday - reference;
        return new { day = day.ToString("yyyy-MM-dd"), status = folga ? "folga" : unknown ? "incomplete" : outside ? "fora_do_limite" : "contado",
            counted = !folga, partial = false, mondaySeconds = monday,
            vrSeconds = pj ? null : reference, metaSeconds = pj ? reference : null,
            deltaSeconds = delta, toleranceSeconds = pj ? 3600 : 1800,
            mondayTasks = monday is null ? Array.Empty<object>() : new object[] {
                Task("Detalhar projeto e conferir entregas", (int)monday.Value, false, "https://conceito.monday.com/boards/100/pulses/207", day) },
            vr = new { details = pj || reference is null ? Array.Empty<object>() : new object[] {
                Punch("08:00:00"), Punch("12:00:00"), Punch("13:00:00"), Punch("17:00:00") } } };
    }

    private static bool IsFixtureHoliday(DateOnly day) => (day.Month, day.Day) is (11, 2) or (11, 15) or (11, 20) or (12, 25);

    private static object Task(string title, int seconds, bool running, string? url = null, DateOnly? day = null)
    {
        var start = day is { } date
            ? new DateTimeOffset(date.ToDateTime(new TimeOnly(8, 0)), TimeSpan.FromHours(-3))
            : DateTimeOffset.UtcNow.AddSeconds(-seconds);
        return new { title, durationSeconds = seconds, startedAt = start,
            endedAt = running ? (DateTimeOffset?)null : start.AddSeconds(seconds), running, url };
    }
    private static object Punch(string time, bool justified = false) => new { time, justified };
    private static HttpResponseMessage Json(object? value, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(JsonSerializer.Serialize(value), Encoding.UTF8, "application/json") };
}
#endif

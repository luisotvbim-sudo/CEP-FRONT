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
                    Task("Revisar projeto executivo e registrar atividades da equipe", 16440, false),
                    Task("Preparar entregas da semana", 9660, false), Task("Conferir pendências", 1020, true) },
                vr = new { details = Array.Empty<object>() }
            } : new {
                day = today.ToString("yyyy-MM-dd"), status = "incomplete", partial = true, mondaySeconds = 29880L,
                vrSeconds = (long?)null, metaSeconds = (long?)null, deltaSeconds = (long?)null,
                toleranceSeconds = 1800, mondayTasks = new object[] {
                    Task("Projeto executivo e revisão das plantas da Conceito", 8940, false),
                    Task("Detalhar projeto", 8940, false), Task("Reunião com a equipe", 5940, false),
                    Task("Conferir lançamentos", 6060, false) },
                vr = new { details = new object[] { Punch("08:45:00"), Punch("12:33:00"), Punch("13:39:00"), Punch("18:14:00") } }
            };
            var previous = new { day = yesterday.ToString("yyyy-MM-dd"), status = "contado", partial = false,
                mondaySeconds = 28800L, vrSeconds = pj ? (long?)null : 28800L, metaSeconds = pj ? (long?)28800 : null,
                deltaSeconds = (long?)0, toleranceSeconds = pj ? 3600 : 1800,
                mondayTasks = new object[] { Task("Preparar trabalho anterior", 28800, false) },
                vr = new { details = pj ? Array.Empty<object>() : new object[] { Punch("08:00:00"), Punch("16:00:00") } } };
            return Json(new { type = pj ? "pj" : "clt", atualizadoEm = DateTimeOffset.UtcNow,
                week = new { from = today.AddDays(-((int)today.DayOfWeek + 6) % 7).ToString("yyyy-MM-dd"), to = today.ToString("yyyy-MM-dd"),
                    mondaySeconds = pj ? 27120L : 55440L, vrSeconds = pj ? (long?)null : 56040L,
                    metaSeconds = pj ? (long?)144000 : null, deltaSeconds = (long?)null, partial = true, includesToday = pj },
                days = new object[] { previous, first } });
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

    private static object Task(string title, int seconds, bool running) => new {
        title, durationSeconds = seconds, startedAt = DateTimeOffset.UtcNow.AddSeconds(-seconds),
        endedAt = running ? (DateTimeOffset?)null : DateTimeOffset.UtcNow, running };
    private static object Punch(string time) => new { time, justified = false };
    private static HttpResponseMessage Json(object? value, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(JsonSerializer.Serialize(value), Encoding.UTF8, "application/json") };
}
#endif

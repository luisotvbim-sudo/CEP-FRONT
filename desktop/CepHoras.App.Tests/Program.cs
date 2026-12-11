using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using CepHoras.App;

var directory = Path.Combine(Path.GetTempPath(), "cep-app-tests-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(directory);
try
{
    var user = Guid.NewGuid();
    var noticeId = Guid.NewGuid();
    var justificationId = Guid.NewGuid();
    var today = CurrentTodayService.SaoPauloToday();
    var date = today.ToString("yyyy-MM-dd");
    var prior = today.AddDays(-1).ToString("yyyy-MM-dd");
    var refreshCalls = 0;
    var receipts = 0;
    var reads = 0;
    var deletes = 0;
    var handler = new FakeHandler(request =>
    {
        var path = request.RequestUri!.AbsolutePath;
        if (path.EndsWith("/auth/login")) return Json(Token("r1"));
        if (path.EndsWith("/auth/refresh")) { refreshCalls++; return Json(Token("r2")); }
        if (path.EndsWith("/time-control/overview")) return Json($$$"""{"analysis":{"days":[{"day":"{{{date}}}","mondaySeconds":24000,"vrSeconds":28500,"deltaSeconds":-4500}]}}""");
        if (path.EndsWith("/time-control/days"))
        {
            Check(request.RequestUri.Query.Contains("from=") && request.RequestUri.Query.Contains("to="), "days queries date range");
            return Json($$$"""
            {"type":"clt","atualizadoEm":"2026-12-10T12:00:00Z","week":{"mondaySeconds":24000,"vrSeconds":28500,"deltaSeconds":-4500,"partial":true,"includesToday":false},
             "days":[{"day":"{{{date}}}","status":"difference","partial":true,"mondaySeconds":24000,"vrSeconds":28500,"deltaSeconds":-4500,
               "toleranceSeconds":1800,"mondayTasks":[{"title":"Projeto","durationSeconds":3600,"startedAt":"2026-12-10T12:00:00Z","endedAt":null,"running":true}],
               "vr":{"details":[{"time":"08:05:00","justified":true},{"time":"12:00:00","justified":false}]}},
              {"day":"{{{prior}}}","status":"incomplete","partial":false,"mondaySeconds":null,"vrSeconds":null,"deltaSeconds":null,"mondayTasks":[],"vr":{"details":[]}}]}
            """);
        }
        if (path.EndsWith("/punch-justifications") && request.Method == HttpMethod.Get)
            return Json($$$"""[{"id":"{{{justificationId}}}","date":"{{{date}}}","time":"08:05","state":"pendente","createdAt":"2026-12-10T08:05:00Z","expiraEm":"2026-12-12T08:05:00Z"}]""");
        if (path.EndsWith("/punch-justifications") && request.Method == HttpMethod.Post)
        {
            var body = request.Content!.ReadAsStringAsync().Result;
            Check(body.Contains("\"date\"") && body.Contains("\"time\""), "justification body uses contract fields");
            return Json("{}", HttpStatusCode.Created);
        }
        if (path.EndsWith($"/punch-justifications/{justificationId}") && request.Method == HttpMethod.Delete)
        { deletes++; return new HttpResponseMessage(HttpStatusCode.NoContent); }
        if (path.EndsWith("/time-control/refresh")) return Json("{}");
        if (path.EndsWith("/notifications/received")) { receipts++; return Json("{}"); }
        if (path.EndsWith("/notifications/read-all")) { reads++; return Json("{}"); }
        if (path.EndsWith("/notifications")) return Json($$$"""{"items":[{"id":"{{{noticeId}}}","message":"Ponto não ajustado","createdAt":"2026-12-10T12:00:00Z","readAt":null,"analysis":{"hasIssues":true,"from":"{{{date}}}","days":[{"day":"{{{date}}}"}]}}],"total":1}""");
        if (path.EndsWith("/auth/logout")) return Json("{}");
        throw new Exception("Unexpected path: " + path);
    });
    string Token(string refresh) => $$$"""{"accessToken":"access","refreshToken":"{{{refresh}}}","accessTokenExpiresAt":"{{{DateTimeOffset.UtcNow.AddHours(1):O}}}","refreshTokenExpiresAt":"{{{DateTimeOffset.UtcNow.AddDays(1):O}}}","user":{"id":"{{{user}}}","displayName":"Teste"}}""";
    using (var session = new ApiSession(new Uri("https://api.cep.lat"), directory, handler))
        await session.LoginAsync("  teste@exemplo.com ", "senha");
    using (var session = new ApiSession(new Uri("https://api.cep.lat"), directory, handler))
    {
        Check(await session.RestoreAsync() && refreshCalls == 1, "session restores with one token rotation");
        var delivery = new NotificationDelivery(session, directory);
        var shown = 0;
        await delivery.PollAsync(_ => shown++);
        await new NotificationDelivery(session, directory).PollAsync(_ => shown++);
        Check(shown == 1 && receipts == 2, "toast ledger prevents duplicate display");
        var notices = await delivery.RecentAsync();
        Check(notices.Single().Day == today, "notice opens analysis day");
        await delivery.MarkAllReadAsync();
        Check(reads == 1, "read-all uses one request");
        var service = new CurrentTodayService(session);
        var view = await service.LoadAsync();
        Check(view.EmploymentType == "clt" && view.Day.MondaySeconds == 24000 && view.Day.ReferenceSeconds == 28500, "daily totals map");
        Check(view.Day.Tasks.Single().Running && view.Day.Punches[0].Justified && view.Day.Punches[0].Time == "08:05", "task and justified punch map");
        Check(view.Week.Partial && view.Week.ReferenceSeconds == 28500, "week maps");
        Check(view.Week.IncludesToday == false, "week cutoff maps");
        Check(TodayPresentation.RunningNote(view.Day) == "Inclui 1h00 em andamento.", "running amount explains total");
        Check(view.Days[1].MondaySeconds is null && view.Days[1].ReferenceSeconds is null, "null never becomes zero");
        Check(view.Justifications.Single().State == "pendente", "justification state maps");
        await service.CreateJustificationAsync(today, "08:05");
        await service.DeleteJustificationAsync(justificationId);
        await service.RefreshAsync();
        Check(deletes == 1, "delete uses id");
        await session.LogoutAsync();
    }
    var pending = new PunchJustification(justificationId, today, "08:05", "pendente", DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddHours(48));
    Check(JustificationRules.Validate("pj", today, "08:05", today, []) is not null, "PJ cannot justify");
    Check(JustificationRules.Validate("clt", today.AddDays(-7), "08:05", today, []) is not null, "seven days back rejected");
    Check(JustificationRules.Validate("clt", today, "24:60", today, []) is not null, "time range rejected");
    Check(JustificationRules.Validate("clt", today, "08:05", today, [pending]) is not null, "duplicate rejected");
    var saturday = Enumerable.Range(0, 7).Select(offset => today.AddDays(-offset)).First(day => day.DayOfWeek == DayOfWeek.Saturday);
    Check(JustificationRules.Validate("clt", saturday, "08:06", today, []) is not null, "weekend rejected");
    Check(JustificationRules.Validate("clt", today, "08:09", today,
        Enumerable.Range(0, 4).Select(i => pending with { Time = $"08:0{i}" }).ToArray()) is not null, "four per day rejected");
    Check(JustificationRules.StateLabel(pending).Contains("Aguardando ajuste"), "pending state wording");
    Check(JustificationRules.StateLabel(pending with { State = "nao_ajustada" }).Contains("RH"), "unadjusted action");
    Check(TodayPresentation.StatusLabel("fora_do_limite") == "Fora da tolerância", "API state wording");
    Check(TodayPresentation.Duration(null) == "—" && TodayPresentation.Duration(90000) == "25h00", "duration presentation");
    Check(TodayPresentation.StatusLabel("incomplete") == "A conferir", "plain language state");
    using (var partialDays = JsonDocument.Parse($$$"""{"type":"clt","week":{},"days":[{"day":"{{{date}}}","status":"incomplete","partial":true,"mondaySeconds":24000,"vrSeconds":null,"deltaSeconds":null,"vr":{"details":[{"time":"08:05:00"}]}}]}"""))
    using (var live = JsonDocument.Parse($$$"""{"analysis":{"days":[{"day":"{{{date}}}","mondaySeconds":24000,"vrSeconds":28500,"deltaSeconds":-4500}]},"mondayTasks":[{"title":"Ao vivo","durationSeconds":1020,"startedAt":"2026-12-10T12:00:00Z","endedAt":null,"running":true}]}"""))
    using (var empty = JsonDocument.Parse("[]"))
    {
        var partial = TimeDaysMapper.Map(partialDays.RootElement, empty.RootElement, today, live.RootElement);
        Check(partial.ReferenceSeconds == 28500 && partial.DeltaSeconds == -4500, "today uses API partial point when punches exist");
        Check(partial.Day.Tasks.Single().Name == "Ao vivo" && TodayPresentation.RunningNote(partial.Day) == "Inclui 0h17 em andamento.", "today uses live running tasks");
    }
    Check(ApiPaths.Allows(HttpMethod.Get, $"/me/time-control/days?from={prior}&to={date}"), "days allowlist");
    Check(ApiPaths.Allows(HttpMethod.Get, "/me/time-control/overview?period=daily"), "daily overview allowlist");
    Check(!ApiPaths.Allows(HttpMethod.Get, "/me/time-control/days?from=x&to=y"), "invalid days blocked");
    Check(LegacyMsiDetector.IsInstalled((_, _, _) => 0), "legacy MSI detected");
    Console.WriteLine("Testes do app passaram.");
}
finally { Directory.Delete(directory, recursive: true); }

static HttpResponseMessage Json(string value, HttpStatusCode code = HttpStatusCode.OK) =>
    new(code) { Content = new StringContent(value, Encoding.UTF8, "application/json") };
static void Check(bool condition, string description) { if (!condition) throw new Exception(description); }
sealed class FakeHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
        Task.FromResult(respond(request));
}

using System.Net;
using System.Net.Http;
using System.IO;
using System.Text;
using CepHoras.App;

var directory = Path.Combine(Path.GetTempPath(), "cep-app-tests-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(directory);
try
{
    var user = Guid.NewGuid();
    var id = Guid.NewGuid();
    var refreshCalls = 0;
    var receipts = 0;
    var handler = new FakeHandler(request =>
    {
        var path = request.RequestUri!.AbsolutePath;
        if (path.EndsWith("/auth/login")) return Json(Token("r1"));
        if (path.EndsWith("/auth/refresh")) { Interlocked.Increment(ref refreshCalls); return Json(Token("r2")); }
        if (path.EndsWith("/me/time-control/overview"))
        {
            var day = DateTime.Now.ToString("yyyy-MM-dd");
            return Json($"{{\"periods\":[{{\"period\":\"daily\",\"from\":\"{day}\",\"to\":\"{day}\"}}],\"cutoff\":\"{DateTimeOffset.UtcNow:O}\",\"status\":\"difference\",\"availableSourceDays\":[{{\"day\":\"{day}\",\"mondaySeconds\":24000,\"vrSeconds\":28500}}],\"analysis\":{{\"days\":[{{\"day\":\"{day}\",\"deltaSeconds\":-4500}}]}}}}");
        }
        if (path.EndsWith("/me/notifications/received")) { Interlocked.Increment(ref receipts); return Json("{}"); }
        if (path.EndsWith("/me/notifications")) return Json($"{{\"items\":[{{\"id\":\"{id}\",\"message\":\"Aviso\",\"createdAt\":\"{DateTimeOffset.UtcNow:O}\",\"readAt\":null}}],\"total\":1}}");
        if (path.EndsWith("/auth/logout")) return Json("{}");
        throw new Exception("Unexpected path: " + path);
    });
    string Token(string refresh) => $"{{\"accessToken\":\"access\",\"refreshToken\":\"{refresh}\",\"accessTokenExpiresAt\":\"{DateTimeOffset.UtcNow.AddHours(1):O}\",\"refreshTokenExpiresAt\":\"{DateTimeOffset.UtcNow.AddDays(1):O}\",\"user\":{{\"id\":\"{user}\",\"displayName\":\"Teste\"}}}}";
    using (var session = new ApiSession(new Uri("https://api.cep.lat"), directory, handler))
    {
        await session.LoginAsync("  teste@exemplo.com ", "senha");
        Check(session.UserId == user, "login saves account");
    }
    using (var session = new ApiSession(new Uri("https://api.cep.lat"), directory, handler))
    {
        Check(await session.RestoreAsync(), "restore succeeds");
        Check(refreshCalls == 1, "restore rotates refresh once");
        var delivery = new NotificationDelivery(session, directory);
        var shown = 0;
        await delivery.PollAsync(_ => shown++);
        await new NotificationDelivery(session, directory).PollAsync(_ => shown++);
        Check(shown == 1, "notification is not duplicated");
        Check(receipts == 2, "receipt is acknowledged after persistence");
        var today = await new CurrentTodayService(session).LoadAsync();
        Check(today.MondaySeconds == 24000 && today.ReferenceSeconds == 28500 && today.DeltaSeconds == -4500, "today reads official daily values");
        Check(today.Status == "difference", "today reads API status");
        await session.LogoutAsync();
    }
    Check(RelativeTime.Since(DateTimeOffset.UtcNow.AddMinutes(-2), DateTimeOffset.UtcNow) == "Atualizado há 2 min", "relative time");
    Check(TodayPresentation.Duration(null) == "—", "unknown duration stays unknown");
    Check(TodayPresentation.Duration(24000) == "6h40", "duration in hours and minutes");
    Check(TodayPresentation.Duration(90000) == "25h00", "duration over 24 hours");
    Check(TodayPresentation.DifferencePhrase(-4500) == "Faltam 1h15 lançadas no Monday.", "negative delta phrase");
    Check(TodayPresentation.DifferencePhrase(2700) == "Há 0h45 a mais no Monday.", "positive delta phrase");
    Check(TodayPresentation.DifferencePhrase(null) == "Diferença indisponível até a análise da API.", "unknown delta phrase");
    Check(TodayPresentation.DifferencePhrase(0) == "Monday e ponto estão iguais.", "zero delta phrase");
    Check(TodayPresentation.StatusColor("regular") == "green", "regular state color");
    Check(TodayPresentation.StatusColor("incomplete") == "amber", "incomplete state color");
    Check(TodayPresentation.StatusColor("difference") == "red", "difference state color");
    Check(LegacyMsiDetector.IsInstalled((_, _, _) => 0), "legacy MSI detected");
    Check(!LegacyMsiDetector.IsInstalled((_, _, _) => 259), "legacy MSI absent");
    Console.WriteLine("Testes do app passaram.");
}
finally { Directory.Delete(directory, recursive: true); }

static HttpResponseMessage Json(string value) => new(HttpStatusCode.OK) { Content = new StringContent(value, Encoding.UTF8, "application/json") };
static void Check(bool condition, string description) { if (!condition) throw new Exception(description); }

sealed class FakeHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) => Task.FromResult(respond(request));
}

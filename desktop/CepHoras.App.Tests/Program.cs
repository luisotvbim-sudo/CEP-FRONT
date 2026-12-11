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
    var daysCalls = 0;
    var overviewCalls = 0;
    var justificationReads = 0;
    string? lastDaysQuery = null;
    var handler = new FakeHandler(request =>
    {
        var path = request.RequestUri!.AbsolutePath;
        if (path.EndsWith("/auth/login")) return Json(Token("r1"));
        if (path.EndsWith("/auth/refresh")) { refreshCalls++; return Json(Token("r2")); }
        if (path.EndsWith("/time-control/overview"))
        {
            overviewCalls++;
            return Json($$$"""{"analysis":{"days":[{"day":"{{{date}}}","mondaySeconds":24000,"vrSeconds":28500,"deltaSeconds":-4500}]}}""");
        }
        if (path.EndsWith("/time-control/days"))
        {
            daysCalls++;
            lastDaysQuery = request.RequestUri.Query;
            Check(request.RequestUri.Query.Contains("from=") && request.RequestUri.Query.Contains("to="), "days queries date range");
            return Json($$$"""
            {"type":"clt","atualizadoEm":"2026-12-10T12:00:00Z","week":{"mondaySeconds":24000,"vrSeconds":28500,"deltaSeconds":-4500,"partial":true,"includesToday":false},
             "days":[{"day":"{{{date}}}","status":"difference","partial":true,"mondaySeconds":24000,"vrSeconds":28500,"deltaSeconds":-4500,
               "toleranceSeconds":1800,"mondayTasks":[{"title":"Projeto","durationSeconds":3600,"startedAt":"2026-12-10T12:00:00Z","endedAt":null,"running":true,"url":"https://conceito.monday.com/boards/100/pulses/201"}],
               "vr":{"details":[{"time":"08:05:00","justified":true},{"time":"12:00:00","justified":false}]}},
              {"day":"{{{prior}}}","status":"incomplete","partial":false,"mondaySeconds":null,"vrSeconds":null,"deltaSeconds":null,"mondayTasks":[],"vr":{"details":[]}}]}
            """);
        }
        if (path.EndsWith("/punch-justifications") && request.Method == HttpMethod.Get)
        {
            justificationReads++;
            return Json($$$"""[{"id":"{{{justificationId}}}","date":"{{{date}}}","time":"08:05","state":"pendente","createdAt":"2026-12-10T08:05:00Z","expiraEm":"2026-12-12T08:05:00Z"}]""");
        }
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
        Check(view.Day.Tasks.Single().Url == "https://conceito.monday.com/boards/100/pulses/201", "task HTTPS link maps");
        Check(view.Week.Partial && view.Week.ReferenceSeconds == 28500, "week maps");
        Check(view.Week.IncludesToday == false, "week cutoff maps");
        Check(TodayPresentation.RunningNote(view.Day) == "Inclui 1h00 em andamento.", "running amount explains total");
        Check(view.Days[1].MondaySeconds is null && view.Days[1].ReferenceSeconds is null, "null never becomes zero");
        Check(view.Justifications.Single().State == "pendente", "justification state maps");
        var historyPeriod = new HistoryPeriod(today.AddDays(-20), today.AddDays(-1));
        var history = await service.LoadHistoryAsync(historyPeriod);
        Check(lastDaysQuery == $"?from={historyPeriod.From:yyyy-MM-dd}&to={historyPeriod.To:yyyy-MM-dd}",
            "history sends exact period spanning more than a week");
        Check(history.Period == historyPeriod && history.Days.Single().Date == today.AddDays(-1),
            "history response stays inside selected period without today's live values");
        Check(overviewCalls == 1 && justificationReads == 1, "history doesn't load unrelated live overview or justifications");
        var callsBeforeInvalid = daysCalls;
        var invalidRejected = false;
        try { await service.LoadHistoryAsync(new(today.AddDays(-31), today)); }
        catch (ArgumentException) { invalidRejected = true; }
        Check(invalidRejected && daysCalls == callsBeforeInvalid, "invalid history range is rejected before network request");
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
        Check(partial.Days.Single().ReferenceSeconds == 28500 && partial.Days.Single().DeltaSeconds == -4500, "history today retains live totals");
    }
    using (var linkDays = JsonDocument.Parse($$$"""
        {"type":"clt","week":{},"days":[
          {"day":"{{{prior}}}","mondayTasks":[{"title":"Anterior","url":"https://conceito.monday.com/boards/100/pulses/200"}]},
          {"day":"{{{date}}}","mondayTasks":[
            {"title":"Projeto","startedAt":"2026-12-10T12:00:00Z","endedAt":null,"durationSeconds":3600,"running":true,"url":"https://conceito.monday.com/boards/100/pulses/201"},
            {"title":"HTTP","url":"http://conceito.monday.com/boards/100/pulses/202"},
            {"title":"Script","url":"javascript:alert(1)"},
            {"title":"Arquivo","url":"file:///C:/Windows/notepad.exe"},
            {"title":"Relativa","url":"/boards/100/pulses/203"},
            {"title":"Sem link"}, {"title":"Nula","url":null}]}]}
        """))
    using (var empty = JsonDocument.Parse("[]"))
    {
        var mapped = TimeDaysMapper.Map(linkDays.RootElement, empty.RootElement, today);
        Check(mapped.Days.Select(day => day.Date).SequenceEqual(new[] { today, today.AddDays(-1) }), "history dates descend independently of API order");
        Check(mapped.Day.Tasks[0].Url is not null && mapped.Day.Tasks.Skip(1).All(task => task.Url is null), "unsafe and missing task links stay null");
        Check(mapped.Days[1].Tasks.Single().Url is not null, "historical task link maps");
        using var liveWithoutUrl = JsonDocument.Parse("""{"mondayTasks":[{"title":"Projeto","startedAt":"2026-12-10T12:00:00Z","endedAt":null,"durationSeconds":4200,"running":true}]}""");
        var compatible = TimeDaysMapper.Map(linkDays.RootElement, empty.RootElement, today, liveWithoutUrl.RootElement);
        Check(compatible.Day.Tasks.Single().Seconds == 4200 && compatible.Day.Tasks.Single().Url == mapped.Day.Tasks[0].Url,
            "older overview preserves matched session link with live duration");
        using var liveOtherSession = JsonDocument.Parse("""{"mondayTasks":[{"title":"Projeto","startedAt":"2026-12-10T13:00:00Z","endedAt":null,"durationSeconds":4200,"running":true}]}""");
        Check(TimeDaysMapper.Map(linkDays.RootElement, empty.RootElement, today, liveOtherSession.RootElement).Day.Tasks.Single().Url is null,
            "link is never copied to a different session");
        using var liveUnsafe = JsonDocument.Parse("""{"mondayTasks":[{"title":"Projeto","startedAt":"2026-12-10T12:00:00Z","endedAt":null,"url":"javascript:alert(1)"}]}""");
        Check(TimeDaysMapper.Map(linkDays.RootElement, empty.RootElement, today, liveUnsafe.RootElement).Day.Tasks.Single().Url is null,
            "explicit unsafe overview link remains unavailable");
        using var liveWithUrl = JsonDocument.Parse("""{"mondayTasks":[{"title":"Projeto","startedAt":"2026-12-10T12:00:00Z","endedAt":null,"url":"https://conceito.monday.com/boards/100/pulses/204"}]}""");
        Check(TimeDaysMapper.Map(linkDays.RootElement, empty.RootElement, today, liveWithUrl.RootElement).Day.Tasks.Single().Url == "https://conceito.monday.com/boards/100/pulses/204",
            "current overview task URL takes precedence");
    }
    Check(ApiPaths.Allows(HttpMethod.Get, $"/me/time-control/days?from={prior}&to={date}"), "days allowlist");
    Check(ApiPaths.Allows(HttpMethod.Get, "/me/time-control/overview?period=daily"), "daily overview allowlist");
    Check(!ApiPaths.Allows(HttpMethod.Get, "/me/time-control/days?from=x&to=y"), "invalid days blocked");
    Check(LegacyMsiDetector.IsInstalled((_, _, _) => 0), "legacy MSI detected");
    HistoryPeriodTests.Run();
    SituationTests.Run();
    await LoadingTests.RunAsync();
    CheckHistoryExpansion();
    Console.WriteLine("Testes do app passaram.");
}
finally { Directory.Delete(directory, recursive: true); }

static HttpResponseMessage Json(string value, HttpStatusCode code = HttpStatusCode.OK) =>
    new(code) { Content = new StringContent(value, Encoding.UTF8, "application/json") };
static void Check(bool condition, string description) { if (!condition) throw new Exception(description); }
static void CheckHistoryExpansion()
{
    Exception? failure = null;
    var thread = new Thread(() =>
    {
        System.Windows.Application? application = null;
        MainWindow? window = null;
        try
        {
            // The preview constructor never starts sessions, tray integration or polls.
            // The window is arranged off screen only for the viewport and focus-loss checks below.
            application = new System.Windows.Application { ShutdownMode = System.Windows.ShutdownMode.OnExplicitShutdown };
            window = new MainWindow();
            var date = CurrentTodayService.SaoPauloToday();
            while (date.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) date = date.AddDays(-1);
            var prior = date.AddDays(-1);
            while (prior.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) prior = prior.AddDays(-1);
            var first = new DayView(date, 28800, 29100, -300, "contado", false, 1800,
                [new WorkTask("Projeto atual", "08:00–16:00", 28800, false, "https://conceito.monday.com/boards/100/pulses/201")],
                [new PointPunch("08:00", false), new PointPunch("16:05", false)]);
            var second = first with { Date = prior };
            var state = new TodayView(first, "clt", DateTimeOffset.UtcNow, new WeekView(57600, 58200, -600, false), [first, second], []);
            window.PreviewDashboard("Teste", state, [], false);
            var history = (System.Windows.Controls.ItemsControl)window.FindName("HistoryList");
            var rows = (System.Windows.Data.CollectionContainer)window.FindName("HistoryRows");
            var fromPicker = (System.Windows.Controls.DatePicker)window.FindName("HistoryFrom");
            var toPicker = (System.Windows.Controls.DatePicker)window.FindName("HistoryTo");
            var validation = (System.Windows.Controls.TextBlock)window.FindName("HistoryValidation");
            const System.Reflection.BindingFlags privateInstance = System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic;
            var applyMethod = typeof(MainWindow).GetMethod("ApplyHistory", privateInstance)!;
            var chooseMethod = typeof(MainWindow).GetMethod("HistoryApplyClick", privateInstance)!;
            HistoryPeriod SelectedPeriod() => (HistoryPeriod)typeof(MainWindow).GetField("historyPeriod", privateInstance)!.GetValue(window)!;
            void Apply(HistoryView view) => applyMethod.Invoke(window, [view]);
            void Consult(string from, string to)
            {
                fromPicker.Text = from;
                toPicker.Text = to;
                chooseMethod.Invoke(window, [window, new System.Windows.RoutedEventArgs()]);
            }
            string DateText(DateOnly value) => value.ToString("dd/MM/yyyy", System.Globalization.CultureInfo.GetCultureInfo("pt-BR"));
            void Select(HistoryPeriod period) => Consult(DateText(period.From), DateText(period.To));
            object Row(DateOnly day) => ((System.Collections.IEnumerable)rows.Collection).Cast<object>()
                .Single(row => (DateOnly)row.GetType().GetProperty("Date")!.GetValue(row)! == day);
            bool Expanded(DateOnly day, string source) => (bool)Row(day).GetType().GetProperty(source + "Expanded")!.GetValue(Row(day))!;
            void Expand(DateOnly day, string source, bool value) => Row(day).GetType().GetProperty(source + "Expanded")!.SetValue(Row(day), value);
            var period = new HistoryPeriod(prior, date);
            Select(period);
            Check(SelectedPeriod() == period && history.Items.Count == 3,
                "custom period selects both returned days plus the one list header");
            Check(string.Equals(fromPicker.Language.IetfLanguageTag, "pt-BR", StringComparison.OrdinalIgnoreCase) &&
                string.Equals(toPicker.Language.IetfLanguageTag, "pt-BR", StringComparison.OrdinalIgnoreCase) &&
                fromPicker.FirstDayOfWeek == DayOfWeek.Monday && toPicker.FirstDayOfWeek == DayOfWeek.Monday,
                "custom calendars use pt-BR and a Monday start");
            Check(System.Windows.Controls.VirtualizingPanel.GetIsVirtualizing(history) &&
                System.Windows.Controls.VirtualizingPanel.GetVirtualizationMode(history) == System.Windows.Controls.VirtualizationMode.Recycling &&
                System.Windows.Controls.ScrollViewer.GetCanContentScroll(history),
                "period list enables recycling virtualization");
            Check(!Expanded(date, "Monday") && !Expanded(date, "Vr") && !Expanded(prior, "Monday") && !Expanded(prior, "Vr"),
                "history sources initially collapsed");
            Expand(date, "Monday", true);
            Expand(prior, "Vr", true);
            var updatedFirst = first with { MondaySeconds = 28860, DeltaSeconds = -240,
                Tasks = [first.Tasks[0] with { Seconds = 28860 }] };
            var updatedSecond = second with { ReferenceSeconds = 29160, DeltaSeconds = -360,
                Punches = [new PointPunch("08:00", true), new PointPunch("16:06", false)] };
            var historyState = new HistoryView(period, "clt", state.Cutoff, [updatedFirst, updatedSecond]);
            Apply(historyState);
            Check(Expanded(date, "Monday") && !Expanded(date, "Vr") && !Expanded(prior, "Monday") && Expanded(prior, "Vr"),
                "refresh with changed tasks and punches preserves source state independently by date");
            Expand(date, "Monday", false);
            Expand(date, "Vr", true);
            Expand(prior, "Monday", true);
            Expand(prior, "Vr", false);
            Apply(historyState with { Days = state.Days });
            Check(!Expanded(date, "Monday") && Expanded(date, "Vr") && Expanded(prior, "Monday") && !Expanded(prior, "Vr"),
                "collapsed and expanded source state both survive subsequent refresh");
            Select(new(prior, prior));
            window.ApplyToday(state with { Day = updatedSecond, Days = [updatedFirst, updatedSecond] });
            Apply(historyState with { Period = new(prior, prior), Days = [updatedSecond] });
            Check(fromPicker.SelectedDate == prior.ToDateTime(TimeOnly.MinValue) && toPicker.SelectedDate == prior.ToDateTime(TimeOnly.MinValue) &&
                SelectedPeriod() == new HistoryPeriod(prior, prior) && history.Items.Count == 2 &&
                Expanded(prior, "Monday") && !Expanded(prior, "Vr"), "date filter and source state survive refresh");
            foreach (var tabName in new[] { "TodayTab", "NoticesTab", "HistoryTab" })
                ((System.Windows.Controls.Button)window.FindName(tabName)).RaiseEvent(new System.Windows.RoutedEventArgs(System.Windows.Controls.Button.ClickEvent));
            Check(SelectedPeriod() == new HistoryPeriod(prior, prior), "custom period survives tab changes");
            Select(period);
            Apply(historyState with { Days = state.Days });
            Check(history.Items.Count == 3 && !Expanded(date, "Monday") && Expanded(date, "Vr") &&
                Expanded(prior, "Monday") && !Expanded(prior, "Vr"), "source state survives leaving and returning to a date");

            void Rejected(string from, string to, string description)
            {
                Consult(from, to);
                Check(SelectedPeriod() == period && validation.Visibility == System.Windows.Visibility.Visible && validation.Text.Length > 0,
                    description + " displays validation and retains selected period");
            }
            Rejected(DateText(date), DateText(prior), "inverted custom dates");
            Rejected(DateText(date.AddDays(-31)), DateText(date), "custom range exceeding 31 days");
            Rejected("32/13/2026", DateText(date), "malformed custom date");
            Rejected(DateText(date), DateText(CurrentTodayService.SaoPauloToday().AddDays(1)), "future custom end");
            Select(period);
            Check(validation.Visibility == System.Windows.Visibility.Collapsed, "valid period clears validation");

            // An arranged viewport is necessary to verify real virtualization and focus-loss validation.
            // Keep the fixture window off screen and out of the taskbar.
            window.ShowInTaskbar = false;
            window.ShowActivated = false;
            window.WindowStartupLocation = System.Windows.WindowStartupLocation.Manual;
            window.Left = -10000;
            window.Top = -10000;
            window.Show();
            window.UpdateLayout();
            fromPicker.ApplyTemplate();
            var dateTextBox = (System.Windows.Controls.TextBox)fromPicker.Template.FindName("PART_TextBox", fromPicker)!;
            dateTextBox.Text = "32/13/2026";
            toPicker.Focus();
            dateTextBox.RaiseEvent(new System.Windows.RoutedEventArgs(System.Windows.UIElement.LostFocusEvent));
            chooseMethod.Invoke(window, [window, new System.Windows.RoutedEventArgs()]);
            Check(SelectedPeriod() == period && validation.Visibility == System.Windows.Visibility.Visible,
                "malformed date typed in the calendar textbox cannot silently apply a stale date after focus loss");

            var month = HistoryPeriods.ForPreset(HistoryPreset.LastMonth, CurrentTodayService.SaoPauloToday());
            var monthDays = Enumerable.Range(0, month.To.DayNumber - month.From.DayNumber + 1)
                .Select(offset => first with { Date = month.From.AddDays(offset) })
                .Where(HistoryPeriods.IsBusinessDay).OrderByDescending(day => day.Date).ToArray();
            typeof(MainWindow).GetField("historyPeriod", privateInstance)!.SetValue(window, month);
            Apply(new(month, "clt", state.Cutoff, monthDays));
            ((System.Windows.Controls.ListBox)history).ScrollIntoView(history.Items[0]);
            window.UpdateLayout();
            IEnumerable<System.Windows.DependencyObject> Descendants(System.Windows.DependencyObject node)
            {
                for (var index = 0; index < System.Windows.Media.VisualTreeHelper.GetChildrenCount(node); index++)
                {
                    var child = System.Windows.Media.VisualTreeHelper.GetChild(node, index);
                    yield return child;
                    foreach (var nested in Descendants(child)) yield return nested;
                }
            }
            var viewport = Descendants(history).OfType<System.Windows.Controls.ScrollViewer>().First();
            Check(viewport.CanContentScroll && viewport.ViewportHeight > 0 && double.IsFinite(viewport.ViewportHeight) &&
                viewport.ExtentHeight > viewport.ViewportHeight,
                "effective list ScrollViewer delegates to a finite scrolling viewport");
            var realized = Enumerable.Range(1, history.Items.Count - 1)
                .Count(index => history.ItemContainerGenerator.ContainerFromIndex(index) is not null);
            Check(monthDays.Length > 10 && history.Items.Count == monthDays.Length + 1 && realized < monthDays.Length,
                "month keeps its complete data while realizing fewer cards than the full period");
            UniformityTests.Run(window);
        }
        catch (Exception error) { failure = error; }
        finally { window?.Close(); application?.Shutdown(); }
    }) { IsBackground = true };
    thread.SetApartmentState(ApartmentState.STA);
    thread.Start();
    Check(thread.Join(TimeSpan.FromSeconds(15)), "history STA refresh test completes");
    if (failure is not null) throw new Exception("History refresh state test failed.", failure);
}
sealed class FakeHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
        Task.FromResult(respond(request));
}

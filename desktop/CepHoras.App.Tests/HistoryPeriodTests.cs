using CepHoras.App;
using System.Text.Json;

internal static class HistoryPeriodTests
{
    internal static void Run()
    {
        var friday = new DateOnly(2026, 12, 11);
        var monday = new DateOnly(2026, 12, 7);
        foreach (var offset in Enumerable.Range(0, 7))
        {
            var day = monday.AddDays(offset);
            Check(HistoryPeriods.ForPreset(HistoryPreset.ThisWeek, day) == new HistoryPeriod(monday, day),
                "this week starts Monday and ends on the selected today, including Sunday");
            Check(HistoryPeriods.ForPreset(HistoryPreset.LastWeek, day) == new HistoryPeriod(monday.AddDays(-7), monday.AddDays(-1)),
                "previous week includes Monday through Sunday");
        }
        Check(HistoryPeriods.ForPreset(HistoryPreset.ThisMonth, friday) == new HistoryPeriod(new(2026, 12, 1), friday),
            "current month ends today, never in the future");
        Check(HistoryPeriods.ForPreset(HistoryPreset.LastMonth, friday) == new HistoryPeriod(new(2026, 11, 1), new(2026, 11, 30)),
            "previous month includes its last day");
        Check(HistoryPeriods.ForPreset(HistoryPreset.LastMonth, new(2024, 3, 1)) == new HistoryPeriod(new(2024, 2, 1), new(2024, 2, 29)),
            "previous month respects leap years");
        Check(HistoryPeriods.ForPreset(HistoryPreset.LastMonth, new(2027, 1, 1)) == new HistoryPeriod(new(2026, 12, 1), new(2026, 12, 31)),
            "previous month crosses the year");
        Check(HistoryPeriods.ForPreset(HistoryPreset.ThisWeek, new(2027, 1, 1)) == new HistoryPeriod(new(2026, 12, 28), new(2027, 1, 1)),
            "week start crosses the year");
        Check(HistoryPeriods.Validate(new(friday, friday), friday) is null, "single day remains a valid period");
        Check(HistoryPeriods.Validate(new(friday.AddDays(-30), friday), friday) is null, "31 inclusive days are accepted");
        Check(HistoryPeriods.Validate(new(friday.AddDays(-31), friday), friday)?.Contains("31 dias") == true,
            "32 inclusive days show the API limit");
        Check(HistoryPeriods.Validate(new(friday, friday.AddDays(-1)), friday) is not null, "inverted interval is rejected");
        Check(HistoryPeriods.Validate(new(friday, friday.AddDays(1)), friday) is not null, "future end is rejected");
        Check(HistoryPeriods.Validate(new(friday.AddDays(1), friday.AddDays(1)), friday) is not null, "future single day is rejected");
        Check(HistoryPeriods.Label(new(new(2026, 12, 1), friday)) == "1 a 11 de dezembro de 2026", "same month label in pt-BR");
        Check(HistoryPeriods.Label(new(friday, friday)) == "11 de dezembro de 2026", "single date label");
        Check(HistoryPeriods.Label(new(new(2026, 11, 30), friday)) == "30 de novembro a 11 de dezembro de 2026", "cross-month label");
        Check(HistoryPeriods.Label(new(new(2026, 12, 31), new(2027, 1, 1))) == "31 de dezembro de 2026 a 1 de janeiro de 2027",
            "cross-year label");

        var period = new HistoryPeriod(new(2026, 11, 2), new(2026, 11, 13));
        var normal = new DayView(period.From, 28800, 29100, -300, "contado", false, 1800, [], []);
        var days = Enumerable.Range(0, 12).Select(offset => normal with { Date = period.From.AddDays(offset) })
            // The API omits a holiday entirely; don't reconstruct it as an unknown weekday.
            .Where(day => day.Date != new DateOnly(2026, 11, 4))
            .Select(day => day.Date == new DateOnly(2026, 11, 9) ? day with { Status = "folga", Counted = false,
                MondaySeconds = 0, ReferenceSeconds = 0, DeltaSeconds = null } : day).ToArray();
        var view = new HistoryView(period, "clt", null, days);
        var summary = HistoryPeriods.Summarize(view);
        Check(summary.BusinessDays == 8 && summary.OutsideToleranceDays == 0 && summary.MissingDays == 0,
            "period longer than a week excludes weekends, omitted holiday and rest day");
        Check(summary.MondaySeconds == 8 * 28800 && summary.ReferenceSeconds == 8 * 29100 && summary.DeltaSeconds == -2400,
            "summary sums the returned applicable day values");
        Check(summary.DifferenceColor == "green", "status follows daily API classification, not summed difference threshold");
        var outside = normal with { Status = "fora_do_limite", MondaySeconds = 24000, ReferenceSeconds = 28800, DeltaSeconds = -4800 };
        var opposite = normal with { Date = normal.Date.AddDays(1), Status = "fora_do_limite", MondaySeconds = 33600,
            ReferenceSeconds = 28800, DeltaSeconds = 4800 };
        var balanced = HistoryPeriods.Summarize(view with { Days = [outside, opposite] });
        Check(balanced.DeltaSeconds == 0 && balanced.OutsideToleranceDays == 2 && balanced.DifferenceColor == "red",
            "opposite differences don't hide the two days outside tolerance");
        var missing = normal with { Date = new(2026, 11, 3), MondaySeconds = null, DeltaSeconds = null,
            Status = "incomplete", Counted = false };
        var incomplete = HistoryPeriods.Summarize(view with { Days = [normal, missing] });
        Check(incomplete.BusinessDays == 2 && incomplete.MissingDays == 1 && incomplete.MondaySeconds is null &&
            incomplete.ReferenceSeconds == 58200 && incomplete.DeltaSeconds is null && incomplete.DifferenceColor == "neutral",
            "uncounted incomplete day keeps unknown source and delta null while independent reference total stays known");
        var noPoint = normal with { ReferenceSeconds = null, DeltaSeconds = null, Status = "sem_ponto", Counted = false };
        var missingPoint = HistoryPeriods.Summarize(view with { Days = [noPoint] });
        Check(missingPoint.MondaySeconds == 28800 && missingPoint.ReferenceSeconds is null && missingPoint.MissingDays == 1,
            "missing point is retained as unknown, never a rest day or zero");
        var noDays = HistoryPeriods.Summarize(view with { Days = [] });
        Check(noDays.BusinessDays == 0 && noDays.MondaySeconds is null && noDays.ReferenceSeconds is null && noDays.DeltaSeconds is null,
            "empty period has no fabricated zero totals");
        var pj = HistoryPeriods.Summarize(view with { EmploymentType = "pj", Days = [normal with {
            Status = "dia_morto", MondaySeconds = 0, ReferenceSeconds = 28800, DeltaSeconds = -28800, AboveTolerance = true }] });
        Check(pj.ReferenceSeconds == 28800 && pj.MondaySeconds == 0 && pj.OutsideToleranceDays == 1,
            "PJ uses returned meta and API above_tolerance issue");
        using (var response = JsonDocument.Parse("""
            {"type":"pj","days":[{"day":"2026-11-02","status":"dia_morto","counted":true,
            "mondaySeconds":0,"metaSeconds":28800,"deltaSeconds":-28800,"issues":["above_tolerance"]}]}
            """))
        {
            var mapped = TimeDaysMapper.Map(response.RootElement, default, period.From);
            Check(mapped.Day.AboveTolerance && mapped.Day.ReferenceSeconds == 28800 && mapped.Day.Punches.Count == 0,
                "mapper preserves API above_tolerance and PJ meta without VR punches");
        }
        Check(HistoryPeriods.Summarize(view with { Days = [normal with { Partial = true }] }).Partial,
            "summary preserves partial day signal");
        Check(HistoryPeriods.Summarize(view with { Days = [normal with { Date = period.From.AddDays(-1) }, normal] }).BusinessDays == 1,
            "summary defensively excludes data outside requested dates");
    }

    private static void Check(bool condition, string description)
    {
        if (!condition) throw new Exception("History period: " + description);
    }
}

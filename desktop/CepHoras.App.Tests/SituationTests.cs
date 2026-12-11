using System.Text.Json;
using CepHoras.App;

internal static class SituationTests
{
    internal static void Run()
    {
        var date = new DateOnly(2026, 12, 11);
        var complete = new DayView(date, 28800, 28800, 0, "contado", false, 1800, [], []);
        Check(TodayPresentation.ComparisonDelta(complete) == 0 &&
            TodayPresentation.DifferencePhrase(complete, "clt") == "Monday e ponto estão iguais." &&
            TodayPresentation.StatusColor(complete) == "green", "complete equal totals remain comparable");

        var noVr = complete with { ReferenceSeconds = null };
        Check(TodayPresentation.DifferencePhrase(noVr, "clt") == "Ainda sem batidas no VR Mais hoje.",
            "no VR gets an explicit situation instead of equal hours");
        CheckUnknown(noVr, "no VR masks stale zero delta and successful status");
        Check(TodayPresentation.VrHeader(noVr) == "VR Mais · sem batidas", "missing VR has no double dash");
        var noVrTotal = noVr with { Punches = [new PointPunch("08:00", false)] };
        Check(TodayPresentation.DifferencePhrase(noVrTotal, "clt").Contains("horas do VR Mais") &&
            TodayPresentation.VrHeader(noVrTotal) == "VR Mais · 1 batida · total indisponível",
            "punches without a total remain distinct from no punches");

        var noMonday = complete with { MondaySeconds = null };
        CheckUnknown(noMonday, "no Monday masks stale zero delta");
        Check(TodayPresentation.DifferencePhrase(noMonday, "clt").Contains("horas do Monday"),
            "missing Monday is named");
        var neither = noVr with { MondaySeconds = null };
        CheckUnknown(neither, "both sources missing stay unknown");
        Check(TodayPresentation.DifferencePhrase(neither, "clt") == "Ainda sem dados do Monday e do VR Mais hoje.",
            "both missing sources are named");
        Check(TodayPresentation.DifferencePhrase(noVr, "clt", false) == "Ainda sem batidas no VR Mais neste dia.",
            "historical situation does not say today");

        foreach (var status in new[] { "folga", "feriado" })
        {
            var rest = complete with { Status = status };
            Check(TodayPresentation.ComparisonDelta(rest) is null && TodayPresentation.StatusColor(rest) == "neutral" &&
                !TodayPresentation.DifferencePhrase(rest, "clt").Contains("iguais"),
                status + " cannot claim compared/equal hours even with stale totals");
            var summary = HistoryPeriods.Summarize(new(new(date, date), "clt", null, [rest]));
            Check(summary.BusinessDays == 0 && summary.DeltaSeconds is null,
                status + " is excluded from period comparison");
        }

        // PJ compares to the API's meta; it must never depend on a VR punch list.
        Check(TodayPresentation.DifferencePhrase(complete, "pj") == "Monday e meta estão iguais." &&
            TodayPresentation.ComparisonDelta(complete) == 0, "PJ can compare without VR punches");
        Check(TodayPresentation.DifferencePhrase(noVr, "pj") == "A meta diária ainda não está disponível." &&
            !TodayPresentation.DifferencePhrase(neither, "pj").Contains("VR"), "PJ missing data names meta, never VR");
        var knownZero = complete with { MondaySeconds = 0, ReferenceSeconds = 0 };
        Check(TodayPresentation.ComparisonDelta(knownZero) == 0 && TodayPresentation.StatusColor(knownZero) == "green",
            "known zero remains distinct from missing data");

        foreach (var missing in new[] { noVr, noMonday, neither })
        {
            var summary = HistoryPeriods.Summarize(new(new(date, date), "clt", null,
                [missing with { Status = "fora_do_limite", AboveTolerance = true }]));
            Check(summary.DeltaSeconds is null && summary.MissingDays == 1 &&
                summary.DifferenceColor == "neutral" && summary.OutsideToleranceDays == 0,
                "history does not count/color a stale comparison with missing source");
        }

        // Reproduce the screenshot: the live analysis says delta=0, while no VR
        // total or punches were returned in the selected persisted day.
        using var persisted = JsonDocument.Parse("""
            {"type":"clt","days":[{"day":"2026-12-11","status":"contado",
              "mondaySeconds":0,"vrSeconds":null,"deltaSeconds":0,"vr":{"details":[]}}]}
            """);
        using var live = JsonDocument.Parse("""
            {"analysis":{"days":[{"day":"2026-12-11","mondaySeconds":0,"vrSeconds":0,"deltaSeconds":0}]}}
            """);
        var mapped = TimeDaysMapper.Map(persisted.RootElement, default, date, live.RootElement);
        Check(mapped.ReferenceSeconds is null && mapped.DeltaSeconds is null &&
            TodayPresentation.DifferencePhrase(mapped.Day, mapped.EmploymentType) == "Ainda sem batidas no VR Mais hoje.",
            "live stale zero cannot manufacture a VR comparison");

        // An API-omitted date (including an omitted holiday) has no invented total,
        // status or equality; identifying a holiday requires API evidence.
        var omitted = TimeDaysMapper.Map(persisted.RootElement, default, date.AddDays(-1));
        Check(omitted.DeltaSeconds is null && omitted.ReferenceSeconds is null && omitted.MondaySeconds is null,
            "omitted dates stay unknown");
    }

    private static void CheckUnknown(DayView day, string description) => Check(
        TodayPresentation.ComparisonDelta(day) is null && TodayPresentation.Duration(TodayPresentation.ComparisonDelta(day)) == "—" &&
        TodayPresentation.StatusLabel(day) == "A conferir" && TodayPresentation.StatusColor(day) == "neutral", description);

    private static void Check(bool condition, string description)
    {
        if (!condition) throw new Exception("Situation: " + description);
    }
}

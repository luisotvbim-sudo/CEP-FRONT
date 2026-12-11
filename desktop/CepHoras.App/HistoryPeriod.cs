using System.Globalization;

namespace CepHoras.App;

internal sealed record HistoryPeriod(DateOnly From, DateOnly To);
internal enum HistoryPreset { ThisWeek, LastWeek, ThisMonth, LastMonth, Custom }
internal sealed record HistoryView(HistoryPeriod Period, string EmploymentType, DateTimeOffset? Cutoff,
    IReadOnlyList<DayView> Days, bool IsContractPreview = false);
internal sealed record HistorySummary(long? MondaySeconds, long? ReferenceSeconds, long? DeltaSeconds,
    int BusinessDays, int OutsideToleranceDays, int MissingDays, bool Partial)
{
    internal string DifferenceColor => DeltaSeconds is null ? "neutral" : OutsideToleranceDays > 0 ? "red" : "green";
}

internal static class HistoryPeriods
{
    // PersonalTimeDaysController accepts at most 31 calendar days, including both ends.
    internal const int MaximumDays = 31;
    private static readonly CultureInfo PtBr = new("pt-BR");

    internal static HistoryPeriod ForPreset(HistoryPreset preset, DateOnly today)
    {
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var month = new DateOnly(today.Year, today.Month, 1);
        return preset switch
        {
            HistoryPreset.ThisWeek => new(monday, today),
            HistoryPreset.LastWeek => new(monday.AddDays(-7), monday.AddDays(-1)),
            HistoryPreset.ThisMonth => new(month, today),
            HistoryPreset.LastMonth => new(month.AddMonths(-1), month.AddDays(-1)),
            _ => throw new ArgumentOutOfRangeException(nameof(preset))
        };
    }

    internal static string? Validate(HistoryPeriod period, DateOnly today)
    {
        if (period.From > period.To) return "A data inicial deve ser anterior ou igual à data final.";
        if (period.To > today) return "Escolha datas até hoje; o período não pode incluir datas futuras.";
        if (period.To.DayNumber - period.From.DayNumber + 1 > MaximumDays)
            return $"Escolha um período de até {MaximumDays} dias corridos, incluindo a data inicial e a final (limite da API).";
        return null;
    }

    internal static string Label(HistoryPeriod period)
    {
        if (period.From == period.To) return period.From.ToString("d 'de' MMMM 'de' yyyy", PtBr);
        if (period.From.Year == period.To.Year && period.From.Month == period.To.Month)
            return $"{period.From.Day} a {period.To.ToString("d 'de' MMMM 'de' yyyy", PtBr)}";
        if (period.From.Year == period.To.Year)
            return $"{period.From.ToString("d 'de' MMMM", PtBr)} a {period.To.ToString("d 'de' MMMM 'de' yyyy", PtBr)}";
        return $"{period.From.ToString("d 'de' MMMM 'de' yyyy", PtBr)} a {period.To.ToString("d 'de' MMMM 'de' yyyy", PtBr)}";
    }

    internal static bool IsBusinessDay(DayView day) => day.Date.DayOfWeek is not
        (DayOfWeek.Saturday or DayOfWeek.Sunday) && !TodayPresentation.IsRestDay(day);

    internal static HistorySummary Summarize(HistoryView view)
    {
        // The API already omits holidays. Do not invent rows for omitted dates or
        // treat Counted=false as a rest day: incomplete weekdays also use false.
        var days = view.Days.Where(day => day.Date >= view.Period.From && day.Date <= view.Period.To)
            .Where(IsBusinessDay).ToArray();
        long? Total(Func<DayView, long?> value) => days.Length == 0 || days.Any(day => value(day) is null)
            ? null : days.Sum(day => value(day)!.Value);
        return new(Total(day => day.MondaySeconds), Total(day => day.ReferenceSeconds), Total(TodayPresentation.ComparisonDelta),
            days.Length, days.Count(day => TodayPresentation.ComparisonDelta(day) is not null &&
                (day.Status == "fora_do_limite" || day.AboveTolerance)),
            days.Count(day => TodayPresentation.ComparisonDelta(day) is null),
            days.Any(day => day.Partial));
    }
}

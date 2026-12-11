using CepHoras.App;
using System.Reflection;
using System.Windows;
using System.Windows.Data;
using System.Windows.Documents;
using System.Windows.Media;
using System.Windows.Threading;
using Brush = System.Windows.Media.Brush;
using Color = System.Windows.Media.Color;
using Point = System.Windows.Point;
using Wpf = System.Windows.Controls;

internal static class UniformityTests
{
    private const BindingFlags InstanceFields = BindingFlags.Instance | BindingFlags.NonPublic;

    internal static void Run(MainWindow window)
    {
        var originalWidth = window.Width;
        var originalHeight = window.Height;
        var date = CurrentTodayService.SaoPauloToday();
        while (date.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) date = date.AddDays(-1);
        var day = new DayView(date, 28800, 29100, -300, "contado", false, 1800,
            [new WorkTask("Tarefa de teste T30", "08:00–10:30", 9000, false,
                "https://exemplo.monday.com/boards/100/pulses/101")],
            [new PointPunch("08:00", false), new PointPunch("16:05", false)]);
        var state = new TodayView(day, "clt", DateTimeOffset.UtcNow,
            new WeekView(28800, 29100, -300, false), [day], [], true);
        var noVrDay = day with { ReferenceSeconds = null, DeltaSeconds = 0, Status = "contado", Punches = [] };
        var noVrState = state with { Day = noVrDay, Days = [noVrDay] };
        var activity = (DashboardActivity)typeof(MainWindow).GetField("activity", InstanceFields)!.GetValue(window)!;
        var tabs = new[] { "TodayTab", "HistoryTab", "JustifyTab", "NoticesTab" }
            .Select(name => (Wpf.Button)window.FindName(name)).ToArray();
        var primary = Color.FromRgb(0x30, 0x31, 0x2e);
        var secondary = Color.FromRgb(0x74, 0x75, 0x6f);
        var accent = Color.FromRgb(0xc5, 0x4c, 0x10);
        Wpf.TextBlock Text(string name) => (Wpf.TextBlock)window.FindName(name);

        try
        {
            foreach (var width in new[] { 440.0, 800.0 })
            {
                window.Width = width;
                window.Height = 1280;
                window.PreviewDashboard("Teste T30", state, [], false);
                Layout(window);
                Check(ColorOf(Text("DifferencePhrase").Foreground) == primary,
                    "the situation phrase uses primary neutral text");
                var monday = Text("MondayValue");
                var reference = Text("ReferenceValue");
                Check(ColorOf(monday.Foreground) == primary && ColorOf(reference.Foreground) == primary &&
                    monday.FontWeight == reference.FontWeight && monday.FontSize == reference.FontSize,
                    "Monday and VR totals have identical neutral color, size and weight");
                var metrics = (FrameworkElement)window.FindName("TodayMetrics");
                var mondayLabel = Descendants(metrics).OfType<Wpf.TextBlock>().Single(text => text.Text == "Monday");
                var referenceLabel = Text("ReferenceLabel");
                Check(ColorOf(mondayLabel.Foreground) == secondary && ColorOf(referenceLabel.Foreground) == secondary &&
                    mondayLabel.FontWeight == referenceLabel.FontWeight,
                    "source labels share the same neutral style");
                foreach (var run in Text("WeekSummary").Inlines.OfType<Run>())
                    Check(IsNeutral(run.Foreground), "weekly source text remains neutral");
                CheckMondayLinks(window, primary);

                // Exercise real tab templates and the actual busy callback. Loading
                // must never introduce another orange line below navigation.
                foreach (var busy in new[] { false, true })
                {
                    var completion = new TaskCompletionSource();
                    var running = busy ? activity.LoadAsync(_ => completion.Task) : Task.CompletedTask;
                    try
                    {
                        foreach (var tab in tabs)
                        {
                            tab.RaiseEvent(new RoutedEventArgs(Wpf.Button.ClickEvent));
                            Layout(window);
                            var markers = tabs.SelectMany(item => Descendants(item).OfType<Wpf.Border>())
                                .Where(border => border.Name == "Marker" && border.IsVisible).ToArray();
                            Check(markers.Length == 1 &&
                                ReferenceEquals(tab.Template.FindName("Marker", tab), markers[0]) &&
                                ColorOf(markers[0].Background) == accent && markers[0].ActualWidth > 0,
                                $"one orange marker belongs to the selected tab at {width:0}px, busy={busy}");
                            var markerPosition = markers[0].TransformToAncestor(tab).Transform(new Point());
                            Check(markerPosition.X >= -0.5 &&
                                markerPosition.X + markers[0].ActualWidth <= tab.ActualWidth + 0.5,
                                "the active marker stays inside its own tab");
                            var loadingBar = (Wpf.ProgressBar)window.FindName("LoadingBar");
                            Check(IsNeutral(loadingBar.Foreground), "the loading strip cannot resemble a second orange tab marker");
                        }
                    }
                    finally
                    {
                        completion.TrySetResult();
                        Layout(window);
                        Check(running.IsCompletedSuccessfully, "the visual busy exercise finishes");
                    }
                }
                Check(Text("RefreshLabel").Text == "Atualizar" &&
                    ((Wpf.Button)window.FindName("RefreshButton")).IsEnabled,
                    "the actual refresh button returns to its idle label and enabled state");

                var accountButton = (Wpf.Button)window.FindName("UserMenuButton");
                accountButton.RaiseEvent(new RoutedEventArgs(Wpf.Button.ClickEvent));
                var menu = accountButton.ContextMenu;
                try
                {
                    Layout(window);
                    var items = menu!.Items.OfType<Wpf.MenuItem>().ToArray();
                    Check(items.Length >= 4 && items.All(item => ColorOf(item.Foreground) == primary),
                        "the real account menu keeps every item in primary neutral text");
                }
                finally { if (menu is not null) menu.IsOpen = false; }
                typeof(MainWindow).GetMethod("SetJustifyMessage", InstanceFields)!.Invoke(window, ["Mensagem de teste T30"]);
                Check(ColorOf(Text("JustifyMessage").Foreground) == primary,
                    "justification feedback remains neutral");
                window.PreviewLogin();
                typeof(MainWindow).GetMethod("SetLoginError", InstanceFields)!.Invoke(window, ["Erro de teste T30"]);
                Check(ColorOf(Text("LoginError").Foreground) == primary, "login errors use neutral text");

                window.PreviewDashboard("Teste T30", noVrState, [], false);
                Layout(window);
                Check(Text("DifferenceValue").Text == "—" &&
                    Text("DifferencePhrase").Text.StartsWith("Ainda sem batidas no VR Mais", StringComparison.Ordinal) &&
                    !Text("DifferenceDetail").Text.Contains("Diferença 0h00", StringComparison.Ordinal),
                    "a stale zero delta cannot display equality or a numeric difference without VR");
                Check(ColorOf(Text("StatusText").Foreground) == secondary &&
                    ColorOf(((Wpf.Border)window.FindName("StatusChip")).Background) ==
                        ColorOf((Brush)window.FindResource("Brush.FillHover")),
                    "missing VR renders a neutral status badge");

                var period = new HistoryPeriod(date, date);
                typeof(MainWindow).GetField("historyPeriod", InstanceFields)!.SetValue(window, period);
                typeof(MainWindow).GetMethod("ApplyHistory", InstanceFields)!.Invoke(window,
                    [new HistoryView(period, "clt", state.Cutoff, [noVrDay], true)]);
                window.PreviewHistory();
                Layout(window);
                var history = (Wpf.ListBox)window.FindName("HistoryList");
                var card = history.ItemContainerGenerator.ContainerFromIndex(1);
                Check(card is not null, "the first day card is realized after the period header");
                var expanders = Descendants(card!).OfType<Wpf.Expander>().ToArray();
                Check(expanders.Length == 2 && expanders.All(expander => expander.IsExpanded) &&
                    expanders.Any(expander => Equals(expander.Header, "VR Mais · sem batidas")) &&
                    expanders.All(expander => ColorOf(expander.Foreground) == primary),
                    "open source headers stay neutral and missing VR has no double dash");
                var textBlocks = Descendants(card!).OfType<Wpf.TextBlock>().ToArray();
                var totals = textBlocks.Where(text => BindingOperations.GetBindingExpression(text, Wpf.TextBlock.TextProperty)
                    ?.ParentBinding.Path?.Path is "MondayTotal" or "ReferenceTotal").ToArray();
                Check(totals.Length == 2 && totals.All(text => ColorOf(text.Foreground) == primary) &&
                    totals[0].FontWeight == totals[1].FontWeight && totals[0].FontSize == totals[1].FontSize,
                    "history totals preserve equal source weight and neutral color");
                var difference = textBlocks.Single(text => text.Inlines.OfType<Run>().Any(run => run.Text == "Diferença "));
                Check(ColorOf(difference.Foreground) == primary &&
                    difference.Inlines.OfType<Run>().First().Text == "Diferença " &&
                    ColorOf(difference.Inlines.OfType<Run>().First().Foreground) == primary &&
                    difference.Inlines.OfType<Run>().Last().Text == "—",
                    "the history difference label stays neutral while the unavailable value is a dash");
                CheckMondayLinks(card!, primary);
            }
        }
        finally
        {
            activity.Reset();
            window.Width = originalWidth;
            window.Height = originalHeight;
            Layout(window);
        }
    }

    private static void CheckMondayLinks(DependencyObject node, Color primary)
    {
        var links = Descendants(node).OfType<Wpf.Button>().Where(button =>
            Equals(button.Content, "Abrir no Monday") && button.IsVisible).ToArray();
        Check(links.Length > 0, "the fixture renders a Monday link");
        foreach (var link in links)
        {
            Check(ColorOf(link.Foreground) == primary && Descendants(link).OfType<Wpf.TextBlock>()
                .Any(text => text.Text == "Abrir no Monday" &&
                    text.TextDecorations?.Any(decoration => decoration.Location == TextDecorationLocation.Underline) == true),
                "Monday links use neutral text with a visible underline");
        }
    }

    private static void Layout(MainWindow window)
    {
        window.UpdateLayout();
        window.Dispatcher.Invoke(DispatcherPriority.ApplicationIdle, new Action(() => { }));
        window.UpdateLayout();
    }

    private static Color? ColorOf(Brush? brush) => (brush as SolidColorBrush)?.Color;
    private static bool IsNeutral(Brush? brush) => ColorOf(brush) is { } color &&
        (color == Color.FromRgb(0x30, 0x31, 0x2e) || color == Color.FromRgb(0x74, 0x75, 0x6f));

    private static IEnumerable<DependencyObject> Descendants(DependencyObject node)
    {
        for (var index = 0; index < VisualTreeHelper.GetChildrenCount(node); index++)
        {
            var child = VisualTreeHelper.GetChild(node, index);
            yield return child;
            foreach (var descendant in Descendants(child)) yield return descendant;
        }
    }

    private static void Check(bool condition, string description)
    {
        if (!condition) throw new Exception("T30 visual uniformity: " + description);
    }
}

using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Toolkit.Uwp.Notifications;
using Color = System.Windows.Media.Color;
using ColorConverter = System.Windows.Media.ColorConverter;
using MessageBox = System.Windows.MessageBox;

namespace CepHoras.App;

public partial class MainWindow : Window
{
    private readonly ApiSession? session;
    private readonly ITodayService? today;
    private readonly NotificationDelivery? delivery;
    private readonly AppUpdater updater = new();
    private readonly string directory = "";
    private readonly System.Windows.Forms.NotifyIcon? tray;
    private readonly DispatcherTimer poll = new() { Interval = TimeSpan.FromSeconds(60) };
    private readonly DispatcherTimer updateTimer = new() { Interval = TimeSpan.FromHours(6) };
    private bool exiting;
    private bool loading;
    private DateTimeOffset? lastCutoff;
    private Guid? selectedNoticeId;
    private DateOnly? selectedDay;
    private TodayView? current;
    private readonly bool preview;

    internal MainWindow(ApiSession session, string directory) : this()
    {
        preview = false;
        this.session = session;
        this.directory = directory;
        SetPalette(UsesDarkMode());
        Microsoft.Win32.SystemEvents.UserPreferenceChanged += OnPreferenceChanged;
        today = new CurrentTodayService(session);
        delivery = new NotificationDelivery(session, directory);
        tray = new System.Windows.Forms.NotifyIcon
        {
            Icon = System.Drawing.Icon.ExtractAssociatedIcon(Environment.ProcessPath!)!,
            Text = "CEP Horas", Visible = true, ContextMenuStrip = new System.Windows.Forms.ContextMenuStrip()
        };
        tray.ContextMenuStrip.Items.Add("Abrir", null, (_, _) => Open());
        tray.ContextMenuStrip.Items.Add("Atualizar", null, async (_, _) => await RefreshAsync());
        var startup = new System.Windows.Forms.ToolStripMenuItem("Iniciar com o Windows")
        { Checked = StartupRegistration.IsEnabled(directory), CheckOnClick = true };
        startup.CheckedChanged += (_, _) => StartupRegistration.SetEnabled(directory, startup.Checked);
        tray.ContextMenuStrip.Items.Add(startup);
        tray.ContextMenuStrip.Items.Add("Sair da conta", null, async (_, _) => await LogoutAsync());
        tray.ContextMenuStrip.Items.Add("Fechar o app", null, (_, _) => Exit());
        tray.DoubleClick += (_, _) => Open();
        ToastNotificationManagerCompat.OnActivated += args => Dispatcher.BeginInvoke(() =>
        {
            var values = ToastArguments.Parse(args.Argument);
            if (values.TryGetValue("noticeId", out var value) && Guid.TryParse(value, out var id)) selectedNoticeId = id;
            if (values.TryGetValue("day", out var day) && DateOnly.TryParse(day, out var parsed)) selectedDay = parsed;
            Open();
            if (selectedDay is null) ShowNotices(); else ShowToday();
            _ = LoadAsync();
        });
        poll.Tick += async (_, _) => await PollAsync();
        updateTimer.Tick += async (_, _) => await updater.CheckAsync();
        poll.Start(); updateTimer.Start();
        _ = InitializeAsync();
        try { StartupRegistration.Apply(directory); }
        catch (Exception error) when (error is UnauthorizedAccessException or System.Security.SecurityException) { }
        ShowLegacyNoticeOnce();
        _ = updater.CheckAsync();
    }

    internal MainWindow() // Preview renders the same view without session, tray or network.
    {
        InitializeComponent();
        preview = true;
        TodayDate.Text = DateTime.Now.ToString("dddd, d 'de' MMMM", new System.Globalization.CultureInfo("pt-BR"));
        UpdatedAt.Text = RelativeTime.Since(null, DateTimeOffset.Now);
        JustifyDate.SelectedDate = CurrentTodayService.SaoPauloToday().ToDateTime(TimeOnly.MinValue);
        EmailBox.Focus();
    }

    private void WindowLoaded(object sender, RoutedEventArgs e)
    {
        // Windows 11 system backdrop and rounded frame; unsupported Windows keeps the themed surface.
        var hwnd = new WindowInteropHelper(this).Handle;
        var mica = 2; var round = 2;
        DwmSetWindowAttribute(hwnd, 38, ref mica, sizeof(int));
        DwmSetWindowAttribute(hwnd, 33, ref round, sizeof(int));
    }
    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    internal void SetPalette(bool dark)
    {
        var colors = dark
            ? new[] { "#F0202126", "#FF2B2C31", "#FFF5F5F6", "#FFB8BAC1", "#FF42444A", "#FF35363C" }
            : new[] { "#F0F7F7F8", "#FFFFFFFF", "#FF202124", "#FF6A6D72", "#FFE6E6E8", "#FFF0F0F2" };
        var keys = new[] { "CanvasBrush", "CardBrush", "InkBrush", "MutedBrush", "LineBrush", "SoftBrush" };
        for (var i = 0; i < keys.Length; i++) Resources[keys[i]] = new SolidColorBrush((Color)ColorConverter.ConvertFromString(colors[i]));
    }
    private static bool UsesDarkMode() =>
        Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
            "AppsUseLightTheme", 1) is int value && value == 0;
    private void OnPreferenceChanged(object sender, Microsoft.Win32.UserPreferenceChangedEventArgs e) =>
        Dispatcher.BeginInvoke(() => SetPalette(UsesDarkMode()));

    private async Task InitializeAsync()
    {
        if (session!.UserId is not null) { ShowDashboard(); await LoadAsync(); return; }
        try { if (await session.RestoreAsync()) { ShowDashboard(); await LoadAsync(); } }
        catch (Exception error) { SetLoginError($"Não foi possível retomar a sessão: {error.Message}"); }
    }

    private async void LoginClick(object sender, RoutedEventArgs e)
    {
        if (session is null) return;
        LoginButton.IsEnabled = false; LoginButtonText.Text = "Entrando…"; LoginSpinner.Visibility = Visibility.Visible;
        SetLoginError(null);
        try { await session.LoginAsync(EmailBox.Text, PasswordBox.Password); PasswordBox.Clear(); ShowDashboard(); await LoadAsync(); }
        catch (Exception error) { SetLoginError($"Não foi possível entrar: {error.Message}"); }
        finally { LoginButton.IsEnabled = true; LoginButtonText.Text = "Entrar"; LoginSpinner.Visibility = Visibility.Collapsed; }
    }
    private void SetLoginError(string? message)
    { LoginError.Text = message ?? ""; LoginErrorBar.Visibility = message is null ? Visibility.Collapsed : Visibility.Visible; }
    private void EmailChanged(object sender, System.Windows.Controls.TextChangedEventArgs e) => EmailHint.Visibility = string.IsNullOrEmpty(EmailBox.Text) ? Visibility.Visible : Visibility.Collapsed;
    private void PasswordChanged(object sender, RoutedEventArgs e) => PasswordHint.Visibility = PasswordBox.Password.Length == 0 ? Visibility.Visible : Visibility.Collapsed;

    private void ShowDashboard()
    {
        UserName.Text = session?.DisplayName ?? "Minha conta";
        LoginPanel.Visibility = Visibility.Collapsed;
        Dashboard.Visibility = Visibility.Visible;
        ShowToday();
    }
    private void ShowToday()
    {
        TodayTab.Content = selectedDay is { } day && day != CurrentTodayService.SaoPauloToday() ? "Dia" : "Hoje";
        ShowPanel(TodayPanel, TodayTab);
    }
    private void ShowNotices()
    {
        ShowPanel(NoticesPanel, NoticesTab);
    }
    private void ShowPanel(System.Windows.Controls.ScrollViewer panel, System.Windows.Controls.Button tab)
    {
        foreach (var item in new[] { TodayPanel, HistoryPanel, JustifyPanel, NoticesPanel }) item.Visibility = item == panel ? Visibility.Visible : Visibility.Collapsed;
        foreach (var item in new[] { TodayTab, HistoryTab, JustifyTab, NoticesTab }) item.Style = (Style)Resources[item == tab ? "Primary" : "Quiet"];
    }
    private async void TodayTabClick(object sender, RoutedEventArgs e)
    {
        selectedDay = null;
        ShowToday();
        if (!preview) await LoadAsync();
    }
    private void NoticesTabClick(object sender, RoutedEventArgs e) => ShowNotices();
    private void HistoryTabClick(object sender, RoutedEventArgs e) => ShowPanel(HistoryPanel, HistoryTab);
    private void JustifyTabClick(object sender, RoutedEventArgs e)
    {
        if (current?.EmploymentType == "pj") return;
        PrepareJustificationDate(selectedDay);
        ShowPanel(JustifyPanel, JustifyTab);
    }
    private void PrepareJustificationDate(DateOnly? requested)
    {
        var today = CurrentTodayService.SaoPauloToday();
        var first = today.AddDays(-6);
        var chosen = requested ?? (JustifyDate.SelectedDate is { } selected ? DateOnly.FromDateTime(selected) : today);
        if (chosen < first || chosen > today || chosen.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
        {
            chosen = today;
            while (chosen.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) chosen = chosen.AddDays(-1);
        }
        JustifyDate.SelectedDate = null;
        JustifyDate.BlackoutDates.Clear();
        JustifyDate.DisplayDateStart = first.ToDateTime(TimeOnly.MinValue);
        JustifyDate.DisplayDateEnd = today.ToDateTime(TimeOnly.MinValue);
        for (var day = first; day <= today; day = day.AddDays(1))
            if (day.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
                JustifyDate.BlackoutDates.Add(new System.Windows.Controls.CalendarDateRange(day.ToDateTime(TimeOnly.MinValue)));
        JustifyDate.SelectedDate = chosen.ToDateTime(TimeOnly.MinValue);
    }

    private async Task LoadAsync()
    {
        if (session?.UserId is null || loading) return;
        loading = true; RefreshButton.IsEnabled = false; RefreshLabel.Text = "Carregando…";
        try
        {
            var state = await today!.LoadAsync(selectedDay);
            ApplyToday(state);
            ApplyNotices(await delivery!.RecentAsync());
        }
        catch (Exception error)
        {
            DifferencePhrase.Text = $"Não foi possível consultar a API: {error.Message}";
            DifferenceDetail.Text = "Tente atualizar novamente.";
        }
        finally { loading = false; RefreshButton.IsEnabled = true; RefreshLabel.Text = "Atualizar"; }
    }

    internal void ApplyToday(TodayView state)
    {
        current = state;
        if (state.EmploymentType == "clt") PrepareJustificationDate(null);
        TodayDate.Text = state.Day.Date.ToDateTime(TimeOnly.MinValue).ToString("dddd, d 'de' MMMM", new System.Globalization.CultureInfo("pt-BR"));
        JustifyTab.Visibility = state.EmploymentType == "pj" ? Visibility.Collapsed : Visibility.Visible;
        JustifyPanel.Visibility = state.EmploymentType == "pj" ? Visibility.Collapsed : JustifyPanel.Visibility;
        MondayValue.Text = TodayPresentation.Duration(state.MondaySeconds);
        ReferenceLabel.Text = state.EmploymentType == "clt" && state.Day.Punches.Count > 0 ? "Ponto até agora" : state.ReferenceName;
        ReferenceValue.Text = TodayPresentation.Duration(state.ReferenceSeconds);
        ReferenceValue.ToolTip = state.ReferenceSeconds is null ? "Horas ainda indisponíveis" : null;
        DifferencePhrase.Text = TodayPresentation.DifferencePhrase(state.DeltaSeconds, state.ReferenceName.ToLowerInvariant());
        RunningNote.Text = TodayPresentation.RunningNote(state.Day) ?? "";
        StatusText.Text = TodayPresentation.StatusLabel(state.Status);
        var color = TodayPresentation.StatusColor(state.Status);
        StatusChip.Background = new SolidColorBrush((Color)ColorConverter.ConvertFromString(color switch { "green" => "#FFE9F4EA", "red" => "#FFFCEAE6", _ => "#FFFFF3D9" }));
        StatusText.Foreground = new SolidColorBrush((Color)ColorConverter.ConvertFromString(color switch { "green" => "#FF257344", "red" => "#FFAF3E32", _ => "#FF946000" }));
        // This is only a visual ratio between values already returned by the API.
        DayProgress.Visibility = state.MondaySeconds is not null && state.ReferenceSeconds is > 0 ? Visibility.Visible : Visibility.Collapsed;
        DayProgress.Value = state.MondaySeconds is > 0 && state.ReferenceSeconds is > 0
            ? Math.Clamp(100.0 * state.MondaySeconds.Value / state.ReferenceSeconds.Value, 0, 100) : 0;
        DifferenceDetail.Text = (state.DeltaSeconds is { } difference ? $"Diferença {TodayPresentation.Duration(difference)} · " : "") +
            (state.IsContractPreview ? "Prévia com dados fictícios." :
            state.Day.Partial ? "Este dia ainda está em andamento. Os totais podem mudar." :
            $"Tolerância aplicada pela API: {state.Day.ToleranceSeconds / 60} min.");
        lastCutoff = state.Cutoff;
        UpdatedAt.Text = RelativeTime.Since(lastCutoff, DateTimeOffset.Now);
        var weekRange = state.Week.IncludesToday switch { true => "inclui hoje", false => "até ontem", null => "recorte indisponível" };
        WeekSummary.Text = $"Nesta semana ({weekRange}) · Monday {TodayPresentation.Duration(state.Week.MondaySeconds)} · {state.ReferenceName} {TodayPresentation.Duration(state.Week.ReferenceSeconds)}" +
            (state.Week.Partial ? " · em andamento" : "");
        TasksList.ItemsSource = state.Day.Tasks.Select(t => new TaskRow(t.Name,
            $"{t.Time} · {TodayPresentation.Duration(t.Seconds)}")).ToArray();
        TasksEmpty.Visibility = state.Day.Tasks.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        PunchesList.ItemsSource = state.Day.Punches.Select((p, index) => new PunchRow(p.Time,
            p.Justified ? "Incluída por você" + (state.Justifications.FirstOrDefault(j => j.Date == state.Day.Date && j.Time == p.Time) is { } j ? $" · vale até {TimeDaysMapper.SaoPauloTime(j.ExpiresAt):dd/MM HH:mm}" : "") :
            index % 2 == 0 ? "Entrada" : "Saída")).ToArray();
        PunchesEmpty.Visibility = state.Day.Punches.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        PunchesCard.Visibility = state.EmploymentType == "pj" ? Visibility.Collapsed : Visibility.Visible;
        HistorySummary.Text = WeekSummary.Text;
        var weekStart = CurrentTodayService.SaoPauloToday().AddDays(-((int)CurrentTodayService.SaoPauloToday().DayOfWeek + 6) % 7);
        HistoryList.ItemsSource = state.Days.Where(d => d.Date.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday))
            .OrderByDescending(d => d.Date).Select(d => new HistoryRow(
                $"{(d.Date >= weekStart ? "Esta semana" : "Semana anterior")} · {d.Date:dd/MM} · Monday {TodayPresentation.Duration(d.MondaySeconds)} · {state.ReferenceName} {TodayPresentation.Duration(d.ReferenceSeconds)}",
                TodayPresentation.StatusLabel(d.Status) + (d.Partial ? " · em andamento" : "") +
                    $" · Diferença {TodayPresentation.Duration(d.DeltaSeconds)}",
                d.Tasks.Select(t => new TaskRow(t.Name, TodayPresentation.Duration(t.Seconds), t.Time)).ToArray(),
                state.EmploymentType == "pj" ? "META" : "PONTO",
                state.EmploymentType == "pj" ? TodayPresentation.Duration(d.ReferenceSeconds) :
                    d.Punches.Count == 0 ? "Nenhuma batida encontrada." : string.Join("\n", d.Punches.Select(p => p.Time + (p.Justified ? " · incluída por você" : "")))
            )).ToArray();
        JustificationsList.ItemsSource = state.Justifications.OrderByDescending(j => j.Date).Select(j =>
            new JustificationRow(j.Id, $"{j.Date:dd/MM} · {j.Time}", JustificationRules.StateLabel(j),
                j.State == "pendente" && j.ExpiresAt > DateTimeOffset.UtcNow ? Visibility.Visible : Visibility.Collapsed)).ToArray();
    }
    private sealed record TaskRow(string Name, string Duration, string? Time = null);
    private sealed record PunchRow(string Time, string Label);
    private sealed record HistoryRow(string Header, string Status, IReadOnlyList<TaskRow> TasksRows, string ReferenceTitle, string Punches);
    private sealed record JustificationRow(Guid Id, string Heading, string State, Visibility RemoveVisibility);

    private void ApplyNotices(IReadOnlyList<Notice> notices)
    {
        var now = DateTimeOffset.Now;
        NoticesList.ItemsSource = notices.Take(10).Select(n => new NoticeRow(
            n.Id, n.Read ? "Aviso" : "Novo aviso", n.Message, RelativeTime.Short(n.CreatedAt, now),
            n.HasIssues ? "\uE7BA" : "\uE7F4",
            new SolidColorBrush((Color)ColorConverter.ConvertFromString(n.Id == selectedNoticeId ? "#35B9430B" : n.Read ? "#00FFFFFF" : "#17B9430B")),
            n.Day, n.Day is null ? "Ver hoje" : $"Ver {n.Day:dd/MM} e corrigir",
            n.Message.Contains("não ajustado", StringComparison.OrdinalIgnoreCase) ? "Peça o ajuste ao RH." : "")).ToArray();
        NoticesEmpty.Visibility = notices.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        ReadAllButton.Visibility = notices.Any(n => !n.Read) ? Visibility.Visible : Visibility.Collapsed;
        ReadAllButton.IsEnabled = true;
        if (selectedNoticeId is not null && notices.Any(n => n.Id == selectedNoticeId))
            ShowNotices();
    }
    private sealed record NoticeRow(Guid Id, string Title, string Message, string Time, string Icon,
        System.Windows.Media.Brush Background, DateOnly? Day, string Action, string Advice);

    private async void NoticeDayClick(object sender, RoutedEventArgs e)
    {
        if (sender is System.Windows.Controls.Button { Tag: NoticeRow row })
        {
            selectedDay = row.Day;
            ShowToday();
            await LoadAsync();
        }
    }

    private async Task PollAsync()
    {
        UpdatedAt.Text = RelativeTime.Since(lastCutoff, DateTimeOffset.Now);
        if (session?.UserId is null) return;
        try { await delivery!.PollAsync(ShowToast); await LoadAsync(); }
        catch (Exception) { /* Next poll retries transport failures; the durable ledger prevents duplicates. */ }
    }
    internal void ShowToast(Notice notice) => new ToastContentBuilder()
        .AddArgument("noticeId", notice.Id.ToString("D"))
        .AddArgument("day", (notice.Day ?? CurrentTodayService.SaoPauloToday()).ToString("yyyy-MM-dd"))
        .AddText("CEP Horas").AddText(notice.Message)
        .AddAppLogoOverride(new Uri("file:///" + Path.Combine(AppContext.BaseDirectory, "Assets", "conceito.png").Replace('\\', '/')))
        .Show(toast => toast.Tag = notice.Id.ToString("N"));
    private async void RefreshClick(object sender, RoutedEventArgs e) => await RefreshAsync();
    private async Task RefreshAsync()
    {
        if (session?.UserId is null) return;
        try
        {
            RefreshButton.IsEnabled = false;
            await today!.RefreshAsync();
            await LoadAsync();
        }
        catch (ApiRateLimitException error) { DifferenceDetail.Text = error.Message; }
        catch (Exception error) { DifferenceDetail.Text = $"Atualização falhou: {error.Message}"; }
        finally { RefreshButton.IsEnabled = true; }
    }
    private async void ReadAllClick(object sender, RoutedEventArgs e)
    {
        if (delivery is null) return;
        ReadAllButton.IsEnabled = false;
        try { await delivery.MarkAllReadAsync(); await LoadAsync(); }
        catch (Exception error) { DifferencePhrase.Text = $"Não foi possível marcar avisos: {error.Message}"; ReadAllButton.IsEnabled = true; ShowToday(); }
    }

    private async void JustifySubmitClick(object sender, RoutedEventArgs e)
    {
        if (today is null || current is null) return;
        if (JustifyDate.SelectedDate is not { } dateTime) { JustifyMessage.Text = "Escolha o dia."; return; }
        var date = DateOnly.FromDateTime(dateTime);
        var time = JustifyTime.Text.Trim();
        var error = JustificationRules.Validate(current.EmploymentType, date, time, CurrentTodayService.SaoPauloToday(), current.Justifications);
        if (error is not null) { JustifyMessage.Text = error; return; }
        JustifySubmit.IsEnabled = false;
        try
        {
            await today.CreateJustificationAsync(date, time);
            JustifyTime.Clear();
            selectedDay = date;
            await LoadAsync();
            JustifyMessage.Text = $"Horário {time} informado. Confira o ajuste no VR Mais; o prazo aparece abaixo.";
        }
        catch (Exception error2) { JustifyMessage.Text = $"Não foi possível informar o horário: {error2.Message}"; }
        finally { JustifySubmit.IsEnabled = true; }
    }

    private async void RemoveJustificationClick(object sender, RoutedEventArgs e)
    {
        if (today is null || sender is not System.Windows.Controls.Button { Tag: Guid id } button) return;
        button.IsEnabled = false;
        try { await today.DeleteJustificationAsync(id); await LoadAsync(); JustifyMessage.Text = "Horário removido."; }
        catch (Exception error) { JustifyMessage.Text = $"Não foi possível remover: {error.Message}"; button.IsEnabled = true; }
    }
    private void UserMenuClick(object sender, RoutedEventArgs e)
    {
        var menu = new System.Windows.Controls.ContextMenu();
        void Add(string name, RoutedEventHandler action)
        { var item = new System.Windows.Controls.MenuItem { Header = name }; item.Click += action; menu.Items.Add(item); }
        Add("Abrir no navegador", OpenWebClick);
        var startup = new System.Windows.Controls.MenuItem { Header = "Iniciar com o Windows", IsCheckable = true, IsChecked = !preview && StartupRegistration.IsEnabled(directory) };
        startup.Click += (_, _) => { if (!preview) StartupRegistration.SetEnabled(directory, startup.IsChecked); };
        menu.Items.Add(startup);
        menu.Items.Add(new System.Windows.Controls.Separator());
        Add("Sair da conta", async (_, _) => await LogoutAsync());
        Add("Fechar o app", (_, _) => Exit());
        UserMenuButton.ContextMenu = menu; menu.PlacementTarget = UserMenuButton; menu.IsOpen = true;
    }
    private void OpenWebClick(object sender, RoutedEventArgs e) => Process.Start(new ProcessStartInfo("https://cep.lat/") { UseShellExecute = true });
    private async Task LogoutAsync()
    {
        if (session is null) return;
        try { await session.LogoutAsync(); }
        catch (Exception) { SetLoginError("Conta removida deste PC. Não foi possível confirmar a revogação na API."); }
        Dashboard.Visibility = Visibility.Collapsed; LoginPanel.Visibility = Visibility.Visible;
        Open();
    }
    private void ShowLegacyNoticeOnce()
    {
        var marker = Path.Combine(directory, "legacy-msi-notice-shown");
        if (File.Exists(marker) || !LegacyMsiDetector.IsInstalled()) return;
        File.WriteAllText(marker, "1");
        MessageBox.Show("Existe uma versão antiga do CEP Horas neste computador. Peça à TI para removê-la.", "CEP Horas", MessageBoxButton.OK, MessageBoxImage.Information);
    }
    internal void PreviewLogin() { Dashboard.Visibility = Visibility.Collapsed; LoginPanel.Visibility = Visibility.Visible; SetLoginError(null); }
    internal void PreviewDashboard(string name, TodayView day, IReadOnlyList<Notice> notices, bool noticesTab)
    {
        UserName.Text = name; LoginPanel.Visibility = Visibility.Collapsed; Dashboard.Visibility = Visibility.Visible;
        ApplyToday(day); ApplyNotices(notices);
        if (noticesTab) ShowNotices(); else ShowToday();
    }
    internal void PreviewHistory()
    {
        ShowPanel(HistoryPanel, HistoryTab);
        UpdateLayout();
        if (HistoryList.ItemContainerGenerator.ContainerFromIndex(0) is System.Windows.DependencyObject container)
            if (FindExpander(container) is { } expander) expander.IsExpanded = true;
    }
    private static System.Windows.Controls.Expander? FindExpander(System.Windows.DependencyObject node)
    {
        if (node is System.Windows.Controls.Expander found) return found;
        for (var i = 0; i < System.Windows.Media.VisualTreeHelper.GetChildrenCount(node); i++)
            if (FindExpander(System.Windows.Media.VisualTreeHelper.GetChild(node, i)) is { } child) return child;
        return null;
    }
    internal void PreviewJustify()
    {
        JustifyTime.Text = "08:05";
        ShowPanel(JustifyPanel, JustifyTab);
    }
    private void Open() { Show(); WindowState = WindowState.Normal; Activate(); }
    private void MinimizeClick(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;
    private void CloseClick(object sender, RoutedEventArgs e) => Close();
    private void Exit() { exiting = true; Close(); }
    protected override void OnClosing(System.ComponentModel.CancelEventArgs e)
    {
        if (!preview && !exiting) { e.Cancel = true; Hide(); return; }
        tray?.Dispose(); poll.Stop(); updateTimer.Stop();
        if (!preview) Microsoft.Win32.SystemEvents.UserPreferenceChanged -= OnPreferenceChanged;
        base.OnClosing(e);
        if (!preview) System.Windows.Application.Current.Shutdown();
    }
}

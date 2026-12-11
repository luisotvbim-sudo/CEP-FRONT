using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using Microsoft.Toolkit.Uwp.Notifications;
using Brush = System.Windows.Media.Brush;
using MessageBox = System.Windows.MessageBox;

namespace CepHoras.App;

public partial class MainWindow : Window
{
    private static readonly System.Globalization.CultureInfo PtBr = new("pt-BR");
    // Dados mais novos que isto não são buscados de novo ao trocar de aba ou reabrir a janela.
    private static readonly TimeSpan StaleAfter = TimeSpan.FromSeconds(60);

    private readonly ApiSession? session;
    private readonly ITodayService? today;
    private readonly NotificationDelivery? delivery;
    private readonly AppUpdater updater = new();
    private readonly string directory = "";
    private readonly System.Windows.Forms.NotifyIcon? tray;
    private readonly DispatcherTimer poll = new() { Interval = TimeSpan.FromSeconds(60) };
    private readonly DispatcherTimer updateTimer = new() { Interval = TimeSpan.FromHours(6) };
    private bool exiting;
    private readonly DashboardActivity activity;
    private bool previewLoading;
    private bool polling;
    private bool focusNoticePending;
    private DateTimeOffset lastLoaded = DateTimeOffset.MinValue;
    private DateTimeOffset? lastCutoff;
    private DateOnly? justifyRangeEnd;
    private Guid? selectedNoticeId;
    private DateOnly? selectedDay;
    private TodayView? current;
    private readonly Dictionary<DateOnly, (bool Monday, bool Vr)> historyExpansion = [];
    private HistoryPeriod historyPeriod = HistoryPeriods.ForPreset(HistoryPreset.ThisWeek, CurrentTodayService.SaoPauloToday());
    private HistoryPreset historyPreset = HistoryPreset.ThisWeek;
    private HistoryView? currentHistory;
    private HistoryRow[] historyRows = [];
    private readonly HashSet<System.Windows.Controls.DatePicker> invalidHistoryDates = [];
    private readonly bool preview;

    internal MainWindow(ApiSession session, string directory) : this()
    {
        preview = false;
        this.session = session;
        this.directory = directory;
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
            if (values.TryGetValue("noticeId", out var value) && Guid.TryParse(value, out var id)) { selectedNoticeId = id; focusNoticePending = true; }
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
        // A checagem do MSI antigo consulta o Windows Installer: fica para depois da primeira pintura da janela.
        Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, new Action(async () => await ShowLegacyNoticeOnceAsync()));
        _ = updater.CheckAsync();
    }

    internal MainWindow() // Preview renders the same view without session, tray or network.
    {
        InitializeComponent();
        activity = new DashboardActivity(UpdateBusy);
        preview = true;
        FitToWorkArea();
        TodayDate.Text = DateTime.Now.ToString("dddd, d 'de' MMMM", PtBr);
        UpdatedAt.Text = RelativeTime.Since(null, DateTimeOffset.Now);
        JustifyDate.SelectedDate = CurrentTodayService.SaoPauloToday().ToDateTime(TimeOnly.MinValue);
        SetHistoryHeader();
        EmailBox.Focus();
    }

    // Em notebooks com escala de 150–200 % a área útil pode ter menos de 720 px lógicos.
    private void FitToWorkArea()
    {
        var area = SystemParameters.WorkArea;
        MinHeight = Math.Min(MinHeight, area.Height);
        MinWidth = Math.Min(MinWidth, area.Width);
        if (Height > area.Height) Height = area.Height;
        if (Width > area.Width) Width = area.Width;
    }

    private void WindowLoaded(object sender, RoutedEventArgs e)
    {
        // Moldura arredondada do Windows 11 e moldura clara mesmo com o Windows em modo escuro.
        var hwnd = new WindowInteropHelper(this).Handle;
        var light = 0; var round = 2;
        DwmSetWindowAttribute(hwnd, 20, ref light, sizeof(int));
        DwmSetWindowAttribute(hwnd, 33, ref round, sizeof(int));
    }
    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    private void WindowStateChanged(object? sender, EventArgs e)
    {
        // Com WindowChrome, a janela maximizada passa da borda da tela; compensa a moldura.
        var maximized = WindowState == WindowState.Maximized;
        RootBorder.Margin = maximized ? SystemParameters.WindowResizeBorderThickness : new Thickness(0);
        RootBorder.BorderThickness = new Thickness(maximized ? 0 : 1);
        RootBorder.CornerRadius = new CornerRadius(maximized ? 0 : 8);
    }

    // Janela estreita: rótulo curto na aba para as quatro caberem sem cortar texto.
    private void WindowSizeChanged(object sender, SizeChangedEventArgs e)
    {
        if (!e.WidthChanged) return;
        JustifyTab.Content = e.NewSize.Width < 420 ? "Ponto" : "Incluir ponto";
        // As três métricas cabem juntas na janela padrão; só a menor largura usa 2+1.
        Tag = e.NewSize.Width < 400 ? "narrow" : "wide";
    }

    private void WindowActivated(object? sender, EventArgs e)
    {
        if (!preview && Dashboard.Visibility == Visibility.Visible && IsStale) _ = LoadAsync();
    }

    private bool IsStale => DateTimeOffset.Now - lastLoaded > StaleAfter;

    private async Task InitializeAsync()
    {
        if (session!.UserId is not null) { ShowDashboard(); await LoadAsync(); return; }
        var restored = false;
        SetLoginBusy(true, "Retomando sessão…");
        try { restored = await Task.Run(() => session.RestoreAsync()); }
        catch (Exception error) { SetLoginError($"Não foi possível retomar a sessão: {error.Message}"); }
        finally { SetLoginBusy(false); }
        if (restored) { ShowDashboard(); await LoadAsync(); }
    }

    private async void LoginClick(object sender, RoutedEventArgs e)
    {
        if (session is null) return;
        var email = EmailBox.Text;
        var password = PasswordBox.Password;
        var ok = false;
        SetLoginBusy(true, "Entrando…");
        SetLoginError(null);
        // Login, DPAPI e escrita do arquivo de sessão rodam fora da thread de interface.
        try { await Task.Run(() => session.LoginAsync(email, password)); PasswordBox.Clear(); ok = true; }
        catch (Exception error) { SetLoginError($"Não foi possível entrar: {error.Message}"); }
        finally { SetLoginBusy(false); }
        if (ok) { ShowDashboard(); await LoadAsync(); }
    }
    private void SetLoginBusy(bool busy, string? text = null)
    {
        LoginButton.IsEnabled = !busy;
        LoginButtonText.Text = busy ? text ?? "Aguarde…" : "Entrar na minha conta";
        LoginSpinner.Visibility = busy ? Visibility.Visible : Visibility.Collapsed;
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
    private void ShowNotices() => ShowPanel(NoticesPanel, NoticesTab);
    private void ShowPanel(FrameworkElement panel, System.Windows.Controls.Button tab)
    {
        foreach (var item in new FrameworkElement[] { TodayPanel, HistoryPanel, JustifyPanel, NoticesPanel }) item.Visibility = item == panel ? Visibility.Visible : Visibility.Collapsed;
        // Só o marcador muda (Tag), sem trocar o Style e reconstruir o template dos botões.
        foreach (var item in new[] { TodayTab, HistoryTab, JustifyTab, NoticesTab }) item.Tag = item == tab ? "selected" : null;
    }
    private async void TodayTabClick(object sender, RoutedEventArgs e)
    {
        var otherDay = selectedDay is not null;
        selectedDay = null;
        ShowToday();
        // Trocar de aba não busca tudo de novo: só quando volta de outro dia ou os dados estão velhos.
        if (!preview && (otherDay || IsStale)) await LoadAsync();
    }
    private async void NoticesTabClick(object sender, RoutedEventArgs e)
    {
        ShowNotices();
        if (!preview && IsStale) await LoadAsync();
    }
    private async void HistoryTabClick(object sender, RoutedEventArgs e)
    {
        ShowPanel(HistoryPanel, HistoryTab);
        if (!preview && (currentHistory is null || IsStale)) await LoadAsync();
    }
    private async void HistoryPresetClick(object sender, RoutedEventArgs e)
    {
        if (sender is System.Windows.Controls.Button { CommandParameter: string key } &&
            Enum.TryParse<HistoryPreset>(key, out var preset))
            await SelectHistoryPeriodAsync(HistoryPeriods.ForPreset(preset, CurrentTodayService.SaoPauloToday()), preset);
    }
    private void HistoryChooseClick(object sender, RoutedEventArgs e)
    {
        HistoryCustom.Visibility = HistoryCustom.Visibility == Visibility.Visible ? Visibility.Collapsed : Visibility.Visible;
        if (HistoryCustom.Visibility == Visibility.Visible)
        {
            SetHistoryDates();
            HistoryFrom.Focus();
        }
        SetHistoryFilterSelection();
    }
    private async void HistoryApplyClick(object sender, RoutedEventArgs e)
    {
        // Read the editable text as well: a malformed date must never reuse an old SelectedDate.
        if (invalidHistoryDates.Count > 0 ||
            !DateTime.TryParse(HistoryFrom.Text, PtBr, System.Globalization.DateTimeStyles.None, out var from) ||
            !DateTime.TryParse(HistoryTo.Text, PtBr, System.Globalization.DateTimeStyles.None, out var to))
        {
            SetHistoryValidation("Informe a data inicial e a final no formato dd/MM/aaaa.");
            return;
        }
        var period = new HistoryPeriod(DateOnly.FromDateTime(from), DateOnly.FromDateTime(to));
        var error = HistoryPeriods.Validate(period, CurrentTodayService.SaoPauloToday());
        if (error is not null) { SetHistoryValidation(error); return; }
        await SelectHistoryPeriodAsync(period, HistoryPreset.Custom);
    }
    private void HistoryDateValidationError(object? sender, System.Windows.Controls.DatePickerDateValidationErrorEventArgs e)
    {
        e.ThrowException = false;
        // DatePicker may restore the previous valid text after focus loss. Keep the
        // rejection until a new edit/selection so Consultar cannot submit that old date.
        if (sender is System.Windows.Controls.DatePicker picker) invalidHistoryDates.Add(picker);
        SetHistoryValidation("Informe uma data válida no formato dd/MM/aaaa, até hoje.");
    }
    private void HistoryDateSelected(object? sender, System.Windows.Controls.SelectionChangedEventArgs e)
    { if (sender is System.Windows.Controls.DatePicker picker) invalidHistoryDates.Remove(picker); }
    private void HistoryDateEditing(object sender, System.Windows.Input.TextCompositionEventArgs e)
    { if (sender is System.Windows.Controls.DatePicker picker) invalidHistoryDates.Remove(picker); }
    private void HistoryDatePasting(object sender, DataObjectPastingEventArgs e)
    { if (sender is System.Windows.Controls.DatePicker picker) invalidHistoryDates.Remove(picker); }
    private void HistoryDateKeyEditing(object sender, System.Windows.Input.KeyEventArgs e)
    {
        if (sender is System.Windows.Controls.DatePicker picker &&
            e.Key is System.Windows.Input.Key.Back or System.Windows.Input.Key.Delete)
            invalidHistoryDates.Remove(picker);
    }
    private void SetHistoryValidation(string? error)
    {
        HistoryValidation.Text = error ?? "";
        HistoryValidation.Visibility = error is null ? Visibility.Collapsed : Visibility.Visible;
    }
    private async Task SelectHistoryPeriodAsync(HistoryPeriod period, HistoryPreset preset)
    {
        var error = HistoryPeriods.Validate(period, CurrentTodayService.SaoPauloToday());
        if (error is not null) { SetHistoryValidation(error); return; }
        historyPeriod = period;
        historyPreset = preset;
        HistoryCustom.Visibility = preset == HistoryPreset.Custom ? Visibility.Visible : Visibility.Collapsed;
        SetHistoryValidation(null);
        SetHistoryHeader();
        if (preview)
        {
            if (currentHistory is { } history) ApplyHistory(history with { Period = period });
            else if (current is { } state) ApplyHistory(new(period, state.EmploymentType, state.Cutoff, state.Days, true));
        }
        else
        {
            currentHistory = null;
            SetHistoryRows([]);
            HistoryReferenceValue.Text = HistoryMondayValue.Text = HistoryDifferenceValue.Text = "Sem dado";
            HistoryCount.Text = "Carregando período…";
            HistoryDataNote.Text = "";
            HistoryEmpty.Visibility = Visibility.Collapsed;
            await LoadAsync();
        }
    }
    private void SetHistoryDates()
    {
        var end = CurrentTodayService.SaoPauloToday().ToDateTime(TimeOnly.MinValue);
        HistoryFrom.DisplayDateEnd = HistoryTo.DisplayDateEnd = end;
        HistoryFrom.SelectedDate = historyPeriod.From.ToDateTime(TimeOnly.MinValue);
        HistoryTo.SelectedDate = historyPeriod.To.ToDateTime(TimeOnly.MinValue);
        invalidHistoryDates.Clear();
    }
    private void SetHistoryHeader()
    {
        HistorySummary.Text = HistoryPeriods.Label(historyPeriod);
        SetHistoryDates();
        SetHistoryFilterSelection();
    }
    private void SetHistoryFilterSelection()
    {
        foreach (var button in new[] { HistoryThisWeek, HistoryLastWeek, HistoryThisMonth, HistoryLastMonth })
            button.Tag = button.CommandParameter is string key && key == historyPreset.ToString() ? "selected" : null;
        HistoryChoose.Tag = HistoryCustom.Visibility == Visibility.Visible || historyPreset == HistoryPreset.Custom ? "selected" : null;
    }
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
        // O intervalo só é refeito quando o dia muda; antes era refeito a cada atualização (60 s),
        // limpando a seleção e o calendário aberto.
        if (justifyRangeEnd != today)
        {
            JustifyDate.SelectedDate = null;
            JustifyDate.BlackoutDates.Clear();
            JustifyDate.DisplayDateStart = first.ToDateTime(TimeOnly.MinValue);
            JustifyDate.DisplayDateEnd = today.ToDateTime(TimeOnly.MinValue);
            for (var day = first; day <= today; day = day.AddDays(1))
                if (day.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
                    JustifyDate.BlackoutDates.Add(new System.Windows.Controls.CalendarDateRange(day.ToDateTime(TimeOnly.MinValue)));
            justifyRangeEnd = today;
        }
        var target = chosen.ToDateTime(TimeOnly.MinValue);
        if (JustifyDate.SelectedDate != target) JustifyDate.SelectedDate = target;
    }

    /// <summary>
    /// Carrega o dia e os avisos em paralelo, fora da thread de interface. Chamadas que chegam
    /// durante uma carga não são descartadas: marcam uma nova rodada, e só o resultado mais
    /// recente (do dia selecionado agora) é aplicado na tela.
    /// </summary>
    private async Task LoadAsync()
    {
        if (session?.UserId is null || today is null || delivery is null) return;
        var userId = session.UserId;
        try
        {
            await activity.LoadAsync(async generation =>
            {
                var day = selectedDay;
                var period = historyPeriod;
                var service = today; var notices = delivery;
                var todayTask = Task.Run(() => service.LoadAsync(day));
                var noticesTask = Task.Run(() => notices.RecentAsync());
                var historyTask = Task.Run(() => service.LoadHistoryAsync(period));
                try { await Task.WhenAll(todayTask, noticesTask, historyTask); }
                catch (Exception) { /* Cada tarefa é examinada abaixo. */ }
                if (!activity.IsCurrent(generation) || session.UserId != userId) return;
                if (day != selectedDay || period != historyPeriod) activity.RequestReload();
                if (activity.ReloadPending) return;
                if (todayTask.IsCompletedSuccessfully) ApplyToday(todayTask.Result);
                if (noticesTask.IsCompletedSuccessfully) ApplyNotices(noticesTask.Result);
                if (historyTask.IsCompletedSuccessfully) ApplyHistory(historyTask.Result);
                else if (currentHistory is null) HistoryCount.Text = "Não foi possível carregar o período.";
                var error = todayTask.Exception?.InnerException ?? noticesTask.Exception?.InnerException ?? historyTask.Exception?.InnerException ??
                    (todayTask.IsCanceled || noticesTask.IsCanceled || historyTask.IsCanceled ? new TaskCanceledException("Consulta cancelada.") : null);
                if (error is null) { lastLoaded = DateTimeOffset.Now; ShowDashboardError(null); }
                else ShowLoadError(error);
            });
        }
        catch (Exception error) { if (session.UserId == userId) ShowLoadError(error); }
    }

    private void UpdateBusy()
    {
        var busy = previewLoading || activity.Busy;
        RefreshButton.IsEnabled = !busy;
        RefreshLabel.Text = previewLoading ? "Carregando…" : activity.Label;
        LoadingBar.Visibility = busy ? Visibility.Visible : Visibility.Hidden;
    }

    private void ShowLoadError(Exception error)
    {
        ShowDashboardError(error switch
        {
            ApiRateLimitException rate => $"Muitas consultas seguidas. {rate.Message}",
            UnauthorizedAccessException => "Sua sessão expirou. Saia e entre novamente.",
            HttpRequestException or TaskCanceledException => "Sem resposta do servidor do CEP. Os dados mostrados podem estar desatualizados.",
            _ => $"Não foi possível consultar a API: {error.Message}"
        });
        if (current is null)
        {
            DifferencePhrase.Text = "Não foi possível carregar seus dados.";
            DifferenceDetail.Text = "Tente atualizar novamente.";
        }
    }
    private void ShowDashboardError(string? message)
    {
        DashboardError.Text = message ?? "";
        DashboardErrorBar.Visibility = message is null ? Visibility.Collapsed : Visibility.Visible;
    }
    private async void RetryClick(object sender, RoutedEventArgs e) => await LoadAsync();

    private Brush Res(string key) => (Brush)FindResource(key);
    private (Brush Background, Brush Foreground) StatusBrushes(DayView day) => TodayPresentation.StatusColor(day) switch
    {
        "green" => (Res("Brush.SuccessBackground"), Res("Brush.SuccessText")),
        "red" => (Res("Brush.CriticalBackground"), Res("Brush.CriticalText")),
        "amber" => (Res("Brush.CautionBackground"), Res("Brush.CautionText")),
        _ => (Res("Brush.FillHover"), Res("Brush.TextSecondary"))
    };
    private Brush DifferenceBrush(DayView day) => TodayPresentation.ComparisonDelta(day) is null
        ? Res("Brush.TextSecondary") : StatusBrushes(day).Foreground;

    /// <summary>Troca a lista só quando o conteúdo mudou, evitando recriar os elementos a cada minuto.</summary>
    private static void SetItems<T>(System.Windows.Controls.ItemsControl list, T[] rows)
    {
        if (list.ItemsSource is T[] old && old.SequenceEqual(rows)) return;
        list.ItemsSource = rows;
    }

    internal void ApplyToday(TodayView state)
    {
        current = state;
        var pj = state.EmploymentType == "pj";
        if (state.EmploymentType == "clt") PrepareJustificationDate(null);
        TodayDate.Text = state.Day.Date.ToDateTime(TimeOnly.MinValue).ToString("dddd, d 'de' MMMM", PtBr);
        JustifyTab.Visibility = pj ? Visibility.Collapsed : Visibility.Visible;
        if (pj && JustifyPanel.Visibility == Visibility.Visible) ShowToday();
        MondayValue.Text = TodayPresentation.Duration(state.MondaySeconds);
        ReferenceLabel.Text = pj ? "Meta diária" : "VR Mais";
        ReferenceLabel.ToolTip = pj ? "Meta diária" : state.Day.Punches.Count > 0 ? "VR Mais até agora" : "Horas no VR Mais";
        ReferenceValue.Text = TodayPresentation.Duration(state.ReferenceSeconds);
        ReferenceValue.ToolTip = state.ReferenceSeconds is null ? "Horas ainda indisponíveis" : null;
        var comparisonDelta = TodayPresentation.ComparisonDelta(state.Day);
        DifferenceValue.Text = TodayPresentation.Duration(comparisonDelta);
        DifferenceValue.Foreground = DifferenceBrush(state.Day);
        DifferencePhrase.Text = TodayPresentation.DifferencePhrase(state.Day, state.EmploymentType,
            state.Day.Date == CurrentTodayService.SaoPauloToday());
        DifferencePhrase.Foreground = Res("Brush.TextPrimary");
        DifferenceDetail.Foreground = Res("Brush.TextSecondary");
        RunningNote.Text = TodayPresentation.RunningNote(state.Day) ?? "";
        RunningNote.Visibility = RunningNote.Text.Length == 0 ? Visibility.Collapsed : Visibility.Visible;
        StatusText.Text = TodayPresentation.StatusLabel(state.Day);
        (StatusChip.Background, StatusText.Foreground) = StatusBrushes(state.Day);
        // This is only a visual ratio between values already returned by the API.
        DayProgress.Visibility = comparisonDelta is not null && state.ReferenceSeconds is > 0 ? Visibility.Visible : Visibility.Collapsed;
        DayProgress.Value = state.MondaySeconds is > 0 && state.ReferenceSeconds is > 0
            ? Math.Clamp(100.0 * state.MondaySeconds.Value / state.ReferenceSeconds.Value, 0, 100) : 0;
        DifferenceDetail.Text = (comparisonDelta is { } difference ? $"Diferença {TodayPresentation.Duration(difference)} · " : "") +
            (state.IsContractPreview ? "Prévia com dados fictícios." :
            state.Day.Partial ? "Este dia ainda está em andamento. Os totais podem mudar." :
            $"Tolerância aplicada pela API: {state.Day.ToleranceSeconds / 60} min.");
        lastCutoff = state.Cutoff;
        UpdatedAt.Text = RelativeTime.Since(lastCutoff, DateTimeOffset.Now);
        var weekRange = state.Week.IncludesToday switch { true => "inclui hoje", false => "até ontem", null => "recorte indisponível" };
        WeekSummary.Inlines.Clear();
        WeekSummary.Inlines.Add($"Nesta semana ({weekRange}) · ");
        WeekSummary.Inlines.Add($"Monday {TodayPresentation.Duration(state.Week.MondaySeconds)}");
        WeekSummary.Inlines.Add(" · ");
        WeekSummary.Inlines.Add($"{state.ReferenceName} {TodayPresentation.Duration(state.Week.ReferenceSeconds)}");
        if (state.Week.Partial) WeekSummary.Inlines.Add(" · em andamento");
        SetItems(TasksList, state.Day.Tasks.Select(t => new TaskRow(t.Name,
            $"{t.Time} · {TodayPresentation.Duration(t.Seconds)}", Url: TimeDaysMapper.HttpsUrl(t.Url))).ToArray());
        TasksEmpty.Visibility = state.Day.Tasks.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        SetItems(PunchesList, state.Day.Punches.Select((p, index) => new PunchRow(p.Time,
            p.Justified ? "Incluída por você" + (state.Justifications.FirstOrDefault(j => j.Date == state.Day.Date && j.Time == p.Time) is { } j ? $" · vale até {TimeDaysMapper.SaoPauloTime(j.ExpiresAt):dd/MM HH:mm}" : "") :
            "VR Mais")).ToArray());
        PunchesEmpty.Visibility = state.Day.Punches.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        PunchesCard.Visibility = pj ? Visibility.Collapsed : Visibility.Visible;
        var justifications = state.Justifications.OrderByDescending(j => j.Date).Select(j =>
            new JustificationRow(j.Id, $"{j.Date:dd/MM} · {j.Time}", JustificationRules.StateLabel(j),
                j.State == "pendente" && j.ExpiresAt > DateTimeOffset.UtcNow ? Visibility.Visible : Visibility.Collapsed)).ToArray();
        SetItems(JustificationsList, justifications);
        JustificationsEmpty.Visibility = justifications.Length == 0 ? Visibility.Visible : Visibility.Collapsed;
    }

    private void ApplyHistory(HistoryView state)
    {
        foreach (var row in historyRows) historyExpansion[row.Date] = (row.MondayExpanded, row.VrExpanded);
        currentHistory = state;
        HistorySummary.Text = HistoryPeriods.Label(state.Period);
        var summary = HistoryPeriods.Summarize(state);
        static string Total(long? seconds) => seconds is null ? "Sem dado" : TodayPresentation.Duration(seconds);
        HistoryReferenceLabel.Text = state.EmploymentType == "pj" ? "Meta" : "VR Mais";
        HistoryReferenceValue.Text = Total(summary.ReferenceSeconds);
        HistoryMondayValue.Text = Total(summary.MondaySeconds);
        HistoryDifferenceValue.Text = Total(summary.DeltaSeconds);
        HistoryDifferenceValue.Foreground = Res(summary.DifferenceColor switch
        { "green" => "Brush.SuccessText", "red" => "Brush.CriticalText", "amber" => "Brush.CautionText", _ => "Brush.TextSecondary" });
        HistoryCount.Text = $"{summary.BusinessDays} {(summary.BusinessDays == 1 ? "dia útil" : "dias úteis")} · {summary.OutsideToleranceDays} fora da tolerância";
        var notes = new List<string>();
        if (summary.MissingDays > 0) notes.Add($"{summary.MissingDays} {(summary.MissingDays == 1 ? "dia sem dado completo" : "dias sem dado completo")}");
        if (summary.Partial) notes.Add("Inclui dia em andamento; os totais podem mudar.");
        if (state.IsContractPreview) notes.Add("Prévia com dados fictícios.");
        HistoryDataNote.Text = string.Join(" · ", notes);
        HistoryDataNote.Visibility = notes.Count == 0 ? Visibility.Collapsed : Visibility.Visible;
        var pj = state.EmploymentType == "pj";
        var rows = state.Days.Where(d => d.Date.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday) &&
                d.Date >= state.Period.From && d.Date <= state.Period.To)
            .OrderByDescending(d => d.Date).Select(d =>
            {
                var (background, foreground) = StatusBrushes(d);
                var title = d.Date.ToDateTime(TimeOnly.MinValue).ToString("dddd, d 'de' MMMM 'de' yyyy", PtBr);
                var expansion = historyExpansion.GetValueOrDefault(d.Date);
                return new HistoryRow(d.Date,
                    char.ToUpper(title[0], PtBr) + title[1..],
                    Total(d.MondaySeconds), Total(d.ReferenceSeconds),
                    TodayPresentation.Duration(TodayPresentation.ComparisonDelta(d)), DifferenceBrush(d),
                    TodayPresentation.StatusLabel(d) + (d.Partial ? " · em andamento" : ""),
                    background, foreground,
                    d.Tasks.Select(t => new TaskRow(t.Name, TodayPresentation.Duration(t.Seconds), t.Time, TimeDaysMapper.HttpsUrl(t.Url))).ToArray(),
                    d.Tasks.Count == 0 ? Visibility.Visible : Visibility.Collapsed,
                    pj ? "Meta" : "VR Mais",
                    $"Monday — {TodayPresentation.Duration(d.MondaySeconds)} · {d.Tasks.Count} {(d.Tasks.Count == 1 ? "tarefa" : "tarefas")}",
                    TodayPresentation.VrHeader(d),
                    d.Punches.Select(p => new PunchRow(p.Time, p.Justified ? "Incluída por você" : "VR Mais")).ToArray(),
                    d.Punches.Count == 0 ? Visibility.Visible : Visibility.Collapsed,
                    pj ? Visibility.Collapsed : Visibility.Visible)
                { MondayExpanded = expansion.Monday, VrExpanded = expansion.Vr };
            }).ToArray();
        HistoryEmpty.Visibility = rows.Length == 0 ? Visibility.Visible : Visibility.Collapsed;
        // Sem mudança de conteúdo, mantém também os elementos focados e a rolagem.
        SetHistoryRows(rows);
    }

    private void SetHistoryRows(HistoryRow[] rows)
    {
        if (historyRows.SequenceEqual(rows)) return;
        historyRows = rows;
        HistoryRows.Collection = rows;
    }

    private sealed record TaskRow(string Name, string Duration, string? Time = null, string? Url = null)
    {
        public Visibility LinkVisibility => Url is null ? Visibility.Collapsed : Visibility.Visible;
        public string LinkName => $"Abrir no Monday: {Name}";
    }
    private sealed record PunchRow(string Time, string Label);
    private sealed record HistoryRow(DateOnly Date, string Title, string MondayTotal, string ReferenceTotal,
        string Difference, Brush DifferenceForeground, string StatusLabel, Brush StatusBackground, Brush StatusForeground,
        IReadOnlyList<TaskRow> TasksRows, Visibility TasksEmptyVisibility, string ReferenceTitle,
        string MondayHeader, string VrHeader, IReadOnlyList<PunchRow> PunchRows, Visibility PunchesEmptyVisibility,
        Visibility VrVisibility)
    {
        // Cada fonte tem estado próprio, guardado por data antes de renovar o conteúdo.
        public bool MondayExpanded { get; set; }
        public bool VrExpanded { get; set; }
        public string MondayAutomationName => $"Tarefas do Monday em {Date:dd/MM/yyyy}";
        public string VrAutomationName => $"Batidas do VR Mais em {Date:dd/MM/yyyy}";
        public bool Equals(HistoryRow? other) => other is not null && Date == other.Date && Title == other.Title &&
            MondayTotal == other.MondayTotal && ReferenceTotal == other.ReferenceTotal && Difference == other.Difference &&
            DifferenceForeground == other.DifferenceForeground && StatusLabel == other.StatusLabel &&
            ReferenceTitle == other.ReferenceTitle && VrVisibility == other.VrVisibility &&
            TasksRows.SequenceEqual(other.TasksRows) && PunchRows.SequenceEqual(other.PunchRows);
        public override int GetHashCode() => HashCode.Combine(Date, Title, MondayTotal, ReferenceTotal, Difference, StatusLabel);
    }
    private sealed record JustificationRow(Guid Id, string Heading, string State, Visibility RemoveVisibility);

    private void ApplyNotices(IReadOnlyList<Notice> notices)
    {
        var now = DateTimeOffset.Now;
        SetItems(NoticesList, notices.Take(10).Select(n =>
        {
            var advice = n.Message.Contains("não ajustado", StringComparison.OrdinalIgnoreCase) ? "Peça o ajuste ao RH." : "";
            return new NoticeRow(
                n.Id, n.Read ? "Aviso" : "Novo aviso", n.Message, RelativeTime.Short(n.CreatedAt, now),
                n.HasIssues ? "" : "",
                Res("Brush.TextSecondary"),
                Res(n.Id == selectedNoticeId ? "Brush.FillHover" : "Brush.Surface"),
                n.Read ? Visibility.Collapsed : Visibility.Visible,
                n.Day, n.Day is null ? "Ver hoje" : $"Ver {n.Day:dd/MM} e corrigir",
                advice, advice.Length == 0 ? Visibility.Collapsed : Visibility.Visible);
        }).ToArray());
        NoticesEmpty.Visibility = notices.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        ReadAllButton.Visibility = notices.Any(n => !n.Read) ? Visibility.Visible : Visibility.Collapsed;
        ReadAllButton.IsEnabled = true;
        // Leva à aba Avisos uma única vez (ao abrir pelo toast), e não a cada atualização automática.
        if (focusNoticePending)
        {
            focusNoticePending = false;
            if (selectedNoticeId is not null && notices.Any(n => n.Id == selectedNoticeId)) ShowNotices();
        }
    }
    private sealed record NoticeRow(Guid Id, string Title, string Message, string Time, string Icon, Brush IconBrush,
        Brush Background, Visibility UnreadVisibility, DateOnly? Day, string Action, string Advice, Visibility AdviceVisibility);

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
        if (session?.UserId is null || delivery is null || polling) return;
        polling = true;
        try
        {
            var notices = delivery;
            await Task.Run(() => notices.PollAsync(notice => Dispatcher.BeginInvoke(() =>
            {
                try { ShowToast(notice); }
                catch (Exception) { /* Falha do Windows ao exibir não derruba o app. */ }
            })));
        }
        catch (Exception) { /* Next poll retries transport failures; the durable ledger prevents duplicates. */ }
        finally { polling = false; }
        // Com a janela fechada na bandeja, só os avisos são consultados; a tela é recarregada ao reabrir.
        // O timer não enfileira outra rodada enquanto uma leitura lenta ainda
        // está ativa; isso manteria Pending e o botão ocupado indefinidamente.
        if (IsVisible && WindowState != WindowState.Minimized && !activity.Busy) await LoadAsync();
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
        if (session?.UserId is null || today is null) return;
        var generation = activity.Generation;
        var userId = session.UserId;
        try
        {
            await activity.RefreshAsync(async currentGeneration =>
            {
                var service = today;
                await Task.Run(() => service.RefreshAsync());
                if (activity.IsCurrent(currentGeneration) && session.UserId == userId) await LoadAsync();
            });
        }
        catch (ApiRateLimitException error)
        { if (activity.IsCurrent(generation) && session.UserId == userId) ShowDashboardError($"Aguarde para atualizar de novo. {error.Message}"); }
        catch (Exception error)
        { if (activity.IsCurrent(generation) && session.UserId == userId) ShowDashboardError($"A atualização falhou: {error.Message}"); }
    }
    private async void ReadAllClick(object sender, RoutedEventArgs e)
    {
        if (delivery is null) return;
        ReadAllButton.IsEnabled = false;
        try { var notices = delivery; await Task.Run(() => notices.MarkAllReadAsync()); await LoadAsync(); }
        catch (Exception error) { ShowDashboardError($"Não foi possível marcar os avisos: {error.Message}"); ReadAllButton.IsEnabled = true; }
    }

    private void SetJustifyMessage(string text) { JustifyMessage.Text = text; JustifyMessage.Foreground = Res("Brush.TextPrimary"); }
    private async void JustifySubmitClick(object sender, RoutedEventArgs e)
    {
        if (today is null || current is null) return;
        if (JustifyDate.SelectedDate is not { } dateTime) { SetJustifyMessage("Escolha o dia."); return; }
        var date = DateOnly.FromDateTime(dateTime);
        var time = JustifyTime.Text.Trim();
        var error = JustificationRules.Validate(current.EmploymentType, date, time, CurrentTodayService.SaoPauloToday(), current.Justifications);
        if (error is not null) { SetJustifyMessage(error); return; }
        JustifySubmit.IsEnabled = false;
        SetJustifyMessage("Enviando…");
        try
        {
            var service = today;
            await Task.Run(() => service.CreateJustificationAsync(date, time));
            JustifyTime.Clear();
            selectedDay = date;
            await LoadAsync();
            SetJustifyMessage($"Horário {time} informado. Confira o ajuste no VR Mais; o prazo aparece abaixo.");
        }
        catch (Exception error2) { SetJustifyMessage($"Não foi possível informar o horário: {error2.Message}"); }
        finally { JustifySubmit.IsEnabled = true; }
    }

    private async void RemoveJustificationClick(object sender, RoutedEventArgs e)
    {
        if (today is null || sender is not System.Windows.Controls.Button { Tag: Guid id } button) return;
        button.IsEnabled = false;
        try
        {
            var service = today;
            await Task.Run(() => service.DeleteJustificationAsync(id));
            await LoadAsync();
            SetJustifyMessage("Horário removido.");
        }
        catch (Exception error) { SetJustifyMessage($"Não foi possível remover: {error.Message}"); button.IsEnabled = true; }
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
    private void OpenMondayClick(object sender, RoutedEventArgs e)
    {
        if (sender is not System.Windows.Controls.Button { Tag: string url } || TimeDaysMapper.HttpsUrl(url) is not { } safeUrl) return;
        try { Process.Start(new ProcessStartInfo(safeUrl) { UseShellExecute = true }); }
        catch (Exception error) when (error is System.ComponentModel.Win32Exception or InvalidOperationException)
        { ShowDashboardError("Não foi possível abrir a tarefa no navegador padrão."); }
    }
    private async Task LogoutAsync()
    {
        if (session is null) return;
        try { await Task.Run(() => session.LogoutAsync()); }
        catch (Exception) { SetLoginError("Conta removida deste PC. Não foi possível confirmar a revogação na API."); }
        ResetDashboard();
        Dashboard.Visibility = Visibility.Collapsed; LoginPanel.Visibility = Visibility.Visible;
        Open();
    }
    // Ao sair da conta, os dados da pessoa anterior não ficam na tela para a próxima.
    private void ResetDashboard()
    {
        previewLoading = false;
        activity.Reset();
        current = null; selectedDay = null; selectedNoticeId = null; focusNoticePending = false;
        historyExpansion.Clear(); currentHistory = null; SetHistoryRows([]);
        historyPreset = HistoryPreset.ThisWeek;
        historyPeriod = HistoryPeriods.ForPreset(historyPreset, CurrentTodayService.SaoPauloToday());
        HistoryCustom.Visibility = Visibility.Collapsed;
        SetHistoryHeader(); SetHistoryValidation(null);
        HistoryReferenceValue.Text = HistoryMondayValue.Text = HistoryDifferenceValue.Text = "Sem dado";
        HistoryCount.Text = ""; HistoryDataNote.Text = "";
        lastLoaded = DateTimeOffset.MinValue; lastCutoff = null;
        foreach (var list in new System.Windows.Controls.ItemsControl[] { TasksList, PunchesList, JustificationsList, NoticesList })
            list.ItemsSource = null;
        MondayValue.Text = "—"; ReferenceValue.Text = "—"; DifferenceValue.Text = "—";
        DifferenceValue.Foreground = Res("Brush.TextPrimary");
        DifferencePhrase.Text = "Carregando seus dados…"; DifferenceDetail.Text = ""; RunningNote.Text = "";
        DifferencePhrase.Foreground = Res("Brush.TextPrimary"); DifferenceDetail.Foreground = Res("Brush.TextSecondary");
        WeekSummary.Text = ""; HistorySummary.Text = ""; JustifyMessage.Text = "";
        StatusText.Text = TodayPresentation.StatusLabel(""); (StatusChip.Background, StatusText.Foreground) = (Res("Brush.FillHover"), Res("Brush.TextSecondary"));
        DayProgress.Value = 0;
        ShowDashboardError(null);
    }
    private async Task ShowLegacyNoticeOnceAsync()
    {
        var marker = Path.Combine(directory, "legacy-msi-notice-shown");
        if (!await Task.Run(() => !File.Exists(marker) && LegacyMsiDetector.IsInstalled())) return;
        File.WriteAllText(marker, "1");
        MessageBox.Show("Existe uma versão antiga do CEP Horas neste computador. Peça à TI para removê-la.", "CEP Horas", MessageBoxButton.OK, MessageBoxImage.Information);
    }
    internal void PreviewLogin() { Dashboard.Visibility = Visibility.Collapsed; LoginPanel.Visibility = Visibility.Visible; SetLoginError(null); }
#if DEBUG || CEP_LOCAL
    internal void PreviewLoading(bool busy) { previewLoading = busy; UpdateBusy(); }
    internal void PreviewError(string? error) => ShowDashboardError(error);
    internal void PreviewLoginError(string? error) => SetLoginError(error);
#endif
    internal void PreviewDashboard(string name, TodayView day, IReadOnlyList<Notice> notices, bool noticesTab)
    {
        UserName.Text = name; LoginPanel.Visibility = Visibility.Collapsed; Dashboard.Visibility = Visibility.Visible;
        ApplyToday(day); ApplyNotices(notices);
        if (currentHistory is null || currentHistory.EmploymentType != day.EmploymentType)
            ApplyHistory(new(historyPeriod, day.EmploymentType, day.Cutoff, day.Days, day.IsContractPreview));
        if (noticesTab) ShowNotices(); else ShowToday();
    }
    internal void PreviewHistory()
    {
        ShowPanel(HistoryPanel, HistoryTab);
        if (HistoryList.Items.Count > 0) HistoryList.ScrollIntoView(HistoryList.Items[0]);
        UpdateLayout();
        if (HistoryList.ItemContainerGenerator.ContainerFromIndex(1) is System.Windows.DependencyObject container)
            foreach (var expander in FindExpanders(container)) expander.IsExpanded = true;
        UpdateLayout();
    }
#if DEBUG || CEP_LOCAL
    internal HistoryPeriod PreviewSelectedHistoryPeriod => historyPeriod;
    internal void PreviewHistoryPeriod(HistoryView view, HistoryPreset preset = HistoryPreset.Custom, bool customOpen = false)
    {
        historyPeriod = view.Period;
        historyPreset = preset;
        HistoryCustom.Visibility = customOpen ? Visibility.Visible : Visibility.Collapsed;
        SetHistoryHeader();
        ApplyHistory(view);
        ShowPanel(HistoryPanel, HistoryTab);
        if (HistoryList.Items.Count > 0) HistoryList.ScrollIntoView(HistoryList.Items[0]);
        UpdateLayout();
    }
#endif
    private static IEnumerable<System.Windows.Controls.Expander> FindExpanders(System.Windows.DependencyObject node)
    {
        if (node is System.Windows.Controls.Expander found) yield return found;
        for (var i = 0; i < System.Windows.Media.VisualTreeHelper.GetChildrenCount(node); i++)
            foreach (var child in FindExpanders(System.Windows.Media.VisualTreeHelper.GetChild(node, i))) yield return child;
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
        base.OnClosing(e);
        if (!preview) System.Windows.Application.Current.Shutdown();
    }
}

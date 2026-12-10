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
            Open();
            ShowNotices();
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
        TodayPanel.Visibility = Visibility.Visible; NoticesPanel.Visibility = Visibility.Collapsed;
        TodayTab.Style = (Style)Resources["Primary"]; NoticesTab.Style = (Style)Resources["Quiet"];
    }
    private void ShowNotices()
    {
        TodayPanel.Visibility = Visibility.Collapsed; NoticesPanel.Visibility = Visibility.Visible;
        TodayTab.Style = (Style)Resources["Quiet"]; NoticesTab.Style = (Style)Resources["Primary"];
    }
    private void TodayTabClick(object sender, RoutedEventArgs e) => ShowToday();
    private void NoticesTabClick(object sender, RoutedEventArgs e) => ShowNotices();

    private async Task LoadAsync()
    {
        if (session?.UserId is null || loading) return;
        loading = true; RefreshButton.IsEnabled = false; RefreshLabel.Text = "Carregando…";
        try
        {
            var state = await today!.LoadAsync();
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
        MondayValue.Text = TodayPresentation.Duration(state.MondaySeconds);
        ReferenceLabel.Text = state.ReferenceName;
        ReferenceValue.Text = TodayPresentation.Duration(state.ReferenceSeconds);
        DifferencePhrase.Text = TodayPresentation.DifferencePhrase(state.DeltaSeconds, state.ReferenceName.ToLowerInvariant());
        StatusText.Text = TodayPresentation.StatusLabel(state.Status);
        var color = TodayPresentation.StatusColor(state.Status);
        StatusChip.Background = new SolidColorBrush((Color)ColorConverter.ConvertFromString(color switch { "green" => "#FFE9F4EA", "red" => "#FFFCEAE6", _ => "#FFFFF3D9" }));
        StatusText.Foreground = new SolidColorBrush((Color)ColorConverter.ConvertFromString(color switch { "green" => "#FF257344", "red" => "#FFAF3E32", _ => "#FF946000" }));
        // This is only a visual ratio between values already returned by the API.
        DayProgress.Visibility = state.MondaySeconds is not null && state.ReferenceSeconds is > 0 ? Visibility.Visible : Visibility.Collapsed;
        DayProgress.Value = state.MondaySeconds is > 0 && state.ReferenceSeconds is > 0
            ? Math.Clamp(100.0 * state.MondaySeconds.Value / state.ReferenceSeconds.Value, 0, 100) : 0;
        DifferenceDetail.Text = state.IsContractPreview ? "Prévia com dados fictícios." : "Resumo da API; o dia em andamento pode ser parcial.";
        lastCutoff = state.Cutoff;
        UpdatedAt.Text = RelativeTime.Since(lastCutoff, DateTimeOffset.Now);
        TasksEmpty.Text = state.IsContractPreview ? "Tarefas ilustrativas para avaliar o layout." : "A API atual ainda não envia tarefas do dia.";
        PunchesEmpty.Text = state.IsContractPreview ? "Batidas ilustrativas para avaliar o layout." : "A API atual ainda não envia os horários das batidas.";
        TasksList.ItemsSource = state.IsContractPreview ? new[]
        {
            new TaskRow("Revisão do projeto", "09:10–11:30 · 2h20"),
            new TaskRow("Alinhamento da equipe", "13:00–14:15 · 1h15")
        } : [];
        TasksEmpty.Visibility = state.IsContractPreview ? Visibility.Collapsed : Visibility.Visible;
        PunchesList.ItemsSource = state.IsContractPreview ? new[]
        {
            new PunchRow("08:05", "Entrada"),
            new PunchRow("12:00", "Saída para intervalo"),
            new PunchRow("13:00", "Retorno")
        } : [];
        PunchesEmpty.Visibility = state.IsContractPreview ? Visibility.Collapsed : Visibility.Visible;
        PunchesCard.Visibility = state.ReferenceName == "Meta" ? Visibility.Collapsed : Visibility.Visible;
    }
    private sealed record TaskRow(string Name, string Duration);
    private sealed record PunchRow(string Time, string Label);

    private void ApplyNotices(IReadOnlyList<Notice> notices)
    {
        var now = DateTimeOffset.Now;
        NoticesList.ItemsSource = notices.Take(10).Select(n => new NoticeRow(
            n.Id, n.Read ? "Aviso" : "Novo aviso", n.Message, RelativeTime.Short(n.CreatedAt, now),
            n.HasIssues ? "\uE7BA" : "\uE7F4",
            new SolidColorBrush((Color)ColorConverter.ConvertFromString(n.Id == selectedNoticeId ? "#35EB641D" : n.Read ? "#00FFFFFF" : "#17EB641D")))).ToArray();
        NoticesEmpty.Visibility = notices.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        ReadAllButton.Visibility = notices.Any(n => !n.Read) ? Visibility.Visible : Visibility.Collapsed;
        ReadAllButton.IsEnabled = true;
        if (selectedNoticeId is not null && notices.Any(n => n.Id == selectedNoticeId))
            ShowNotices();
    }
    private sealed record NoticeRow(Guid Id, string Title, string Message, string Time, string Icon, System.Windows.Media.Brush Background);

    private async Task PollAsync()
    {
        UpdatedAt.Text = RelativeTime.Since(lastCutoff, DateTimeOffset.Now);
        if (session?.UserId is null) return;
        try { await delivery!.PollAsync(ShowToast); await LoadAsync(); }
        catch (Exception) { /* Next poll retries transport failures; the durable ledger prevents duplicates. */ }
    }
    private void ShowToast(Notice notice) => new ToastContentBuilder()
        .AddArgument("noticeId", notice.Id.ToString("D")).AddText("CEP Horas").AddText(notice.Message)
        .AddAppLogoOverride(new Uri("file:///" + Path.Combine(AppContext.BaseDirectory, "Assets", "conceito.png").Replace('\\', '/')))
        .Show();
    private async void RefreshClick(object sender, RoutedEventArgs e) => await RefreshAsync();
    private async Task RefreshAsync()
    {
        if (session?.UserId is null) return;
        try
        {
            var refreshed = await today!.RefreshAsync();
            await LoadAsync();
            if (!refreshed) DifferenceDetail.Text = "Atualização pessoal disponível após T5 da API.";
        }
        catch (Exception error) { DifferencePhrase.Text = $"Atualização falhou: {error.Message}"; }
    }
    private async void ReadAllClick(object sender, RoutedEventArgs e)
    {
        if (delivery is null) return;
        ReadAllButton.IsEnabled = false;
        try { await delivery.MarkAllReadAsync(); await LoadAsync(); }
        catch (Exception error) { DifferencePhrase.Text = $"Não foi possível marcar avisos: {error.Message}"; ReadAllButton.IsEnabled = true; ShowToday(); }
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

using System.Diagnostics;
using System.Windows;
using System.Windows.Threading;
using Microsoft.Toolkit.Uwp.Notifications;

namespace CepHoras.App;

public partial class MainWindow : Window
{
    private readonly ApiSession session;
    private readonly ITodayService today;
    private readonly NotificationDelivery delivery;
    private readonly AppUpdater updater = new();
    private readonly string directory;
    private readonly System.Windows.Forms.NotifyIcon tray;
    private readonly DispatcherTimer poll = new() { Interval = TimeSpan.FromSeconds(60) };
    private readonly DispatcherTimer updateTimer = new() { Interval = TimeSpan.FromHours(6) };
    private bool exiting;
    private DateTimeOffset? lastCutoff;
    private Guid? selectedNoticeId;

    internal MainWindow(ApiSession session, string directory)
    {
        InitializeComponent();
        this.session = session;
        this.directory = directory;
        today = new CurrentTodayService(session);
        delivery = new NotificationDelivery(session, directory);
        tray = new System.Windows.Forms.NotifyIcon { Icon = System.Drawing.SystemIcons.Information, Text = "CEP Horas", Visible = true, ContextMenuStrip = new System.Windows.Forms.ContextMenuStrip() };
        tray.ContextMenuStrip.Items.Add("Abrir", null, (_, _) => Open());
        tray.ContextMenuStrip.Items.Add("Atualizar", null, async (_, _) => await RefreshAsync());
        var startup = new System.Windows.Forms.ToolStripMenuItem("Iniciar com o Windows") { Checked = StartupRegistration.IsEnabled(directory), CheckOnClick = true };
        startup.CheckedChanged += (_, _) => StartupRegistration.SetEnabled(directory, startup.Checked);
        tray.ContextMenuStrip.Items.Add(startup);
        tray.ContextMenuStrip.Items.Add("Sair da conta", null, async (_, _) => await LogoutAsync());
        tray.ContextMenuStrip.Items.Add("Fechar o app", null, (_, _) => Exit());
        tray.DoubleClick += (_, _) => Open();
        ToastNotificationManagerCompat.OnActivated += args => Dispatcher.BeginInvoke(() =>
        {
            var values = ToastArguments.Parse(args.Argument);
            if (values.TryGetValue("noticeId", out var value) && Guid.TryParse(value, out var id)) selectedNoticeId = id;
            Open(); _ = LoadAsync();
        });
        poll.Tick += async (_, _) => await PollAsync();
        updateTimer.Tick += async (_, _) => await updater.CheckAsync();
        poll.Start(); updateTimer.Start();
        _ = InitializeAsync(); // Also restore when started in the tray.
        try { StartupRegistration.Apply(directory); }
        catch (Exception error) when (error is UnauthorizedAccessException or System.Security.SecurityException) { }
        ShowLegacyNoticeOnce();
        _ = updater.CheckAsync();
    }

    private async Task InitializeAsync()
    {
        if (session.UserId is not null) { await LoadAsync(); return; }
        try
        {
            if (await session.RestoreAsync()) { ShowDashboard(); await LoadAsync(); }
        }
        catch (Exception error) { LoginError.Text = $"Não foi possível retomar a sessão: {error.Message}"; }
    }

    private async void LoginClick(object sender, RoutedEventArgs e)
    {
        LoginButton.IsEnabled = false; LoginError.Text = "";
        try { await session.LoginAsync(EmailBox.Text, PasswordBox.Password); PasswordBox.Clear(); ShowDashboard(); await LoadAsync(); }
        catch (Exception error) { LoginError.Text = $"Não foi possível entrar: {error.Message}"; }
        finally { LoginButton.IsEnabled = true; }
    }

    private void ShowDashboard()
    {
        UserName.Text = session.DisplayName ?? "";
        LoginPanel.Visibility = Visibility.Collapsed;
        Dashboard.Visibility = Visibility.Visible;
    }

    private async Task LoadAsync()
    {
        if (session.UserId is null) return;
        try
        {
            var state = await today.LoadAsync();
            TodaySummary.Text = state.Summary;
            TodayDifference.Text = state.Difference;
            TasksText.Text = state.Tasks;
            lastCutoff = state.Cutoff;
            UpdatedAt.Text = RelativeTime.Since(lastCutoff, DateTimeOffset.Now);
            var notices = await delivery.RecentAsync();
            SelectedNotice.Text = notices.FirstOrDefault(n => n.Id == selectedNoticeId)?.Message ?? "";
            NoticesList.ItemsSource = notices.Take(5).Select(n => n.Message).ToArray();
        }
        catch (Exception error) { TodayDifference.Text = $"Não foi possível consultar a API: {error.Message}"; }
    }

    private async Task PollAsync()
    {
        UpdatedAt.Text = RelativeTime.Since(lastCutoff, DateTimeOffset.Now);
        if (session.UserId is null) return;
        try { await delivery.PollAsync(ShowToast); await LoadAsync(); }
        catch (Exception) { /* Next poll retries transport failures; the durable ledger prevents duplicates. */ }
    }

    private void ShowToast(Notice notice)
    {
        new ToastContentBuilder().AddArgument("noticeId", notice.Id.ToString("D"))
            .AddText("CEP Horas").AddText(notice.Message).Show();
    }

    private async void RefreshClick(object sender, RoutedEventArgs e) => await RefreshAsync();
    private async Task RefreshAsync()
    {
        if (session.UserId is null) return;
        try
        {
            if (!await today.RefreshAsync()) TodayDifference.Text = "Atualização pessoal disponível após T5 da API.";
            await LoadAsync();
        }
        catch (Exception error) { TodayDifference.Text = $"Atualização falhou: {error.Message}"; }
    }

    private async void ReadAllClick(object sender, RoutedEventArgs e)
    {
        try { await delivery.MarkAllReadAsync(); await LoadAsync(); }
        catch (Exception error) { TodayDifference.Text = $"Não foi possível marcar avisos: {error.Message}"; }
    }

    private void OpenWebClick(object sender, RoutedEventArgs e) => Process.Start(new ProcessStartInfo("https://cep.lat/") { UseShellExecute = true });

    private async Task LogoutAsync()
    {
        try { await session.LogoutAsync(); }
        catch (Exception) { LoginError.Text = "Conta removida deste PC. Não foi possível confirmar a revogação na API."; }
        Dashboard.Visibility = Visibility.Collapsed; LoginPanel.Visibility = Visibility.Visible;
        Open();
    }

    private void ShowLegacyNoticeOnce()
    {
        var marker = Path.Combine(directory, "legacy-msi-notice-shown");
        if (File.Exists(marker) || !LegacyMsiDetector.IsInstalled()) return;
        File.WriteAllText(marker, "1");
        System.Windows.MessageBox.Show("Existe uma versão antiga do CEP Horas neste computador. Peça à TI para removê-la.", "CEP Horas", MessageBoxButton.OK, MessageBoxImage.Information);
    }

    private void Open() { Show(); WindowState = WindowState.Normal; Activate(); }
    private void Exit() { exiting = true; Close(); }
    protected override void OnClosing(System.ComponentModel.CancelEventArgs e)
    {
        if (!exiting) { e.Cancel = true; Hide(); return; }
        tray.Visible = false; tray.Dispose(); poll.Stop(); updateTimer.Stop();
        base.OnClosing(e);
        System.Windows.Application.Current.Shutdown();
    }
}

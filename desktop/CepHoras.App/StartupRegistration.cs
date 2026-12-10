using Microsoft.Win32;

namespace CepHoras.App;

internal static class StartupRegistration
{
    private const string Key = @"Software\Microsoft\Windows\CurrentVersion\Run";
#if CEP_LOCAL
    private const string Name = "CepHoras.App.Local";
#else
    private const string Name = "CepHoras.App";
#endif
    private const string Disabled = "startup.disabled";
    internal static bool IsEnabled(string directory) => !File.Exists(Path.Combine(directory, Disabled));

    internal static void SetEnabled(string directory, bool enabled)
    {
        Directory.CreateDirectory(directory);
        if (enabled) File.Delete(Path.Combine(directory, Disabled));
        else File.WriteAllText(Path.Combine(directory, Disabled), "0");
        Apply(directory);
    }

    internal static void Apply(string directory, bool duringInstall = false)
    {
        using var key = Registry.CurrentUser.CreateSubKey(Key);
        if (IsEnabled(directory) && (duringInstall || IsInstalled()))
        {
            var exe = Path.Combine(AppContext.BaseDirectory, "CepHoras.App.exe");
            key.SetValue(Name, $"\"{exe}\" --background");
        }
        else key.DeleteValue(Name, false);
    }

    internal static void Remove()
    {
        using var key = Registry.CurrentUser.CreateSubKey(Key);
        key.DeleteValue(Name, false);
    }

    private static bool IsInstalled() => File.Exists(Path.Combine(Directory.GetParent(AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar))?.FullName ?? "", "sq.version"));
}

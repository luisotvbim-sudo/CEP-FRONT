using System.Runtime.InteropServices;

namespace CepHoras.App;

internal static class LegacyMsiDetector
{
    internal const string UpgradeCode = "{8D0D0DC8-E744-42E7-A57A-20F489145ED8}";
    internal static bool IsInstalled() => IsInstalled((code, index, product) => MsiEnumRelatedProducts(code, 0, index, product));
    internal static bool IsInstalled(Func<string, uint, System.Text.StringBuilder, uint> enumerate)
    {
        var product = new System.Text.StringBuilder(39);
        return enumerate(UpgradeCode, 0, product) == 0;
    }

    [DllImport("msi.dll", EntryPoint = "MsiEnumRelatedProductsW", CharSet = CharSet.Unicode)]
    private static extern uint MsiEnumRelatedProducts(string upgradeCode, uint reserved, uint index, System.Text.StringBuilder productCode);
}

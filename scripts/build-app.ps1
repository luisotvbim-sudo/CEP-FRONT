param(
    [Parameter(Mandatory=$true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
    [string]$PreviousReleaseDir
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$publish = Join-Path $root ".local/app/$Version/publish"
$release = Join-Path $root ".local/app/$Version/release"
$tools = Join-Path $root '.local/tools'
New-Item -ItemType Directory -Force -Path $publish,$release,$tools | Out-Null
if ($PreviousReleaseDir) {
    $previous = (Resolve-Path -LiteralPath $PreviousReleaseDir).Path
    $full = @(Get-ChildItem -LiteralPath $previous -File -Filter 'Conceito.CepHoras-*-stable-full.nupkg')
    if ($full.Count -ne 1) { throw 'A pasta anterior deve conter exatamente um pacote completo stable.' }
    Copy-Item -LiteralPath $full[0].FullName -Destination $release
    $manifest = Join-Path $previous 'releases.stable.json'
    if (Test-Path -LiteralPath $manifest) { Copy-Item -LiteralPath $manifest -Destination $release }
}
dotnet publish (Join-Path $root 'desktop/CepHoras.App/CepHoras.App.csproj') -c Release -r win-x64 --self-contained true -p:Version=$Version -o $publish
if ($LASTEXITCODE -ne 0) { throw 'Falha no publish do app.' }
$vpk = Join-Path $tools 'vpk.exe'
if (-not (Test-Path $vpk)) {
    dotnet tool install vpk --version 1.2.161 --tool-path $tools
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar vpk.' }
}
& $vpk pack --packId Conceito.CepHoras --packVersion $Version --packDir $publish --mainExe CepHoras.App.exe --packTitle 'CEP Horas' --icon (Join-Path $root 'desktop/CepHoras.App/Assets/conceito.ico') --channel stable --runtime win-x64 --outputDir $release
if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar instalador Velopack.' }
Get-ChildItem -LiteralPath $release -File | Select-Object Name,Length,FullName

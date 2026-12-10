param(
    [Parameter(Mandatory=$true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$publish = Join-Path $root ".local/app/$Version/publish"
$release = Join-Path $root ".local/app/$Version/release"
$tools = Join-Path $root '.local/tools'
New-Item -ItemType Directory -Force -Path $publish,$release,$tools | Out-Null
dotnet publish (Join-Path $root 'desktop/CepHoras.App/CepHoras.App.csproj') -c Release -r win-x64 --self-contained true -p:Version=$Version -o $publish
if ($LASTEXITCODE -ne 0) { throw 'Falha no publish do app.' }
$vpk = Join-Path $tools 'vpk.exe'
if (-not (Test-Path $vpk)) {
    dotnet tool install vpk --version 1.2.161 --tool-path $tools
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar vpk.' }
}
& $vpk pack --packId Conceito.CepHoras --packVersion $Version --packDir $publish --mainExe CepHoras.App.exe --packTitle 'CEP Horas' --channel stable --runtime win-x64 --outputDir $release
if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar instalador Velopack.' }
Get-ChildItem -LiteralPath $release -File | Select-Object Name,Length,FullName

# Gera o instalador da variante LOCAL do app (API https://localhost:18080 do Docker local).
# Instala separado do app real ("CEP Horas (Local)"), confia só no certificado do Docker local e não se atualiza pelo GitHub.
param(
    [Parameter(Mandatory=$true)][string]$CertificatePath,
    [string]$Version = '0.1.0'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList (Resolve-Path -LiteralPath $CertificatePath).Path
$sha = [System.Security.Cryptography.SHA256]::Create()
$thumb = -join ($sha.ComputeHash($cert.RawData) | ForEach-Object { $_.ToString('X2') })
$publish = Join-Path $root ".local/app-local/$Version/publish"
$release = Join-Path $root ".local/app-local/$Version/release"
$tools = Join-Path $root '.local/tools'
New-Item -ItemType Directory -Force -Path $publish,$release,$tools | Out-Null
dotnet publish (Join-Path $root 'desktop/CepHoras.App/CepHoras.App.csproj') -c Release -r win-x64 --self-contained true -p:Version=$Version -p:CepLocal=true -p:CepLocalCertSha256=$thumb -o $publish
if ($LASTEXITCODE -ne 0) { throw 'Falha no publish do app local.' }
$vpk = Join-Path $tools 'vpk.exe'
if (-not (Test-Path $vpk)) {
    dotnet tool install vpk --version 1.2.161 --tool-path $tools
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar vpk.' }
}
& $vpk pack --packId Conceito.CepHoras.Local --packVersion $Version --packDir $publish --mainExe CepHoras.App.exe --packTitle 'CEP Horas (Local)' --icon (Join-Path $root 'desktop/CepHoras.App/Assets/conceito.ico') --channel local --runtime win-x64 --outputDir $release
if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar instalador local.' }
Get-ChildItem -LiteralPath $release -File | Select-Object Name,Length,FullName

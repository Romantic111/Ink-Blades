param([Parameter(Mandatory)][string]$Apk, [Parameter(Mandatory)][string]$Version)
$ErrorActionPreference = 'Stop'
if (!$env:JAVA_HOME) { $env:JAVA_HOME = 'D:\toolchains\jdk-17' }
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { 'D:\toolchains\android-sdk' }
$tools = Get-ChildItem (Join-Path $sdk 'build-tools') -Directory | Sort-Object Name -Descending | Select-Object -First 1
$cert = & (Join-Path $tools.FullName 'apksigner.bat') verify --print-certs $Apk
# 固定已上线版本的公开证书指纹，防止调试密钥重建后无法升级。
if ($LASTEXITCODE -or !($cert -match '^Signer #1 certificate SHA-256 digest: 28f5c2e074e22519c2ab60c2003cca7e95156115e35f4f152f7ca24af80d9f2e$') -or ($cert -match '^Signer #2 ')) {
    throw 'APK signature mismatch'
}
Set-Location -LiteralPath (Split-Path -Parent $Apk)
$info = & (Join-Path $tools.FullName 'aapt.exe') dump badging (Split-Path -Leaf $Apk)
$parts = $Version.Split('.')
$code = [int]$parts[0]*1000000 + [int]$parts[1]*1000 + [int]$parts[2]
if ($LASTEXITCODE -or !$info[0].StartsWith("package: name='com.inkblades.client' versionCode='$code' versionName='$Version' ") -or !($info -match "^native-code: .*arm64-v8a.*armeabi-v7a")) {
    throw 'APK package, version or ABI mismatch'
}
Write-Output "APK verified: $Version ($code)"

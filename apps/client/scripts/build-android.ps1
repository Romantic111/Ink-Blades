param(
    [string] $Keystore = $env:INK_ANDROID_KEYSTORE,
    [string] $KeyAlias = $env:INK_ANDROID_KEY_ALIAS,
    [string] $KeystorePass = $env:INK_ANDROID_KEYSTORE_PASS,
    [switch] $TestSigning
)

$ErrorActionPreference = 'Stop'
if ($TestSigning -and $Keystore) { throw '测试签名与发布签名不能同时指定。' }
if (-not $TestSigning) {
    if (-not $Keystore -or -not $KeyAlias -or -not (Test-Path -LiteralPath $Keystore -PathType Leaf)) {
        throw '发布 APK 需要既有签名证书和别名。请设置 INK_ANDROID_KEYSTORE 与 INK_ANDROID_KEY_ALIAS。仅测试时使用 -TestSigning。'
    }
    $Keystore = (Resolve-Path -LiteralPath $Keystore).Path
}
$clientDir = Split-Path $PSScriptRoot
Set-Location $clientDir

if (Test-Path "$env:USERPROFILE\.cargo\bin") {
    $env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
}

$env:JAVA_HOME = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'D:\toolchains\jdk-17' }
$env:ANDROID_HOME = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { 'D:\toolchains\android-sdk' }
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
if (-not $env:NDK_HOME) {
    $ndkDir = Get-ChildItem "$env:ANDROID_HOME\ndk" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
    if (-not $ndkDir) { throw '未找到 Android NDK，请检查 D:\toolchains\android-sdk\ndk。' }
    $env:NDK_HOME = $ndkDir.FullName
}
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"

# Android 交叉编译期间 Cargo 仍需在 Windows 主机上编译 proc-macro 与 build-script，无 VS 时注入 xwin + rust-lld
$vsWhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$hasVs = (Test-Path $vsWhere) -and (& $vsWhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath)
if (-not $hasVs) {
    $xwin = 'D:\toolchains\xwin'
    $llvm = 'D:\toolchains\llvm\bin'
    $rustSysroot = (& rustc --print sysroot).Trim()
    $rustLld = Join-Path $rustSysroot 'lib\rustlib\x86_64-pc-windows-msvc\bin\rust-lld.exe'
    $lldShimDir = 'D:\toolchains\rust-lld-bin'
    if (-not (Test-Path $lldShimDir)) { New-Item -ItemType Directory -Force $lldShimDir | Out-Null }
    $lldLink = Join-Path $lldShimDir 'lld-link.exe'
    if (Test-Path $rustLld) { Copy-Item $rustLld $lldLink -Force }
    $env:PATH = "$lldShimDir;$llvm;$env:PATH"
    $env:CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER = $lldLink
    $env:CC_x86_64_pc_windows_msvc = Join-Path $llvm 'clang-cl.exe'
    $env:CXX_x86_64_pc_windows_msvc = Join-Path $llvm 'clang-cl.exe'
    $env:AR_x86_64_pc_windows_msvc = Join-Path $llvm 'llvm-lib.exe'
    $env:INCLUDE = "$xwin\crt\include;$xwin\sdk\include\ucrt;$xwin\sdk\include\um;$xwin\sdk\include\shared"
    $env:LIB = "$xwin\crt\lib\x64;$xwin\sdk\lib\ucrt\x64;$xwin\sdk\lib\um\x64"
}

if (-not $env:CARGO_TARGET_DIR) {
    $env:CARGO_TARGET_DIR = 'D:\toolchains\ink-target'
}
New-Item -ItemType Directory -Force $env:CARGO_TARGET_DIR | Out-Null

$androidGen = Join-Path $clientDir 'src-tauri\gen\android'
if (-not (Test-Path $androidGen)) {
    Write-Output 'Initializing Tauri Android project...'
    & pnpm tauri android init
    if ($LASTEXITCODE -ne 0) {
        throw "pnpm tauri android init failed with exit code $LASTEXITCODE."
    }
}

# 允许 HTTP 明文请求以便真机联调本地 server.mjs，并跳过中文路径检查
$gradleProps = Join-Path $androidGen 'gradle.properties'
if (Test-Path $gradleProps) {
    $propsText = Get-Content $gradleProps -Raw
    if ($propsText -notmatch 'android\.overridePathCheck=true') {
        Add-Content -Path $gradleProps -Value "`r`nandroid.overridePathCheck=true"
    }
}
$buildGradle = Join-Path $androidGen 'app\build.gradle.kts'
if (Test-Path $buildGradle) {
    $gradleText = Get-Content $buildGradle -Raw
    if ($gradleText -match 'manifestPlaceholders\["usesCleartextTraffic"\]\s*=\s*"false"') {
        $gradleText = $gradleText -replace 'manifestPlaceholders\["usesCleartextTraffic"\]\s*=\s*"false"', 'manifestPlaceholders["usesCleartextTraffic"] = "true"'
        Set-Content -Path $buildGradle -Value $gradleText -Encoding UTF8
    }
}

Write-Output 'Building Android APK (aarch64 + armv7)...'
& pnpm tauri android build --apk --target aarch64 armv7
if ($LASTEXITCODE -ne 0) {
    throw "pnpm tauri android build failed with exit code $LASTEXITCODE."
}

$apkDir = Join-Path $androidGen 'app\build\outputs\apk\universal\release'
$unsignedApk = Join-Path $apkDir 'app-universal-release-unsigned.apk'
$signedApk = Join-Path $apkDir 'app-universal-release-signed.apk'
$releaseApk = Join-Path $apkDir 'app-universal-release.apk'

if (!(Test-Path $unsignedApk) -and (Test-Path $releaseApk)) { $unsignedApk = $releaseApk }
if (-not (Test-Path $unsignedApk)) {
    throw "未找到产物 APK：$unsignedApk"
}

$buildToolsDir = Get-ChildItem "$env:ANDROID_HOME\build-tools" -Directory | Sort-Object Name -Descending | Select-Object -First 1
$apksigner = Join-Path $buildToolsDir.FullName 'apksigner.bat'
$zipalign = Join-Path $buildToolsDir.FullName 'zipalign.exe'

$alignedApk = Join-Path $apkDir 'app-universal-release-aligned.apk'
& $zipalign -f -p 4 $unsignedApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed.' }

if ($Keystore) {
    if (-not $KeyAlias) { throw 'Specify -KeyAlias when -Keystore is set.' }
    $passArgs = @()
    if ($KeystorePass) {
        $env:INK_APKSIGNER_PASSWORD = $KeystorePass
        $passArgs = @('--ks-pass', 'env:INK_APKSIGNER_PASSWORD')
    }
    try { & $apksigner sign --ks $Keystore --ks-key-alias $KeyAlias @passArgs --out $signedApk $alignedApk }
    finally { Remove-Item Env:INK_APKSIGNER_PASSWORD -ErrorAction SilentlyContinue }
} else {
    $signedApk = Join-Path $apkDir 'app-universal-test-signed.apk'
    $debugKeystore = Join-Path $clientDir 'src-tauri\gen\android\debug.keystore'
    if (-not (Test-Path $debugKeystore)) {
        & "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -keystore $debugKeystore -storepass android -keypass android `
            -alias androiddebugkey -dname 'CN=Android Debug,O=Android,C=US' -keyalg RSA -keysize 2048 -validity 10000
    }
    & $apksigner sign --ks $debugKeystore --ks-key-alias androiddebugkey --ks-pass pass:android --out $signedApk $alignedApk
}
if ($LASTEXITCODE -ne 0) { throw 'apksigner failed.' }

& $apksigner verify --verbose $signedApk
if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
Write-Output "Signed APK ready: $signedApk"

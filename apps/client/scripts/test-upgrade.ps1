param(
    [Parameter(Mandatory)][ValidateSet('exe','msi','apk')][string]$Format,
    [Parameter(Mandatory)][string]$Old,
    [Parameter(Mandatory)][string]$New,
    [string]$Emulator,
    [switch]$Isolated
)
$ErrorActionPreference = 'Stop'
if (!$Isolated) { throw '仅可在一次性 Windows 测试系统或 Android 模拟器上使用 -Isolated。' }
$Old = (Resolve-Path -LiteralPath $Old).Path
$New = (Resolve-Path -LiteralPath $New).Path
$meta = Get-Content -Encoding UTF8 -Raw (Join-Path $PSScriptRoot '../../../Ink & Blades-服务器/client-releases.json') | ConvertFrom-Json
$kind = if ($Format -eq 'apk') { 'android' } else { 'windows' }
$suffix = @{exe='x64-setup.exe';msi='x64_zh-CN.msi';apk='android.apk'}[$Format]
$oldName = 'InkBlades_' + $meta.previousPlatformVersions.$kind + '_' + $suffix
$newName = 'InkBlades_' + $meta.platformVersions.$kind + '_' + $suffix
if ((Split-Path $Old -Leaf) -ne $oldName -or (Split-Path $New -Leaf) -ne $newName) { throw '需要相邻两个发布版本的原始安装包' }
if ((Get-FileHash -LiteralPath $New).Hash -ne $meta.installers.sha256.$newName) { throw '新包校验失败' }
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$previous = $null
$revisions = git -C $PSScriptRoot log -20 --format=%H -- '../../../Ink & Blades-服务器/client-releases.json'
foreach ($revision in $revisions) {
    $prior = git -C $PSScriptRoot show "${revision}:Ink & Blades-服务器/client-releases.json" | ConvertFrom-Json
    if ($prior.installers.sha256.$oldName) { $previous = $prior; break }
}
if (!$previous) { throw '请使用包含旧版发布清单的完整仓库' }
if ((Get-FileHash -LiteralPath $Old).Hash -ne $previous.installers.sha256.$oldName) { throw '旧包校验失败' }
$app = 'com.inkblades.client'
$state = Join-Path $env:APPDATA "$app\ink-blades-state.json"
if ($Format -eq 'apk') {
    if ($Emulator -notmatch '^emulator-\d+$') { throw '仅支持指定 Android 模拟器' }
    $sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { 'D:\toolchains\android-sdk' }
    $adb = Join-Path $sdk 'platform-tools\adb.exe'
    if ((& $adb -s $Emulator shell getprop ro.kernel.qemu) -ne '1') { throw '未确认模拟器' }
    if (& $adb -s $Emulator shell pm list packages $app) { throw '请使用未安装该应用的模拟器' }
} else {
    $installed = Get-ItemProperty 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue
    if (($installed.DisplayName -match 'InkBlades') -or (Test-Path (Split-Path $state))) { throw '检测到已有安装或用户数据，请使用全新测试系统' }
}
function Install-TestVersion([string]$File,[string]$Version) {
    if ($Format -eq 'apk') {
        $result = & $adb -s $Emulator install -r $File
        if ($LASTEXITCODE -or !($result -match '^Success')) { throw 'APK 安装失败' }
        $details = & $adb -s $Emulator shell dumpsys package $app
        if (!($details -match ('versionName=' + [regex]::Escape($Version) + '$'))) { throw 'APK 版本不匹配' }
    } else {
        $proc = if ($Format -eq 'msi') {
            Start-Process -FilePath msiexec.exe -ArgumentList ('/i "' + $File + '" /qn /norestart') -WindowStyle Hidden -Wait -PassThru
        } else {
            Start-Process -FilePath $File -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
        }
        if ($proc.ExitCode -ne 0) { throw "安装失败 $($proc.ExitCode)" }
        $items = Get-ItemProperty 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue
        if (!($items | Where-Object { $_.DisplayName -match 'InkBlades' -and [version]$_.DisplayVersion -ge [version]$Version -and ([version]$_.DisplayVersion).ToString(3) -eq $Version })) { throw 'Windows 安装版本不匹配' }
    }
}
Install-TestVersion $Old $meta.previousPlatformVersions.$kind
if ((Read-Host '打开旧客户端，用测试账号登录并记住账号，创建本地草稿，记下 UID 和内容，完全退出后输入 READY') -cne 'READY') { throw '未完成旧版准备' }
if ($Format -ne 'apk') { $before = (Get-FileHash -LiteralPath $state).Hash }
Install-TestVersion $New $meta.platformVersions.$kind
if ($Format -ne 'apk' -and (Get-FileHash -LiteralPath $state).Hash -ne $before) { throw '安装期间本地存储发生改变' }
if ((Read-Host '重新打开客户端，确认未要求登录、UID 相同、草稿内容完整后输入 PASS') -cne 'PASS') { throw '升级后验证未通过' }
Write-Output "$oldName -> $newName 覆盖安装及人工复核通过"

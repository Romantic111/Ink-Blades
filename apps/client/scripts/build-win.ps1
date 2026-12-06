param(
    [ValidateSet('msi', 'nsis', 'all')]
    [string] $Bundles = 'all'
)

$ErrorActionPreference = 'Stop'
$clientDir = Split-Path $PSScriptRoot
Set-Location $clientDir

# 注入 Cargo 与工具链路径
if (Test-Path "$env:USERPROFILE\.cargo\bin") {
    $env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
}

$vsWhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$hasVs = (Test-Path $vsWhere) -and (& $vsWhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath)

if (-not $hasVs) {
    $xwin = 'D:\toolchains\xwin'
    $llvm = 'D:\toolchains\llvm\bin'
    if (-not (Test-Path $xwin) -or -not (Test-Path $llvm)) {
        throw '未检测到 Visual Studio C++ 构建工具，且 D:\toolchains\xwin 或 D:\toolchains\llvm\bin 不完整。'
    }
    # 使用 Rust 工具链自带的官方 rust-lld.exe 作为 MSVC lld-link 链接器
    $rustSysroot = (& rustc --print sysroot).Trim()
    $rustLld = Join-Path $rustSysroot 'lib\rustlib\x86_64-pc-windows-msvc\bin\rust-lld.exe'
    if (-not (Test-Path $rustLld)) {
        throw "未找到官方 rust-lld.exe：$rustLld"
    }
    $lldShimDir = 'D:\toolchains\rust-lld-bin'
    New-Item -ItemType Directory -Force $lldShimDir | Out-Null
    $lldLink = Join-Path $lldShimDir 'lld-link.exe'
    Copy-Item $rustLld $lldLink -Force
    # 使用 llvm-mingw 中真正的 clang-23.exe 作为 clang-cl.exe（须位于 $llvm 以匹配 ../lib/clang 资源目录）
    $clangReal = Get-ChildItem $llvm -Filter 'clang-*.exe' | Where-Object { $_.Name -match '^clang-\d+\.exe$' } | Select-Object -First 1
    if (-not $clangReal) { throw "未在 $llvm 中找到 clang-NN.exe。" }
    $clangCl = Join-Path $llvm 'clang-cl.exe'
    Copy-Item $clangReal.FullName $clangCl -Force
    Remove-Item (Join-Path $lldShimDir 'clang-cl.exe') -ErrorAction SilentlyContinue

    $env:PATH = "$lldShimDir;$llvm;$env:PATH"
    $env:CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER = $lldLink
    $env:CC_x86_64_pc_windows_msvc = $clangCl
    $env:CXX_x86_64_pc_windows_msvc = $clangCl
    $env:AR_x86_64_pc_windows_msvc = 'llvm-lib.exe'
    $env:RC = 'llvm-rc.exe'
    $env:INCLUDE = "$xwin\crt\include;$xwin\sdk\include\ucrt;$xwin\sdk\include\um;$xwin\sdk\include\shared"
    $env:LIB = "$xwin\crt\lib\x64;$xwin\sdk\lib\ucrt\x64;$xwin\sdk\lib\um\x64"
    $env:CL = '/imsvc "' + "$xwin\crt\include" + '" /imsvc "' + "$xwin\sdk\include\ucrt" + '" /imsvc "' + "$xwin\sdk\include\um" + '" /imsvc "' + "$xwin\sdk\include\shared" + '"'
}

# 将 Cargo 编译目录放到纯 ASCII 路径，规避含中文/特殊 ACL 路径下子进程触发 0xC0000142
if (-not $env:CARGO_TARGET_DIR) {
    $env:CARGO_TARGET_DIR = 'D:\toolchains\ink-target'
}
New-Item -ItemType Directory -Force $env:CARGO_TARGET_DIR | Out-Null

$bundleArg = if ($Bundles -eq 'all') { 'msi,nsis' } else { $Bundles }
Write-Output "Building Windows installer (bundles=$bundleArg, targetDir=$env:CARGO_TARGET_DIR)..."
& pnpm tauri build --bundles $bundleArg
if ($LASTEXITCODE -ne 0) {
    throw "pnpm tauri build failed with exit code $LASTEXITCODE."
}

$msiSource = Get-ChildItem (Join-Path $env:CARGO_TARGET_DIR 'release\bundle\msi') -Filter '*.msi' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($msiSource) {
    $outMsiDir = Join-Path $clientDir 'src-tauri\target\release\bundle\msi'
    New-Item -ItemType Directory -Force $outMsiDir | Out-Null
    Copy-Item $msiSource.FullName (Join-Path $outMsiDir $msiSource.Name) -Force
    Write-Output "MSI_READY: $(Join-Path $outMsiDir $msiSource.Name)"
}

$exeSource = Get-ChildItem (Join-Path $env:CARGO_TARGET_DIR 'release\bundle\nsis') -Filter '*.exe' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($exeSource) {
    $outExeDir = Join-Path $clientDir 'src-tauri\target\release\bundle\nsis'
    New-Item -ItemType Directory -Force $outExeDir | Out-Null
    Copy-Item $exeSource.FullName (Join-Path $outExeDir $exeSource.Name) -Force
    Write-Output "EXE_READY: $(Join-Path $outExeDir $exeSource.Name)"
}

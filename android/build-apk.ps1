param(
    [Parameter(Mandatory)] [string] $Jdk,
    [Parameter(Mandatory)] [string] $Platform,
    [Parameter(Mandatory)] [string] $BuildTools,
    [string] $Keystore,
    [string] $KeyAlias
)

$ErrorActionPreference = 'Stop'
$jdkBin = Join-Path (Resolve-Path -LiteralPath $Jdk).Path 'bin'
$androidJar = Join-Path (Resolve-Path -LiteralPath $Platform).Path 'android.jar'
$tools = (Resolve-Path -LiteralPath $BuildTools).Path
$env:JAVA_HOME = Split-Path $jdkBin
$repo = Split-Path $PSScriptRoot
$build = Join-Path $PSScriptRoot 'build'
$dist = Join-Path $PSScriptRoot 'dist'
$assets = Join-Path $build 'assets'
$drawable = Join-Path $build 'res/drawable-nodpi'
$classes = Join-Path $build ('classes-' + [guid]::NewGuid().ToString('N'))
$dex = Join-Path $build 'dex'
New-Item -ItemType Directory -Force $assets,$drawable,$classes,$dex,$dist | Out-Null

function Invoke-BuildTool([string] $Program, [string[]] $Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$(Split-Path $Program -Leaf) failed with exit code $LASTEXITCODE."
    }
}

Copy-Item -LiteralPath (Join-Path $repo 'desktop/site.json') -Destination $assets -Force
Copy-Item -LiteralPath (Join-Path $repo 'Ink & Blades-前端源码/public/ink-blades-logo.png') `
    -Destination (Join-Path $drawable 'ink_blades.png') -Force

$manifest = Join-Path $PSScriptRoot 'AndroidManifest.xml'
$compiled = Join-Path $build 'resources.zip'
$unsigned = Join-Path $build 'unsigned.apk'
$aligned = Join-Path $build 'aligned.apk'
Invoke-BuildTool (Join-Path $tools 'aapt2.exe') @('compile', '--dir', (Join-Path $build 'res'), '-o', $compiled)
Invoke-BuildTool (Join-Path $tools 'aapt2.exe') @('link', '--manifest', $manifest, '-I', $androidJar, '-A', $assets, '-o', $unsigned, $compiled)
Invoke-BuildTool (Join-Path $jdkBin 'javac.exe') @('--release', '8', '-encoding', 'UTF-8', '-cp', $androidJar, '-d', $classes, (Join-Path $PSScriptRoot 'MainActivity.java'))
$classFiles = Get-ChildItem -LiteralPath $classes -Recurse -Filter '*.class' | Select-Object -ExpandProperty FullName
Invoke-BuildTool (Join-Path $tools 'd8.bat') (@('--lib', $androidJar, '--min-api', '26', '--output', $dex) + $classFiles)
Invoke-BuildTool (Join-Path $jdkBin 'jar.exe') @('--update', '--file', $unsigned, '-C', $dex, 'classes.dex')
Invoke-BuildTool (Join-Path $tools 'zipalign.exe') @('-f', '4', $unsigned, $aligned)

$version = (Select-Xml -LiteralPath $manifest -XPath '/manifest/@android:versionName' `
    -Namespace @{android = 'http://schemas.android.com/apk/res/android'}).Node.Value
$apksigner = Join-Path $tools 'apksigner.bat'
if ($Keystore) {
    if (!$KeyAlias) { throw 'Specify -KeyAlias with -Keystore.' }
    $apk = Join-Path $dist "Ink-Blades-$version.apk"
    $signArgs = @('--ks', (Resolve-Path -LiteralPath $Keystore).Path, '--ks-key-alias', $KeyAlias)
} else {
    $debugKeystore = Join-Path $build 'debug.keystore'
    if (!(Test-Path -LiteralPath $debugKeystore)) {
        Invoke-BuildTool (Join-Path $jdkBin 'keytool.exe') @(
            '-genkeypair', '-keystore', $debugKeystore, '-storepass', 'android', '-keypass', 'android',
            '-alias', 'androiddebugkey', '-dname', 'CN=Android Debug,O=Android,C=US',
            '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000'
        )
    }
    $apk = Join-Path $dist "Ink-Blades-$version-test.apk"
    $signArgs = @('--ks', $debugKeystore, '--ks-key-alias', 'androiddebugkey', '--ks-pass', 'pass:android')
}
Invoke-BuildTool $apksigner (@('sign', '--v4-signing-enabled', 'false') + $signArgs + @('--out', $apk, $aligned))
Invoke-BuildTool $apksigner @('verify', '--verbose', $apk)
Invoke-BuildTool (Join-Path $tools 'zipalign.exe') @('-c', '4', $apk)
Write-Output $apk

param(
    [Parameter(Mandatory, ParameterSetName='MSI')] [string] $Wix,
    [Parameter(Mandatory, ParameterSetName='NSIS')] [string] $MakeNsis
)

$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$framework = Split-Path $compiler
$source = Join-Path $PSScriptRoot 'native'
$dist = Join-Path $PSScriptRoot 'dist'
$build = Join-Path $dist 'native'
New-Item -ItemType Directory -Force $build | Out-Null

Add-Type -AssemblyName System.Drawing
$logo = Join-Path (Split-Path $PSScriptRoot) 'apps/client/src/assets/ink-blades-logo.png'
$icon = Join-Path $build 'InkBlades.ico'
$picture = [System.Drawing.Bitmap]::new($logo)
$thumbnail = [System.Drawing.Bitmap]::new($picture, 128, 128)
$png = [IO.MemoryStream]::new()
try {
    $thumbnail.Save($png, [System.Drawing.Imaging.ImageFormat]::Png)
    $writer = [IO.BinaryWriter]::new([IO.File]::Create($icon))
    try {
        $writer.Write([byte[]] @(0,0,1,0,1,0,128,128,0,0,1,0,32,0))
        $writer.Write([int] $png.Length)
        $writer.Write([int] 22)
        $writer.Write($png.ToArray())
    } finally { $writer.Dispose() }
} finally {
    $png.Dispose()
    $thumbnail.Dispose()
    $picture.Dispose()
}

$client = Join-Path $build 'Ink-Blades.exe'
$content = Join-Path $build 'Content'
$contentWxs = Join-Path $build 'content.wxs'
& node (Join-Path $source 'export-content.mjs') $content $contentWxs
if ($LASTEXITCODE) { throw 'Failed to prepare native content.' }
$site = Join-Path $PSScriptRoot 'site.json'
& $compiler /nologo /codepage:65001 /target:winexe /platform:x64 "/out:$client" "/win32icon:$icon" `
    "/resource:$icon,InkBlades.ico" "/resource:$site,site.json" `
    "/reference:$framework/System.Net.Http.dll" "/reference:$framework/System.Web.Extensions.dll" `
    (Join-Path $source 'MainWindow.cs') (Join-Path $source 'Community.cs') (Join-Path $source 'Contest.cs') (Join-Path $source 'Workspace.cs')
if ($LASTEXITCODE -ne 0) { throw "C# compiler failed with exit code $LASTEXITCODE." }

$version = [Reflection.AssemblyName]::GetAssemblyName($client).Version.ToString(3)
if ($Wix) {
    $object = Join-Path $build 'client.wixobj'
    $output = Join-Path $dist "Ink-Blades-Native-Setup-$version-x64.msi"
    & (Join-Path $Wix 'candle.exe') -nologo "-dClient=$client" "-dVersion=$version" -out $object (Join-Path $source 'client.wxs')
    if ($LASTEXITCODE) { throw 'MSI compilation failed.' }
    $assetsObject = Join-Path $build 'content.wixobj'
    & (Join-Path $Wix 'candle.exe') -nologo "-dContent=$content" -out $assetsObject $contentWxs
    if ($LASTEXITCODE) { throw 'MSI resource compilation failed.' }
    & (Join-Path $Wix 'light.exe') -nologo -ext (Join-Path $Wix 'WixUIExtension.dll') -cultures:zh-cn -out $output $object $assetsObject
    if ($LASTEXITCODE) { throw 'MSI linking failed.' }
    Write-Output $output
    return
}
$nsis = (Resolve-Path -LiteralPath $MakeNsis).Path
$output = Join-Path $dist "Ink-Blades-Native-Setup-$version-x64.exe"
& $nsis /INPUTCHARSET UTF8 "/DOUTPUT=$output" "/DCLIENT=$client" "/DCONTENT=$content" "/DICON=$icon" "/DVERSION=$version" (Join-Path $source 'installer.nsi')
if ($LASTEXITCODE -ne 0) { throw "NSIS failed with exit code $LASTEXITCODE." }
Write-Output $output

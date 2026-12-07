$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$RequiredDlls = @(
    "Microsoft.Web.WebView2.Core.dll",
    "Microsoft.Web.WebView2.WinForms.dll",
    "WebView2Loader.dll"
)

$missingDll = $false
foreach ($dll in $RequiredDlls) {
    if (-not (Test-Path (Join-Path $RootDir $dll))) {
        $missingDll = $true
        break
    }
}

if ($missingDll) {
    Write-Host "Fetching Microsoft.Web.WebView2 1.0.2420.47 from NuGet..."
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $tempRoot = Join-Path $env:TEMP ("wv2_nuget_" + [Guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Force -Path $tempRoot | Out-Null
    try {
        $zipPath = Join-Path $tempRoot "webview2.zip"
        $extractDir = Join-Path $tempRoot "pkg"
        $nugetUrl = "https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/1.0.2420.47"
        Invoke-WebRequest -Uri $nugetUrl -OutFile $zipPath -UseBasicParsing
        Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force

        Copy-Item (Join-Path $extractDir "lib\net45\Microsoft.Web.WebView2.Core.dll") $RootDir -Force
        Copy-Item (Join-Path $extractDir "lib\net45\Microsoft.Web.WebView2.WinForms.dll") $RootDir -Force
        Copy-Item (Join-Path $extractDir "runtimes\win-x64\native\WebView2Loader.dll") $RootDir -Force
        Write-Host "WebView2 DLLs installed to $RootDir"
    }
    finally {
        if (Test-Path $tempRoot) {
            Remove-Item -Path $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    throw "C# compiler not found at $csc (.NET Framework 4.x x64 required)."
}

$srcFile = Join-Path $RootDir "overlay\AntigravityOverlay.cs"
$outExe = Join-Path $RootDir "AntigravityOverlay.exe"
$coreDll = Join-Path $RootDir "Microsoft.Web.WebView2.Core.dll"
$winFormsDll = Join-Path $RootDir "Microsoft.Web.WebView2.WinForms.dll"

$running = Get-Process -Name "AntigravityOverlay" -ErrorAction SilentlyContinue | Where-Object {
    try {
        $_.Path -and [string]::Equals($_.Path, $outExe, [System.StringComparison]::OrdinalIgnoreCase)
    } catch {
        $false
    }
}
if ($running) {
    Write-Host "Stopping running AntigravityOverlay process before compilation..."
    $running | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 300
}

Write-Host "Compiling AntigravityOverlay.exe..."
& $csc /nologo /utf8output /codepage:65001 /platform:x64 /target:winexe /optimize+ `
    "/out:$outExe" `
    "/r:$coreDll" `
    "/r:$winFormsDll" `
    /r:System.Drawing.dll `
    /r:System.Windows.Forms.dll `
    $srcFile

if ($LASTEXITCODE -ne 0) {
    throw "csc.exe compilation failed with exit code $LASTEXITCODE"
}

Write-Host "Build succeeded: $outExe"

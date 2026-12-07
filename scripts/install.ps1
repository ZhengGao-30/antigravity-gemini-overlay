param(
    [switch]$SkipAutoStart,
    [switch]$NoLaunch
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$ExePath = Join-Path $RootDir "AntigravityOverlay.exe"

$needsBuild = -not (Test-Path $ExePath)
foreach ($dll in @("Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll", "WebView2Loader.dll")) {
    if (-not (Test-Path (Join-Path $RootDir $dll))) {
        $needsBuild = $true
    }
}

if ($needsBuild) {
    & (Join-Path $PSScriptRoot "build.ps1")
}

$appCandidates = @(
    "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe",
    "$env:LOCALAPPDATA\Programs\Antigravity\Antigravity.exe",
    "$env:ProgramFiles\Antigravity\Antigravity.exe"
)
$antigravityExe = $appCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $antigravityExe) {
    throw "Antigravity.exe not found under $env:LOCALAPPDATA\Programs\. Please install Antigravity first."
}

$backupDir = Join-Path $RootDir "backup_shortcuts"
if (-not (Test-Path $backupDir)) {
    New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
}

$desktopLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "Antigravity.lnk"
$startMenuLnk = Join-Path ([Environment]::GetFolderPath("Programs")) "Antigravity.lnk"
$desktopBackup = Join-Path $backupDir "Desktop_Antigravity.lnk"
$startMenuBackup = Join-Path $backupDir "StartMenu_Antigravity.lnk"

if ((Test-Path $desktopLnk) -and (-not (Test-Path $desktopBackup))) {
    Copy-Item -Path $desktopLnk -Destination $desktopBackup
    Write-Host "Backed up original Desktop shortcut to $desktopBackup"
}
if ((Test-Path $startMenuLnk) -and (-not (Test-Path $startMenuBackup))) {
    Copy-Item -Path $startMenuLnk -Destination $startMenuBackup
    Write-Host "Backed up original Start Menu shortcut to $startMenuBackup"
}

$shell = New-Object -ComObject WScript.Shell
foreach ($lnkPath in @($desktopLnk, $startMenuLnk)) {
    $parentDir = Split-Path -Parent $lnkPath
    if (-not (Test-Path $parentDir)) {
        New-Item -ItemType Directory -Force -Path $parentDir | Out-Null
    }
    $sc = $shell.CreateShortcut($lnkPath)
    $sc.TargetPath = $ExePath
    $sc.WorkingDirectory = $RootDir
    $sc.IconLocation = "$antigravityExe,0"
    $sc.Description = "Antigravity (Gemini Catgirl Overlay)"
    $sc.Save()
    Write-Host "Updated shortcut: $lnkPath"
}

if (-not $SkipAutoStart) {
    $runPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
    if (-not (Test-Path $runPath)) {
        New-Item -Path $runPath -Force | Out-Null
    }
    $runCmd = '"' + $ExePath + '" --no-launch'
    Set-ItemProperty -Path $runPath -Name "AntigravityGeminiOverlay" -Value $runCmd -Type String
    Write-Host "Enabled Windows auto-start resident guardian: $runCmd"
}

if (-not $NoLaunch) {
    $runningOverlay = Get-Process -Name "AntigravityOverlay" -ErrorAction SilentlyContinue
    if (-not $runningOverlay) {
        Start-Process -FilePath $ExePath -ArgumentList "--no-launch" -WorkingDirectory $RootDir
        Write-Host "Started AntigravityOverlay resident guardian in system tray."
    } else {
        Write-Host "AntigravityOverlay is already running."
    }
}

Write-Host "Installation complete. Double-click the Antigravity shortcut or open Antigravity anytime."

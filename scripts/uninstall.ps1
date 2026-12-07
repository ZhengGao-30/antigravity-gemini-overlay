$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot

$running = Get-Process -Name "AntigravityOverlay" -ErrorAction SilentlyContinue
if ($running) {
    Write-Host "Stopping AntigravityOverlay..."
    $running | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 300
}

$runPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
if (Test-Path $runPath) {
    $existing = Get-ItemProperty -Path $runPath -Name "AntigravityGeminiOverlay" -ErrorAction SilentlyContinue
    if ($existing) {
        Remove-ItemProperty -Path $runPath -Name "AntigravityGeminiOverlay" -ErrorAction SilentlyContinue
        Write-Host "Removed Windows auto-start entry: AntigravityGeminiOverlay"
    }
}

$backupDir = Join-Path $RootDir "backup_shortcuts"
$desktopBackup = Join-Path $backupDir "Desktop_Antigravity.lnk"
$startMenuBackup = Join-Path $backupDir "StartMenu_Antigravity.lnk"

$desktopTarget = Join-Path ([Environment]::GetFolderPath("Desktop")) "Antigravity.lnk"
$startMenuTarget = Join-Path ([Environment]::GetFolderPath("Programs")) "Antigravity.lnk"

if (Test-Path $desktopBackup) {
    Copy-Item -Path $desktopBackup -Destination $desktopTarget -Force
    Write-Host "Restored Desktop shortcut: $desktopTarget"
}
if (Test-Path $startMenuBackup) {
    Copy-Item -Path $startMenuBackup -Destination $startMenuTarget -Force
    Write-Host "Restored Start Menu shortcut: $startMenuTarget"
}

Write-Host "Uninstall complete. Antigravity binaries were never modified."

# Copyright 2026 erf81
# SPDX-License-Identifier: Apache-2.0

<#
.SYNOPSIS
  Clean Uninstaller Helper for Quiet Trigger by VAYRO.
  - Removes HKCU auto-start Run entry so no orphan startup entry remains (BUG-011).
  - Stops running QuietTriggerHelper.exe and app-scoped bundled bridge node.exe gracefully.
  - Optionally removes the Photoshop UXP plugin via official Adobe UPIA.
  - Preserves user settings/themes/favorites by default unless -RemoveUserData is explicitly passed.
  - Never touches unrelated Adobe files, unrelated Node.js processes, or user Photoshop documents.
#>
param(
    [switch]$RemovePlugin,
    [switch]$RemoveUserData
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "SilentlyContinue"

# 1. Remove per-user auto-start registry value (BUG-011)
$runKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
if (Test-Path $runKey) {
    Remove-ItemProperty -Path $runKey -Name "VAYRO Quiet Trigger" -ErrorAction SilentlyContinue
}

# 2. Cleanly stop running QuietTriggerHelper.exe and app-scoped bundled runtime\node.exe
$appDir = Split-Path -Parent $PSScriptRoot
$helperExe = Join-Path $appDir "QuietTriggerHelper.exe"
if (Test-Path $helperExe) {
    & $helperExe --stop
    Start-Sleep -Milliseconds 600
}
Get-Process -Name "QuietTriggerHelper" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

$bundledNode = Join-Path $appDir "runtime\node.exe"
if ($appDir) {
    $appNodeProcs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object {
        ($_.ExecutablePath -and $_.ExecutablePath.Equals($bundledNode, [System.StringComparison]::OrdinalIgnoreCase)) -or
        ($_.CommandLine -and $_.CommandLine.IndexOf($appDir, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 -and $_.CommandLine -match 'bridge-server\.js')
    }
    foreach ($np in @($appNodeProcs)) {
        Stop-Process -Id $np.ProcessId -Force -ErrorAction SilentlyContinue
    }
}

# 3. Optional official Adobe UXP plugin removal
if ($RemovePlugin) {
    $upiaCandidates = @(
        "C:\Program Files\Common Files\Adobe\Adobe Desktop Common\RemoteComponents\UPI\UnifiedPluginInstallerAgent\UnifiedPluginInstallerAgent.exe",
        "C:\Program Files\Common Files\Adobe\Adobe Desktop Common\RemoteComponents\UPI\UnifiedPluginInstaller\UnifiedPluginInstallerAgent.exe"
    )
    $upia = $upiaCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($upia) {
        & $upia /remove "Quiet Trigger" | Out-Null
    }
}

# 4. Preserve user data by default; only delete if explicitly requested by the user (BUG-011)
if ($RemoveUserData) {
    $vayroData = Join-Path $env:LOCALAPPDATA "VAYRO\Quiet Trigger"
    if (Test-Path $vayroData) {
        Remove-Item -Path $vayroData -Recurse -Force -ErrorAction SilentlyContinue
    }
    $phspRoot = Join-Path $env:APPDATA "Adobe\UXP\PluginsStorage\PHSP"
    if (Test-Path $phspRoot) {
        foreach ($verDir in @(Get-ChildItem $phspRoot -Directory -ErrorAction SilentlyContinue)) {
            $pluginStorage = Join-Path $verDir.FullName "External\com.zau.photoshop.console"
            if (Test-Path $pluginStorage) {
                Remove-Item -Path $pluginStorage -Recurse -Force -ErrorAction SilentlyContinue
            }
        }
    }
}

exit 0

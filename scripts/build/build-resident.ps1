# Copyright 2026 erf81
# SPDX-License-Identifier: Apache-2.0

<#
.SYNOPSIS
  Compiles companion\tray\ResidentPalette.cs into installer\build\QuietTriggerResident.exe
  using .NET Framework 4.x csc.exe (zero NuGet / SDK dependencies).
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$rootDir = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$srcFile = Join-Path $rootDir "companion\tray\ResidentPalette.cs"
$outDir  = Join-Path $rootDir "installer\build"
$outExe  = Join-Path $outDir "QuietTriggerResident.exe"
$iconIco = Join-Path $rootDir "assets\brand\quiet-trigger\quiet-trigger.ico"

New-Item -ItemType Directory -Path $outDir -Force | Out-Null

$csc = Get-ChildItem "C:\Windows\Microsoft.NET\Framework64\v4.*\csc.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
if (-not $csc) { throw ".NET Framework 4.x csc.exe not found." }
$wpfDir = Join-Path (Split-Path -Parent $csc) "WPF"

$argsList = @(
    "/nologo",
    "/target:winexe",
    "/optimize+",
    "/out:$outExe",
    "/reference:$wpfDir\PresentationFramework.dll",
    "/reference:$wpfDir\PresentationCore.dll",
    "/reference:$wpfDir\WindowsBase.dll",
    "/reference:System.Xaml.dll",
    "/reference:System.Web.Extensions.dll"
)
if (Test-Path $iconIco) { $argsList += "/win32icon:$iconIco" }
$argsList += $srcFile

& $csc @argsList
if ($LASTEXITCODE -ne 0) { throw "csc.exe failed compiling ResidentPalette.cs (exit $LASTEXITCODE)" }

$kb = [Math]::Round((Get-Item $outExe).Length / 1KB, 1)
Write-Host "Compiled $outExe ($kb KB)"

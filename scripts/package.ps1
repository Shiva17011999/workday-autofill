# Builds dist/workday-autofill-v<version>.zip, containing only the files the extension needs.
# manifest.json sits at the root of the zip, which is what the Chrome Web Store and "Load unpacked" expect.
# Entry paths use forward slashes (icons/icon16.png). Windows PowerShell's Compress-Archive writes
# backslashes, which some tools, the Web Store included, can misread.
#
# Usage (from the repository root):  powershell -ExecutionPolicy Bypass -File scripts/package.ps1

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content (Join-Path $root 'manifest.json') -Raw | ConvertFrom-Json).version

$include = @(
  'manifest.json', 'background.js', 'content.js', 'profile-defaults.js',
  'options.html', 'options.css', 'options.js',
  'popup.html', 'popup.css', 'popup.js',
  'icons', 'LICENSE', 'PRIVACY.md'
)

$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
$zipPath = Join-Path $dist "workday-autofill-v$version.zip"
if (Test-Path $zipPath) { Remove-Item -Force $zipPath }

$zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($item in $include) {
    $full = Join-Path $root $item
    $files = if (Test-Path $full -PathType Container) { Get-ChildItem $full -Recurse -File } else { Get-Item $full }
    foreach ($f in $files) {
      $entry = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
      [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $entry, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
  }
} finally {
  $zip.Dispose()
}

Write-Host "Built $zipPath"

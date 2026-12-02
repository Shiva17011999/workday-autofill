# Renders the Chrome Web Store images into docs/store/ with headless Chrome:
#   5 screenshots at 1280x800 and the small promo tile at 440x280.
# They are built from the real extension pages with demo data (tests/store-assets.html),
# so re-run this after changing the UI or the extension's name.
#
# Needs Google Chrome (or Microsoft Edge) and Python 3 for a temporary local web server.
# Headless Chrome's viewport is shorter than its window, so each image is rendered in a taller
# window and cropped to the exact store size.
# Usage (from the repository root):  powershell -ExecutionPolicy Bypass -File scripts/store-assets.ps1

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'docs\store'
New-Item -ItemType Directory -Force $out | Out-Null

$browser = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $browser) { throw 'Google Chrome or Microsoft Edge is required.' }

$port = 8799
$server = Start-Process python -ArgumentList '-m', 'http.server', $port, '--bind', '127.0.0.1' -WorkingDirectory $root -WindowStyle Hidden -PassThru
$profileDir = Join-Path ([IO.Path]::GetTempPath()) ("wda-assets-" + [guid]::NewGuid())
try {
  Start-Sleep -Seconds 2
  $assets = @(
    @{ name = '1-profile';   asset = 'profile'; w = 1280; h = 800 },
    @{ name = '2-fill';      asset = 'fill';    w = 1280; h = 800 },
    @{ name = '3-popup';     asset = 'popup';   w = 1280; h = 800 },
    @{ name = '4-questions'; asset = 'qa';      w = 1280; h = 800 },
    @{ name = '5-privacy';   asset = 'privacy'; w = 1280; h = 800 },
    @{ name = 'promo-tile-440x280'; asset = 'tile'; w = 440; h = 280 }
  )
  foreach ($a in $assets) {
    $file = Join-Path $out "$($a.name).png"
    $url = "http://127.0.0.1:$port/tests/store-assets.html?asset=$($a.asset)"
    # Chrome logs harmless warnings to stderr, so run it as a separate process and ignore them.
    if (Test-Path $file) { Remove-Item -Force $file }
    $raw = Join-Path $out "$($a.name).raw.png"
    $chromeArgs = @('--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
      "--user-data-dir=`"$profileDir`"", "--window-size=$($a.w),$($a.h + 200)", '--virtual-time-budget=8000',
      "--screenshot=`"$raw`"", $url)
    Start-Process $browser -ArgumentList $chromeArgs -Wait -WindowStyle Hidden
    if (-not (Test-Path $raw)) { throw "Chrome didn't write $raw" }
    $img = [System.Drawing.Image]::FromFile($raw)
    try {
      # The Web Store only accepts JPEG or 24-bit PNG (no transparency).
      $bmp = New-Object System.Drawing.Bitmap $a.w, $a.h, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $rect = New-Object System.Drawing.Rectangle 0, 0, $a.w, $a.h
      $g.DrawImage($img, $rect, $rect, [System.Drawing.GraphicsUnit]::Pixel)
      $g.Dispose()
      $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
      $bmp.Dispose()
    } finally { $img.Dispose() }
    Remove-Item -Force $raw
    Write-Host "Saved $file"
  }
} finally {
  Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue
  Remove-Item -Recurse -Force $profileDir -ErrorAction SilentlyContinue
}

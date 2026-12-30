param([string]$Version)
$ErrorActionPreference = 'Stop'; Set-Location $PSScriptRoot/..
if ((Select-String -Path app/NextUp.cs -SimpleMatch "Ver = `"$Version`"").Count -ne 1) { throw "NextUp.cs isn't version $Version" }
New-Item -ItemType Directory -Force out, "z/Next Up for Windows" | Out-Null
bun build --compile --minify --target=bun-windows-x64-baseline --windows-hide-console app/server.mjs --outfile out/nextup-engine.exe; if ($LASTEXITCODE) { throw 'engine' }
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'   # the compiler every Windows PC has, so nothing newer can creep in
function Build($src, $to) { & $csc /nologo /codepage:65001 /target:winexe /optimize /win32icon:app\icon.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll "/out:$to" $src; if ($LASTEXITCODE) { throw 'window' } }
Build 'app\NextUp.cs' 'out\Next Up.exe'
(Get-Content app/NextUp.cs -Raw -Encoding utf8).Replace($Version, '1.4.4') | Set-Content out/old.cs -Encoding utf8
New-Item -ItemType Directory -Force out/older | Out-Null; Build 'out\old.cs' 'out\older\Next Up.exe'   # an older copy, for the test
Copy-Item 'out/Next Up.exe', out/nextup-engine.exe, 'z/Next Up for Windows'; Copy-Item 'app/READ ME FIRST (Windows).txt' 'z/Next Up for Windows/READ ME FIRST.txt'
Compress-Archive -Force 'z/Next Up for Windows' out/Next-Up-for-Windows.zip; Get-ChildItem out

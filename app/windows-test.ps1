param([string]$Version)
Set-Location $PSScriptRoot/..; $fail = 0
function Check($what, $ok, $more = '') { if ($ok) { Write-Host "PASS  $what" } else { Write-Host "FAIL  $what  $more"; $script:fail++ } }
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class U { [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l); }
'@
$dl = Join-Path $env:USERPROFILE Downloads; $home2 = Join-Path $env:LOCALAPPDATA 'Next Up'; New-Item -ItemType Directory -Force $dl | Out-Null
$vdj = Join-Path ([Environment]::GetFolderPath('MyDocuments')) VirtualDJ; New-Item -ItemType Directory -Force $vdj | Out-Null; $demo = Get-ChildItem demo -Recurse -Filter database.xml | Select-Object -First 1; Copy-Item -Recurse -Force (Join-Path $demo.DirectoryName '*') $vdj
function Running { (Get-Process 'Next Up' -ErrorAction SilentlyContinue | ForEach-Object Path) -join '; ' }
function WaitFor($path, $s = 60) { for ($i = 0; $i -lt $s; $i++) { if ((Running) -eq $path) { return $true }; Start-Sleep 1 }; $false }
# 1. somebody already on the real 1.4.5, with downloads lying about
gh release download v1.4.5 --repo shaunmac1/nextup --pattern Next-Up-for-Windows.zip --dir $dl
Expand-Archive "$dl/Next-Up-for-Windows.zip" "$dl/Next-Up-for-Windows"
Start-Process "$dl/Next-Up-for-Windows/Next Up for Windows/Next Up.exe"
Check 'the real 1.4.5 opens' (WaitFor "$home2\app-1.4.5\Next Up.exe") (Running); Start-Sleep 4
# 2. they get the new one
Copy-Item out/Next-Up-for-Windows.zip "$dl/Next-Up-for-Windows (1).zip"; Expand-Archive "$dl/Next-Up-for-Windows (1).zip" "$dl/Next-Up-for-Windows (1)"
New-Item -ItemType Directory "$dl/Next Up for Windows (2)" | Out-Null; Copy-Item 'out/Next Up.exe' "$dl/Next Up for Windows (2)"; Set-Content "$dl/Next Up for Windows (2)/my wedding set.mp3" 'mine'
Set-Content "$dl/Next up for windows - my notes.txt" 'mine'
Start-Process "$dl/Next-Up-for-Windows (1)/Next Up for Windows/Next Up.exe"
$new = "$home2\app-$Version\Next Up.exe"; Check 'the new one takes over' (WaitFor $new) (Running)
$h = [IntPtr]::Zero; for ($i = 0; $i -lt 40 -and $h -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 500; $h = [U]::FindWindow('#32770', 'Next Up') }
Check 'it asks before moving anything' ($h -ne [IntPtr]::Zero); Check 'nothing has moved yet' ((Get-ChildItem $dl).Count -eq 6) (Get-ChildItem $dl | Out-String)
[void][U]::PostMessage($h, 0x111, [IntPtr]6, [IntPtr]::Zero); Start-Sleep 12
$left = @(Get-ChildItem $dl | ForEach-Object Name); Check 'only the old copies went' ($left.Count -eq 2 -and $left -contains 'Next Up for Windows (2)' -and $left -contains 'Next up for windows - my notes.txt') ($left -join ' | ')
Check 'a folder with their own music in is left alone' (Test-Path "$dl/Next Up for Windows (2)/my wedding set.mp3")
$bin = (New-Object -ComObject Shell.Application).NameSpace(10).Items().Count; Check 'they are in the Recycle Bin' ($bin -ge 4) "in bin: $bin"
Check 'still running afterwards' ((Running) -eq $new) (Running)
$j = $null; for ($i = 0; $i -lt 20; $i++) { try { $j = (Invoke-WebRequest 'http://127.0.0.1:8787/win?n=3' -UseBasicParsing).Content | ConvertFrom-Json; if ($j.songs) { break } } catch { }; Start-Sleep 1 }
Check 'songs load' ($j.version -eq $Version -and $j.songs -gt 0) "version $($j.version) songs $($j.songs)"
# 3. an older copy is opened by mistake
Get-Process 'Next Up', nextup-engine -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 2
New-Item -ItemType Directory -Force "$env:TEMP/oldnu" | Out-Null; Copy-Item 'out/older/Next Up.exe', out/nextup-engine.exe "$env:TEMP/oldnu"; Start-Process "$env:TEMP/oldnu/Next Up.exe"
Check 'opening an older copy opens the new one' (WaitFor $new) (Running); Check 'the older one did not install itself' (-not (Test-Path "$home2\app-1.4.4"))
$lnk = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Next Up.lnk')).TargetPath; Check 'desktop icon opens the new one' ($lnk -eq $new) $lnk
Check 'no problem file on the desktop' (-not (Test-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Next Up problem.txt')))
Write-Host '--- log'; Get-Content "$home2\window-log.txt"
Get-Process 'Next Up', nextup-engine -ErrorAction SilentlyContinue | Stop-Process -Force
if ($fail) { Write-Host "$fail failed"; exit 1 }

@echo off
chcp 65001 >nul
title Collega Newsky ACARS alla tua app
echo Cerco l'app Newsky sul computer...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$candidati = @();" ^
  "$candidati += Join-Path $env:LOCALAPPDATA 'Programs\Newsky\Newsky.exe';" ^
  "$candidati += Join-Path $env:LOCALAPPDATA 'Newsky\Newsky.exe';" ^
  "$candidati += 'C:\Program Files\Newsky\Newsky.exe';" ^
  "$candidati += 'C:\Program Files (x86)\Newsky\Newsky.exe';" ^
  "$exe = $candidati | Where-Object { Test-Path $_ } | Select-Object -First 1;" ^
  "if (-not $exe) { $trovato = Get-ChildItem -Path $env:LOCALAPPDATA -Filter 'Newsky.exe' -Recurse -Depth 4 -ErrorAction SilentlyContinue | Select-Object -First 1; if ($trovato) { $exe = $trovato.FullName } };" ^
  "if (-not $exe) { Write-Host ''; Write-Host 'Non ho trovato Newsky.exe nelle cartelle abituali.'; Write-Host 'Controlla che l''app ACARS di Newsky sia installata, poi riprova.'; exit 1 };" ^
  "Write-Host ('Trovata: ' + $exe);" ^
  "$base = 'HKCU:\Software\Classes\newsky';" ^
  "New-Item -Path $base -Force | Out-Null;" ^
  "Set-ItemProperty -Path $base -Name '(default)' -Value 'URL:Newsky Protocol';" ^
  "Set-ItemProperty -Path $base -Name 'URL Protocol' -Value '';" ^
  "New-Item -Path ($base + '\DefaultIcon') -Force | Out-Null;" ^
  "Set-ItemProperty -Path ($base + '\DefaultIcon') -Name '(default)' -Value ($exe + ',0');" ^
  "New-Item -Path ($base + '\shell\open\command') -Force | Out-Null;" ^
  "Set-ItemProperty -Path ($base + '\shell\open\command') -Name '(default)' -Value ('\"' + $exe + '\" \"%%1\"');" ^
  "Write-Host '';" ^
  "Write-Host 'Fatto: ora il pulsante Prepara per Newsky della tua app aprira l''app ACARS.';" ^
  "Write-Host 'La prima volta il browser potrebbe chiedere conferma: scegli Apri e, se vuoi, spunta di ricordare la scelta.'"
echo.
pause

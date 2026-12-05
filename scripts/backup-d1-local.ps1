param(
  [string]$ProjectDir    = "C:\Users\gilbe\Documents\CAMUSAT\Projet Warehouse",
  [string]$BackupDir     = "C:\Users\gilbe\Documents\CAMUSAT\Projet Warehouse\backups",
  [string]$NasDir        = "",      # Optionnel : ex. "\\192.168.1.10\Backups\Warehouse" ou "Z:\Backups\Warehouse"
  [int]$LocalRetention   = 30,      # Jours conservés en local
  [int]$NasRetention     = 90       # Jours conservés sur le partage réseau / NAS
)

$ErrorActionPreference = "Stop"
$env:CI = "true"
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$logFile = Join-Path $BackupDir "backup.log"

function Write-Log($msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $msg
  Add-Content -Path $logFile -Value $line -Encoding UTF8
  Write-Host $line
}

try {
  Set-Location $ProjectDir
  $stamp   = Get-Date -Format "yyyy-MM-dd_HHmm"
  $sqlFile = Join-Path $BackupDir "camusat-stock-db_$stamp.sql"
  $zipFile = Join-Path $BackupDir "camusat-stock-db_$stamp.zip"

  Write-Log "Démarrage export D1 camusat-stock-db..."
  $out = & npx wrangler d1 export camusat-stock-db --remote --skip-confirmation --output="$sqlFile" 2>&1
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $sqlFile) -or (Get-Item $sqlFile).Length -eq 0) {
    throw "Échec export Wrangler (code $LASTEXITCODE) : $($out -join ' ')"
  }

  Compress-Archive -Path $sqlFile -DestinationPath $zipFile -Force
  Remove-Item -Path $sqlFile -Force
  $kb = [math]::Round((Get-Item $zipFile).Length / 1KB, 1)
  Write-Log "OK -> Archive locale créée : $(Split-Path $zipFile -Leaf) ($kb Ko)"

  # Copie optionnelle vers NAS / partage réseau
  if ($NasDir -and (Test-Path $NasDir)) {
    Copy-Item -Path $zipFile -Destination $NasDir -Force
    Get-ChildItem -Path $NasDir -Filter "camusat-stock-db_*.zip" |
      Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$NasRetention) } |
      Remove-Item -Force
    Write-Log "OK -> Copie NAS effectuée : $NasDir (rétention $NasRetention j)"
  } elseif ($NasDir) {
    Write-Log "ATTENTION -> Chemin NAS inaccessible : $NasDir"
  }

  # Purge des anciennes sauvegardes locales
  Get-ChildItem -Path $BackupDir -Filter "camusat-stock-db_*.zip" |
    Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$LocalRetention) } |
    Remove-Item -Force
  Write-Log "Purge locale effectuée (rétention $LocalRetention j)."
} catch {
  Write-Log "ERREUR : $($_.Exception.Message)"
  exit 1
}
# =============================================================================
# build_ipa.ps1 — Push code (tuỳ chọn) -> build trên Codemagic -> tải .ipa
#
# Chuẩn bị (1 lần): đặt token vào biến môi trường người dùng
#   setx CODEMAGIC_API_TOKEN "TOKEN_CUA_BAN"
#   (mở PowerShell mới để nhận biến)
#
# Dùng:
#   .\build_ipa.ps1                 # build commit hiện tại trên main
#   .\build_ipa.ps1 -Push           # commit + push thay đổi rồi build
#   .\build_ipa.ps1 -Push -Message "sua giao dien"
#   .\build_ipa.ps1 -OutFile "D:\ipa\SmartFlow.ipa"
# =============================================================================
param(
  [switch]$Push,
  [string]$Message = "Auto build",
  [string]$OutFile = "",
  [string]$AppId = "6b20aaedd5df86c4c344ec19",
  [string]$WorkflowId = "ios-unsigned",
  [string]$Branch = "main"
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$token = $env:CODEMAGIC_API_TOKEN
if (-not $token) { $token = $env:CM_TOKEN }
if (-not $token) {
  Write-Host "Thieu token. Dat bien moi truong CODEMAGIC_API_TOKEN (setx CODEMAGIC_API_TOKEN `"token`")." -ForegroundColor Yellow
  exit 1
}

if (-not $OutFile) { $OutFile = Join-Path $PSScriptRoot "dist\SmartFlow-unsigned.ipa" }
New-Item -ItemType Directory -Force -Path (Split-Path $OutFile) | Out-Null

# 1) Push code (tuỳ chọn)
if ($Push) {
  Write-Host "-> Commit & push $Branch ..." -ForegroundColor Cyan
  git add -A
  $changes = git status --porcelain
  if ($changes) { git commit -m $Message | Out-Null }
  git push origin $Branch
}

# 2) Bắt đầu build
$headers = @{ "x-auth-token" = $token; "Accept" = "application/json" }
$body = @{ appId = $AppId; workflowId = $WorkflowId; branch = $Branch } | ConvertTo-Json
Write-Host "-> Bat dau build $WorkflowId ($Branch) ..." -ForegroundColor Cyan
try {
  $start = Invoke-RestMethod -Method Post -Uri "https://api.codemagic.io/builds" `
    -Headers $headers -ContentType "application/json" -Body $body
} catch {
  Write-Host "Khong tao duoc build: $($_.Exception.Message)" -ForegroundColor Red
  exit 2
}
$buildId = $start.buildId
if (-not $buildId) { Write-Host ($start | ConvertTo-Json -Depth 5); exit 2 }
Write-Host "   buildId: $buildId"

# 3) Chờ build xong
$terminal = @("finished", "failed", "canceled", "timeout")
for ($i = 0; $i -lt 160; $i++) {
  Start-Sleep -Seconds 10
  try {
    $b = (Invoke-RestMethod -Uri "https://api.codemagic.io/builds/$buildId" -Headers $headers).build
  } catch {
    Write-Host "   (loi doc trang thai, thu lai...)" -ForegroundColor DarkYellow
    continue
  }
  Write-Host ("   [{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $b.status)
  if ($terminal -contains $b.status) { break }
}

$b = (Invoke-RestMethod -Uri "https://api.codemagic.io/builds/$buildId" -Headers $headers).build
if ($b.status -ne "finished") {
  Write-Host "Build $($b.status). Xem log: https://codemagic.io/app/$AppId/build/$buildId" -ForegroundColor Red
  exit 3
}

# 4) Tải artifact .ipa
$art = @($b.artefacts) | Where-Object { $_.name -match '\.ipa$' } | Select-Object -First 1
if (-not $art) {
  Write-Host "Build xong nhung khong thay artifact .ipa." -ForegroundColor Red
  exit 4
}
Write-Host ("-> Tai {0} ({1:N2} MB) ..." -f $art.name, ($art.size / 1MB)) -ForegroundColor Cyan
Invoke-WebRequest -Uri $art.url -Headers @{ "x-auth-token" = $token } -OutFile $OutFile
$size = (Get-Item $OutFile).Length
Write-Host ("OK: {0} ({1:N2} MB)" -f $OutFile, ($size / 1MB)) -ForegroundColor Green
Write-Host "Cai bang Sideloadly/AltStore/TrollStore (nho xoa app cu truoc)." -ForegroundColor Gray

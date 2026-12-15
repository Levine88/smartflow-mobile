# Đẩy project lên GitHub để chạy workflow build .ipa
# Cách dùng:
#   1) Tạo repo trống trên github.com (đừng tick "Add README").
#   2) Mở PowerShell tại thư mục này và chạy:
#        .\publish.ps1 https://github.com/TEN_BAN/TEN_REPO.git
param(
  [Parameter(Mandatory = $true)][string]$Remote,
  [string]$Message = "SmartFlow mobile: iOS + PWA"
)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Test-Path ".git")) { git init | Out-Null }
if (-not (git config user.email)) { git config user.email "smartflow@example.com" }
if (-not (git config user.name)) { git config user.name "SmartFlow" }

git add -A
try { git commit -m $Message | Out-Null } catch { Write-Host "Không có thay đổi mới để commit." }

git branch -M main
$remotes = git remote 2>$null
if ($remotes -contains "origin") { git remote set-url origin $Remote } else { git remote add origin $Remote }

git push -u origin main
Write-Host ""
Write-Host "Đã push. Giờ vào GitHub -> tab Actions -> 'Build iOS IPA (sideload)' -> Run workflow." -ForegroundColor Green
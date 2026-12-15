# SmartFlow Mobile (iOS sideload + PWA)

Một app gộp **thị trường Mỹ + Việt Nam**, dựa trên 2 app desktop SmartFlow.
App **tự lấy dữ liệu trực tiếp từ Internet** trên thiết bị (không cần server PC):

| Thị trường | Nguồn dữ liệu trực tiếp |
|---|---|
| Việt Nam | **SSI iBoard** (danh sách, giá, lịch sử), Wikipedia/Commons (hồ sơ + ảnh sản phẩm) |
| Mỹ | **TradingView** (danh sách công ty), **Yahoo Finance** (giá, lịch sử), Wikipedia/Commons |

> Trên iOS/Android, mọi request đi qua **CapacitorHttp** (native) nên **không bị CORS**.
> Có thể cấu hình dùng server SmartFlow trên PC (LAN/IP) nếu muốn đầy đủ báo cáo tài chính.

---

## 1) Cài nhanh bằng PWA (không cần Mac, không cần ký)
1. Chạy server tĩnh bất kỳ trỏ vào thư mục `www/` (ví dụ `npx serve www` hoặc host lên VPS/GitHub Pages).
2. Trên iPhone mở bằng **Safari** → nút **Chia sẻ** → **Thêm vào Màn hình chính**.
3. Mở app từ màn hình chính: chạy toàn màn hình, có icon, có chuyển US/VN.

## 2) Build file .ipa để sideload

### Cách A — GitHub Actions (khuyến nghị, không cần Mac)
1. Đưa thư mục `smartflow-mobile` lên một repo GitHub.
2. Vào **Actions → Build iOS IPA → Run workflow**.
3. Tải artifact **SmartFlow-unsigned-ipa** (file `.ipa`).

### Cách B — Trên máy Mac
```bash
cd smartflow-mobile
npm install
npx cap add ios
npx cap sync ios
npx cap open ios      # mở Xcode, chọn Team để ký rồi Archive
```
Hoặc build không ký:
```bash
cd ios/App
xcodebuild -workspace App.xcworkspace -scheme App -configuration Release -sdk iphoneos \
  -derivedDataPath build CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""
mkdir -p ../../Payload && cp -R build/Build/Products/Release-iphoneos/App.app ../../Payload/
cd ../.. && zip -r SmartFlow-unsigned.ipa Payload
```

### Sideload lên iPhone
- **Sideloadly** / **AltStore** / **SideStore**: kéo file `.ipa` vào, đăng nhập Apple ID để ký và cài (7 ngày, gia hạn tự động bằng AltStore).
- **TrollStore** (iOS 14–17 tùy bản): cài trực tiếp file `.ipa` **không cần ký**.
- **Xcode**: mở project, chọn thiết bị, Run (kéo dài 7 ngày với Apple ID free).

---

## 3) Cấu trúc
```
smartflow-mobile/
├─ capacitor.config.json
├─ package.json
├─ scripts/prepare-www.js   # gộp web 2 app vào www/us, www/vn + tạo icon
├─ www/
│  ├─ index.html            # màn hình chọn US / VN + cài đặt server
│  ├─ native-api.js         # LỚP DỮ LIỆU TRÊN THIẾT BỊ (SSI/Yahoo/TradingView/Wiki)
│  ├─ pwa.webmanifest, sw.js
│  ├─ icons/
│  ├─ us/                   # web app Mỹ (đã đổi đường dẫn tương đối)
│  └─ vn/                   # web app Việt Nam
└─ .github/workflows/ios.yml
```

## 4) Cập nhật khi sửa 2 app desktop
Từ thư mục `smartflow-mobile`:
```bash
npm run prepare:www    # copy lại ../smartflow/web và ../smartflow-vn/web vào www/
```
Rồi build/sync lại iOS.

## 5) Ghi chú quan trọng
- **Tự lấy dữ liệu**: giá, lịch sử, danh sách, ngành, hồ sơ, ảnh sản phẩm chạy trực tiếp trên máy.
- **Báo cáo tài chính chi tiết** (mục Công ty nâng cao của app Mỹ) cần server PC vì phụ thuộc
  Yahoo quoteSummary/crumb; trên thiết bị sẽ hiển thị trống. Muốn đầy đủ, nhập **địa chỉ server**
  ở màn hình chính (ví dụ `http://192.168.1.10:8787`) — khi đó app chuyển toàn bộ API sang server đó.
- Dữ liệu chỉ mang tính tham khảo, không phải khuyến nghị đầu tư.
---

## Build .ipa tự động (một lệnh)

### Chuẩn bị 1 lần
```powershell
setx CODEMAGIC_API_TOKEN "TOKEN_CODEMAGIC_CUA_BAN"
```
Mở PowerShell mới để nhận biến. (Token lấy ở Codemagic → Settings → Integrations → API tokens.)

### Dùng
```powershell
# Build commit hiện tại trên main
.\build_ipa.ps1

# Commit + push thay đổi rồi build
.\build_ipa.ps1 -Push -Message "sua giao dien"

# Đổi nơi lưu file
.\build_ipa.ps1 -OutFile "D:\ipa\SmartFlow.ipa"
```
Kết quả mặc định: `dist\SmartFlow-unsigned.ipa`.
Cài lên iPhone: **Sideloadly / AltStore / TrollStore** (nhớ xoá app cũ trước).

# GUI-Debian — Aether Standalone Desktop for Debian & 5-in-1 Rust System Suite

**Aether Desktop for Debian** (phong cách **Leica Matte Ink & Copper** — Đen mực lì `#050507`, Cam đồng `#FB923C`, Trắng ngà `#FAFAFA`, Xanh ngọc `#34D399`) là môi trường Desktop **độc lập hoàn toàn (chạy tốt ngay trên Debian 12/13 Minimal/netinst mà KHÔNG cần cài GNOME hay KDE Plasma)**, viết bằng **Rust + Tauri v2 + React + TypeScript + Tailwind CSS**. Đi kèm **Boot Login Theme (SDDM / LightDM)**, **Trung tâm Cài đặt Hệ thống 10 mục độc lập** và **4 ứng dụng hệ thống Rust siêu nhanh**.

---

## 1. Giao diện Desktop — Mẫu 1 (Bottom Floating Capsule + Center Clock + 2 Corner Micro-Pills)

### Thanh Dock Đáy Nổi (`island`, `680×56px`)
- **Thiết kế bo tròn viên thuốc** ở chính giữa cạnh dưới màn hình, tự ẩn khi xem phim / chơi game toàn màn hình (`_NET_WM_STATE_FULLSCREEN`) và hiện lại khi đưa chuột xuống mép đáy (`y >= screen_h - 4`).
- **Cụm trái:** Nút **Start (`◆`)** cam đồng mở Spotlight (`Super` / `Alt+Space`).
- **Cụm giữa:** Icon ứng dụng `.desktop` đã ghim (tự trích xuất icon hệ thống PNG/SVG từ Papirus/Adwaita/Breeze/hicolor) + cửa sổ đang mở (`wmctrl -lp`, gạch cam cho cửa sổ đang focus) + nút **`Grid`** trượt **Ngăn kéo App (`notch_drawer`)** lên phía trên.
- **Cụm phải:**
  - **Khay chạy ngầm (`⌃` — `tray_overflow`):** Gom nhóm tiến trình chạy nền kèm mức RAM, bấm mở hoặc kết thúc nhanh (`✕`).
  - **Wi-Fi tách riêng (`wifi_flyout`):** Popup độc lập chỉ quản lý mạng Wi-Fi qua `nmcli` (quét mạng, kết nối/ngắt, nhập mật khẩu WPA2/WPA3, mở `nm-connection-editor`) — **không gộp chung âm thanh**.
  - **Âm thanh tách riêng (`audio_flyout`):** Popup độc lập chỉ quản lý âm lượng PipeWire/PulseAudio (`pactl`), tắt tiếng, đổi thiết bị phát mặc định, độ sáng màn hình (`brightnessctl` / `xrandr`), cuộn chuột trên nút loa để chỉnh nhanh âm lượng — **không gộp chung Wi-Fi**.
  - **Hiệu năng nhanh (`⚡` — `perf_bento`):** Bảng chuyển nhanh 5 kịch bản, chế độ nguồn, CPU governor, tần số quét, màu sắc & EQ.
  - **Đồng hồ 2 dòng & Popup Lịch tương tác (`calendar_flyout`):** Hiển thị `HH:MM:SS` và `DD/MM/YYYY`; bấm vào mở **Popup Lịch (`342×422px`)** gồm đồng hồ trực tiếp, lưới 42 ngày (Thứ 2 → Chủ Nhật), bấm **Tháng** để chọn nhanh 12 tháng, bấm **Năm** để chọn bất kỳ năm nào (`1900–2199`), cuộn chuột chuyển tháng/năm, đếm khoảng cách ngày (`Hôm nay` / `Còn N ngày` / `Cách đây N ngày`), nút **Hôm nay** và nút mở nhanh Cài đặt Desktop.
  - **Nút ẩn nhanh (`⌄`):** Thu gọn Dock ngay lập tức.

### 2 Micro-Pill Góc Trên & Đồng Hồ Chính Giữa
- **Góc trên-trái (`corner_ws`):** Chuyển nhanh **Workspace `1 · 2 · 3`** chuẩn EWMH (`wmctrl -s`).
- **Góc trên-phải (`corner_tel`):** Hiển thị trực tiếp **CPU % · RAM GB · °C** (bấm mở nhanh Task Manager hoặc Hiệu năng).
- **Đồng hồ giữa nền (`desktop_clock`):** Font số mảnh hiện đại không dấu chấm số `0`, kèm giây + ngày tháng tiếng Việt + `• Chủ nhân`.

### Màn hình Login lúc Khởi Động (SDDM / LightDM) & Khóa `Super+L` (`lock_curtain`)
- Thiết kế **Login 2 (Typo Minimal)** kết hợp **cụm nút nguồn icon tròn gọn góc dưới-phải** (xác nhận 2 bước cho Khởi động lại / Tắt máy, bỏ hoàn toàn dòng chữ phiên thừa).
- **Xác thực PAM thực thụ:** Kiểm tra trực tiếp mật khẩu tài khoản Debian qua `/sbin/unix_chkpwd` (hoặc mật khẩu riêng băm `BLAKE3`), chặn tuyệt đối mở khóa khi bỏ trống.
- **Đồng bộ từ lúc vừa bật nguồn:** Đi kèm sẵn theme boot login cho **SDDM (`scripts/login-theme/aether-sddm/`)** và **LightDM WebKit2 (`scripts/login-theme/aether-lightdm/`)**.

---

## 2. Bộ 5 Ứng dụng & Trung tâm Cài đặt Độc lập (0% GNOME/KDE · 0% Mã ASUS)

| Ứng dụng | Phím tắt | Tính năng nổi bật |
| :--- | :--- | :--- |
| **File Explorer** | `Ctrl+1` / `Ctrl+Shift+E` | Duyệt cây thư mục POSIX (`/`), đa tab, chia 2 khung (Dual-Pane), xem trước tệp + mã băm `BLAKE3`, tìm mờ song song (`jwalk` + `nucleo-matcher`, tự bỏ qua `/proc`, `/sys`, `/dev`, `/run`), xóa an toàn vào Freedesktop Trash |
| **Task Manager** | `Ctrl+2` / `Ctrl+Shift+M` | Biểu đồ CPU từng nhân, RAM/Swap, mạng trực tiếp, cây tiến trình, tra cứu cổng mở TCP/UDP qua `/proc/net/{tcp,tcp6,udp,udp6}` + `/proc/<pid>/fd`, đổi ưu tiên (`renice`) & kết thúc tiến trình |
| **Disk Analyzer** | `Ctrl+3` / `Ctrl+Shift+D` | Quét đa luồng (`jwalk` + `rayon`), biểu đồ **Treemap** & **Sunburst**, danh sách tệp lớn nhất, tìm tệp trùng 3 tầng `BLAKE3`, dọn rác an toàn Debian (`~/.cache`, `~/.local/share/Trash/files`, `/tmp`, thumbnails) |
| **Hiệu năng hệ thống** | `Ctrl+4` / `Ctrl+Shift+P` | Hoạt động trên **mọi laptop & PC Debian** (Intel / AMD / NVIDIA / Mesa): `power-profiles-daemon`, 4 Linux `cpufreq` governors (`powersave`, `schedutil`, `ondemand`, `performance`), Intel/AMD Turbo Boost, cảm biến nhiệt & quạt `/sys/class/hwmon` + `nvidia-smi`/DRM, giới hạn sạc pin sysfs, đổi tần số quét & 10 bộ lọc màu `xrandr`, PipeWire/PulseAudio Per-App Mixer + EasyEffects 10-band EQ, đèn bàn phím `/sys/class/leds/*kbd_backlight*`, 5 kịch bản (`Ctrl+Alt+1..5`) & tự chuyển khi mở game/app nặng |
| **Cài đặt Hệ thống (10 mục Độc lập)** | `Super+I` / `Ctrl+5` / `Ctrl+Shift+I` | Thay thế trọn bộ GNOME Settings / KDE System Settings mà **không cần cài GNOME/KDE**: **(1) Mạng, VPN & DNS** (`nmcli`), **(2) Bluetooth** (`bluetoothctl`/`rfkill`/`upower` + % pin), **(3) Đa màn hình XRandR** (Canvas trực quan, Extend/Mirror/Single, Hz, Xoay, Scale, Night Light & **tự hoàn tác sau 15s** nếu đen màn + lưu tự khôi phục khi login), **(4) Máy in CUPS/IPP** (tự quét USB & mạng mDNS/AirPrint, cài 1-click IPP Everywhere không cần driver, in thử, hàng đợi in), **(5) Âm thanh PipeWire**, **(6) Chuột/Touchpad `xinput` & Bộ gõ Tiếng Việt `fcitx5 Bamboo`/`IBus`**, **(7) Desktop & GTK3/GTK4 Dark Theme**, **(8) Ứng dụng mặc định XDG & Tự khởi động**, **(9) Bảo mật, Tường lửa UFW chi tiết Inbound & Outbound** (tự đọc chính sách mặc định hệ thống, không ép bật khi cài, tạo luật theo chiều vào/ra, cổng/dải cổng, IP/CIDR, vá lỗi bảo mật APT `*-security`, `unattended-upgrades`, đổi mật khẩu PAM an toàn qua stdin pipe, SSHD, Mic/Cam privacy), **(10) Ngày giờ NTP, Múi giờ & Thông tin máy**. XSession đi kèm **`lxpolkit`** cho hộp thoại `pkexec` và loại bỏ hoàn toàn `sh -c` shell injection ở backend Rust. |

---

## 3. Bảng Phím Tắt

| Phím tắt | Chức năng |
| :--- | :--- |
| `Super` (nhả phím đơn qua `xcape`) / `Alt + Space` / `Ctrl + Shift + Space` | Mở / đóng Spotlight tìm kiếm (không đụng `Super+L/I/1..3`) |
| `Super + L` / `Alt + L` | Khóa màn hình ngay qua Unix IPC (`0600`, xác thực mật khẩu Linux PAM) |
| `Super + ← / → / ↑ / ↓` | Chia đôi cửa sổ trái/phải, phóng to, thu nhỏ |
| `Super + 1 / 2 / 3` hoặc `Ctrl + Alt + ← / →` | Chuyển Workspace 1 · 2 · 3 |
| `Super + I` / `Ctrl + Shift + I` / `Ctrl + 5` | Mở Trung tâm Cài đặt Hệ thống Aether (10 mục độc lập) |
| `Ctrl + Shift + E` / `M` / `D` | Mở nhanh File Explorer / Task Manager / Disk Analyzer |
| `Ctrl + Shift + P` | Mở / đóng bảng Hiệu năng nhanh (`Perf Bento`) |
| `Ctrl + Alt + 1..5` | Chuyển nhanh 5 kịch bản hiệu năng |
| `Ctrl + K` (trong app chính) | Mở Command Palette |

---

## 4. Cấu Trúc Dự Án

```text
aether-debian/
├── src/
│   ├── App.tsx                       # Định tuyến cửa sổ chính & 12 cửa sổ HUD
│   ├── components/                   # TitleBar, CommandPalette, DesktopShellModal
│   ├── hud/
│   │   ├── HudWindows.tsx            # Bottom Capsule Dock, Corner WS/Telemetry, Center Clock, Drawer, Spotlight
│   │   ├── CalendarFlyoutWindow.tsx  # Popup Lịch tương tác (Ngày / 12 Tháng / Năm 1900-2199)
│   │   ├── QuickFlyoutWindow.tsx     # WifiFlyoutWindow & AudioFlyoutWindow tách biệt hoàn toàn
│   │   ├── TrayOverflowWindow.tsx    # Khay ứng dụng chạy ngầm
│   │   ├── PerfBentoWindow.tsx       # Bảng Hiệu năng nhanh đa năng
│   │   └── LockCurtainWindow.tsx     # Màn hình khóa Login 2 PAM
│   └── modules/                      # ExplorerView, TaskManagerView, DiskAnalyzerView, PerformanceView
├── src-tauri/
│   ├── capabilities/default.json     # Quyền Tauri v2 cho đầy đủ 13 cửa sổ
│   └── src/                          # fs_engine, sys_monitor, disk_analyzer, shell_hud, taskbar_v2,
│                                     # quick_controls, lock_screen, linux_perf, linux_audio_studio
├── scripts/
│   ├── aether-session                # Phiên XSession độc lập thay GNOME/KDE (Openbox + Picom + Feh + Aether)
│   ├── aether-desktop.desktop        # Entry cho /usr/share/xsessions/
│   ├── openbox-rc.xml                # Cấu hình Openbox không viền cho đầy đủ cửa sổ HUD
│   └── login-theme/                  # Boot Login Theme cho SDDM (QML) & LightDM WebKit2 (HTML)
├── install-debian.sh                 # Cài đặt trọn gói XSession + Boot Login Theme
├── restore-debian-default.sh         # Khôi phục sạch về GNOME / KDE Plasma mặc định
└── run-aether.sh                     # Chạy thử trực tiếp trên phiên GNOME/KDE hiện có
```

---

## 5. Cài Đặt, Biên Dịch & Khôi Phục Trên Debian

### 1. Cài công cụ biên dịch (nếu build từ mã nguồn)
```bash
sudo apt update
sudo apt install -y build-essential pkg-config libssl-dev \
  libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev \
  librsvg2-dev patchelf curl git nodejs npm
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

### 2. Biên dịch bản phát hành chuẩn & cài đặt
```bash
# Biên dịch bản production (nhúng sẵn dist/ vào file ELF)
# Lưu ý: LUÔN dùng `npx tauri build --no-bundle` (hoặc `npx tauri build` để xuất gói .deb)
npm ci
npx tauri build --no-bundle

# Kiểm thử unit test Rust
cargo test --manifest-path src-tauri/Cargo.toml --lib

# Cài đặt XSession thay GNOME/KDE & Boot Login Theme (SDDM / LightDM)
chmod +x install-debian.sh restore-debian-default.sh run-aether.sh scripts/aether-session
./install-debian.sh
```
Sau khi cài xong:
- Đăng xuất ra màn hình đăng nhập **SDDM / LightDM / GDM3** → chọn **Aether Desktop (Zen Notch)** → đăng nhập bằng mật khẩu Linux của bạn.
- Hoặc chạy thử ngay trên GNOME/KDE hiện có mà không cần đăng xuất: `./run-aether.sh`.

### 3. Khôi phục về GNOME / KDE mặc định
```bash
./restore-debian-default.sh
```
Lệnh này gỡ sạch `/usr/share/xsessions/aether-desktop.desktop`, `/usr/local/bin/aether-session`, theme SDDM/LightDM và autostart XDG, đưa hệ thống về nguyên trạng GNOME / KDE Plasma.

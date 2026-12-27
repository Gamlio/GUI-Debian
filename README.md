# GUI-Debian

**Aether Desktop for Debian — Style 5 (Zen Notch)** là bộ môi trường Desktop hiện đại viết bằng **Rust + Tauri v2 + React** dành cho Debian 12/13 (Bookworm/Trixie), thay thế hoàn toàn **GNOME / KDE Plasma** qua XSession độc lập (có thể khôi phục mặc định trong 1 lệnh) và tích hợp sẵn bộ **4 ứng dụng hệ thống siêu nhanh**.

## Điểm nổi bật

1. **Giao diện Style 5 — Zen Notch (Tối giản hoàn toàn khác Windows):**
   - Thanh **Dynamic Zen Notch** siêu gọn `620×40px` áp sát mép trên màn hình (`y=0`, bo góc dưới `20px`), bảng màu **Matte Ink `#050507`** + **Leica Copper Orange `#FB923C`** + **Emerald `#34D399`**, trả lại 99% không gian làm việc.
   - **Ngăn kéo App mở rộng (`Notch Drawer`)** ngay dưới Notch chứa ứng dụng `.desktop` đã ghim (tự trích xuất icon hệ thống), cửa sổ đang mở, 4 công cụ hệ thống và ô tìm nhanh.
   - **Chuyển Workspace trực tiếp (`1 · 2 · 3`)** qua chuẩn EWMH (`wmctrl`), đồng hồ kèm giây & ngày tháng, tự động ẩn khi xem phim/chơi game toàn màn hình và hiện lại khi đưa chuột lên mép trên.
   - **Wi-Fi & Âm thanh nhanh (`Quick Flyout`)**: quét/kết nối Wi-Fi bằng `nmcli`, chỉnh âm lượng & đổi thiết bị phát PipeWire/PulseAudio bằng `pactl`, chỉnh độ sáng bằng `brightnessctl`/`xrandr`.
   - **Khay chạy ngầm (`Tray Overflow`)** gom tiến trình nền gọn gàng, hỗ trợ tắt nhanh hoặc mở Task Manager.
   - **Màn hình khóa PAM thực thụ (`Super+L` / `Alt+L`)**: xác thực mật khẩu tài khoản Linux qua `/sbin/unix_chkpwd` (hoặc mật khẩu riêng băm BLAKE3), chặn tuyệt đối mở khóa khi bỏ trống.

2. **Bộ 4 ứng dụng hệ thống viết bằng Rust:**
   - **File Explorer**: duyệt thư mục POSIX cực nhanh, đa tab, chia 2 khung (Dual Pane), tìm mờ song song (`jwalk` + `nucleo`), xem trước tệp & mã băm `BLAKE3`, xóa an toàn vào Freedesktop Trash.
   - **Task Manager**: theo dõi CPU từng nhân, RAM/Swap, mạng trực tiếp, cây tiến trình, tra cứu cổng mở TCP/UDP qua `/proc/net` + `/proc/<pid>/fd`, đổi mức ưu tiên (`renice`) & kết thúc tiến trình.
   - **Disk Analyzer**: quét song song đa luồng (`jwalk` + `rayon`) bỏ qua `/proc`, `/sys`, `/dev`, `/run`; biểu đồ Treemap & Sunburst; tìm tệp trùng 3 tầng `BLAKE3`; dọn rác an toàn Debian (`~/.cache`, `Trash`, `/tmp`, thumbnails).
   - **Hiệu năng đa năng cho mọi máy Linux (không giới hạn hãng/ASUS)**: hỗ trợ mọi laptop & PC Debian qua `power-profiles-daemon`, Linux `cpufreq` governors (`powersave`/`schedutil`/`ondemand`/`performance`), Intel/AMD Turbo Boost, cảm biến nhiệt & quạt `/sys/class/hwmon` + `nvidia-smi`/DRM, giới hạn sạc pin sysfs, đổi tần số quét & 10 bộ lọc màu `xrandr`, mixer từng ứng dụng PipeWire/PulseAudio + Equalizer 10 băng tần EasyEffects, đèn bàn phím `/sys/class/leds/*kbd_backlight*`.

## Cài đặt & Thay thế GNOME / KDE trên Debian

### 1. Cài công cụ biên dịch (nếu build từ mã nguồn)
```bash
sudo apt update
sudo apt install -y build-essential pkg-config libssl-dev \
  libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev \
  librsvg2-dev patchelf curl git nodejs npm
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

### 2. Biên dịch & cài đặt XSession
```bash
chmod +x install-debian.sh restore-debian-default.sh run-aether.sh scripts/aether-session
./install-debian.sh
```
Sau khi cài xong:
- Đăng xuất ra màn hình **GDM3 / SDDM / LightDM**.
- Chọn biểu tượng bánh răng -> **Aether Desktop (Zen Notch)** -> Đăng nhập.
- Hoặc chạy thử ngay trên GNOME/KDE hiện có mà không cần đăng xuất: `./run-aether.sh`.

### 3. Khôi phục về GNOME / KDE mặc định
```bash
./restore-debian-default.sh
```

## Phím tắt chính

| Phím tắt | Chức năng |
| :--- | :--- |
| `Super` / `Alt + Space` | Mở Spotlight tìm ứng dụng, tệp, phép tính & nguồn |
| `Ctrl + Shift + Space` | Mở / đóng Ngăn kéo App dưới Zen Notch |
| `Super + L` / `Alt + L` | Khóa màn hình (xác thực mật khẩu Linux PAM) |
| `Ctrl + Shift + E / M / D / P` | Mở nhanh Explorer / Task Manager / Disk Analyzer / Hiệu năng |
| `Ctrl + Alt + 1..5` | Chuyển nhanh 5 kịch bản hiệu năng (Xem phim, Code, Game, Đọc sách, Tối đa) |

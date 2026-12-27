# GUI-Debian

**Aether Desktop for Debian (Leica Matte Ink & Copper Edition)** là bộ môi trường Desktop hiện đại viết bằng **Rust + Tauri v2 + React** dành cho Debian 12/13 (Bookworm/Trixie), thay thế hoàn toàn **GNOME / KDE Plasma** qua XSession độc lập (có thể khôi phục mặc định trong 1 lệnh) và tích hợp sẵn bộ **4 ứng dụng hệ thống siêu nhanh** cùng **Boot Login Theme (SDDM / LightDM)** đồng bộ 1:1.

## Điểm nổi bật

1. **Giao diện Mẫu 1 — Bottom Floating Capsule + Center Clock + 2 Corner Micro-Pills:**
   - Bảng màu **Matte Ink `#050507`** · **Leica Copper Orange `#FB923C`** · **Ivory `#FAFAFA`** · **Emerald `#34D399`**.
   - **Đồng hồ lớn chính giữa màn hình** (`font-extralight` mượt, không dấu chấm số `0`, kèm giây + ngày tháng + `• Chủ nhân`).
   - **Thanh Dock đáy nổi bo tròn (`island`, `680×56px`)**: nút Start cam đồng, App ghim `.desktop` + cửa sổ đang mở, Ngăn kéo trượt lên (`Notch Drawer`), Khay chạy ngầm `⌃`, **Wi-Fi tách riêng**, **Âm thanh tách riêng**, Hiệu năng nhanh `⚡`, **Đồng hồ 2 dòng (giờ:phút:giây + ngày/tháng/năm)** và nút ẩn nhanh; tự ẩn khi xem phim/game full-screen và rê chuột mép dưới để hiện lại.
   - **2 góc trên siêu gọn**: góc trên-trái chuyển **Workspace `1 · 2 · 3`** (`wmctrl`), góc trên-phải hiện nhịp **CPU · RAM · °C** trực tiếp.
   - **Wi-Fi và Âm thanh tách 2 bảng độc lập**: bấm Wi-Fi chỉ mở riêng mạng `nmcli`; bấm Loa chỉ mở riêng âm lượng PipeWire/PulseAudio, độ sáng & đổi thiết bị phát.

2. **Màn hình Login lúc khởi động máy (SDDM / LightDM) & Khóa `Super+L` (PAM) — Typo Minimal:**
   - Giao diện tối giản đồng nhất từ giây đầu vừa mở nguồn đến khi khóa máy: đồng hồ chữ mảnh cỡ đại, vạch cam mảnh, `• Chủ nhân`, ô nhập mật khẩu gạch chân mảnh, và cụm icon nguồn gọn góc dưới-phải (xác nhận 2 bước cho Khởi động lại / Tắt máy, không chữ thừa).
   - Xác thực trực tiếp mật khẩu Linux qua `/sbin/unix_chkpwd` (hoặc mật khẩu riêng băm `BLAKE3`), chặn tuyệt đối mở khóa khi bỏ trống.

3. **Bộ 4 ứng dụng hệ thống viết bằng Rust (đồng bộ tông Leica Copper & Emerald):**
   - **File Explorer**: duyệt thư mục POSIX, đa tab, chia 2 khung (Dual Pane), tìm mờ song song (`jwalk` + `nucleo`), xem trước tệp & mã băm `BLAKE3`, xóa vào Freedesktop Trash.
   - **Task Manager**: CPU từng nhân, RAM/Swap, mạng trực tiếp, cây tiến trình, tra cổng TCP/UDP qua `/proc/net` + `/proc/<pid>/fd`, đổi ưu tiên (`renice`) & kết thúc tiến trình.
   - **Disk Analyzer**: quét đa luồng (`jwalk` + `rayon`), Treemap & Sunburst, tìm tệp trùng 3 tầng `BLAKE3`, dọn rác an toàn Debian (`~/.cache`, `Trash`, `/tmp`).
   - **Hiệu năng đa năng cho mọi máy Linux (0% phụ thuộc hãng/ASUS)**: `power-profiles-daemon`, Linux `cpufreq` governors, Intel/AMD Turbo Boost, `/sys/class/hwmon`, `nvidia-smi`/DRM, giới hạn sạc pin sysfs, đổi Hz & 10 bộ lọc màu `xrandr`, mixer từng ứng dụng PipeWire/PulseAudio + EasyEffects 10-band EQ, đèn phím `/sys/class/leds/*kbd_backlight*`.

## Cài đặt & Khôi phục trên Debian

```bash
chmod +x install-debian.sh restore-debian-default.sh run-aether.sh scripts/aether-session
./install-debian.sh
```
- Đăng xuất ra màn hình đăng nhập (SDDM / LightDM / GDM3) -> chọn **Aether Desktop** -> Đăng nhập bằng mật khẩu Debian.
- Hoặc chạy thử trực tiếp trên GNOME/KDE hiện tại: `./run-aether.sh`.
- Khôi phục hoàn toàn về GNOME / KDE mặc định: `./restore-debian-default.sh`.

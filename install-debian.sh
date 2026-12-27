#!/usr/bin/env bash
# Install Aether Desktop (Style 5 — Zen Notch) on Debian 12/13 (Bookworm/Trixie)
# Registers a standalone XSession to replace GNOME / KDE Plasma at login,
# while preserving GNOME/KDE untouched for instant 1-command rollback.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKIP_DEPS=0
SKIP_BUILD=0
DRY_RUN=0

for arg in "$@"; do
  case "$arg" in
    --skip-deps) SKIP_DEPS=1 ;;
    --skip-build) SKIP_BUILD=1 ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help)
      echo "Usage: ./install-debian.sh [--skip-deps] [--skip-build] [--dry-run]"
      exit 0
      ;;
  esac
done

run_cmd() {
  if [[ "$DRY_RUN" -eq 1 ]]; then
    echo "[dry-run] $*"
  else
    "$@"
  fi
}

SUDO=""
if [[ "${EUID:-$(id -u)}" -ne 0 ]] && command -v sudo >/dev/null 2>&1; then
  SUDO="sudo"
fi

echo "==> [1/4] Checking runtime packages for Standalone Debian XSession (Zero GNOME/KDE)..."
if [[ "$SKIP_DEPS" -eq 0 ]]; then
  run_cmd $SUDO apt-get update
  run_cmd $SUDO apt-get install -y \
    openbox picom feh wmctrl xdotool xcape x11-xserver-utils xinput xprintidle \
    lxpolkit ufw unattended-upgrades \
    network-manager network-manager-gnome \
    bluez blueman \
    cups cups-client avahi-utils system-config-printer \
    pulseaudio-utils pavucontrol brightnessctl power-profiles-daemon \
    arandr lxappearance \
    libwebkit2gtk-4.1-0 libgtk-3-0 libayatana-appindicator3-1 librsvg2-2 \
    xdg-utils dbus-x11
  # Enable Bluetooth & CUPS daemons (UFW stays user-controlled in Aether Security Settings)
  if command -v systemctl >/dev/null 2>&1 && [[ -d /run/systemd/system ]]; then
    run_cmd $SUDO systemctl enable --now bluetooth cups 2>/dev/null || true
  fi
fi

echo "==> [2/4] Locating or building aether-debian Linux ELF binary..."
BIN_PATH="$SCRIPT_DIR/src-tauri/target/release/aether-debian"
if [[ ! -x "$BIN_PATH" && "$SKIP_BUILD" -eq 0 ]]; then
  if ! command -v cargo >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    echo "ERROR: cargo and npm are required to compile from source." >&2
    exit 1
  fi
  run_cmd bash -c "cd '$SCRIPT_DIR' && npm ci && npx tauri build --no-bundle"
fi

if [[ "$DRY_RUN" -eq 0 && ! -x "$BIN_PATH" ]]; then
  echo "ERROR: Binary not found at $BIN_PATH" >&2
  exit 1
fi

echo "==> [3/4] Installing binary, XSession & Openbox config..."
run_cmd $SUDO install -Dm755 "$BIN_PATH" /usr/local/bin/aether-debian
run_cmd $SUDO install -Dm755 "$SCRIPT_DIR/scripts/aether-session" /usr/local/bin/aether-session
run_cmd $SUDO install -Dm644 "$SCRIPT_DIR/scripts/openbox-rc.xml" /usr/share/aether-debian/openbox-rc.xml
run_cmd $SUDO install -Dm644 "$SCRIPT_DIR/scripts/aether-desktop.desktop" /usr/share/xsessions/aether-desktop.desktop
run_cmd $SUDO install -Dm644 "$SCRIPT_DIR/scripts/aether-debian.desktop" /usr/share/applications/aether-debian.desktop

if [[ -f "$SCRIPT_DIR/assets/zen_notch_wallpaper.png" ]]; then
  run_cmd $SUDO install -Dm644 "$SCRIPT_DIR/assets/zen_notch_wallpaper.png" /usr/share/aether-debian/zen_notch_wallpaper.png
fi
if [[ -f "$SCRIPT_DIR/src-tauri/icons/128x128.png" ]]; then
  run_cmd $SUDO install -Dm644 "$SCRIPT_DIR/src-tauri/icons/128x128.png" /usr/share/icons/hicolor/128x128/apps/aether-debian.png
fi

# Install synced Boot Login Themes (SDDM & LightDM WebKit2 — Login 2 Typo Minimal)
if [[ -d "$SCRIPT_DIR/scripts/login-theme/aether-sddm" ]]; then
  run_cmd $SUDO install -Dm644 "$SCRIPT_DIR/scripts/login-theme/aether-sddm/metadata.desktop" /usr/share/sddm/themes/aether-debian/metadata.desktop
  run_cmd $SUDO install -Dm644 "$SCRIPT_DIR/scripts/login-theme/aether-sddm/theme.conf" /usr/share/sddm/themes/aether-debian/theme.conf
  run_cmd $SUDO install -Dm644 "$SCRIPT_DIR/scripts/login-theme/aether-sddm/Main.qml" /usr/share/sddm/themes/aether-debian/Main.qml
  if command -v sddm >/dev/null 2>&1; then
    run_cmd $SUDO mkdir -p /etc/sddm.conf.d
    if [[ "$DRY_RUN" -eq 0 ]]; then
      printf '[Theme]\nCurrent=aether-debian\n' | $SUDO tee /etc/sddm.conf.d/99-aether-debian.conf >/dev/null
    fi
  fi
fi
if [[ -f "$SCRIPT_DIR/scripts/login-theme/aether-lightdm/index.html" ]]; then
  run_cmd $SUDO install -Dm644 "$SCRIPT_DIR/scripts/login-theme/aether-lightdm/index.html" /usr/share/lightdm-webkit/themes/aether-debian/index.html
fi

echo "==> [4/4] Done!"
echo ""
echo "  Để dùng thay hoàn toàn GNOME / KDE Plasma:"
echo "  1. Đăng xuất (Log out) ra màn hình đăng nhập GDM3 / SDDM / LightDM."
echo "  2. Bấm biểu tượng bánh răng góc dưới -> chọn 'Aether Desktop (Zen Notch)'."
echo "  3. Đăng nhập bình thường bằng mật khẩu Debian của bạn."
echo ""
echo "  Hoặc chạy thử ngay trên GNOME/KDE hiện tại: ./run-aether.sh"
echo "  Quay lại mặc định GNOME/KDE bất cứ lúc nào: ./restore-debian-default.sh"

#!/usr/bin/env bash
# Safely restore Debian default GNOME / KDE Plasma session
# Removes Aether Desktop XSession & XDG autostart entries cleanly.

set -euo pipefail

SUDO=""
if [[ "${EUID:-$(id -u)}" -ne 0 ]] && command -v sudo >/dev/null 2>&1; then
  SUDO="sudo"
fi

echo "==> Removing Aether Desktop XSession & autostart..."
$SUDO rm -f /usr/share/xsessions/aether-desktop.desktop
$SUDO rm -f /usr/local/bin/aether-session
$SUDO rm -f /usr/share/applications/aether-debian.desktop
$SUDO rm -rf /usr/share/aether-debian
$SUDO rm -f /etc/sddm.conf.d/99-aether-debian.conf
$SUDO rm -rf /usr/share/sddm/themes/aether-debian
$SUDO rm -rf /usr/share/lightdm-webkit/themes/aether-debian
rm -f "${XDG_CONFIG_HOME:-$HOME/.config}/autostart/aether-debian.desktop"

if pgrep -x aether-debian >/dev/null 2>&1; then
  pkill -x aether-debian || true
fi

echo "==> Restored cleanly! GNOME / KDE Plasma is back to default."
echo "    (Optional: remove binary with '$SUDO rm -f /usr/local/bin/aether-debian')"

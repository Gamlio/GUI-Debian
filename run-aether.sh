#!/usr/bin/env bash
# Launch Aether Desktop (Zen Notch) on top of current X11/GNOME/KDE session

set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ -x "/usr/local/bin/aether-debian" ]]; then
  exec /usr/local/bin/aether-debian "$@"
elif [[ -x "$SCRIPT_DIR/src-tauri/target/release/aether-debian" ]]; then
  exec "$SCRIPT_DIR/src-tauri/target/release/aether-debian" "$@"
else
  echo "Binary not built yet. Running Tauri dev mode..."
  cd "$SCRIPT_DIR"
  exec npm run tauri dev
fi

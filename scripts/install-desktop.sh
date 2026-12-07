#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NODE_BIN="$(command -v node)"
LOCAL_BIN="$HOME/.local/bin"
APPS_DIR="$HOME/.local/share/applications"
ICON_DIR="$HOME/.local/share/icons/hicolor/scalable/apps"
DESKTOP_DIR="$HOME/Desktop"

echo "[Preview Lab] Building production bundle..."
cd "$PROJECT_DIR"
npm run build

mkdir -p "$LOCAL_BIN" "$APPS_DIR" "$ICON_DIR"

# 1. Install executable CLI launcher
LAUNCHER_PATH="$LOCAL_BIN/threejs-preview-lab"
cat > "$LAUNCHER_PATH" <<EOF
#!/usr/bin/env bash
exec "$NODE_BIN" "$PROJECT_DIR/scripts/launch-app.mjs" "\$@"
EOF
chmod +x "$LAUNCHER_PATH"

# 2. Install scalable SVG app icon
ICON_PATH="$ICON_DIR/threejs-preview-lab.svg"
cp "$PROJECT_DIR/public/icon.svg" "$ICON_PATH"

# 3. Install KDE / XDG Application Menu entry
DESKTOP_FILE="$APPS_DIR/threejs-preview-lab.desktop"
cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=Three.js Preview Lab
GenericName=3D GLB/GLTF Asset Inspector
Comment=Inspect, tune PBR/Physical materials, test animations, and validate 3D assets in Three.js
Exec=$LAUNCHER_PATH %f
TryExec=$LAUNCHER_PATH
Path=$PROJECT_DIR
Icon=$ICON_PATH
Terminal=false
Categories=Graphics;3DGraphics;
Keywords=3D;Three.js;GLB;GLTF;Blender;PBR;Materials;Animation;Preview;
MimeType=model/gltf-binary;model/gltf+json;
StartupNotify=true
StartupWMClass=threejs-preview-lab
EOF
chmod +x "$DESKTOP_FILE"

# 4. Install clickable Desktop shortcut if Desktop folder exists
if [ -d "$DESKTOP_DIR" ]; then
  DESKTOP_SHORTCUT="$DESKTOP_DIR/Three.js Preview Lab.desktop"
  cp "$DESKTOP_FILE" "$DESKTOP_SHORTCUT"
  chmod +x "$DESKTOP_SHORTCUT"
  echo "[Preview Lab] Desktop shortcut created: $DESKTOP_SHORTCUT"
fi

# 5. Refresh XDG / KDE application caches
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" 2>/dev/null || true
fi
if command -v kbuildsycoca6 >/dev/null 2>&1; then
  kbuildsycoca6 >/dev/null 2>&1 || true
elif command -v kbuildsycoca5 >/dev/null 2>&1; then
  kbuildsycoca5 >/dev/null 2>&1 || true
fi

echo "[Preview Lab] Installed successfully!"
echo "  Launcher : $LAUNCHER_PATH"
echo "  App Menu : $DESKTOP_FILE"
echo "  Icon     : $ICON_PATH"

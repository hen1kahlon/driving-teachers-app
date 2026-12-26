#!/usr/bin/env bash
# Prepares a new Ubuntu 24.04 server for editing videos. Run as root, once; running it again updates the code.
#   bash install-server.sh
# It holds no keys: the owner fills in /etc/teachers-worker.env afterwards.
set -euo pipefail

REPO="https://github.com/hen1kahlon/driving-teachers-app.git"
DIR=/opt/teachers-worker
SETTINGS=/etc/teachers-worker.env
RUN_AS=teachers

[ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }

apt-get update -q
apt-get install -y -q ca-certificates curl git ffmpeg
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/node-setup.sh
  bash /tmp/node-setup.sh
  apt-get install -y -q nodejs
fi

id "$RUN_AS" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$RUN_AS"
if [ -d "$DIR/.git" ]; then git -C "$DIR" pull --ff-only; else git clone --depth 1 "$REPO" "$DIR"; fi
# The code belongs to root: the worker can read it and cannot change it.
(cd "$DIR" && npm ci --no-audit --no-fund)
mkdir -p "$DIR/worker/fonts"

if [ ! -f "$SETTINGS" ]; then
  cp "$DIR/.env.worker.example" "$SETTINGS"
  sed -i "s|^FONTS_DIR=.*|FONTS_DIR=$DIR/worker/fonts|" "$SETTINGS"
fi
chown root:root "$SETTINGS"
chmod 600 "$SETTINGS" # systemd reads it as root and hands the values to the worker

cat > /etc/systemd/system/teachers-worker.service <<UNIT
[Unit]
Description=Video editing worker
After=network-online.target
Wants=network-online.target

[Service]
User=$RUN_AS
WorkingDirectory=$DIR
EnvironmentFile=$SETTINGS
ExecStart=$DIR/node_modules/.bin/tsx worker/edit-worker.ts
Restart=always
RestartSec=10
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable teachers-worker

if grep -q '^SUPABASE_SECRET_KEY=.' "$SETTINGS"; then
  systemctl restart teachers-worker
  echo "Updated and running."
else
  echo "Installed. Next: 1) copy the Heebo font files to $DIR/worker/fonts  2) nano $SETTINGS  3) systemctl start teachers-worker"
fi

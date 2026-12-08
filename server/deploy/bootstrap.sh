#!/bin/sh
# One-time VM setup (Debian 12): Node 24, pnpm, Caddy, a service user and folders.
set -eu
apt-get update -y
apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https sqlite3
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt-get install -y nodejs
npm install -g pnpm@10
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt-get update -y && apt-get install -y caddy
id sellby >/dev/null 2>&1 || useradd --system --home /opt/sellby --shell /usr/sbin/nologin sellby
mkdir -p /opt/sellby /etc/sellby /var/lib/sellby
chown -R sellby:sellby /opt/sellby /var/lib/sellby
chmod 750 /etc/sellby

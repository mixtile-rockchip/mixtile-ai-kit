#!/usr/bin/env bash
# Install only missing packages. Never replace a working Docker installation.
set -euo pipefail
if (( EUID != 0 )); then exec sudo -- "$0" "$@"; fi
[[ $(uname -m) == aarch64 ]] || { echo "Run this on the ARM64 board." >&2; exit 1; }
[[ -d /run/systemd/system ]] || { echo "A systemd host is required." >&2; exit 1; }
packages=()
command -v docker >/dev/null && systemctl cat docker.service >/dev/null 2>&1 || packages+=(docker.io)
command -v python3 >/dev/null || packages+=(python3)
[[ -s /etc/ssl/certs/ca-certificates.crt ]] || packages+=(ca-certificates)
if (( ${#packages[@]} )); then
    apt-get -o Acquire::Retries=2 update
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${packages[@]}"
fi
systemctl start docker.service
docker version --format 'Docker Engine {{.Server.Version}} is ready'

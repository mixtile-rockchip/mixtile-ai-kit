#!/usr/bin/env bash
# Use Docker's official installer only on boards without Docker Engine.
set -euo pipefail
if (( EUID != 0 )); then exec sudo -- "$0" "$@"; fi
[[ $(uname -m) == aarch64 ]] || { echo "Run this on the ARM64 board." >&2; exit 1; }
[[ -d /run/systemd/system ]] || { echo "A systemd host is required." >&2; exit 1; }
packages=()
command -v curl >/dev/null || packages+=(curl)
command -v python3 >/dev/null || packages+=(python3)
[[ -s /etc/ssl/certs/ca-certificates.crt ]] || packages+=(ca-certificates)
if (( ${#packages[@]} )); then
    apt-get -o Acquire::Retries=2 update
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${packages[@]}"
fi
if ! command -v docker >/dev/null || ! systemctl cat docker.service >/dev/null 2>&1; then
    script=$(mktemp)
    trap 'rm -f -- "$script"' EXIT
    curl -fsSL --retry 3 https://get.docker.com -o "$script"
    sh "$script"
fi
systemctl start docker.service
docker version --format 'Docker Engine {{.Server.Version}} is ready'

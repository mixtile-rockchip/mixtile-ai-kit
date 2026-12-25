#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
if (( EUID != 0 )); then exec sudo -- ./install.sh "$@"; fi
umask 077
if [[ "${1:-}" == --request ]]; then
    exec /usr/bin/python3 -EBs host/manager.py --request
fi
command -v docker >/dev/null || { echo "Run ./install-docker.sh first." >&2; exit 1; }
systemctl start docker.service
exec /usr/bin/python3 -EBs host/manager.py "$@"

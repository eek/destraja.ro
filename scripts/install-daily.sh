#!/bin/sh
# Instalează (sau reinstalează) pe Mac cei doi agenți launchd ai utilizatorului: actualizarea zilnică (ro.lastraja.daily,
# luni–vineri la 09:30) și rapoartele cititorilor (ro.destraja.reports, la 10 minute). Dacă Mac-ul doarme la 09:30,
# actualizarea pornește când se trezește.
#   scripts/install-daily.sh            instalează
#   scripts/install-daily.sh --remove   dezinstalează
set -eu
# Altă opțiune (și --help) arată doar comentariul de sus.
case "$*" in ''|--remove) ;; *) grep '^#' "$0"; exit 2 ;; esac
ROOT=$(cd "$(dirname "$0")/.." && pwd)
NODE=$(command -v node)
AGENTS="$HOME/Library/LaunchAgents"
DOMAIN="gui/$(id -u)"

mkdir -p "$ROOT/ops/logs"
for LABEL in ro.lastraja.daily ro.destraja.reports; do
  PLIST="$AGENTS/$LABEL.plist"
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  if [ "${1:-}" = "--remove" ]; then
    rm -f "$PLIST"
    echo "Oprit: $LABEL"
    continue
  fi
  sed -e "s#__ROOT__#$ROOT#g" -e "s#__NODE_DIR__#$(dirname "$NODE")#g" -e "s#__NODE__#$NODE#g" -e "s#__HOME__#$HOME#g" \
    "$ROOT/scripts/launchd/$LABEL.plist" > "$PLIST"
  plutil -lint "$PLIST" >/dev/null
  launchctl bootstrap "$DOMAIN" "$PLIST"
  echo "Instalat: $LABEL (pornire manuală: launchctl kickstart $DOMAIN/$LABEL)"
done

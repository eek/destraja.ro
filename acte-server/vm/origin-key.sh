#!/usr/bin/env bash
# Cheia dintre Worker-ul site-ului (worker/acte.ts) și serverul actelor: Worker-ul o trimite în X-Acte-Key, serverul
# răspunde prin Cloudflare doar cererilor cu ea (lib/server.mjs, checkAccess). Pe VM stă în /etc/acte/origin.env
# (root:acte 0640, citit de systemd), în Worker e secretul ACTE_ORIGIN_KEY. Cheia nu se afișează și nu se scrie pe Mac.
#
#   acte-server/vm/origin-key.sh                   cheie nouă: întâi pe VM (cu cea veche păstrată alături, ca Worker-ul
#                                                  să meargă până primește cheia nouă), apoi în Worker; verifică originea
#   acte-server/vm/origin-key.sh --close-old-host  scoate ACTE_OPEN_HOSTS (acte.destraja.ro răspundea și fără cheie cât
#                                                  a durat mutarea); cheia rămâne aceeași
#
# Prima rulare pune ACTE_OPEN_HOSTS=acte.destraja.ro: adresa veche merge mai departe până la redirecționarea ei.
# Tokenul Cloudflare din la-straja-legi/.env (wrangler secret put pe Worker-ul lastraja). Rulează din rădăcina repo-ului.
set -euo pipefail
# Altă opțiune decât --close-old-host (și --help) arată doar comentariul de sus.
case "$*" in ''|--close-old-host) ;; *) grep '^#' "$0"; exit 2 ;; esac
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
VM=search@192.168.154.10
SSH=(ssh -o BatchMode=yes -o IdentitiesOnly=yes -o IdentityAgent=none -i "$HOME/.ssh/destraja_search_vm" -J destraja-jump)
set -a; . "$HOME/work/la-straja-legi/.env"; set +a

if [ "${1:-}" = --close-old-host ]; then
  "${SSH[@]}" "$VM" 'set -e; f=/etc/acte/origin.env; sudo test -s $f || { echo "lipsește $f" >&2; exit 1; }
    k=$(sudo sed -n "s/^ACTE_ORIGIN_KEY=//p" $f)
    printf "ACTE_ORIGIN_KEY=%s\nACTE_OPEN_HOSTS=\n" "$k" | sudo install -m 640 -o root -g acte /dev/stdin $f
    sudo systemctl restart acte-server; sleep 2; systemctl is-active acte-server'
  echo "VM: ACTE_OPEN_HOSTS gol; doar Worker-ul mai primește pagini prin Cloudflare"
  exit 0
fi

KEY=$(openssl rand -hex 32)
# Pe VM: cheia nouă prima, apoi cea veche (doar una), gazdele deschise păstrate (implicit acte.destraja.ro).
printf '%s\n' "$KEY" | "${SSH[@]}" "$VM" 'set -e; read -r NEW; f=/etc/acte/origin.env
  sudo install -d -m 750 -o root -g acte /etc/acte
  OLD=""; OPEN="acte.destraja.ro"
  if sudo test -s $f; then
    OLD=$(sudo sed -n "s/^ACTE_ORIGIN_KEY=//p" $f | cut -d, -f1)
    OPEN=$(sudo sed -n "s/^ACTE_OPEN_HOSTS=//p" $f)
  fi
  printf "ACTE_ORIGIN_KEY=%s\nACTE_OPEN_HOSTS=%s\n" "$NEW${OLD:+,$OLD}" "$OPEN" | sudo install -m 640 -o root -g acte /dev/stdin $f
  sudo systemctl restart acte-server; sleep 2; systemctl is-active acte-server
  echo "VM: cheia nouă$([ -n "$OLD" ] && echo ", cea veche încă primită"); ACTE_OPEN_HOSTS=${OPEN:-(gol)}"'

# Pentru `wrangler dev` local (opțional): ACTE_DEV_VARS=.dev.vars scrie cheia acolo (fișier ignorat de git, 0600).
if [ -n "${ACTE_DEV_VARS:-}" ]; then
  touch "$ACTE_DEV_VARS" && chmod 600 "$ACTE_DEV_VARS"
  { grep -v '^ACTE_ORIGIN_KEY=' "$ACTE_DEV_VARS" || true; printf 'ACTE_ORIGIN_KEY=%s\n' "$KEY"; } > "$ACTE_DEV_VARS.tmp" && mv "$ACTE_DEV_VARS.tmp" "$ACTE_DEV_VARS"
fi

# În Worker. secret put face o versiune nouă cu codul deja publicat; nu publică site-ul din acest repo.
( cd "$REPO" && printf '%s' "$KEY" | npx wrangler secret put ACTE_ORIGIN_KEY --name lastraja >/dev/null ) && echo "Worker: secretul ACTE_ORIGIN_KEY pus"

# Verificarea, în trei locuri. Regula Cloudflare „Acte: originea doar pentru Worker-ul site-ului” oprește cu 403 orice
# cerere directă din afară, și pe cele cu cheia; de aceea cheia nouă se încearcă pe VM, cu antetele puse de Cloudflare.
ORIGIN=acte-origin.destraja.ro
for _ in $(seq 12); do
  out=$(curl -s -o /dev/null -w '%{http_code}' "https://$ORIGIN/acte/api/sanatate" || true)
  vm=$(printf '%s\n' "$KEY" | "${SSH[@]}" "$VM" 'read -r K; u=http://127.0.0.1:8090/acte/api/sanatate
    h=(-H "Host: acte-origin.destraja.ro" -H "CF-Connecting-IP: 198.51.100.1")
    a=$(curl -s -o /dev/null -w "%{http_code}" "${h[@]}" $u)
    b=$(curl -s -o /dev/null -w "%{http_code}" "${h[@]}" -H @<(printf "X-Acte-Key: %s\n" "$K") $u)
    echo "$a $b"' || true)
  site=$(curl -s -o /dev/null -w '%{http_code}' "https://destraja.ro/acte/cauta?q=verificare$RANDOM" || true)
  if [ "$out" = 403 ] && [ "$vm" = '404 200' ] && [ "$site" = 200 ]; then
    echo "$ORIGIN: 403 direct din afară; pe VM 404 fără cheie, 200 cu cheia nouă; site-ul răspunde"; exit 0
  fi
  sleep 5
done
echo "$ORIGIN: direct $out (aștept 403), pe VM $vm (aștept 404 200), prin site $site (aștept 200); vezi vm/tunnel.sh și journalctl -u acte-server" >&2
exit 1

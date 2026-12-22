#!/bin/zsh
# Recuperarea proiectelor vechi blocate la Cameră (2020–2025, ~1.540 fără analiză), doar cu ChatGPT (GPT 6.1 Sol, pe
# VM): fiecare analiză descarcă textele (aproape toate de pe senat.ro) și le citește, cu OCR pe scanări, în aceeași
# trecere. Gemini și Claude se adaugă mai târziu cu COUNCIL_MODELS=agy / claude ... --due, iar scorul se recalculează.
#
# WORKERS procese în paralel, fiecare cu loturi mici (--max=LOT), ca pauzele să prindă repede. Revendicările din
# .cache/claims/camera împiedică dublurile, între ele și cu rularea zilnică.
#   - în zilele lucrătoare 07:45–09:15 nu pornește loturi (Mac-ul e offline pe drum, 08:10–09:10);
#   - cât rulează zilnicul (ops/daily.lock cu un proces viu) merge un singur proces, ca să nu-i ia ritmul cdep.ro;
#   - cât construiește și publică zilnicul (ops/build.lock cu un proces viu) nu pornește niciun lot: OCR-ul încetinea
#     build-ul (437 s pe 11 decembrie 2026, față de ~250 s); loturile începute își termină treaba;
#   - la limita ChatGPT așteaptă o oră și reia; după 3 loturi la rând cu erori, 30 de minute; nu iese la erori;
#   - un proces se oprește când nu mai găsește nimic de analizat.
# Pornire: nohup zsh scripts/camera-backlog.sh < /dev/null > /dev/null 2>&1 &     Jurnal: ops/logs/camera-backlog.log
set -u
# Fără opțiuni: orice altceva (și --help) arată doar comentariul de sus.
[ $# -eq 0 ] || { grep '^#' "$0"; exit 2; }
cd ~/work/la-straja-legi
export PATH=/Users/eek/.nvm/versions/node/v24.13.0/bin:$PATH LANG=ro_RO.UTF-8
LOG=ops/logs/camera-backlog.log
WORKERS=${WORKERS:-4}
LOT=${LOT:-3}
QUOTA='usage limit|limită de utilizare|weekly limit|session limit|hour limit|rate limit|quota'
say() { echo "[$(date '+%a %d %H:%M')] $*" >> $LOG; }

commute() {
  local hm=$(date +%H%M)
  [ $(date +%u) -le 5 ] && [ $hm -ge 0745 ] && [ $hm -lt 0915 ]
}
daily_running() {
  [ -f ops/daily.lock ] && kill -0 $(cat ops/daily.lock 2>/dev/null) 2>/dev/null
}
building() {
  [ -f ops/build.lock ] && kill -0 $(cat ops/build.lock 2>/dev/null) 2>/dev/null
}

worker() {
  local id=$1 fails=0 out code
  while true; do
    if commute; then sleep 300; continue; fi
    if building; then sleep 60; continue; fi
    if [ $id -gt 1 ] && daily_running; then sleep 300; continue; fi
    out=$(COUNCIL_MODELS=codex node scripts/straja-council.mjs --camera --due --la-camera --max=$LOT < /dev/null 2>&1)
    code=$?
    print -r -- "$out" | grep -E "analizează|└─ Codex|⚠️|⏸️|🏛️" | cut -c1-170 | sed "s/^/[w$id $(date +%H:%M)] /" >> $LOG
    if print -r -- "$out" | grep -qiE "$QUOTA"; then
      say "w$id: limita ChatGPT; reiau peste o oră"; sleep 3600; continue
    fi
    if print -r -- "$out" | grep -qE "Camera: 0 proiecte analizate$"; then
      say "w$id: nimic de analizat; mă opresc"; return 0
    fi
    if [ $code -ne 0 ] || print -r -- "$out" | grep -q "cu erori"; then fails=$((fails + 1)); else fails=0; fi
    if [ $fails -ge 3 ]; then say "w$id: 3 loturi la rând cu erori (cod $code); pauză 30 de minute"; sleep 1800; fails=0; fi
  done
}

say "start: $WORKERS procese, loturi de $LOT, GPT 6.1 Sol"
for i in $(seq 1 $WORKERS); do worker $i & sleep 20; done
wait
say "GATA: toate procesele s-au oprit"

#!/usr/bin/env bash
# Runs the PACT balance games on 4 processes and prints the table (docs/PACT.md, Phase 1).
# usage: bash src/sim/pact-balance-run.sh <dir> <bots> <games per pact per bot> <gold games> [chunk]
#   e.g. bash src/sim/pact-balance-run.sh .tmp-probe/pact-main 9,10,11,12 24 12 6
#   Each bot plays itself; per bot: plain games (twice the chased count), every pact chased with a
#   normal and a gold plate, and full PACT duels. Finished chunks are kept, so a rerun resumes.
set -euo pipefail
dir=$1; bots=$2; games=$3; gold=$4; chunk=${5:-10}
mkdir -p "$dir"
pacts=$(npx tsx src/sim/pact-balance.ts --job=list)
jobs=()
for bot in ${bots//,/ }; do
  for ((f = 0; f < games * 2; f += chunk)); do jobs+=("plain - 0 $f $bot"); done
  for ((f = 0; f < games; f += chunk)); do jobs+=("duel - 0 $f $bot"); done
done
for p in $pacts; do
  for bot in ${bots//,/ }; do
    for ((f = 0; f < games; f += chunk)); do jobs+=("chase $p 0 $f $bot"); done
    for ((f = 0; f < gold; f += chunk)); do jobs+=("chase $p 1 $f $bot"); done
  done
done
printf '%s\n' "${jobs[@]}" | xargs -P 4 -L 1 bash -c '
  out="'"$dir"'/$0-$1-$2-$3-b$4.jsonl"
  if [ ! -s "$out" ]; then
    npx tsx src/sim/pact-balance.ts --job=$0 --pact=$1 --gold=$2 --from=$3 --bot=$4 --games='"$chunk"' > "$out.part" && mv "$out.part" "$out"
  fi
'
npx tsx src/sim/pact-balance.ts --job=report --dir="$dir"

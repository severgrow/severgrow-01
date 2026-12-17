#!/usr/bin/env bash
# Runs the PACT balance games on 4 processes and prints the table (docs/PACT.md, Phase 1).
# usage: bash src/sim/pact-balance-run.sh <dir> <bots> <games per pact per bot> <gold games> [chunk] [first game] [spread]
#   e.g. bash src/sim/pact-balance-run.sh .tmp-probe/pact-main 9,10,11,12 24 12 6
#   Each bot plays itself; per bot: plain games (twice the chased count), every pact chased with a
#   normal plate (goals and end pacts also gold), and full PACT duels. PACT_JOBS=plain,chase picks
#   which jobs run (default all three). Finished chunks are kept, so a rerun resumes.
#   [first game] moves every seed on (a confirmation run on games no tuning has seen); [spread] gives
#   each bot its own seeds (bot k starts at first + k*spread), so the bots' games are not the same deals.
set -euo pipefail
dir=$1; bots=$2; games=$3; gold=$4; chunk=${5:-10}; first=${6:-0}; spread=${7:-0}
mkdir -p "$dir"
pacts=$(npx tsx src/sim/pact-balance.ts --job=list)
golden=" $(npx tsx src/sim/pact-balance.ts --job=list --kind=goal,end) " # a vow is never gold
what=${PACT_JOBS:-plain,duel,chase} # e.g. PACT_JOBS=plain,chase leaves the duels out
jobs=()
start_of() { local k=0; for b in ${bots//,/ }; do [ "$b" = "$1" ] && break; k=$((k + 1)); done; echo $((first + k * spread)); }
for bot in ${bots//,/ }; do
  g0=$(start_of "$bot")
  [[ ,$what, == *,plain,* ]] && for ((f = g0; f < g0 + games * 2; f += chunk)); do jobs+=("plain - 0 $f $bot"); done
  [[ ,$what, == *,duel,* ]] && for ((f = g0; f < g0 + games; f += chunk)); do jobs+=("duel - 0 $f $bot"); done
done
for p in $pacts; do
  for bot in ${bots//,/ }; do
    g0=$(start_of "$bot")
    [[ ,$what, == *,chase,* ]] || continue
    for ((f = g0; f < g0 + games; f += chunk)); do jobs+=("chase $p 0 $f $bot"); done
    [[ $golden == *" $p "* ]] && for ((f = g0; f < g0 + gold; f += chunk)); do jobs+=("chase $p 1 $f $bot"); done
  done
done
printf '%s\n' "${jobs[@]}" | xargs -P 4 -L 1 bash -c '
  out="'"$dir"'/$0-$1-$2-$3-b$4.jsonl"
  if [ ! -s "$out" ]; then
    npx tsx src/sim/pact-balance.ts --job=$0 --pact=$1 --gold=$2 --from=$3 --bot=$4 --games='"$chunk"' > "$out.part" && mv "$out.part" "$out"
  fi
'
npx tsx src/sim/pact-balance.ts --job=report --dir="$dir"

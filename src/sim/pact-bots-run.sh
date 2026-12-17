#!/usr/bin/env bash
# Runs whole PACT matches between the shipped pact bots on 4 processes and prints the report
# (docs/PACT.md section 12).
# usage: bash src/sim/pact-bots-run.sh <dir> <bots> <games per bot> [chunk] [naive games per bot]
#   e.g. bash src/sim/pact-bots-run.sh .tmp-probe/pact-bots 9,10,11,12 500 25 250
#   Each bot plays itself, then (optionally) a naive player who takes a pact at random and ignores it.
#   Finished chunks are kept, so a rerun resumes.
set -euo pipefail
dir=$1; bots=$2; games=$3; chunk=${4:-25}; naive=${5:-0}
mkdir -p "$dir"
jobs=()
for bot in ${bots//,/ }; do
  for ((f = 0; f < games; f += chunk)); do jobs+=("same $f $bot"); done
  for ((f = 0; f < naive; f += chunk)); do jobs+=("naive $f $bot"); done
done
printf '%s\n' "${jobs[@]}" | xargs -P 4 -L 1 bash -c '
  out="'"$dir"'/$0-$1-b$2.jsonl"
  if [ ! -s "$out" ]; then
    npx tsx src/sim/pact-bots.ts --vs=$0 --from=$1 --bot=$2 --games='"$chunk"' > "$out.part" && mv "$out.part" "$out"
  fi
'
npx tsx src/sim/pact-bots.ts --job=report --dir="$dir"

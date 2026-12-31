#!/usr/bin/env bash
# Builds one old version of the game in its own git worktree, outside this checkout.
#   build-old.sh <id> <commit> <channel|-|auto> <work folder>
# The online addresses are dead local ones on purpose: an old build can never find the live server.
set -euo pipefail
id=$1 commit=$2 channel=$3 work=$4
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
tree=$work/wt/$id out=$work/builds/$id
if [ ! -e "$tree/.git" ]; then
  git -C "$repo" worktree add --detach --no-checkout "$tree" "$commit" >/dev/null 2>&1
  git -C "$tree" sparse-checkout set --no-cone '/*' '!/docs/screens' '!/art' '!/apps' '!/web/dist-live' >/dev/null
  git -C "$tree" checkout -q
  ln -sfn "$repo/node_modules" "$tree/node_modules"
fi
[ "$channel" = auto ] && channel=test2
[ "$channel" = - ] && channel=
cd "$tree"
CHANNEL=$channel VITE_ACCOUNTS=off VITE_DUEL_API_URL=http://127.0.0.1:9 VITE_SUPABASE_URL=http://127.0.0.1:9 \
  VITE_SUPABASE_ANON_KEY=none npx vite build --config web/vite.config.ts --outDir "$out" --emptyOutDir --logLevel warn
test -f "$out/index.html"

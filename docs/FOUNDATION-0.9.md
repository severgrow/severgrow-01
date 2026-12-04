# FUTASAKU 0.9: the foundation pass (2026-12-04)

The owner, 2026-12-03: "Make the current repo the most solid foundation we can. Rock solid. Super
optimal, efficient, 2027 level coding ... focus on future proof, modern tech ... See the backbone for
iOS and android app." This pass cleans, splits and measures; it does not change a game rule.

## The way back (if 0.9 is not right)

`/test/` before 0.9 was commit **`515fbc6c`** (in `futa0.5-online`'s own history, so it can never be
lost). The live site (`futasaku.com`) was **`c500d65c`** and is NOT changed by this pass: only a
promote moves live.

To put `/test/` back exactly as it was, without rewriting history (never force-push `futa0.5-online`):

```sh
git fetch origin futa0.5-online
git checkout -B restore-pre-0.9 origin/futa0.5-online
git read-tree -u --reset 515fbc6c      # the whole tree as it was, as one new commit
git commit -m "Back to /test as it was before 0.9 (515fbc6c)"
git push origin restore-pre-0.9:futa0.5-online
```

To show what live (`.com`) shows on `/test/` instead, use `c500d65c` in the `read-tree` line.
Single pieces can be taken back the same way, for example one file:
`git checkout 515fbc6c -- web/e2e/<suite>.ts`. Every file 0.9 removed is in `515fbc6c`.

Server note: `/test/` shares the LIVE server. 0.9's server change is one function written a new way with
the same behaviour (reading an environment variable), so going back needs nothing on the server.

## What changed

(Filled in as each step lands; see the sections below.)

// THE DOCUMENTS STAY FINDABLE (2026-12-29, when 88 files in one folder became six folders and an index):
//   - every document has its line in docs/README.md;
//   - every link between documents, and every docs/….md named in the code, leads to a file that exists.
// Not read: applied migrations (never edited again), the built server file, and history, which may name what is gone.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n').filter((f) => f && existsSync(f));
const docs = files.filter((f) => f.startsWith('docs/') && f.endsWith('.md'));
const read = (f: string): string => readFileSync(f, 'utf8');
const frozen = (f: string): boolean => /^(server\/migrations\/|supabase\/functions\/duel\/bundle\.ts|docs\/history\/)/.test(f);

describe('docs/', () => {
  it('every document has a line in the index', () => {
    const index = read('docs/README.md');
    expect(docs.filter((f) => f !== 'docs/README.md' && !index.includes(`](${f.slice(5)})`))).toEqual([]);
  });

  it('every link leads somewhere', () => {
    const dead = files.filter((f) => f.endsWith('.md') && !frozen(f)).flatMap((f) => [...read(f).matchAll(/\]\(([^)\s]+)\)/g)]
      .map((m) => m[1]!.split('#')[0]!).filter((u) => u && !/^([a-z]+:|\/)/.test(u))
      .map((u) => ({ u, to: normalize(join(dirname(f), u)).replace(/\/$/, '') }))
      // (In the repo, not merely on this disk: screenshots are ignored by git, so a link to one is dead for everyone else.)
      .filter(({ to }) => !files.some((x) => x === to || x.startsWith(`${to}/`))).map(({ u }) => u).map((u) => `${f} -> ${u}`));
    expect(dead).toEqual([]);
  });

  it('every document the code names exists', () => {
    const dead = files.filter((f) => /\.(ts|mjs|css|html|yml|json|md|py|sh|toml)$/.test(f) && !frozen(f) && f !== 'tests/ci-scope.test.ts' && f !== 'web/tests/no-daily.test.ts')
      .flatMap((f) => [...read(f).matchAll(/(?<![\w./:])docs\/[A-Za-z0-9._/-]+\.md\b/g)].map((m) => m[0]).filter((p) => !existsSync(p)).map((p) => `${f} -> ${p}`));
    expect(dead).toEqual([]);
  });
});

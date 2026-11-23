// /TEST-ONLY FEATURES (owner, 2026-11-23: experimental modes and skins "only on /test so this and
// skins don't get promoted at all - we're building only for the live version"). Live and /test are
// the same build; the ROUTE is the only thing that tells them apart, so it is the gate.
import { describe, expect, it } from 'vitest';
import { onTestRoute } from '../src/test-route.js';
import { experimentalVisible } from '../src/experimental/mount.js';

describe('features kept to /test', () => {
  it('knows the /test route and nothing else', () => {
    expect(onTestRoute('/test/')).toBe(true);
    expect(onTestRoute('/test')).toBe(true);
    expect(onTestRoute('/test/index.html')).toBe(true);
    expect(onTestRoute('/')).toBe(false);
    expect(onTestRoute('/testing/')).toBe(false);
    expect(onTestRoute('/firststep/')).toBe(false);
  });

  it('never shows the experimental modes on live, whatever the address says', () => {
    expect(experimentalVisible('/test/', '')).toBe(true);
    expect(experimentalVisible('/', '')).toBe(false);
    expect(experimentalVisible('/', '?experimental')).toBe(false);
    expect(experimentalVisible('/', '?experimental=1&x=2')).toBe(false);
  });
});

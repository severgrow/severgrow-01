// The Android app's Share (web/src/platform/shell-share.ts): the page gets the two functions a phone's
// browser has, backed by the app's own share sheet; the website and the iPhone app are left alone.
import { describe, expect, it } from 'vitest';
import { installShellShare } from '../src/platform/shell-share.js';

const shell = (over: { platform?: string; fail?: unknown; files?: boolean } = {}) => {
  const said: { shared: Record<string, unknown>[]; written: { path: string; data: string; directory: string }[] } = { shared: [], written: [] };
  const scope = {
    navigator: {} as Navigator,
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => over.platform ?? 'android',
      Plugins: {
        Share: { share: async (o: Record<string, unknown>) => { if (over.fail) throw over.fail; said.shared.push(o); return {}; } },
        ...(over.files === false ? {} : { Filesystem: { writeFile: async (o: { path: string; data: string; directory: string }) => { said.written.push(o); return { uri: `file:///cache/${o.path}` }; } } }),
      },
    },
  };
  return { scope, said };
};

describe('Share inside the Android app', () => {
  it('leaves the website, the iPhone app and a page that can already share alone', () => {
    const web = { navigator: {} };
    expect(installShellShare(web)).toBe(false);
    expect('share' in web.navigator).toBe(false);
    expect(installShellShare(shell({ platform: 'ios' }).scope)).toBe(false);
    const own = shell(), share = async () => undefined;
    Object.assign(own.scope.navigator, { share });
    expect(installShellShare(own.scope)).toBe(false);
    expect(own.scope.navigator.share).toBe(share);
  });

  it('shares a link as it is', async () => {
    const { scope, said } = shell();
    expect(installShellShare(scope)).toBe(true);
    await scope.navigator.share({ title: 'FUTASAKU', text: 'Join me', url: 'https://www.futasaku.com/?i=ABC' });
    expect(said.shared).toEqual([{ title: 'FUTASAKU', text: 'Join me', url: 'https://www.futasaku.com/?i=ABC' }]);
    expect(said.written).toEqual([]);
  });

  it('writes a picture byte for byte and shares the file', async () => {
    const { scope, said } = shell();
    installShellShare(scope);
    const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => (i * 31) % 256);
    const file = new File([bytes], 'futasaku-result.png', { type: 'image/png' });
    expect(scope.navigator.canShare({ files: [file] })).toBe(true);
    await scope.navigator.share({ files: [file], title: 'FUTASAKU' });
    expect(said.shared).toEqual([{ title: 'FUTASAKU', files: ['file:///cache/share/futasaku-result.png'] }]);
    expect(said.written[0]!.directory).toBe('CACHE');
    expect(Buffer.from(said.written[0]!.data, 'base64').equals(Buffer.from(bytes))).toBe(true);
  });

  it('says it cannot take files when it cannot write them, or when one is empty', () => {
    const none = shell({ files: false });
    installShellShare(none.scope);
    expect(none.scope.navigator.canShare({ files: [new File(['x'], 'a.png')] })).toBe(false);
    expect(none.scope.navigator.canShare({ text: 'hello' })).toBe(true);
    const some = shell();
    installShellShare(some.scope);
    expect(some.scope.navigator.canShare({ files: [new File([], 'a.png')] })).toBe(false);
  });

  it('a closed share sheet is not an error; a real failure is', async () => {
    const shut = shell({ fail: new Error('Share canceled') });
    installShellShare(shut.scope);
    await expect(shut.scope.navigator.share({ text: 'x' })).rejects.toMatchObject({ name: 'AbortError' });
    const broken = shell({ fail: new Error('no activity') });
    installShellShare(broken.scope);
    await expect(broken.scope.navigator.share({ text: 'x' })).rejects.toThrow('no activity');
  });
});

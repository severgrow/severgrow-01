// THE APP (Android and iOS, docs/NATIVE-APPS.md) is the same game inside a native shell. Its page
// does not live at futasaku.com: the shell serves it from `https://localhost` (Android) or
// `capacitor://localhost` (iOS). Everything here is the small set of facts that follow from that,
// kept as pure functions so they are proven without a phone.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  APP_ID,
  PUBLIC_SITE,
  SIGN_IN_RETURN,
  backAction,
  googleOffered,
  joinHashFromLink,
  publicPage,
  signInReturnSearch,
} from '../src/native/shell.js';
import { inviteLink } from '../src/online/lobby.js';
import { publicAppOrigin } from '../src/online/config.js';
import { FEEDBACK } from '../../src/strings.js';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('the app: where sign-in comes back to', () => {
  it('the app comes back by its own link, made from its store identity', () => {
    expect(SIGN_IN_RETURN).toBe(`${APP_ID}://signin`);
    // The start of sign-in picks it only in an app build; a browser still returns to its own page.
    expect(read('../src/accounts/mount.ts')).toContain('IS_NATIVE ? SIGN_IN_RETURN : redirectTarget(location)');
  });

  it('reads the code out of the return link, and only the sign-in parameters', () => {
    expect(signInReturnSearch(`${SIGN_IN_RETURN}?code=abcdefgh-1234`)).toBe('?code=abcdefgh-1234');
    expect(signInReturnSearch(`${SIGN_IN_RETURN}?code=abcdefgh-1234&seed=7&lab=1`)).toBe('?code=abcdefgh-1234');
    expect(signInReturnSearch(`${SIGN_IN_RETURN}?error=access_denied&error_description=cancelled`))
      .toBe('?error=access_denied&error_description=cancelled');
  });

  it('a provider error that arrives in the hash is still a sign-in return', () => {
    expect(signInReturnSearch(`${SIGN_IN_RETURN}#error=server_error&error_description=nope`))
      .toBe('?error=server_error&error_description=nope');
  });

  it('ignores every other link: another app id, another host, a web page, rubbish', () => {
    expect(signInReturnSearch('com.other.app://signin?code=abcdefgh-1234')).toBeNull();
    expect(signInReturnSearch(`${APP_ID}://elsewhere?code=abcdefgh-1234`)).toBeNull();
    expect(signInReturnSearch('https://www.futasaku.com/?code=abcdefgh-1234')).toBeNull();
    expect(signInReturnSearch(`${SIGN_IN_RETURN}`)).toBeNull();
    expect(signInReturnSearch('not a link')).toBeNull();
  });
});

describe('the app: Google sign-in', () => {
  it('is offered in a browser and on Android, and not on iOS until Sign in with Apple exists', () => {
    // App Store Review Guideline 4.8: an app that offers Google sign-in must also offer an
    // equivalent such as Sign in with Apple. The iOS app signs in by email code until it does.
    expect(googleOffered(null)).toBe(true);
    expect(googleOffered('android')).toBe(true);
    expect(googleOffered('ios')).toBe(false);
  });
});

describe('the app: links other people open', () => {
  it('an invite made in the app carries the public address, never the shell\'s own', () => {
    expect(publicAppOrigin({ origin: 'https://localhost', pathname: '/' }, true)).toBe(PUBLIC_SITE);
    expect(publicAppOrigin({ origin: 'capacitor://localhost', pathname: '/' }, true)).toBe(PUBLIC_SITE);
    expect(inviteLink('ABCD12', publicAppOrigin({ origin: 'capacitor://localhost', pathname: '/' }, true)))
      .toBe('https://www.futasaku.com/#/join/ABCD12');
  });

  it('a browser keeps making invites for the address it is on', () => {
    expect(publicAppOrigin({ origin: 'https://www.futasaku.com', pathname: '/test/' }, false)).toBe('https://www.futasaku.com/test');
    expect(publicAppOrigin({ origin: 'https://www.futasaku.com', pathname: '/' }, false)).toBe('https://www.futasaku.com');
  });

  it('an invite link that opens the app becomes the same join hash the page already understands', () => {
    expect(joinHashFromLink('https://www.futasaku.com/#/join/ABCD12')).toBe('#/join/ABCD12');
    expect(joinHashFromLink('https://futasaku.com/test/#/join/ABCD12')).toBe('#/join/ABCD12');
    expect(joinHashFromLink('https://www.futasaku.com/')).toBeNull();
    expect(joinHashFromLink('https://evil.example/#/join/ABCD12')).toBeNull();
    expect(joinHashFromLink(`${SIGN_IN_RETURN}?code=abcdefgh-1234`)).toBeNull();
    expect(joinHashFromLink('nonsense')).toBeNull();
  });

  it('the privacy and terms pages are the public ones (the shell has no /privacy/ address)', () => {
    expect(publicPage('./privacy/', false)).toBe('./privacy/');
    expect(publicPage('./privacy/', true)).toBe('https://www.futasaku.com/privacy/');
    expect(publicPage('./terms/', true)).toBe('https://www.futasaku.com/terms/');
  });
});

describe('the app: the Android Back button', () => {
  it('closes what is open; on the bare menu it puts the app away', () => {
    expect(backAction({ menuShowing: true, dialogOpen: false })).toBe('leave');
    expect(backAction({ menuShowing: true, dialogOpen: true })).toBe('escape');
    expect(backAction({ menuShowing: false, dialogOpen: false })).toBe('escape');
  });
});

describe('the app: what a browser build must never carry', () => {
  it('the shell\'s plugins are only ever loaded lazily, from the native folder', () => {
    // A browser build defines __NATIVE__ as false, so these imports are dead code and the bundler
    // drops them: the website ships none of the app's code.
    const mount = read('../src/native/mount.ts');
    expect(mount).not.toMatch(/^import [^t][^\n]*@capacitor\//m);
    expect(mount).toContain("import('@capacitor/app')");
    const shell = read('../src/native/shell.ts');
    expect(shell).not.toContain('@capacitor/');
  });

  it('every place that loads the shell spells the build switch out, so the bundler can fold it', () => {
    // `IS_NATIVE` imported from another module is a runtime value to the bundler: an import() behind
    // it stays in a website build. The literal expression is replaced at build time and the branch
    // (and the files behind it) disappear. scripts/check-channel-assets.mjs checks the built result.
    const guard = "typeof __NATIVE__ !== 'undefined' && __NATIVE__ === true";
    for (const file of ['../src/main.ts', '../src/accounts/mount.ts', '../src/ui/sharecard.ts', '../src/replay/video.ts', '../src/online/lobby-ui.ts']) {
      const source = read(file);
      const loads = source.split('\n').filter((line) => /import\('\.\.?\/native\/mount\.js'\)/.test(line));
      expect(loads.length, file).toBeGreaterThan(0);
      expect(source, file).not.toMatch(/^import [^\n]*native\/mount\.js/m);
      for (const line of loads) {
        const at = source.indexOf(line);
        expect(source.slice(Math.max(0, at - 120), at + line.length), file).toContain(guard);
      }
    }
    expect(read('../../scripts/check-channel-assets.mjs')).toContain("the app's shell leaked into a website build");
  });

  it('the app registers no service worker and shows no "add to home screen" invitation', () => {
    const main = read('../src/main.ts');
    expect(main).toMatch(/if \(!IS_NATIVE && !IS_TEST && 'serviceWorker' in navigator/);
    expect(read('../src/logic/install.ts')).toContain('isStandalone() || IS_NATIVE) return;');
  });
});

describe('the app: words a store does not accept', () => {
  it('the menu line says the version, not "beta" (App Store Review Guideline 2.2); the web keeps its own', () => {
    expect(FEEDBACK.appNote(FEEDBACK.betaVersion)).toBe(`Version ${FEEDBACK.betaVersion} ·`);
    expect(FEEDBACK.appNote(FEEDBACK.betaVersion)).not.toMatch(/beta/i);
    // Both places that paint the line (the page, and the built HTML's first frame) choose by build.
    expect(read('../src/feedback/beta-line.ts')).toContain('if (IS_NATIVE) beta.append(document.createTextNode(`${FEEDBACK.appNote(FEEDBACK.betaVersion)} `));');
    expect(read('../vite.config.ts')).toContain('nativeBuild ? FEEDBACK.appNote(FEEDBACK.betaVersion) : FEEDBACK.betaNote(FEEDBACK.betaVersion)');
  });

  it('the tester guide (home-screen steps, "Welcome, tester") is not reachable in the app', () => {
    const feedback = read('../src/feedback/mount.ts');
    expect(feedback).toContain('if (IS_NATIVE) actions.append(cancelBtn, sendBtn);');
    expect(feedback).toContain("location.hash === '#beta' && !IS_NATIVE");
  });
});

// THE PRIVACY POLICY AND THE TERMS as panels of the game: futasaku.com/#privacy and /#terms open them in every
// build, even an offline-only one. The same documents have crawlable pages of their own (web/build/).
import { PRIVACY } from '../../../src/strings.js';
import { TERMS } from '../terms.js';
import { windowHead } from '../ui/window-head.js';
import { el, sheet } from './dom.js';

export const mountPolicies = (): { openPrivacy: () => void; openTerms: () => void } => {
  const policyHeading = (title: string, label: string, key: string, dismiss: () => void) => {
    const { head, close } = windowHead(title, label, dismiss);
    close!.dataset.acct = key;
    return head;
  };

  // ---- 0. the privacy policy at futasaku.com/#privacy (every build, even offline-only ones) ----
  const privacy = sheet('acct-privacy', PRIVACY.title);
  privacy.panel.dataset.reading = '';
  privacy.panel.append(
    policyHeading(PRIVACY.title, PRIVACY.close, 'privacy-close', privacy.close),
    el('p', 'acct-small', PRIVACY.updated), el('p', '', PRIVACY.intro),
  );
  // The same document at its canonical, crawlable address (real HTML, no JavaScript needed). The
  // panel stays the offline-friendly view; this normal anchor just makes the two visibly one page.
  const canonicalPolicy = el('a', 'acct-linkbtn', 'futasaku.com/privacy');
  canonicalPolicy.href = './privacy/';
  canonicalPolicy.style.alignSelf = 'flex-start';
  canonicalPolicy.style.paddingLeft = '0';
  privacy.panel.append(canonicalPolicy);
  for (const s of PRIVACY.sections) {
    privacy.panel.append(el('h3', '', s.heading));
    const ul = el('ul');
    for (const line of s.lines) ul.append(el('li', '', line));
    privacy.panel.append(ul);
  }
  const openPrivacy = () => {
    privacy.open(() => {
      if (location.hash === '#privacy') history.replaceState(history.state, '', location.pathname + location.search);
    });
    privacy.panel.scrollTop = 0;
  };
  // ---- 0b. the terms of use at futasaku.com/#terms (launch readiness, 2026-11-12), the same panel ----
  const terms = sheet('acct-terms', TERMS.title);
  terms.panel.dataset.reading = '';
  terms.panel.append(
    policyHeading(TERMS.title, TERMS.close, 'terms-close', terms.close),
    el('p', 'acct-small', TERMS.updated), el('p', '', TERMS.intro),
  );
  {
    const canonicalTerms = el('a', 'acct-linkbtn', 'futasaku.com/terms');
    canonicalTerms.href = './terms/';
    canonicalTerms.style.alignSelf = 'flex-start';
    canonicalTerms.style.paddingLeft = '0';
    terms.panel.append(canonicalTerms);
    for (const s of TERMS.sections) {
      terms.panel.append(el('h3', '', s.heading));
      const ul = el('ul');
      for (const line of s.lines) ul.append(el('li', '', line));
      terms.panel.append(ul);
    }
  }
  const openTerms = () => {
    terms.open(() => {
      if (location.hash === '#terms') history.replaceState(history.state, '', location.pathname + location.search);
    });
    terms.panel.scrollTop = 0;
  };
  const checkHash = () => {
    if (location.hash === '#privacy') openPrivacy();
    if (location.hash === '#terms') openTerms();
  };
  checkHash();
  window.addEventListener('hashchange', checkHash);
  return { openPrivacy, openTerms };
};

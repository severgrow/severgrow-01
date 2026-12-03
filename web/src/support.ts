// The help page. Rendered as the static page /support (web/src/privacy-page.ts), from this one source.
//
// WHY IT EXISTS (store readiness, 2026-12-03; docs/NATIVE-APPS.md): the App Store asks every app for
// a public "Support URL" that leads to a way of reaching its maker, and Google Play asks for a public
// address where a player can learn how to delete their account without installing the app. This page
// is both. Keep it TRUE to the game: the keys are named by their own strings, and what stays after a
// deletion is the privacy policy's own sentence, never a second version of it.
import { ACCOUNT, FEEDBACK, ONLINE, PRIVACY } from '../../src/strings.js';

const deleting = PRIVACY.sections.find((section) => section.heading === 'Deleting your data')!;

export const SUPPORT = Object.freeze({
  title: 'Help',
  updated: 'Last updated 3 December 2026',
  intro:
    'How to get help with FUTASAKU, report a problem or a player, and delete your account. This is the same for the website and for the Android and iPhone apps.',
  sections: Object.freeze([
    Object.freeze({
      heading: 'Get help',
      lines: Object.freeze([
        `Anything odd, confusing, slow or broken: in the game, open Settings (or the menu while you play) and tap ${FEEDBACK.open}. Your message goes straight to the person who makes the game.`,
        'Or write to info@futasaku.com. We reply within 30 days.',
      ]),
    }),
    Object.freeze({
      heading: 'Delete your account',
      lines: Object.freeze([
        `In the game: Settings → ${ACCOUNT.deleteAccount}. Your sign-in and your email address are deleted from FUTASAKU at once, and your other devices are signed out.`,
        deleting.lines[1]!,
        'To have everything removed, matches included, or to delete your account without opening the game, email info@futasaku.com from the address you signed in with.',
      ]),
    }),
    Object.freeze({
      heading: 'Report or block a player',
      lines: Object.freeze([
        `In the Planet chat, tap a message from another player, then ${ONLINE.worldChatReport} or ${ONLINE.worldChatBlock}.`,
        'In a duel, the chat has its own keys to report a message, to mute the chat and to block chat with your opponent. Reporting a message also mutes that chat.',
        'Rude words are hidden automatically. A reported message is kept with your report so it can be reviewed.',
      ]),
    }),
    Object.freeze({
      heading: 'Rules and privacy',
      lines: Object.freeze([
        'The rules of fair play are in the terms of use, at futasaku.com/terms.',
        'How we handle your data is in the privacy policy, at futasaku.com/privacy.',
        'FUTASAKU is run by Patryk Socha.',
      ]),
    }),
  ]),
});

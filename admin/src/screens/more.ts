// MORE (launch readiness, 2026-11-23): everything still needed but rarely used, folded away so nothing
// is lost. Each line opens the screen it always opened (the same address as before).
import { el, type Ctx } from '../ui.js';

const GROUPS: { title: string; items: { route: string; label: string; what: string }[] }[] = [
  { title: 'Players and play', items: [
    { route: 'bots', label: 'Bots and test accounts', what: 'Accounts the automated tests created, and your corrections.' },
    { route: 'campaign', label: 'Campaign progress', what: 'Clears per level and chapter, and where completion falls off.' },
    { route: 'matches', label: 'Online matches', what: 'Every match with its result, players and move timeline.' },
    { route: 'analytics', label: 'Older retention figures', what: 'The pre-launch view: activity from accounts, online games and tiles only.' },
  ] },
  { title: 'Seeds and the world', items: [
    { route: 'seeds', label: 'Seeds and world', what: 'Seeds paid and spent, the ledger, and tile owners; give or take Seeds; set a tile owner.' },
  ] },
  { title: 'Fixing things', items: [
    { route: 'reports', label: 'All problem reports and crashes', what: 'The full list with filters, private notes and CSV export.' },
    { route: 'status', label: 'Full status panel', what: 'Every health check with its numbers, refreshed every minute.' },
    { route: 'ops', label: 'Health and ops', what: 'Stuck matches, guest clean-up, builds with the most crashes, rules-version drift.' },
    { route: 'overview', label: 'Old overview', what: 'The previous home page: counts, the world, Seeds, reports at a glance.' },
  ] },
];

export const renderMore = (host: HTMLElement, _ctx: Ctx): void => {
  host.replaceChildren(
    ...GROUPS.map((g) => el('section', { class: 'card' },
      el('h2', { class: 'card-title', text: g.title }),
      el('ul', { class: 'more-list' }, ...g.items.map((i) => el('li', {},
        el('a', { href: `#/${i.route}`, class: 'more-link' }, el('strong', { text: i.label }), el('span', { class: 'muted small', text: i.what })),
      ))),
    )),
  );
};

// THE PACT STRIP (docs/PACT.md section 13): what look.ts `stripView` says, drawn. The same markup stands
// over the cockpit on a phone and in the desk window on a computer; the page's CSS lays it out.
import { pictureSvg } from './pictures.js';
import { pactById } from '../../../src/pact/index.js';
import { STATUS_WORD } from './look.js';
import type { PlateLook, StripCard, StripView } from './look.js';

const card = (c: StripCard, choosing: boolean): string => {
  const tag = choosing ? 'button' : 'div';
  const role = choosing ? `type="button" role="radio" aria-checked="${c.chosen}"${c.out ? ' disabled' : ''}` : 'role="listitem"';
  return `<${tag} class="ps-card" ${role} data-pact="${c.id}" data-mine="${c.mine ?? ''}" data-out="${c.out ? 1 : 0}" aria-label="${c.label}">` +
    `<i class="ps-lamp" aria-hidden="true"></i>${pictureSvg(c.id)}<b class="ps-name">${c.name}</b><span class="ps-goal">${c.goal}</span><span class="ps-pays">${c.pays}</span></${tag}>`;
};

export const stripMarkup = (v: StripView): string =>
  `<header class="ps-head"><p class="ps-lead" role="status"><b><i class="pf-lamp" aria-hidden="true"></i>${v.lead}</b><span>${v.sub}</span></p>` +
  v.keys.map((k) => `<button type="button" class="btn ${k.tone === 'main' ? 'primary' : 'ghost'} ps-key" data-act="${k.act}" data-tone="${k.tone}" aria-label="${k.label}"${k.on ? '' : ' disabled'}>${k.word}</button>`).join('') +
  (v.closes ? '<button type="button" class="ps-close" aria-label="Close">\u00d7</button>' : '') +
  `</header><div class="ps-cards" role="${v.choosing ? 'radiogroup' : 'list'}" aria-label="The three pacts">${v.cards.map((c) => card(c, v.choosing)).join('')}</div>`;

/** The three things to know, shown once in place of the cards (and on the "?" key). */
export const helpMarkup = (): string =>
  '<header class="ps-head"><p class="ps-lead"><b>PACT</b><span>THREE THINGS TO KNOW</span></p><button type="button" class="btn primary ps-key" data-act="gotit" data-tone="main">GOT IT</button></header>' +
  '<ol class="ps-help"><li>Pick one in secret. Do it to score.</li><li>Call theirs. Right pays, wrong costs.</li><li>Raise yours late. Double or lose.</li></ol>';

const SEAL = '<svg class="pact-pic" viewBox="0 0 48 40" aria-hidden="true" focusable="false"><circle class="px-line" cx="24" cy="20" r="12.5"/><path class="px-line" d="M24 12L32 20L24 28L16 20Z"/><circle class="px-line" cx="24" cy="20" r="2"/></svg>';

/**
 * One pact on its own, as the call moment and the reveal show it: the same plate as on the table. Face
 * down it is its seal and nothing else; raised, it is inlaid with gold; `state` prints what became of it.
 */
export const lonePact = (look: PlateLook | null, state = false): string => {
  if (!look) return '';
  const def = look.pact ? pactById(look.pact) : null;
  const settled = look.status !== 'sealed';
  return `<div class="ps-card ps-lone" data-face="${look.face}" data-status="${look.status}" data-gold="${look.gold ? 1 : 0}">${def ? pictureSvg(def.id) : SEAL}` +
    `<b class="ps-name">${def ? def.name : look.gold ? 'RAISED' : 'SEALED'}</b><span class="ps-goal">${def ? def.goal : ''}</span>` +
    `${state && settled ? `<span class="ps-state">${look.gold && look.status !== 'burned' ? 'RAISED \u00b7 ' : ''}${STATUS_WORD[look.status]}</span>` : ''}<i class="ps-burn" aria-hidden="true"></i></div>`;
};

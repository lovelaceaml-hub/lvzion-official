/**
 * What the Studio workbench can change on the screen, and the check every change passes in the browser, on the
 * server and when the assistant proposes one. A change is a proposal: it is drawn over the real page and never saved
 * into it.
 */
export const SIZES = {
  phone: {label: 'Phone', w: 390, h: 844},
  'duo-closed': {label: 'Duo closed', w: 466, h: 678},
  'duo-open': {label: 'Duo open', w: 669, h: 951},
  tablet: {label: 'Tablet', w: 820, h: 1180},
  desktop: {label: 'Computer', w: 1440, h: 900},
  tv: {label: 'TV', w: 1920, h: 1080},
} as const;
export type Size = keyof typeof SIZES;
export const RANGES = {
  every: {label: 'Every screen size', query: ''},
  phone: {label: 'Phones only', query: '(max-width:599px)'},
  middle: {label: 'Foldable and tablet only', query: '(min-width:600px) and (max-width:899px)'},
  wide: {label: 'Computers and TV only', query: '(min-width:900px)'},
} as const;
export type Range = keyof typeof RANGES;
export const LOOKS = {both: 'Light and dark', light: 'Light only', dark: 'Dark only'} as const;
export type Look = keyof typeof LOOKS;
export type Scope = 'one' | 'shared' | 'token';

/** Every style the inspector offers, in plain words. */
export const PROPS = {
  color: 'Text color', 'background-color': 'Background', 'border-color': 'Border color',
  'font-size': 'Text size', 'font-weight': 'Weight', 'line-height': 'Line height', 'letter-spacing': 'Letter spacing', 'text-align': 'Text alignment',
  'padding-top': 'Space inside, top', 'padding-right': 'Space inside, right', 'padding-bottom': 'Space inside, bottom', 'padding-left': 'Space inside, left',
  'margin-top': 'Space outside, top', 'margin-bottom': 'Space outside, bottom', gap: 'Space between items',
  width: 'Width', height: 'Height', 'min-height': 'Lowest height', 'max-width': 'Greatest width',
  'border-width': 'Border width', 'border-radius': 'Corners', 'box-shadow': 'Shadow', opacity: 'See-through',
  'flex-direction': 'Direction', 'align-items': 'Line up across', 'justify-content': 'Line up along', translate: 'Position',
  'transition-duration': 'Motion time',
} as const;
export type Prop = keyof typeof PROPS;

export type Change = {
  id: string;
  kind: 'style' | 'token' | 'text' | 'hide' | 'order' | 'behaviour';
  scope: Scope;
  /** Where it is drawn. Empty for a shared value and for a note about behaviour. */
  selector: string;
  /** The part in plain words, from the app's own source. Never what a record says. */
  what: string;
  prop: string;
  before: string;
  after: string;
  range: Range;
  look: Look;
};
export type Proposal = {page: string; note: string; changes: Change[]; affects: string[]};

const has = <T extends object>(set: T, key: unknown): key is keyof T => typeof key === 'string' && Object.hasOwn(set, key);
const VALUE = /^(?!.*(?:url|expression|image|attr|env)\()[#\w\s.,%()+\-/]{1,160}$/i;
const SELECTOR = /^[\w\s#.\-:()>[\]="*~]{1,600}$/;
const TOKEN = /^--lvz-[a-z0-9-]{1,60}$/;
const line = (v: unknown, max: number) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
export const wordsFor = (change: Pick<Change, 'kind' | 'prop'>) => change.kind === 'style' && has(PROPS, change.prop) ? PROPS[change.prop] :
  change.kind === 'text' ? 'Words' : change.kind === 'hide' ? 'Shown' : change.kind === 'order' ? 'Place in the list' : change.kind === 'behaviour' ? 'What it does' : change.prop;

export function readChange(value: unknown): Change | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const base = {id: line(v.id, 40), what: line(v.what, 160), before: line(v.before, 500), selector: typeof v.selector === 'string' ? v.selector : '',
    range: has(RANGES, v.range) ? v.range : 'every' as const, look: has(LOOKS, v.look) ? v.look : 'both' as const};
  if (!/^[\w-]{1,40}$/.test(base.id) || !base.what) return null;
  const drawn = SELECTOR.test(base.selector), after = line(v.after, 2000), shared: Scope = v.scope === 'shared' ? 'shared' : 'one';
  switch (v.kind) {
    case 'style': return drawn && has(PROPS, v.prop) && VALUE.test(after) ? {...base, kind: 'style', scope: shared, prop: v.prop, after} : null;
    case 'token': return typeof v.prop === 'string' && TOKEN.test(v.prop) && VALUE.test(after) ? {...base, kind: 'token', scope: 'token', selector: '', prop: v.prop, after} : null;
    case 'text': return drawn && after && after.length <= 200 && base.before ? {...base, kind: 'text', scope: 'one', prop: 'text', after} : null;
    case 'hide': return drawn ? {...base, kind: 'hide', scope: shared, prop: 'display', before: 'Shown', after: 'Hidden'} : null;
    case 'order': return drawn && /^-?\d{1,3}$/.test(after) ? {...base, kind: 'order', scope: 'one', prop: 'order', after} : null;
    case 'behaviour': return after ? {...base, kind: 'behaviour', scope: 'one', selector: drawn ? base.selector : '', prop: 'behaviour', after} : null;
    default: return null;
  }
}

/** The checked proposal, or null. `fixed` says whether a piece of text is written in the app's source. */
export function readProposal(value: unknown, pages: ReadonlySet<string>, fixed: (text: string) => boolean): Proposal | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.page !== 'string' || !pages.has(v.page) || !Array.isArray(v.changes) || v.changes.length > 200) return null;
  const changes = v.changes.map(readChange);
  // Words on a page can be a person's name. Only words written in the app's own source are ever kept.
  if (changes.some(c => !c || (c.kind === 'text' && !fixed(c.before)) || quoted(c.what).some(text => !fixed(text)))) return null;
  return {page: v.page, note: line(v.note, 4000), changes: changes as Change[],
    affects: Array.isArray(v.affects) ? v.affects.slice(0, 80).filter((a): a is string => typeof a === 'string' && pages.has(a)) : []};
}
const quoted = (text: string) => [...text.matchAll(/“([^”]*)”/g)].map(m => m[1]);

/** The styles that draw a set of changes over a page. */
export function cssFor(changes: readonly Change[]): string {
  const out: string[] = [];
  for (const raw of changes) {
    const c = readChange(raw);
    if (!c) continue;
    const looks = c.look === 'both' ? [''] : c.look === 'dark' ? [':root[data-lvz-scheme="dark"]'] : [':root:not([data-lvz-scheme="dark"])'];
    const root = looks[0];
    let rule = '';
    if (c.kind === 'token') rule = `${root || ':root:root'}{${c.prop}:${c.after}!important}`;
    else if (c.kind === 'style') rule = `${root} ${c.selector}{${c.prop}:${c.after}!important${c.prop === 'border-width' ? ';border-style:solid!important' : ''}}`;
    else if (c.kind === 'hide') rule = `${root} ${c.selector}{display:none!important}`;
    else if (c.kind === 'order') rule = `${root} ${c.selector}{order:${c.after}!important}`;
    if (rule) out.push(RANGES[c.range].query ? `@media ${RANGES[c.range].query}{${rule}}` : rule);
  }
  return out.join('\n');
}
/** One change per part, style, size and look: the newest replaces the one before and keeps the first "before". */
export function addChange(list: readonly Change[], next: Change): Change[] {
  const same = (c: Change) => c.kind === next.kind && c.selector === next.selector && c.prop === next.prop && c.range === next.range && c.look === next.look && c.kind !== 'behaviour';
  const old = list.find(same);
  return [...list.filter(c => !same(c)), old ? {...next, id: old.id, before: old.before} : next];
}
/** The line the owner can paste into the command app. */
export function studioCode(id: string, title: string, p: Proposal): string {
  const text = JSON.stringify({id, title, path: p.page, note: p.note, affects: p.affects, changes: p.changes.map(c => ({what: c.what, prop: wordsFor(c), before: c.before, after: c.after,
    scope: c.scope === 'one' ? 'This one' : c.scope === 'shared' ? 'Every one like it' : 'Shared value', size: [RANGES[c.range].label, LOOKS[c.look]].join(', ')}))});
  let bytes = '';
  for (const b of new TextEncoder().encode(text)) bytes += String.fromCharCode(b);
  return 'LVZ1.' + btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

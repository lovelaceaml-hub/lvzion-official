import {PROPS, type Prop} from './changes.ts';

/** Reads a part of a real page inside the workbench. Nothing here writes to the app. */
export type Known = {classes: Record<string, number[]>; strings: Record<string, number[]>};
export type Picked = {selector: string; shared: string; what: string; tag: string; className: string; text: string; fixed: boolean;
  textual: boolean; lays: boolean; icon: boolean; control: boolean; count: number; index: number; siblings: number; canOrder: boolean;
  styles: Record<Prop, string>; parents: {selector: string; what: string}[]};

const NAMES: Record<string, string> = {button: 'Button', a: 'Link', h1: 'Page title', h2: 'Section title', h3: 'Small title', p: 'Text', span: 'Text', strong: 'Strong text', small: 'Small text',
  svg: 'Icon', img: 'Picture', input: 'Field', textarea: 'Field', select: 'Picker', label: 'Label', li: 'List item', ul: 'List', ol: 'List', section: 'Section', nav: 'Navigation', header: 'Header', main: 'Page body', article: 'Card', form: 'Form', table: 'Table', dialog: 'Sheet'};

/** A CSS module class keeps its written name after the last double underscore. */
export const sourceClass = (name: string) => /__([A-Za-z][\w-]*)$/.exec(name)?.[1] ?? name;
const safeClass = (name: string) => /^[A-Za-z][\w-]*$/.test(name);
const known = (el: Element, map: Known) => [...el.classList].filter(c => safeClass(c) && Object.hasOwn(map.classes, sourceClass(c)));
export const ownText = (el: Element) => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent || '').join(' ').replace(/\s+/g, ' ').trim();

export function pathTo(el: Element): string {
  const parts: string[] = [];
  for (let at: Element | null = el; at && at.localName !== 'body' && at.localName !== 'html'; at = at.parentElement) {
    const tag = at.localName, same = at.parentElement ? [...at.parentElement.children].filter(c => c.localName === tag) : [at];
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(at) + 1})` : tag);
  }
  return ['body', ...parts].join(' > ');
}
export function nameOf(el: Element, map: Known): string {
  const base = NAMES[el.localName] || (el.children.length > 1 ? 'Block' : 'Part'), text = ownText(el), cls = known(el, map)[0];
  return base + (text && Object.hasOwn(map.strings, text) ? ` “${text}”` : '') + (cls ? ` (${sourceClass(cls)})` : '');
}
export function pick(el: Element, map: Known): Picked {
  const doc = el.ownerDocument, view = doc.defaultView as Window, css = view.getComputedStyle(el), text = ownText(el), parent = el.parentElement;
  const cls = known(el, map)[0], up = parent?.closest('[class]'), upClass = up ? known(up, map)[0] : undefined;
  const shared = cls ? '.' + cls : upClass ? `.${upClass} ${el.localName}` : '';
  const around = parent ? [...parent.children] : [el], flow = parent ? view.getComputedStyle(parent).display : '';
  const parents: Picked['parents'] = [];
  for (let at = parent; at && at.localName !== 'body' && parents.length < 6; at = at.parentElement) parents.push({selector: pathTo(at), what: nameOf(at, map)});
  return {selector: pathTo(el), shared, what: nameOf(el, map), tag: el.localName, className: cls ? sourceClass(cls) : '', text, fixed: !!text && Object.hasOwn(map.strings, text) && !el.children.length,
    textual: !!text || /^(input|textarea|select)$/.test(el.localName), lays: /flex|grid/.test(css.display) && el.children.length > 1, icon: !!el.closest('svg'), control: /^(button|a|input|select|textarea)$/.test(el.localName),
    count: shared ? doc.querySelectorAll(shared).length : 1, index: around.indexOf(el), siblings: around.length, canOrder: /flex|grid/.test(flow) && around.length > 1,
    styles: Object.fromEntries(Object.keys(PROPS).map(p => [p, css.getPropertyValue(p)])) as Record<Prop, string>, parents};
}
/** Titles and landmarks of the page, top to bottom, by names from the source only. */
export function outline(doc: Document, map: Known) {
  return [...doc.body.querySelectorAll('h1,h2,h3,nav,header,form,section[class],article[class],dialog[open]')].filter(e => e.getClientRects().length).slice(0, 120)
    .map(e => ({selector: pathTo(e), what: nameOf(e, map), depth: e.localName === 'h1' ? 0 : e.localName === 'h3' ? 2 : 1}));
}
/** A shared value whose color is the one on the screen. */
export const toHex = (value: string) => {
  const m = /^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,/\s]+([\d.]+%?))?\)$/.exec(value.trim());
  return m && m[4] !== '0' ? '#' + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('') : /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : '';
};

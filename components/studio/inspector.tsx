'use client';

import {LOOKS, PROPS, RANGES, type Change, type Look, type Prop, type Range} from '../../lib/studio/changes';
import {toHex, type Picked} from '../../lib/studio/dom';
import styles from './workbench.module.css';

export type Token = {name: string; value: string};
export type Target = {scope: 'one' | 'shared' | 'token'; range: Range; look: Look};
type Control = {type: 'color'} | {type: 'px'; min: number; max: number; step?: number} | {type: 'choice'; options: [string, string][]};

const px = (min: number, max: number, step?: number): Control => ({type: 'px', min, max, step});
const choice = (...options: [string, string][]): Control => ({type: 'choice', options});
const CONTROLS: Record<Prop, Control> = {
  color: {type: 'color'}, 'background-color': {type: 'color'}, 'border-color': {type: 'color'},
  'font-size': px(10, 80), 'font-weight': choice(['400', 'Regular'], ['500', 'Medium'], ['600', 'Semibold'], ['700', 'Bold']), 'line-height': px(10, 100), 'letter-spacing': px(-3, 10, .1),
  'text-align': choice(['start', 'Start'], ['center', 'Center'], ['end', 'End']),
  'padding-top': px(0, 120), 'padding-right': px(0, 120), 'padding-bottom': px(0, 120), 'padding-left': px(0, 120), 'margin-top': px(-60, 160), 'margin-bottom': px(-60, 160), gap: px(0, 100),
  width: px(0, 2000), height: px(0, 2000), 'min-height': px(0, 1200), 'max-width': px(0, 2000), 'border-width': px(0, 12), 'border-radius': px(0, 60),
  'box-shadow': choice(['none', 'None'], ['0 1px 3px rgba(0,0,0,.12)', 'Small'], ['0 6px 20px rgba(0,0,0,.14)', 'Medium'], ['0 14px 40px rgba(0,0,0,.2)', 'Large']),
  opacity: choice(['1', 'Solid'], ['0.85', '85%'], ['0.7', '70%'], ['0.5', '50%'], ['0.3', '30%']),
  'flex-direction': choice(['row', 'Side by side'], ['column', 'Stacked'], ['row-reverse', 'Side by side, turned round'], ['column-reverse', 'Stacked, turned round']),
  'align-items': choice(['stretch', 'Stretch'], ['flex-start', 'Start'], ['center', 'Center'], ['flex-end', 'End']),
  'justify-content': choice(['flex-start', 'Start'], ['center', 'Center'], ['flex-end', 'End'], ['space-between', 'Spread out']),
  translate: choice(['none', 'Where it is'], ['0px -8px', 'Up 8'], ['0px 8px', 'Down 8'], ['-8px 0px', 'Left 8'], ['8px 0px', 'Right 8']),
  'transition-duration': choice(['0s', 'No motion'], ['0.1s', 'Quick'], ['0.2s', 'Normal'], ['0.4s', 'Slow']),
};
const TEXT: Prop[] = ['color', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-align'], CARD: Prop[] = ['background-color', 'border-color', 'border-width', 'border-radius', 'box-shadow', 'opacity'],
  SPACE: Prop[] = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-bottom'], PLACE: Prop[] = ['width', 'height', 'min-height', 'max-width', 'translate'], LAYS: Prop[] = ['flex-direction', 'align-items', 'justify-content', 'gap'];

/** Only the groups that make sense for the chosen part. */
export function groupsFor(p: Picked): [string, Prop[]][] {
  if (p.icon) return [['Icon', ['color', 'width', 'height', 'opacity', 'translate']]];
  const stacked = p.styles['flex-direction'] !== undefined && p.lays;
  return [...(p.textual ? [['Text', TEXT] as [string, Prop[]]] : []), ['Card and color', CARD], ['Space', SPACE], ...(stacked ? [['Items inside', LAYS] as [string, Prop[]]] : []), ['Size and place', PLACE], ...(p.control ? [['Motion', ['transition-duration']] as [string, Prop[]]] : [])];
}
const number = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.round(n * 10) / 10 : ''; };

function Field({prop, value, was, tokens, disabled, onChange}: {prop: Prop; value: string; was: string; tokens: Token[]; disabled?: string; onChange: (value: string) => void}) {
  const c = CONTROLS[prop], label = PROPS[prop], changed = value !== was;
  if (c.type === 'color') {
    const known = tokens.filter(t => toHex(t.value)), token = /^var\((--lvz-[\w-]+)\)$/.exec(value)?.[1] || '', hex = token ? toHex(known.find(t => t.name === token)?.value || '') : toHex(value);
    return <label>{label}{changed ? ' (changed)' : ''}<span className={styles.color}>
      <input type="color" aria-label={`${label}, any color`} value={hex || '#ffffff'} disabled={!!disabled} onChange={e => onChange(e.target.value)} />
      <select aria-label={`${label}, shared values`} value={token} disabled={!!disabled} onChange={e => onChange(e.target.value ? `var(${e.target.value})` : was)}>
        <option value="">{hex || 'See-through'}</option>{known.map(t => <option key={t.name} value={t.name}>{t.name.slice(6).replace(/-/g, ' ')}</option>)}
      </select></span></label>;
  }
  if (c.type === 'px') return <label>{label}{changed ? ' (changed)' : ''}
    <input type="number" inputMode="decimal" min={c.min} max={c.max} step={c.step || 1} value={number(value)} placeholder={value} disabled={!!disabled} onChange={e => { const n = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(n)) onChange(Math.min(c.max, Math.max(c.min, n)) + 'px'); }} /></label>;
  const listed = c.options.some(([v]) => v === value);
  return <label>{label}{changed ? ' (changed)' : ''}<select value={value} disabled={!!disabled} onChange={e => onChange(e.target.value)}>
    {listed ? null : <option value={value}>As it is now</option>}{c.options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>;
}

export default function Inspector({picked, target, setTarget, changes, tokens, reach, onStyle, onText, onHide, onMove, onBehaviour, onParent}: {
  picked: Picked; target: Target; setTarget: (t: Target) => void; changes: readonly Change[]; tokens: Token[]; reach: {parts: string[]; pages: string[]; files: string[]};
  onStyle: (prop: Prop, value: string) => void; onText: (value: string) => void; onHide: () => void; onMove: (by: -1 | 1) => void; onBehaviour: (note: string) => void; onParent: (selector: string) => void;
}) {
  const at = (c: Change) => c.range === target.range && c.look === target.look;
  const selector = target.scope === 'shared' ? picked.shared : picked.selector;
  const tokenFor = (prop: Prop) => { const hex = toHex(picked.styles[prop]); return CONTROLS[prop].type === 'color' && hex ? tokens.find(t => toHex(t.value) === hex) : undefined; };
  const value = (prop: Prop) => (target.scope === 'token' ? changes.find(c => c.kind === 'token' && at(c) && c.prop === tokenFor(prop)?.name) : changes.find(c => c.kind === 'style' && at(c) && c.selector === selector && c.prop === prop))?.after ?? picked.styles[prop];
  const words = changes.find(c => c.kind === 'text' && c.selector === picked.selector);
  const groups = groupsFor(picked).map(([name, props]) => [name, target.scope === 'token' ? props.filter(tokenFor) : props] as [string, Prop[]]).filter(([, props]) => props.length);
  return <div className={styles.controls}>
    <div><h2>{picked.what}</h2>
      {picked.parents.length ? <details><summary>Inside</summary><ul>{picked.parents.map(p => <li key={p.selector}><button className="plain" type="button" onClick={() => onParent(p.selector)}><span>{p.what}</span></button></li>)}</ul></details> : null}</div>
    <fieldset style={{border: 0, padding: 0, margin: 0}} className={styles.controls}>
      <legend className={styles.quiet}>What you are changing</legend>
      <div className={styles.seg} role="group" aria-label="What you are changing">
        <button type="button" aria-pressed={target.scope === 'one'} onClick={() => setTarget({...target, scope: 'one'})}>This one</button>
        <button type="button" disabled={!picked.shared} aria-pressed={target.scope === 'shared'} onClick={() => setTarget({...target, scope: 'shared'})}>Every one like it</button>
        <button type="button" aria-pressed={target.scope === 'token'} onClick={() => setTarget({...target, scope: 'token'})}>Shared color</button>
      </div>
      <p className={styles.note} role="status">{target.scope === 'one' ? 'Only this part of this page.' : target.scope === 'shared' ? `${picked.count} on this page as shown now. The style is used by ${reach.parts.length} ${reach.parts.length === 1 ? 'part' : 'parts'} on ${reach.pages.length} ${reach.pages.length === 1 ? 'page' : 'pages'}.` : 'Changes the color everywhere the app uses it, on every page.'}</p>
      <div className={styles.row}>
        <label>Screen size<select value={target.range} onChange={e => setTarget({...target, range: e.target.value as Range})}>{Object.entries(RANGES).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}</select></label>
        <label>Look<select value={target.look} onChange={e => setTarget({...target, look: e.target.value as Look})}>{Object.entries(LOOKS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>
    </fieldset>
    {picked.fixed || words ? <label>Words<input value={words?.after ?? picked.text} maxLength={200} onChange={e => onText(e.target.value)} /></label> :
      picked.text ? <p className={styles.quiet}>These words come from a record or are put together as the page opens, so they are not changed here.</p> : null}
    {groups.length ? groups.map(([name, props], i) => <details key={name} open={i === 0}><summary>{name}</summary><div className={styles.controls}>
      {props.map(prop => <Field key={prop} prop={prop} value={value(prop)} was={picked.styles[prop]} tokens={tokens} onChange={v => onStyle(prop, v)} />)}</div></details>) :
      <p className={styles.quiet}>This part uses no shared color.</p>}
    <div className={styles.row}>
      <button type="button" onClick={onHide}>Hide it</button>
      {picked.canOrder && picked.siblings <= 24 ? <><button type="button" onClick={() => onMove(-1)}>Move earlier</button><button type="button" onClick={() => onMove(1)}>Move later</button></> : null}
    </div>
    <form onSubmit={e => { e.preventDefault(); const f = e.currentTarget, note = new FormData(f).get('note') as string; if (note.trim()) { onBehaviour(note); f.reset(); } }}>
      <label>What it should do<textarea name="note" maxLength={2000} placeholder="For example: open the week instead of the day" /></label><button>Add to the changes</button></form>
    <details><summary>What depends on it</summary>
      <p className={styles.quiet}>{reach.parts.length ? `Parts: ${reach.parts.slice(0, 12).join(', ')}${reach.parts.length > 12 ? ` and ${reach.parts.length - 12} more` : ''}` : 'No shared style was found for it in the app’s source.'}</p>
      {reach.pages.length ? <p className={styles.quiet}>Pages: {reach.pages.join(', ')}</p> : null}
      {reach.files.length ? <p className={styles.quiet}>Styled in: {reach.files.join(', ')}</p> : null}</details>
  </div>;
}

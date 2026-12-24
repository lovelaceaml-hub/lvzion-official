'use client';

import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {areaOf, closedWhy, nextPickUp, pageName} from '../../lib/studio/areas';
import {LOOKS, RANGES, SIZES, addChange, readChange, studioCode, wordsFor, type Change, type Prop, type Proposal, type Size} from '../../lib/studio/changes';
import {nameOf, outline, pathTo, pick, toHex, type Picked} from '../../lib/studio/dom';
import {WORKBENCH_PAGES} from '../../lib/studio/pages';
import type {StudioMap} from '../../lib/server/studio-workbench';
import Inspector, {type Target, type Token} from './inspector';
import StageFrame, {type Viewer} from './stage-frame';
import styles from './workbench.module.css';

type Item = {id: string; kind: 'draft' | 'version' | 'request'; title: string; body: Proposal; createdAt: string; updatedAt: string; archived: boolean};
type Saving = 'idle' | 'saving' | 'saved' | 'failed';
const when = (at: string | Date) => new Date(at).toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'});
const SETTINGS: [string, string][] = [['/settings/home', 'Home screen: what shows and in what order'], ['/settings/apps', 'Apps: which show and in what order'], ['/appearance', 'Light, dark and look']];
const readable = (c: Change) => c.kind === 'hide' ? 'hidden' : c.kind === 'behaviour' ? c.after : `${c.before || 'as it is'} to ${c.after}`;
// Many files are called page or workspace, so those carry the name of their folder.
const partName = (c: {name: string; file: string}) => /^(page|workspace|settings|index|layout|client|manage|loading)$/i.test(c.name) ? `${c.file.split('/').at(-2)} ${c.name}` : c.name;
async function post(url: string, value: unknown) {
  const response = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(value)});
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw Error(typeof data.error === 'string' ? data.error : 'Studio did not answer.');
  return data;
}

export default function Workbench({first}: {first: string}) {
  const [map, setMap] = useState<StudioMap | null>(null), [mapError, setMapError] = useState(''), [items, setItems] = useState<Item[] | null>(null), [itemsError, setItemsError] = useState('');
  const [page, setPage] = useState(WORKBENCH_PAGES.includes(first) ? first : '/members'), [size, setSize] = useState<Size>('phone'), [dark, setDark] = useState(false), [viewer, setViewer] = useState<Viewer>('me');
  const [view, setView] = useState<'new' | 'both' | 'now'>('new'), [against, setAgainst] = useState(''), [zoom, setZoom] = useState<'fit' | 'full'>('fit'), [tab, setTab] = useState<'explore' | 'look' | 'change'>('look');
  const [draftId, setDraftId] = useState(''), [title, setTitle] = useState(''), [note, setNote] = useState(''), [changes, setChanges] = useState<Change[]>([]), [saving, setSaving] = useState<Saving>('idle');
  const [picked, setPicked] = useState<Picked | null>(null), [target, setTarget] = useState<Target>({scope: 'one', range: 'every', look: 'both'}), [tokens, setTokens] = useState<Token[]>([]), [parts, setParts] = useState<ReturnType<typeof outline>>([]);
  const [search, setSearch] = useState(''), [toast, setToast] = useState(''), [ask, setAsk] = useState(''), [asking, setAsking] = useState(false), [answer, setAnswer] = useState<{say: string; changes: Change[]} | null>(null);
  const [sent, setSent] = useState<{code: string; at: string} | null>(null), [open, setOpen] = useState<number | null>(null), [outside, setOutside] = useState(false);
  const live = useRef<Document | null>(null), undo = useRef<Change[][]>([]), stage = useRef<HTMLDivElement>(null), [room, setRoom] = useState({w: 800, h: 700}), dirty = useRef(false), searchBox = useRef<HTMLInputElement>(null);
  const say = (text: string) => { setToast(text); };
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 5000); return () => clearTimeout(t); }, [toast]);

  const loadItems = useCallback(async () => {
    try {
      const response = await fetch('/api/studio/workbench'), data = await response.json() as {items?: Item[]; error?: string};
      if (!response.ok || !data.items) throw Error(data.error);
      setItems(data.items); setItemsError(''); return data.items;
    } catch { setItemsError('Saved work could not be read. You can look and try changes, but they will not be kept until this works.'); return null; }
  }, []);
  const openDraft = useCallback((list: readonly Item[] | null, route: string) => {
    const draft = list?.find(i => i.kind === 'draft' && !i.archived && i.body.page === route);
    undo.current = []; dirty.current = false;
    setDraftId(draft?.id || crypto.randomUUID()); setTitle(draft?.title || ''); setNote(draft?.body.note || ''); setChanges(draft?.body.changes || []); setSaving(draft ? 'saved' : 'idle'); setAnswer(null); setSent(null); setPicked(null); setAgainst('');
  }, []);
  useEffect(() => {
    fetch('/api/studio/map').then(async r => { const data = await r.json(); if (!r.ok) throw Error(data.error); setMap(data); }).catch(e => setMapError(e instanceof Error && e.message || 'The map could not be read.'));
    void loadItems().then(list => openDraft(list, page));
    setOutside('credentialless' in HTMLIFrameElement.prototype);
    // Opens once with the address it was given.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!stage.current) return;
    const watch = new ResizeObserver(([entry]) => { if (entry.contentRect.width) setRoom({w: entry.contentRect.width, h: entry.contentRect.height}); });
    watch.observe(stage.current); return () => watch.disconnect();
  }, []);

  const affects = useMemo(() => {
    if (!map) return [];
    const found = new Set([page]);
    for (const c of changes) {
      if (c.kind === 'token') for (const p of map.pages) found.add(p.route);
      if (c.scope === 'shared') for (const name of c.selector.matchAll(/\.([\w-]+)/g)) for (const i of map.classes[name[1].replace(/^.*__/, '')] || []) for (const p of map.components[i].pages) found.add(p);
    }
    return [...found].slice(0, 80);
  }, [changes, map, page]);
  const proposal: Proposal = useMemo(() => ({page, note, changes, affects}), [page, note, changes, affects]);
  const save = useCallback(async (kind: 'draft' | 'version' | 'request', id: string, name: string) => post('/api/studio/workbench', {action: 'save', id, kind, title: name, proposal}), [proposal]);
  const draftTitle = title.trim() || `${areaOf(page)}: ${pageName(page)}`;
  const keep = useCallback(async () => {
    if (!dirty.current) return true;
    setSaving('saving'); dirty.current = false;
    try { await save('draft', draftId, draftTitle); setSaving(s => dirty.current ? s : 'saved'); return true; } catch (e) { dirty.current = true; setSaving('failed'); say(e instanceof Error ? e.message : 'The draft was not saved.'); return false; }
  }, [draftId, draftTitle, save]);
  // The draft saves itself a moment after the last change.
  useEffect(() => { if (!dirty.current) return; const t = setTimeout(() => void keep(), 1200); return () => clearTimeout(t); }, [changes, note, title, keep]);
  useEffect(() => { const leave = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); }; addEventListener('beforeunload', leave); return () => removeEventListener('beforeunload', leave); }, []);

  const apply = useCallback((next: Change[]) => { undo.current = [...undo.current.slice(-49), changes]; dirty.current = true; setSent(null); setChanges(next); }, [changes]);
  const back = useCallback(() => { const last = undo.current.pop(); if (!last) return say('Nothing to undo.'); dirty.current = true; setChanges(last); say('Undone.'); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !typing) { e.preventDefault(); back(); }
      if (e.key === '/' && !typing) { e.preventDefault(); setTab('explore'); requestAnimationFrame(() => searchBox.current?.focus()); }
      if (e.key === 'Escape' && !typing) setPicked(null);
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [back]);

  async function go(route: string) {
    if (route === page) { setTab('look'); return; }
    if (!await keep()) return;
    setPage(route); setTab('look'); setParts([]); live.current = null; openDraft(await loadItems(), route);
    history.replaceState(null, '', '/studio/workbench?page=' + encodeURIComponent(route));
  }
  /** Reads the part as it is in the code: the proposed styles are lifted for the moment of reading. */
  function choose(el: Element) {
    if (!map) return;
    const sheet = el.ownerDocument.getElementById('lvz-studio-draft') as HTMLStyleElement | null;
    if (sheet?.sheet) sheet.sheet.disabled = true;
    const part = pick(el, map);
    if (sheet?.sheet) sheet.sheet.disabled = false;
    setPicked(part); setTarget(t => t.scope === 'shared' && !part.shared ? {...t, scope: 'one'} : t); setSent(null);
  }
  const chooseAt = (selector: string) => { const el = live.current?.querySelector(selector); if (el) { el.scrollIntoView({block: 'center'}); choose(el); setTab(t => t === 'explore' ? 'look' : t); } else say('That part is not on the page as shown now.'); };
  const readPage = useCallback((doc: Document | null) => {
    live.current = doc; setPicked(null);
    if (!doc || !map) { setParts([]); return; }
    const css = doc.defaultView!.getComputedStyle(doc.documentElement);
    setTokens(map.tokens.map(t => ({name: t.name, value: css.getPropertyValue(t.name).trim() || t.light})));
    setParts(outline(doc, map)); setTimeout(() => { if (live.current === doc) setParts(outline(doc, map)); }, 1500);
  }, [map]);
  useEffect(() => { if (map && live.current) readPage(live.current); }, [map, dark, readPage]);

  const make = (c: Omit<Change, 'id' | 'range' | 'look'>) => {
    const change = readChange({...c, id: crypto.randomUUID().slice(0, 12), range: target.range, look: target.look});
    if (!change) { say('That value cannot be used.'); return; }
    apply(addChange(changes, change)); if (view === 'now') setView('new');
  };
  const style = (prop: Prop, value: string) => {
    if (!picked) return;
    if (target.scope === 'token') {
      const hex = toHex(picked.styles[prop]), token = tokens.find(t => toHex(t.value) === hex);
      if (token) make({kind: 'token', scope: 'token', selector: '', what: `Shared color ${token.name.slice(6)}`, prop: token.name, before: token.value, after: value});
    } else make({kind: 'style', scope: target.scope, selector: target.scope === 'shared' ? picked.shared : picked.selector, what: picked.what, prop, before: picked.styles[prop], after: value});
  };
  function move(by: -1 | 1) {
    const el = picked && live.current?.querySelector(picked.selector), parent = el?.parentElement;
    if (!el || !parent || !map) return;
    const kids = [...parent.children], place = (k: Element) => Number(changes.find(c => c.kind === 'order' && c.selector === pathTo(k) && c.range === target.range && c.look === target.look)?.after ?? kids.indexOf(k) + 1);
    const row = [...kids].sort((a, b) => place(a) - place(b)), at = row.indexOf(el), to = at + by;
    if (to < 0 || to >= row.length) { say(by < 0 ? 'It is already first.' : 'It is already last.'); return; }
    row.splice(at, 1); row.splice(to, 0, el);
    let next = changes;
    row.forEach((k, i) => { const c = readChange({id: crypto.randomUUID().slice(0, 12), kind: 'order', selector: pathTo(k), what: nameOf(k, map), prop: 'order', before: String(kids.indexOf(k) + 1), after: String(i + 1), range: target.range, look: target.look}); if (c) next = addChange(next, c); });
    apply(next);
  }
  const words = (after: string) => {
    if (!picked) return;
    const old = changes.find(c => c.kind === 'text' && c.selector === picked.selector), before = old?.before ?? picked.text;
    if (after.trim() === before || !after.trim()) apply(changes.filter(c => c !== old)); else make({kind: 'text', scope: 'one', selector: picked.selector, what: picked.what, prop: 'text', before, after});
  };

  async function version() {
    const id = crypto.randomUUID(), name = `${draftTitle}, ${when(new Date())}`;
    try { await save('version', id, name); await loadItems(); say(`Saved as “${name}”.`); } catch (e) { say(e instanceof Error ? e.message : 'The version was not saved.'); }
  }
  async function send() {
    const id = crypto.randomUUID();
    try { await save('request', id, draftTitle); setSent({code: studioCode(id, draftTitle, proposal), at: when(nextPickUp(new Date()))}); await loadItems(); } catch (e) { say(e instanceof Error ? e.message : 'The request was not sent.'); }
  }
  async function archive(item: Item, archived: boolean) {
    try { await post('/api/studio/workbench', {action: 'archive', id: item.id, archived}); await loadItems(); say(archived ? 'Put away. It is still kept.' : 'Brought back.'); } catch (e) { say(e instanceof Error ? e.message : 'Not saved.'); }
  }
  async function assistant() {
    setAsking(true); setAnswer(null);
    try {
      setAnswer(await post('/api/studio/assist', {note: ask, page, size: SIZES[size].label, look: dark ? 'dark' : 'light', changes, tokens,
        selected: picked && {selector: picked.selector, shared: picked.shared, what: picked.what, styles: picked.styles, pages: reach.pages.length}}) as {say: string; changes: Change[]});
      setView('both');
    } catch (e) { say(e instanceof Error ? e.message : 'The assistant did not answer.'); } finally { setAsking(false); }
  }

  const reach = useMemo(() => {
    if (!map || !picked?.className) return {parts: [], pages: [], files: []};
    const uses = (map.classes[picked.className] || []).map(i => map.components[i]);
    return {parts: uses.map(partName), pages: [...new Set(uses.flatMap(c => c.pages))].sort(), files: map.rules[picked.className] || []};
  }, [map, picked]);
  const shown = answer ? answer.changes.reduce<Change[]>((all, c) => addChange(all, c), changes) : changes;
  const here = (items || []).filter(i => i.body.page === page), versions = here.filter(i => i.kind === 'version'), requests = here.filter(i => i.kind === 'request');
  const older = versions.find(v => v.id === against);
  const {w, h} = SIZES[size], frames = view === 'both' ? 2 : 1, scale = zoom === 'full' ? 1 : Math.max(.2, Math.min(1, (room.w - 18 * (frames - 1)) / (frames * w), (room.h - 30) / h));
  const q = search.trim().toLowerCase(), areas = useMemo(() => {
    const all = new Map<string, string[]>();
    for (const p of map?.pages || WORKBENCH_PAGES.map(route => ({route}))) { const a = areaOf(p.route); all.set(a, [...all.get(a) || [], p.route]); }
    // Pages he can open come first. The rest are listed together, each with its reason.
    const sorted = [...all].sort(([a], [b]) => a.localeCompare(b)), closed = sorted.flatMap(([, list]) => list.filter(closedWhy));
    return [...sorted.map(([a, list]) => [a, list.filter(r => !closedWhy(r))] as [string, string[]]).filter(([, list]) => list.length), ...(closed.length ? [['Not opened here', closed] as [string, string[]]] : [])];
  }, [map]);
  const hit = (text: string) => !q || text.toLowerCase().includes(q);
  const mine = map?.pages.find(p => p.route === page)?.uses || [];
  const foundParts = map ? map.components.map((c, i) => ({c, i})).filter(({c, i}) => q ? hit(c.name) || hit(c.file) : mine.includes(i)) : [];
  const foundWords = map && q.length > 2 ? Object.keys(map.strings).filter(hit).slice(0, 20) : [];
  function component(i: number) {
    if (!map) return;
    setOpen(open === i ? null : i);
    const cls = Object.keys(map.classes).filter(c => map.classes[c].includes(i)).sort((a, b) => map.classes[a].length - map.classes[b].length);
    const el = live.current && [...live.current.querySelectorAll('[class]')].find(e => cls.some(c => [...e.classList].some(x => x === c || x.endsWith('__' + c)) && map.classes[c].length === 1));
    if (el) { el.scrollIntoView({block: 'center'}); choose(el); }
  }
  const visible = changes.filter(c => c.kind !== 'order' || c.before !== c.after);

  const row = (c: Change, tools: React.ReactNode) => <div key={c.id} className={styles.change}><strong>{c.what}</strong>
    <span>{wordsFor(c)}: {toHex(c.before) ? <i className={styles.swatch} style={{background: toHex(c.before)}} /> : null}{toHex(c.after) ? <i className={styles.swatch} style={{background: toHex(c.after)}} /> : null}{readable(c)}</span>
    <span className={styles.quiet}>{c.scope === 'one' ? 'This one' : c.scope === 'shared' ? 'Every one like it' : 'Shared color, every page'}, {RANGES[c.range].label.toLowerCase()}, {LOOKS[c.look].toLowerCase()}</span><div className={styles.row}>{tools}</div></div>;
  return <div className={styles.bench} data-tab={tab}>
    <header className={styles.bar}>
      <a className="link" href="/studio">Studio</a><h1>Workbench</h1>
      <span className={styles.tag}>{changes.length ? 'Draft' : 'Live version'}</span>
      <span className={styles.quiet} role="status">{saving === 'saving' ? 'Saving' : saving === 'saved' ? 'Draft saved' : saving === 'failed' ? 'Not saved' : ''}</span>
      {saving === 'failed' ? <button type="button" onClick={() => void keep()}>Save again</button> : null}
      <span className="grow" />
      <select aria-label="Screen size" value={size} onChange={e => { setSize(e.target.value as Size); setPicked(null); }}>{Object.entries(SIZES).map(([k, s]) => <option key={k} value={k}>{s.label}, {s.w} by {s.h}</option>)}</select>
      <select aria-label="Seen as" value={viewer} onChange={e => { setViewer(e.target.value as Viewer); setPicked(null); }}><option value="me">As you, the owner</option><option value="out" disabled={!outside}>As someone signed out{outside ? '' : ' (not in this browser)'}</option><option value="member" disabled={!outside}>As a member{outside ? '' : ' (not in this browser)'}</option><option disabled>As a group leader (not possible yet)</option></select>
      <div className={styles.seg} role="group" aria-label="Look"><button type="button" aria-pressed={!dark} onClick={() => setDark(false)}>Light</button><button type="button" aria-pressed={dark} onClick={() => setDark(true)}>Dark</button></div>
      <div className={styles.seg} role="group" aria-label="Compare"><button type="button" aria-pressed={view === 'now'} onClick={() => setView('now')}>Now</button><button type="button" aria-pressed={view === 'both'} onClick={() => setView('both')}>Side by side</button><button type="button" aria-pressed={view === 'new'} onClick={() => setView('new')}>With changes</button></div>
      <button type="button" aria-pressed={zoom === 'full'} onClick={() => setZoom(zoom === 'fit' ? 'full' : 'fit')}>{zoom === 'fit' ? `${Math.round(scale * 100)}%, show full size` : 'Fit the screen'}</button>
      <button type="button" onClick={back}>Undo</button>
    </header>
    <nav className={`${styles.side} ${styles.left}`} aria-label="Explorer">
      <input ref={searchBox} type="search" aria-label="Find a page, part or words" placeholder="Find a page, part or words" value={search} onChange={e => setSearch(e.target.value)} />
      {mapError ? <p className={styles.note} role="alert">{mapError} Pages still open, but parts cannot be named.</p> : !map ? <p className={styles.quiet} role="status">Reading the app’s source</p> : null}
      <section><h2>Pages</h2>{areas.map(([area, routes]) => { const list = routes.filter(r => hit(r) || hit(areaOf(r)) || hit(pageName(r))); return list.length ? <details key={area} open={!!q || routes.includes(page)}><summary>{area}</summary><ul>
        {list.map(r => { const why = closedWhy(r); return <li key={r}>{why ? <p className={styles.quiet} style={{padding: '5px 8px'}}>{areaOf(r)}, {pageName(r).toLowerCase()}: {why.toLowerCase()}</p> : <button type="button" className="plain" aria-current={r === page} onClick={() => void go(r)}><span>{pageName(r)}</span></button>}</li>; })}</ul></details> : null; })}</section>
      {parts.length && !q ? <details open><summary>On this page now</summary><ul>{parts.map((p, i) => <li key={p.selector + i}><button type="button" className="plain" style={{paddingLeft: 8 + p.depth * 12}} aria-current={picked?.selector === p.selector} onClick={() => chooseAt(p.selector)}><span>{p.what}</span></button></li>)}</ul></details> : null}
      {foundParts.length ? <details open={!!q}><summary>{q ? 'Parts found' : 'Built from'} ({foundParts.length})</summary><ul>{foundParts.map(({c, i}) => <li key={c.file}><button type="button" className="plain" aria-expanded={open === i} onClick={() => component(i)}><span>{partName(c)}</span><span>{c.everywhere ? 'every page' : c.pages.length + (c.pages.length === 1 ? ' page' : ' pages')}</span></button>
        {open === i ? <div className={styles.note}><p>{c.file}</p>{c.pages.filter(p => !closedWhy(p) && p !== page).slice(0, 8).map(p => <button key={p} type="button" className="plain" onClick={() => void go(p)}><span>{areaOf(p)}: {pageName(p)}</span></button>)}</div> : null}</li>)}</ul></details> : null}
      {foundWords.length ? <details open><summary>Words found</summary><ul>{foundWords.map(t => { const c = map!.components[map!.strings[t][0]], to = c?.pages.includes(page) ? page : c?.pages.find(p => !closedWhy(p)); return <li key={t}><button type="button" className="plain" disabled={!to} onClick={() => to && void go(to)}><span>“{t}”</span><span>{c ? partName(c) : ''}</span></button></li>; })}</ul></details> : null}
      <details><summary>Change now, with no code</summary><ul>{SETTINGS.map(([href, name]) => <li key={href}><a className="link" style={{border: 0}} href={href}>{name}</a></li>)}</ul></details>
      {map ? <p className={styles.quiet}>Read from the version built {when(map.at)}{map.commit ? `, ${map.commit.slice(0, 7)}` : ''}.</p> : null}
    </nav>
    <div className={styles.stage} ref={stage} aria-label="Preview" role="region">
      {view !== 'new' ? <StageFrame label={older ? `Version: ${older.title}` : 'Now, live code'} page={page} size={size} dark={dark} viewer={viewer} changes={older?.body.changes || []} selected={picked?.selector || ''} shared="" scale={scale} onPick={view === 'now' ? choose : undefined} onDocument={view === 'now' ? readPage : undefined} /> : null}
      {view !== 'now' ? <StageFrame label={answer ? 'Preview, with the suggestion' : changes.length ? 'Preview, your draft' : 'Now, live code'} page={page} size={size} dark={dark} viewer={viewer} changes={shown} selected={picked?.selector || ''} shared={target.scope === 'shared' ? picked?.shared || '' : ''} scale={scale} onPick={choose} onDocument={readPage} /> : null}
    </div>
    <aside className={`${styles.side} ${styles.right}`} aria-label="Inspector">
      {picked ? <Inspector key={picked.selector} picked={picked} target={target} setTarget={setTarget} changes={changes} tokens={tokens} reach={reach} onStyle={style} onText={words} onMove={move} onParent={chooseAt}
        onHide={() => make({kind: 'hide', scope: target.scope === 'shared' ? 'shared' : 'one', selector: target.scope === 'shared' ? picked.shared : picked.selector, what: picked.what, prop: 'display', before: 'Shown', after: 'Hidden'})}
        onBehaviour={text => make({kind: 'behaviour', scope: 'one', selector: picked.selector, what: picked.what, prop: 'behaviour', before: 'As it is now', after: text})} /> :
        <section className={styles.controls}><h2>{areaOf(page)}: {pageName(page)}</h2><p>Tap any part of the page to change it.</p>
          <form onSubmit={e => { e.preventDefault(); const f = e.currentTarget, text = String(new FormData(f).get('idea')); if (text.trim()) { make({kind: 'behaviour', scope: 'one', selector: '', what: 'This page', prop: 'behaviour', before: 'As it is now', after: text}); f.reset(); } }}><label>A new feature or another way through this page<textarea name="idea" maxLength={2000} /></label><button>Add to the changes</button></form>
          {tokens.some(t => toHex(t.value)) ? <details><summary>Shared colors, every page</summary><p className={styles.quiet}>Changes the {dark ? 'dark' : 'light'} look only.</p>{tokens.filter(t => toHex(t.value)).map(t => { const now = changes.find(c => c.kind === 'token' && c.prop === t.name && c.look === (dark ? 'dark' : 'light') && c.range === 'every')?.after || t.value; return <label key={t.name} className={styles.row} style={{display: 'flex'}}><input type="color" value={toHex(now) || '#ffffff'} onChange={e => { const c = readChange({id: crypto.randomUUID().slice(0, 12), kind: 'token', what: `Shared color ${t.name.slice(6)}`, prop: t.name, before: t.value, after: e.target.value, range: 'every', look: dark ? 'dark' : 'light'}); if (c) apply(addChange(changes, c)); }} />{t.name.slice(6).replace(/-/g, ' ')}</label>; })}</details> : null}
        </section>}
      <section><h2>Ask for a change</h2>
        <p className={styles.quiet}>It is told {picked ? `you chose ${picked.what}` : 'which page is open'}, its styles and your {visible.length} {visible.length === 1 ? 'change' : 'changes'}. It is not told what records say.</p>
        <form onSubmit={e => { e.preventDefault(); if (ask.trim()) void assistant(); }}><textarea aria-label="Ask for a change" value={ask} maxLength={2000} onChange={e => setAsk(e.target.value)} placeholder="For example: make this calmer and easier to read" /><button disabled={asking || !ask.trim()}>{asking ? 'Thinking' : 'Suggest'}</button></form>
        {answer ? <div className={styles.note} role="status"><p>{answer.say}</p>{answer.changes.length ? <>{answer.changes.map(c => row(c, <button type="button" onClick={() => setAnswer({...answer, changes: answer.changes.filter(x => x !== c)})}>Leave out</button>))}
          <div className={styles.row}><button type="button" className="main" onClick={() => { apply(answer.changes.reduce<Change[]>((all, c) => addChange(all, {...c, id: crypto.randomUUID().slice(0, 12)}), changes)); setAnswer(null); say('Added to your draft.'); }}>Keep these</button><button type="button" onClick={() => setAnswer(null)}>Drop them</button></div></> : <button type="button" onClick={() => setAnswer(null)}>Close</button>}</div> : null}
      </section>
      <section><h2>Your changes ({visible.length})</h2>
        {visible.length ? <><p className={styles.note}>Preview only. Members see none of this until it is built in code and released.</p>{visible.map(c => row(c, <button type="button" onClick={() => apply(changes.filter(x => c.kind === 'order' ? x.kind !== 'order' || x.selector.replace(/ > [^>]+$/, '') !== c.selector.replace(/ > [^>]+$/, '') : x !== c))}>Take out</button>))}
          <label className={styles.quiet}>Touches {affects.length} {affects.length === 1 ? 'page' : 'pages'}{affects.length > 1 ? `: ${affects.slice(0, 5).join(', ')}${affects.length > 5 ? ' and more' : ''}` : ''}</label></> : <p className={styles.quiet}>None yet.</p>}
        <div className={styles.controls}><label>Name<input value={title} maxLength={150} placeholder={draftTitle} onChange={e => { dirty.current = true; setTitle(e.target.value); }} /></label><label>Note<textarea value={note} maxLength={4000} onChange={e => { dirty.current = true; setNote(e.target.value); }} /></label>
          <div className={styles.row}><button type="button" className="main" disabled={!visible.length || !!sent} onClick={() => void send()}>Send to be built</button><button type="button" disabled={!visible.length} onClick={() => void version()}>Save a version</button>{changes.length ? <button type="button" onClick={() => apply([])}>Clear</button> : null}</div>
          {sent ? <div className={styles.note} role="status"><p>Sent. The next project run starts about {sent.at} and reads it then. Nothing is being built yet.</p><p>To see it in the command app right away, copy this and paste it there under Studio.</p><p className={styles.code}>{sent.code}</p><button type="button" onClick={() => void navigator.clipboard.writeText(sent.code).then(() => say('Copied.'), () => say('Copy did not work. Select the text and copy it.'))}>Copy</button></div> : null}</div>
      </section>
      <section><h2>Versions of this page</h2>{itemsError ? <p className={styles.note} role="alert">{itemsError} <button type="button" onClick={() => void loadItems()}>Try again</button></p> : null}
        {versions.length || requests.length ? <ul>{[...versions, ...requests].map(v => <li key={v.id} className={styles.change}><strong>{v.title}</strong><span className={styles.quiet}>{v.kind === 'request' ? 'Sent to be built' : 'Version'}, {when(v.createdAt)}, {v.body.changes.length} {v.body.changes.length === 1 ? 'change' : 'changes'}{v.archived ? ', put away' : ''}</span>
          <div className={styles.row}>{v.kind === 'version' ? <button type="button" onClick={() => { setAgainst(v.id); setView('both'); setTab('look'); }}>Compare</button> : null}<button type="button" onClick={() => { apply(v.body.changes); setNote(v.body.note); say('Back in your draft. Undo brings back what you had.'); }}>Restore</button><button type="button" onClick={() => void archive(v, !v.archived)}>{v.archived ? 'Bring back' : 'Put away'}</button></div></li>)}</ul> : <p className={styles.quiet}>None saved for this page.</p>}
        {older ? <button type="button" onClick={() => setAgainst('')}>Compare with the live version again</button> : null}</section>
    </aside>
    <div className="tabs" role="group" aria-label="Show">{([['explore', 'Pages'], ['look', 'Preview'], ['change', picked ? 'Change' : `Changes${visible.length ? ` ${visible.length}` : ''}`]] as const).map(([k, name]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{name}</button>)}</div>
    <p className={styles.toast} role="status">{toast}</p>
  </div>;
}

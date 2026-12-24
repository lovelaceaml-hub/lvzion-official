'use client';

import {useEffect, useRef, useState, type KeyboardEvent, type PointerEvent} from 'react';
import {SIZES, cssFor, type Change, type Size} from '../../lib/studio/changes';
import {pathTo} from '../../lib/studio/dom';
import styles from './workbench.module.css';

export type Viewer = 'me' | 'out' | 'member';
type Box = {x: number; y: number; w: number; h: number};
const STYLE = 'lvz-studio-draft';

type Cookie = {name: string; value: string};
let asMember: {at: number; cookies: Promise<Cookie[]>} | null = null;
/** The made-up member's sign-in, asked for once and used again for half an hour. */
function memberCookies() {
  if (!asMember || Date.now() - asMember.at > 30 * 60_000) {
    const cookies = fetch('/api/studio/viewer', {method: 'POST', headers: {'content-type': 'application/json'}, body: '{}'})
      .then(async r => { if (!r.ok) throw new Error('refused'); return ((await r.json()) as {cookies: Cookie[]}).cookies; });
    asMember = {at: Date.now(), cookies};
    cookies.catch(() => { asMember = null; });
  }
  return asMember.cookies;
}

/**
 * The real page at one screen size. A clear sheet lies over it and takes every tap and key, so nothing in the page can
 * be pressed. The frame may not send forms, open windows or move the workbench.
 */
export default function StageFrame({label, page, size, dark, viewer, changes, selected, shared, scale, onPick, onDocument}: {
  label: string; page: string; size: Size; dark: boolean; viewer: Viewer; changes: readonly Change[]; selected: string; shared: string; scale: number;
  onPick?: (el: Element) => void; onDocument?: (doc: Document | null) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null), words = useRef(new Map<Element, {before: string; after: string}>());
  const [state, setState] = useState<'loading' | 'ready' | 'away' | 'closed' | 'refused' | 'shared'>('loading'), [boxes, setBoxes] = useState<Box[]>([]), [hover, setHover] = useState<Box | null>(null);
  const {w, h} = SIZES[size], latest = useRef({changes, selected, shared, dark});
  const doc = () => { try { return frame.current?.contentDocument || null; } catch { return null; } };
  const boxOf = (el: Element): Box => { const r = el.getBoundingClientRect(); return {x: r.x, y: r.y, w: r.width, h: r.height}; };

  function draw() {
    const d = doc(), now = latest.current;
    if (!d?.head || !d.body) return;
    // The page writes its own light or dark choice as it starts, so the chosen one is set again when it differs.
    if (page !== '/mothers-love/tv') { const scheme = d.documentElement.dataset.lvzScheme; if (now.dark && scheme !== 'dark') d.documentElement.dataset.lvzScheme = 'dark'; else if (!now.dark && scheme) delete d.documentElement.dataset.lvzScheme; }
    let style = d.getElementById(STYLE);
    if (!style) { style = d.createElement('style'); style.id = STYLE; }
    if (style !== d.head.lastElementChild) d.head.append(style);
    const css = cssFor(now.changes);
    if (style.textContent !== css) style.textContent = css;
    const wanted = new Map<Element, {before: string; after: string}>();
    for (const c of now.changes) if (c.kind === 'text') { const el = d.querySelector(c.selector); if (el && !el.children.length) wanted.set(el, {before: c.before, after: c.after}); }
    for (const [el, t] of words.current) if (!wanted.has(el) && el.textContent === t.after) el.textContent = t.before;
    for (const [el, t] of wanted) if (el.textContent?.trim() === t.before || el.textContent === words.current.get(el)?.after) el.textContent = t.after;
    words.current = wanted;
    const found = now.selected ? [d.querySelector(now.selected), ...(now.shared ? [...d.querySelectorAll(now.shared)].slice(0, 60) : [])].filter((e): e is Element => !!e) : [];
    const next = [...new Set(found)].map(boxOf);
    setBoxes(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
  }
  useEffect(() => { latest.current = {changes, selected, shared, dark}; draw(); });
  useEffect(() => { const timer = setInterval(draw, 400); return () => clearInterval(timer); }, [page, size, viewer]);

  // The made-up member signs in inside this frame only: it keeps cookies of its own, so the owner stays signed in outside.
  // The frame has no place to keep them until a real page is open in it, so the public sign-in page opens first.
  const entered = useRef('');
  useEffect(() => { entered.current = ''; }, [viewer, page]);
  async function enter(d: Document) {
    entered.current = page;
    try {
      const cookies = await memberCookies();
      if (!frame.current || doc() !== d) return;
      for (const {name, value} of cookies) d.cookie = `${name}=${value}; path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
      frame.current.src = page;
    } catch { setState('refused'); }
  }

  const apart = () => (frame.current?.contentWindow as (Window & {credentialless?: boolean}) | null | undefined)?.credentialless === true;
  function loaded() {
    const d = doc();
    // Never show the owner's own page as if it were someone else's.
    if (viewer !== 'me' && d && !apart()) { setState('shared'); onDocument?.(null); return; }
    if (viewer === 'member' && entered.current !== page && d && d.URL !== 'about:blank') { void enter(d); return; }
    if (!d || d.URL === 'about:blank') { setState('closed'); onDocument?.(null); return; }
    const at = new URL(d.URL).pathname;
    words.current = new Map();
    setState(at === page ? 'ready' : 'away');
    draw(); onDocument?.(d);
  }
  const under = (e: PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return doc()?.elementFromPoint((e.clientX - r.x) / scale, (e.clientY - r.y) / scale) || null; };
  function scroll(from: Element | null, x: number, y: number) {
    const d = doc(); if (!d) return;
    for (let el = from; el; el = el.parentElement) { const css = d.defaultView!.getComputedStyle(el); if (/auto|scroll/.test(css.overflowY) && el.scrollHeight > el.clientHeight + 1 && el !== d.body && el !== d.documentElement) { el.scrollBy(x, y); draw(); return; } }
    d.defaultView!.scrollBy(x, y); draw();
  }
  const drag = useRef<{x: number; y: number; moved: boolean; el: Element | null} | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sheet.current; if (!el) return;
    const wheel = (e: WheelEvent) => { if (e.ctrlKey) return; e.preventDefault(); const r = el.getBoundingClientRect(); scroll(doc()?.elementFromPoint((e.clientX - r.x) / scale, (e.clientY - r.y) / scale) || null, e.deltaX, e.deltaY); };
    el.addEventListener('wheel', wheel, {passive: false});
    return () => el.removeEventListener('wheel', wheel);
  }, [scale]);
  function keys(e: KeyboardEvent) {
    const d = doc(), at = selected ? d?.querySelector(selected) : d?.body.firstElementChild;
    if (!d || !at || !onPick) return;
    const next = !selected ? at : e.key === 'ArrowUp' ? at.parentElement : e.key === 'ArrowDown' ? at.firstElementChild : e.key === 'ArrowLeft' ? at.previousElementSibling : e.key === 'ArrowRight' ? at.nextElementSibling : null;
    if (!/^Arrow/.test(e.key)) return;
    e.preventDefault();
    if (next && next !== d.body && pathTo(next) !== 'body') { next.scrollIntoView({block: 'nearest'}); onPick(next); }
  }
  const place = (b: Box) => ({transform: `translate(${b.x * scale}px,${b.y * scale}px)`, width: b.w * scale, height: b.h * scale});
  return <figure className={styles.frame}>
    <figcaption>{label}</figcaption>
    <div className={styles.screen} style={{width: w * scale, height: h * scale}}>
      {/* React drops this setting when it is written as an empty string, and the page then opens as the owner. */}
      <iframe ref={frame} key={viewer + page} title={`${label}: ${page} on ${SIZES[size].label}`} src={viewer === 'member' ? '/sign-in' : page} width={w} height={h} tabIndex={-1} onLoad={loaded}
        sandbox="allow-scripts allow-same-origin" {...(viewer !== 'me' ? {credentialless: true} : {})} style={{transform: `scale(${scale})`}} />
      <div ref={sheet} className={styles.sheet} tabIndex={onPick ? 0 : -1} role="application" aria-label={`${label}. Tap a part to choose it. Arrow keys move up, into and beside it.`}
        onKeyDown={keys} onPointerLeave={() => setHover(null)}
        onPointerDown={e => { drag.current = {x: e.clientX, y: e.clientY, moved: false, el: under(e)}; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => { const d = drag.current; if (d) { const dx = d.x - e.clientX, dy = d.y - e.clientY; if (d.moved || Math.hypot(dx, dy) > 6) { d.moved = true; d.x = e.clientX; d.y = e.clientY; scroll(d.el, dx / scale, dy / scale); } return; } const el = onPick && e.pointerType === 'mouse' ? under(e) : null; setHover(el && el.localName !== 'html' && el.localName !== 'body' ? boxOf(el) : null); }}
        onPointerCancel={() => { drag.current = null; }}
        onPointerUp={e => { const d = drag.current; drag.current = null; if (d?.moved || !onPick) return; const el = under(e)?.closest('svg') || under(e); if (el && el.localName !== 'html' && el.localName !== 'body') onPick(el); }}>
        {hover ? <i className={styles.hover} style={place(hover)} /> : null}
        {boxes.map((b, i) => <i key={i} className={i ? styles.alike : styles.chosen} style={place(b)} />)}
      </div>
      {state !== 'ready' ? <p className={styles.state} role="status">{state === 'loading' ? 'Opening the page' : state === 'shared' ? 'This browser cannot show the page as someone else.' : state === 'refused' ? 'The made-up member could not sign in. Try again.' : state === 'closed' ? 'This page did not open here. Your sign-in may have ended.' : 'The page sent you somewhere else, so this is what it shows to this viewer.'}</p> : null}
    </div>
  </figure>;
}

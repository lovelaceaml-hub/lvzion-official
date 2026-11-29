'use client';
import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import jsQR from 'jsqr';
import './station.css';

type Scan = {result: 'ok' | 'already' | 'invalid' | 'cancelled' | 'other_event'; name?: string; partySize?: number; checkedInAt?: string; vip?: boolean};
type Match = {id: string; name: string; partySize: number; checkedInAt: string | null; vip: boolean};
type Arrival = {name: string; checkedInAt: string; station: string | null; vip: boolean};
type Status = {event: {title: string; date: string} | null; expected: number; arrived: number; station: string; recent?: Arrival[]};
type WalkIn = {names: string[]; email: string; inviterName: string; confirm: boolean};
const MAX_PARTY = 10;
type Detector = {detect: (source: CanvasImageSource) => Promise<{rawValue: string}[]>};
type DetectorClass = {new (options: {formats: string[]}): Detector; getSupportedFormats?: () => Promise<string[]>};

const time = (iso?: string | null) => iso ? new Intl.DateTimeFormat('en-US', {hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles'}).format(new Date(iso)) : '';
const party = (n?: number) => (n ?? 1) > 1 ? `Party of ${n}` : 'One guest';

function banner(r: Scan) {
  switch (r.result) {
    case 'ok': return {tone: 'ok', kicker: 'Welcome', title: r.name ?? 'Welcome', detail: ((r.partySize ?? 1) > 1 ? `Party of ${r.partySize} · ` : '') + 'You’re checked in. Enjoy the concert!'};
    case 'already': return {tone: 'warn', kicker: 'Welcome back', title: r.name ?? 'Already checked in', detail: `Already checked in${r.checkedInAt ? ' at ' + time(r.checkedInAt) : ''}. Please go right in.`};
    case 'cancelled': return {tone: 'bad', kicker: 'Please see an usher', title: 'This ticket was removed', detail: 'An usher can find your name or add you as a walk-in.'};
    case 'other_event': return {tone: 'bad', kicker: 'Please see an usher', title: 'Ticket for another event', detail: 'An usher can find your name or add you as a walk-in.'};
    default: return {tone: 'bad', kicker: 'Please see an usher', title: 'Ticket not recognized', detail: 'Try again, or an usher can find your name.'};
  }
}

function beep(ok: boolean) {
  try {
    const a = new AudioContext(), o = a.createOscillator(), g = a.createGain();
    o.frequency.value = ok ? 880 : 240; g.gain.value = .08; o.connect(g).connect(a.destination);
    o.start(); o.stop(a.currentTime + (ok ? .14 : .32)); o.onended = () => void a.close();
  } catch { /* audio blocked */ }
}

async function api(method: 'GET' | 'POST', body?: unknown) {
  const response = await fetch('/api/qr/station', {method, cache: 'no-store', headers: body ? {'Content-Type': 'application/json'} : undefined, body: body ? JSON.stringify(body) : undefined});
  const data = await response.json().catch(() => null);
  if (response.status === 401) throw Object.assign(new Error('locked'), {locked: true});
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Please try again.');
  return data;
}

function Lock({onUnlock}: {onUnlock: (station: string) => void}) {
  const [pin, setPin] = useState('');
  const [station, setStation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { try { setStation(localStorage.getItem('lvz-qr-station') ?? ''); } catch { /* storage off */ } }, []);
  async function unlock() {
    if (pin.length < 4 || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/qr/session', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({pin, station})});
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Please try again.');
      try { localStorage.setItem('lvz-qr-station', station); } catch { /* storage off */ }
      onUnlock(String(data.station));
    } catch (x) { setError(x instanceof Error ? x.message : 'Please try again.'); setPin(''); }
    setBusy(false);
  }
  const press = (key: string) => {
    setError('');
    if (key === 'clear') setPin('');
    else if (key === 'back') setPin(p => p.slice(0, -1));
    else setPin(p => (p + key).slice(0, 8));
  };
  return <main className="qr-lock">
    <section className="qr-lock-card" aria-labelledby="qr-lock-title">
      <img src="/concert/festival-logo.webp" width="96" height="62" alt=""/>
      <h1 id="qr-lock-title">Lobby check-in</h1>
      <p>Enter the station PIN</p>
      <div className="qr-dots" aria-label={`${pin.length} digits entered`}>
        {Array.from({length: Math.max(4, pin.length)}, (_, i) => <span key={i} data-on={i < pin.length || undefined}/>)}
      </div>
      <div className="qr-pad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'].map(key => <button key={key} type="button" onClick={() => press(key)}
          aria-label={key === 'back' ? 'Delete' : key === 'clear' ? 'Clear' : key} disabled={busy}>{key === 'back' ? '⌫' : key === 'clear' ? 'C' : key}</button>)}
      </div>
      <label className="qr-station-name"><span>Station name</span>
        <input value={station} maxLength={40} placeholder="Lobby station" onChange={e => setStation(e.target.value)}/>
      </label>
      {error && <p className="qr-error" role="alert">{error}</p>}
      <button type="button" className="qr-unlock" disabled={pin.length < 4 || busy} onClick={() => void unlock()}>{busy ? 'Checking…' : 'Unlock'}</button>
    </section>
  </main>;
}

function Desk({station, onLock}: {station: string; onLock: () => void}) {
  const video = useRef<HTMLVideoElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const busy = useRef(false), last = useRef({code: '', at: 0}), clear = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [camera, setCamera] = useState<'starting' | 'on' | 'off' | 'denied'>('starting');
  const [result, setResult] = useState<Scan | null>(null);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Match[]>([]);
  const [walkIn, setWalkIn] = useState<WalkIn | null>(null);
  const [walkError, setWalkError] = useState('');
  const [walkBusy, setWalkBusy] = useState(false);
  const [error, setError] = useState('');

  const handle = useCallback((x: unknown) => {
    if ((x as {locked?: boolean})?.locked) { onLock(); return; }
    setError(x instanceof Error ? x.message : 'Please try again.');
  }, [onLock]);
  const refresh = useCallback(() => { api('GET').then(setStatus).catch(handle); }, [handle]);
  useEffect(() => { refresh(); const t = setInterval(refresh, 20_000); return () => clearInterval(t); }, [refresh]);

  const show = useCallback((r: Scan) => {
    setResult(r); beep(r.result === 'ok');
    try { navigator.vibrate?.(r.result === 'ok' ? 80 : [60, 60, 60]); } catch { /* no vibration */ }
    if (clear.current) clearTimeout(clear.current);
    clear.current = setTimeout(() => { setResult(null); busy.current = false; }, r.result === 'ok' ? 4500 : 4000);
    if (r.result === 'ok') refresh();
  }, [refresh]);

  const dismiss = useCallback(() => {
    if (clear.current) clearTimeout(clear.current);
    setResult(null); busy.current = false;
  }, []);

  const send = useCallback(async (body: Record<string, unknown>) => {
    setError('');
    try { show(await api('POST', body)); } catch (x) { handle(x); busy.current = false; }
  }, [show, handle]);

  useEffect(() => {
    let stream: MediaStream | null = null, stopped = false, timer: ReturnType<typeof setTimeout> | null = null, detector: Detector | null = null;
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'user'}, width: {ideal: 1280}, height: {ideal: 720}}, audio: false});
        if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }
        const v = video.current!; v.srcObject = stream; await v.play(); setCamera('on');
        const D = (window as unknown as {BarcodeDetector?: DetectorClass}).BarcodeDetector;
        try { if (D && (!D.getSupportedFormats || (await D.getSupportedFormats()).includes('qr_code'))) detector = new D({formats: ['qr_code']}); } catch { detector = null; }
        void tick();
      } catch (x) { setCamera(x instanceof DOMException && x.name === 'NotAllowedError' ? 'denied' : 'off'); }
    }
    async function tick() {
      if (stopped) return;
      const v = video.current, c = canvas.current;
      if (v && c && v.readyState >= 2 && !busy.current) {
        try {
          let code: string | null = null;
          if (detector) code = (await detector.detect(v))[0]?.rawValue ?? null;
          else {
            const w = Math.min(v.videoWidth, 720), h = Math.round(v.videoHeight * w / v.videoWidth); c.width = w; c.height = h;
            const ctx = c.getContext('2d', {willReadFrequently: true})!; ctx.drawImage(v, 0, 0, w, h);
            code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, {inversionAttempts: 'dontInvert'})?.data ?? null;
          }
          const now = Date.now();
          if (code && !(code === last.current.code && now - last.current.at < 5000)) {
            busy.current = true; last.current = {code, at: now};
            await send({action: 'scan', code});
          }
        } catch { /* keep scanning */ }
      }
      timer = setTimeout(() => void tick(), 180);
    }
    void start();
    return () => { stopped = true; if (timer) clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); if (clear.current) clearTimeout(clear.current); };
  }, [send]);

  useEffect(() => {
    if (query.trim().length < 2) { setMatches([]); return; }
    const t = setTimeout(() => { api('POST', {action: 'find', name: query}).then(setMatches).catch(handle); }, 220);
    return () => clearTimeout(t);
  }, [query, handle]);

  async function checkIn(id: string) {
    await send({action: 'check', id});
    if (query.trim().length >= 2) api('POST', {action: 'find', name: query}).then(setMatches).catch(handle);
  }
  const openWalkIn = () => { busy.current = true; setWalkError(''); setWalkIn({names: [/\d/.test(query) ? '' : query.trim()], email: '', inviterName: '', confirm: false}); };
  const editWalk = (patch: Partial<WalkIn>) => setWalkIn(w => w && {...w, ...patch, confirm: patch.names || patch.email ? false : w.confirm});
  async function addWalkIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!walkIn || walkBusy) return;
    setWalkBusy(true); setWalkError('');
    try {
      const scan = await api('POST', {action: 'walk', names: walkIn.names, email: walkIn.email, inviterName: walkIn.inviterName, confirm: walkIn.confirm});
      setWalkIn(null); setQuery(''); busy.current = true; show(scan);
    } catch (x) {
      if (x instanceof Error && /name is already registered/i.test(x.message)) {
        setWalkIn({...walkIn, confirm: true});
        setWalkError('Someone with this name is already registered. Cancel and search for them, or tap “Add and check in” again to add anyway.');
      } else if ((x as {locked?: boolean})?.locked) onLock();
      else setWalkError(x instanceof Error ? x.message : 'Please try again.');
    }
    setWalkBusy(false);
  }
  async function lock() {
    await fetch('/api/qr/session', {method: 'DELETE'}).catch(() => undefined);
    onLock();
  }

  const shown = result ? banner(result) : null;
  return <main className="qr-desk">
    <header className="qr-bar">
      <img src="/concert/festival-logo.webp" width="44" height="28" alt=""/>
      <div className="qr-bar-title"><strong>{status?.event?.title ?? 'Lobby check-in'}</strong><span>{station}</span></div>
      <div className="qr-count" aria-live="polite"><strong>{status?.arrived ?? '–'}</strong><span>of {status?.expected ?? '–'} arrived</span></div>
      <button type="button" className="qr-lock-button" onClick={() => void lock()}>Lock</button>
    </header>
    {status && !status.event ? <p className="qr-empty">No event is open for check-in right now.</p> : <div className="qr-grid">
      <section className="qr-camera" aria-label="Scan a ticket">
        <video ref={video} playsInline muted aria-label="Camera view"/>
        <span className="qr-target" aria-hidden="true"/>
        {camera !== 'on' && <p className="qr-camera-note" role="status">{camera === 'starting' ? 'Starting the camera…' : camera === 'denied' ? 'Allow the camera for lvz.app in this browser’s settings, then reload.' : 'No camera found. Use name search.'}</p>}
        {!shown && <p className="qr-hint">Hold your ticket QR code up to the screen</p>}
      </section>
      <section className="qr-side" aria-label="Find a guest">
        <label className="qr-search"><span>Find by name</span>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Type a name" autoComplete="off" autoCorrect="off" spellCheck={false}/>
        </label>
        {query.trim().length >= 2 ? <ul className="qr-matches">
          {matches.map(m => <li key={m.id} data-done={m.checkedInAt ? '' : undefined}>
            <div><strong>{m.name}{m.vip && <em className="qr-vip">★ VIP</em>}</strong><span>{party(m.partySize)}{m.checkedInAt ? ' · arrived ' + time(m.checkedInAt) : ''}</span></div>
            {m.checkedInAt ? <span className="qr-done" aria-label="Checked in">✓</span> : <button type="button" onClick={() => void checkIn(m.id)}>Check in</button>}
          </li>)}
          {!matches.length && <li className="qr-none">No registration found for “{query.trim()}”. Add them as a walk-in below.</li>}
        </ul> : <div className="qr-overview">
          <div className="qr-tiles">
            <div><strong>{status?.arrived ?? '–'}</strong><span>Arrived</span></div>
            <div><strong>{status ? Math.max(0, status.expected - status.arrived) : '–'}</strong><span>Still expected</span></div>
            <div><strong>{status?.expected ?? '–'}</strong><span>Registered</span></div>
          </div>
          <h2>Recent arrivals</h2>
          {status?.recent?.length ? <ul className="qr-recent">
            {status.recent.map((a, i) => <li key={a.checkedInAt + i}>
              <span className="qr-done" aria-hidden="true">✓</span>
              <div><strong>{a.name}{a.vip && <em className="qr-vip">★ VIP</em>}</strong><span>{time(a.checkedInAt)}{a.station ? ' · ' + a.station : ''}</span></div>
            </li>)}
          </ul> : <ol className="qr-steps">
            <li><strong>Scan</strong><span>Guests hold their QR ticket up to the camera.</span></li>
            <li><strong>No ticket?</strong><span>Type two letters of their name above to find them.</span></li>
            <li><strong>Not registered?</strong><span>Add them as a walk-in with the same form guests use.</span></li>
          </ol>}
        </div>}
        <button type="button" className="qr-walk-open" onClick={openWalkIn}>+ Add a walk-in guest</button>
        {error && <p className="qr-error" role="alert">{error}</p>}
      </section>
    </div>}
    {shown && <button type="button" className="qr-welcome" data-tone={shown.tone} onClick={dismiss} aria-live="assertive">
      <span className="qr-welcome-icon" aria-hidden="true">{shown.tone === 'ok' ? '✓' : shown.tone === 'warn' ? '✓' : '!'}</span>
      <span className="qr-welcome-kicker">{shown.kicker}</span>
      <strong className="qr-welcome-name">{shown.title}</strong>
      {result?.vip && <em className="qr-welcome-vip">★ VIP guest</em>}
      <span className="qr-welcome-detail">{shown.detail}</span>
      {status?.event?.title && <span className="qr-welcome-event">{status.event.title}</span>}
    </button>}
    {walkIn && <div className="qr-sheet-backdrop">
      <form className="qr-sheet" onSubmit={e => void addWalkIn(e)} aria-labelledby="qr-walk-title">
        <header><h2 id="qr-walk-title">Walk-in guest</h2><p>The same details guests give when they register. Their QR ticket is emailed to them.</p></header>
        <div className="qr-sheet-body">
          <label className="qr-field"><span>Full name</span>
            <input required minLength={2} maxLength={120} autoComplete="off" value={walkIn.names[0]} autoFocus
              onChange={e => editWalk({names: walkIn.names.map((n, i) => i === 0 ? e.target.value : n)})}/></label>
          <div className="qr-field"><span id="qr-party-label">Party size (including them)</span>
            <div className="qr-stepper" role="group" aria-labelledby="qr-party-label">
              <button type="button" aria-label="Remove one attendee" disabled={walkIn.names.length <= 1} onClick={() => editWalk({names: walkIn.names.slice(0, -1)})}>−</button>
              <output aria-live="polite">{walkIn.names.length}</output>
              <button type="button" aria-label="Add one attendee" disabled={walkIn.names.length >= MAX_PARTY} onClick={() => editWalk({names: [...walkIn.names, '']})}>+</button>
            </div></div>
          {walkIn.names.slice(1).map((n, i) => <label className="qr-field" key={i}><span>Attendee {i + 2} full name</span>
            <input required minLength={2} maxLength={120} autoComplete="off" value={n}
              onChange={e => editWalk({names: walkIn.names.map((v, j) => j === i + 1 ? e.target.value : v)})}/></label>)}
          <label className="qr-field"><span>Email</span>
            <input type="email" required maxLength={254} autoComplete="off" inputMode="email" autoCapitalize="none" value={walkIn.email} onChange={e => editWalk({email: e.target.value})}/></label>
          <label className="qr-field"><span>Who invited them?</span>
            <input required pattern=".*\S.*" maxLength={120} autoComplete="off" value={walkIn.inviterName} onChange={e => editWalk({inviterName: e.target.value})}/></label>
          {walkError && <p className="qr-error" role="alert">{walkError}</p>}
        </div>
        <footer>
          <button type="button" className="qr-ghost" onClick={() => { setWalkIn(null); setWalkError(''); busy.current = false; }}>Cancel</button>
          <button type="submit" disabled={walkBusy}>{walkBusy ? 'Adding…' : walkIn.names.length > 1 ? `Add ${walkIn.names.length} and check in` : 'Add and check in'}</button>
        </footer>
      </form>
    </div>}
    <canvas ref={canvas} hidden/>
  </main>;
}

export default function QrStation({initialStation}: {initialStation: string | null}) {
  const [station, setStation] = useState(initialStation);
  return station ? <Desk station={station} onLock={() => setStation(null)}/> : <Lock onUnlock={setStation}/>;
}

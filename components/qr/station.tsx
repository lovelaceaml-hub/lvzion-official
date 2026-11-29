'use client';
import {useCallback, useEffect, useRef, useState} from 'react';
import jsQR from 'jsqr';
import './station.css';

type Scan = {result: 'ok' | 'already' | 'invalid' | 'cancelled' | 'other_event'; name?: string; partySize?: number; checkedInAt?: string; vip?: boolean};
type Match = {id: string; name: string; partySize: number; checkedInAt: string | null; vip: boolean};
type Status = {event: {title: string; date: string} | null; expected: number; arrived: number; station: string};
type Detector = {detect: (source: CanvasImageSource) => Promise<{rawValue: string}[]>};
type DetectorClass = {new (options: {formats: string[]}): Detector; getSupportedFormats?: () => Promise<string[]>};

const time = (iso?: string | null) => iso ? new Intl.DateTimeFormat('en-US', {hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles'}).format(new Date(iso)) : '';
const party = (n?: number) => (n ?? 1) > 1 ? `Party of ${n}` : 'One guest';

function banner(r: Scan) {
  switch (r.result) {
    case 'ok': return {tone: 'ok', title: `Welcome, ${r.name}`, detail: party(r.partySize) + ' · Checked in'};
    case 'already': return {tone: 'warn', title: `${r.name} is already checked in`, detail: `${party(r.partySize)}${r.checkedInAt ? ' · at ' + time(r.checkedInAt) : ''}`};
    case 'cancelled': return {tone: 'bad', title: 'This ticket was removed', detail: 'Search by name or add a walk-in.'};
    case 'other_event': return {tone: 'bad', title: 'Ticket for another event', detail: 'Search by name or add a walk-in.'};
    default: return {tone: 'bad', title: 'Ticket not recognized', detail: 'Search by name or add a walk-in.'};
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
  const [walkIn, setWalkIn] = useState<{name: string; confirm: boolean} | null>(null);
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
    clear.current = setTimeout(() => { setResult(null); busy.current = false; }, 3200);
    if (r.result === 'ok') refresh();
  }, [refresh]);

  const send = useCallback(async (body: Record<string, unknown>) => {
    setError('');
    try { show(await api('POST', body)); } catch (x) { handle(x); busy.current = false; }
  }, [show, handle]);

  useEffect(() => {
    let stream: MediaStream | null = null, stopped = false, timer: ReturnType<typeof setTimeout> | null = null, detector: Detector | null = null;
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}, width: {ideal: 1280}, height: {ideal: 720}}, audio: false});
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
  async function addWalkIn() {
    if (!walkIn || walkIn.name.trim().length < 2) return;
    setError('');
    try {
      show(await api('POST', {action: 'walk', name: walkIn.name, confirm: walkIn.confirm}));
      setWalkIn(null); setQuery('');
    } catch (x) {
      if (x instanceof Error && /already registered/i.test(x.message)) {
        setWalkIn({...walkIn, confirm: true});
        setError('Someone with this name is already registered. Search first, or tap Add again to add anyway.');
      } else handle(x);
    }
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
        {shown ? <div className="qr-result" data-tone={shown.tone} role="alert">
          <span className="qr-result-icon" aria-hidden="true">{shown.tone === 'ok' ? '✓' : shown.tone === 'warn' ? '!' : '✕'}</span>
          <div><strong>{shown.title}{result?.vip && <em className="qr-vip">★ VIP</em>}</strong><span>{shown.detail}</span></div>
        </div> : <p className="qr-hint">Hold the ticket QR code inside the frame</p>}
      </section>
      <section className="qr-side" aria-label="Find a guest">
        <label className="qr-search"><span>Find by name</span>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Type a name" autoComplete="off" autoCorrect="off" spellCheck={false}/>
        </label>
        <ul className="qr-matches">
          {matches.map(m => <li key={m.id} data-done={m.checkedInAt ? '' : undefined}>
            <div><strong>{m.name}{m.vip && <em className="qr-vip">★ VIP</em>}</strong><span>{party(m.partySize)}{m.checkedInAt ? ' · arrived ' + time(m.checkedInAt) : ''}</span></div>
            {m.checkedInAt ? <span className="qr-done" aria-label="Checked in">✓</span> : <button type="button" onClick={() => void checkIn(m.id)}>Check in</button>}
          </li>)}
          {query.trim().length >= 2 && !matches.length && <li className="qr-none">No registration found for “{query.trim()}”.</li>}
        </ul>
        {walkIn ? <div className="qr-walk">
          <input value={walkIn.name} onChange={e => setWalkIn({name: e.target.value, confirm: false})} placeholder="Walk-in guest’s full name" maxLength={120} autoFocus/>
          <button type="button" onClick={() => void addWalkIn()} disabled={walkIn.name.trim().length < 2}>Add</button>
          <button type="button" className="qr-ghost" onClick={() => { setWalkIn(null); setError(''); }}>Cancel</button>
        </div> : <button type="button" className="qr-walk-open" onClick={() => setWalkIn({name: query.trim(), confirm: false})}>+ Add a walk-in guest</button>}
        {error && <p className="qr-error" role="alert">{error}</p>}
      </section>
    </div>}
    <canvas ref={canvas} hidden/>
  </main>;
}

export default function QrStation({initialStation}: {initialStation: string | null}) {
  const [station, setStation] = useState(initialStation);
  return station ? <Desk station={station} onLock={() => setStation(null)}/> : <Lock onUnlock={setStation}/>;
}

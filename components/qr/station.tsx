'use client';
import {useCallback, useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import jsQR from 'jsqr';
import {MAX_PARTY, parseScan} from '../../lib/concert/domain';
import './station.css';

type Scan = {result: 'ok' | 'already' | 'invalid' | 'cancelled' | 'other_event'; name?: string; partySize?: number; checkedInAt?: string; vip?: boolean};
type Guest = {id: string; name: string; partySize: number; checkedInAt: string | null; vip: boolean};
type Status = {event: {id: string; title: string; date: string} | null; expected: number; arrived: number; station: string; guests?: Guest[]};
type WalkIn = {names: string[]; email: string; inviterName: string; confirm: boolean};
type ApiError = Error & {locked?: boolean; code?: string};
type Detector = {detect: (source: CanvasImageSource) => Promise<{rawValue: string}[]>};
type DetectorClass = {new (options: {formats: string[]}): Detector; getSupportedFormats?: () => Promise<string[]>};

const time = (iso?: string | null) => iso ? new Intl.DateTimeFormat('en-US', {hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles'}).format(new Date(iso)) : '';
/** Case- and accent-insensitive text for sorting, grouping and filtering names. */
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const collator = new Intl.Collator('en', {sensitivity: 'base', numeric: true});
const initial = (name: string) => { const c = plain(name).charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
function eventDate(date: string) {
  const day = new Date(date + 'T00:00:00Z');
  return Number.isNaN(day.getTime()) ? '' : new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  }).format(day);
}
const guestLine = (g: Guest) => [g.partySize > 1 ? `Party of ${g.partySize}` : '', g.checkedInAt ? 'Arrived ' + time(g.checkedInAt) : '']
  .filter(Boolean).join(' · ');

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
  const response = await fetch('/api/qr/station', {method, cache: 'no-store', signal: AbortSignal.timeout(10_000), headers: body ? {'Content-Type': 'application/json'} : undefined, body: body ? JSON.stringify(body) : undefined});
  const data = await response.json().catch(() => null);
  if (response.status === 401) throw Object.assign(new Error('locked'), {locked: true}) as ApiError;
  if (!response.ok) throw Object.assign(new Error(typeof data?.error === 'string' ? data.error : 'Please try again.'),
    {code: typeof data?.code === 'string' ? data.code : undefined}) as ApiError;
  if (!data || typeof data !== 'object') throw new Error('The station response could not be verified.');
  return data;
}

function Lock({onUnlock}: {onUnlock: (station: string) => void}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function unlock() {
    if (pin.length < 4 || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/qr/session', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({pin})});
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Please try again.');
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
      <p>Enter the check-in PIN</p>
      <div className="qr-dots" role="img" aria-label={`${pin.length} digits entered`}>
        {Array.from({length: Math.max(4, pin.length)}, (_, i) => <span key={i} data-on={i < pin.length || undefined}/>)}
      </div>
      <div className="qr-pad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'].map(key => <button key={key} type="button" onClick={() => press(key)}
          aria-label={key === 'back' ? 'Delete' : key === 'clear' ? 'Clear' : key} disabled={busy}>{key === 'back' ? '⌫' : key === 'clear' ? 'C' : key}</button>)}
      </div>
      {error && <p className="qr-error" role="alert">{error}</p>}
      <button type="button" className="qr-unlock" disabled={pin.length < 4 || busy} onClick={() => void unlock()}>{busy ? 'Checking…' : 'Unlock'}</button>
    </section>
  </main>;
}

function Desk({onLock}: {onLock: () => void}) {
  const video = useRef<HTMLVideoElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  // busy: a scan or check-in is in flight or its welcome screen is showing. sheet: the walk-in form is open.
  // The camera reads codes only when neither is set.
  const busy = useRef(false), sheet = useRef(false), last = useRef({code: '', at: 0}), clear = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const readyRef = useRef(false);
  const [connection, setConnection] = useState<'checking' | 'live' | 'offline' | 'unavailable'>('checking');
  const [status, setStatus] = useState<Status | null>(null);
  const [camera, setCamera] = useState<'starting' | 'on' | 'off' | 'denied'>('starting');
  const [result, setResult] = useState<Scan | null>(null);
  const [query, setQuery] = useState('');
  const event = status?.event;
  const ready = connection === 'live' && !!event;
  const guests = status?.guests ?? null;
  const [walkIn, setWalkIn] = useState<WalkIn | null>(null);
  const walkButton = useRef<HTMLButtonElement>(null);
  const walkEvent = useRef<string | null>(null);
  const walkMatchesEvent = !!event && walkEvent.current === event.id;
  const welcomeButton = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const lockButton = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [walkError, setWalkError] = useState('');
  const [walkBusy, setWalkBusy] = useState(false);
  const [error, setError] = useState('');

  const handle = useCallback((x: unknown) => {
    if ((x as ApiError)?.locked) { onLock(); return; }
    setError((x as ApiError)?.code && x instanceof Error ? x.message : 'Check-in could not be verified. Check the guest list before trying again.');
  }, [onLock]);
  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    if (!navigator.onLine) {
      readyRef.current = false;
      setConnection('offline');
      return;
    }
    try {
      const next: Status = await api('GET');
      if (mine !== seq.current) return;
      readyRef.current = !!next.event;
      setStatus(next);
      setConnection('live');
    } catch (x) {
      if (mine !== seq.current) return;
      if ((x as ApiError)?.locked) { onLock(); return; }
      readyRef.current = false;
      setConnection(navigator.onLine ? 'unavailable' : 'offline');
    }
  }, [onLock]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 20_000);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    return () => {
      ++seq.current;
      clearInterval(timer);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  }, [refresh]);

  const dismiss = useCallback(() => {
    if (clear.current) clearTimeout(clear.current);
    setResult(null);
    busy.current = false;
    const focus = previousFocus.current;
    previousFocus.current = null;
    requestAnimationFrame(() => {
      if (focus?.isConnected) focus.focus();
      else if (focus) search.current?.focus();
    });
  }, []);

  const show = useCallback((r: Scan) => {
    if (!previousFocus.current && document.activeElement instanceof HTMLElement &&
      document.activeElement.closest('.qr-desk')) previousFocus.current = document.activeElement;
    setResult(r); beep(r.result === 'ok');
    try { navigator.vibrate?.(r.result === 'ok' ? 80 : [60, 60, 60]); } catch { /* no vibration */ }
    if (clear.current) clearTimeout(clear.current);
    clear.current = setTimeout(dismiss, r.result === 'ok' ? 4500 : 4000);
    void refresh();
  }, [dismiss, refresh]);

  useEffect(() => { if (result) welcomeButton.current?.focus(); }, [result]);
  useEffect(() => () => { if (clear.current) clearTimeout(clear.current); }, []);

  const send = useCallback(async (body: Record<string, unknown>) => {
    setError('');
    try { show(parseScan(await api('POST', body))); } catch (x) {
      handle(x); busy.current = false; void refresh();
    }
  }, [show, handle, refresh]);

  const hasEvent = !!event;
  useEffect(() => {
    if (!hasEvent) return;
    setCamera('starting');
    let stream: MediaStream | null = null, stopped = false, timer: ReturnType<typeof setTimeout> | null = null, detector: Detector | null = null;
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'user'}, width: {ideal: 1280}, height: {ideal: 720}}, audio: false});
        if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }
        const v = video.current;
        if (!v) { stream.getTracks().forEach(t => t.stop()); return; }
        v.srcObject = stream;
        await v.play();
        if (stopped) return;
        setCamera('on');
        const D = (window as unknown as {BarcodeDetector?: DetectorClass}).BarcodeDetector;
        try { if (D && (!D.getSupportedFormats || (await D.getSupportedFormats()).includes('qr_code'))) detector = new D({formats: ['qr_code']}); } catch { detector = null; }
        void tick();
      } catch (x) {
        stream?.getTracks().forEach(t => t.stop());
        if (stopped) return;
        setCamera(x instanceof DOMException && x.name === 'NotAllowedError' ? 'denied' : 'off');
      }
    }
    async function tick() {
      if (stopped) return;
      const v = video.current, c = canvas.current;
      if (v && c && v.videoWidth > 0 && v.readyState >= 2 && readyRef.current && !busy.current && !sheet.current) {
        try {
          let code: string | null = null;
          if (detector) {
            try { code = (await detector.detect(v))[0]?.rawValue ?? null; }
            catch { detector = null; }
          }
          if (!detector && !stopped) {
            const w = Math.min(v.videoWidth, 720), h = Math.round(v.videoHeight * w / v.videoWidth); c.width = w; c.height = h;
            const ctx = c.getContext('2d', {willReadFrequently: true})!; ctx.drawImage(v, 0, 0, w, h);
            code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, {inversionAttempts: 'dontInvert'})?.data ?? null;
          }
          const now = Date.now();
          if (!stopped && readyRef.current && !busy.current && !sheet.current && code && !(code === last.current.code && now - last.current.at < 5000)) {
            busy.current = true; last.current = {code, at: now};
            await send({action: 'scan', code});
          }
        } catch { /* keep scanning */ }
      }
      if (!stopped) timer = setTimeout(() => void tick(), 180);
    }
    void start();
    return () => { stopped = true; if (timer) clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); };
  }, [hasEvent, send]);


  async function checkIn(id: string) {
    if (!readyRef.current || busy.current || sheet.current) return;
    busy.current = true;
    await send({action: 'check', id});
  }
  const needle = plain(query);
  const shownGuests = useMemo(() => (guests ?? [])
    .filter(g => !needle || plain(g.name).includes(needle))
    .sort((a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id)), [guests, needle]);
  const closeWalkIn = () => { setWalkIn(null); setWalkError(''); sheet.current = false; };
  const cancelWalkIn = () => {
    closeWalkIn();
    requestAnimationFrame(() => {
      if (walkButton.current && !walkButton.current.disabled) walkButton.current.focus();
      else (search.current ?? lockButton.current)?.focus();
    });
  };
  const openWalkIn = () => {
    if (!readyRef.current || busy.current) return;
    walkEvent.current = event?.id ?? null;
    sheet.current = true;
    setWalkError('');
    setWalkIn({names: [/\d/.test(query) ? '' : query.trim()], email: '', inviterName: '', confirm: false});
  };
  const editWalk = (patch: Partial<WalkIn>) => setWalkIn(w => w && {...w, ...patch, confirm: patch.names || patch.email ? false : w.confirm});
  async function addWalkIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!walkIn || !readyRef.current || !walkMatchesEvent || walkBusy) return;
    setWalkBusy(true); setWalkError('');
    try {
      const scan = parseScan(await api('POST', {action: 'walk', names: walkIn.names, email: walkIn.email, inviterName: walkIn.inviterName, confirm: walkIn.confirm}));
      previousFocus.current = walkButton.current;
      closeWalkIn(); setQuery(''); busy.current = true; show(scan);
    } catch (x) {
      if ((x as ApiError).code === 'walk_in_review') {
        if (walkIn.confirm) {
          setWalkError('This walk-in could not be added. Check the details or ask a manager for help.');
        } else {
          setWalkIn(current => current && {...current, confirm: true});
          setWalkError('Check the guest list and review the details. If everything is correct, submit again.');
        }
      } else if ((x as ApiError).locked) onLock();
      else {
        setWalkError(x instanceof Error && x.name === 'Error' ? x.message : 'Check the guest list before submitting again.');
        void refresh();
      }
    }
    setWalkBusy(false);
  }
  // Escape closes the welcome screen or the walk-in form (for a keyboard on the tablet).
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (result) dismiss(); else if (walkIn && !walkBusy) cancelWalkIn();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  async function lock() {
    await fetch('/api/qr/session', {method: 'DELETE'}).catch(() => undefined);
    onLock();
  }

  const shown = result ? banner(result) : null;
  const warning = connection === 'offline' ? 'Offline. Check-in is paused.' :
    connection === 'unavailable' ? 'The station could not verify live check-in. Check-in is paused.' : '';
  const obscured = !!walkIn || !!shown;
  return <main className="qr-desk">
    <header className="qr-bar" inert={obscured || undefined}>
      <img src="/concert/festival-logo.webp" width="44" height="28" alt=""/>
      <div className="qr-bar-title">
        <strong>{event?.title ?? 'Lobby check-in'}</strong>
        {event && <time dateTime={event.date}>{eventDate(event.date)}</time>}
      </div>
      {status && event && <div className="qr-count" aria-live="polite"><strong>{status.arrived}</strong><span>of {status.expected} arrived</span></div>}
      <button type="button" className="qr-lock-button" ref={lockButton} onClick={() => void lock()}>Lock</button>
    </header>
    <div className="qr-readiness" inert={obscured || undefined}>
      <p role="status">{warning ? warning + (event ? ' Showing last known attendance.' : '') :
        connection === 'checking' ? 'Checking station readiness…' : !event ? 'No event is open for check-in right now.' : ''}</p>
      {(warning || (connection === 'live' && !event)) &&
        <button type="button" onClick={() => void refresh()}>Refresh status</button>}
    </div>
    {event && <div className="qr-grid" inert={obscured || undefined}>
      <section className="qr-camera" data-unavailable={camera === 'off' || camera === 'denied' || undefined} aria-label="Scan a ticket">
        <video ref={video} playsInline muted aria-label="Camera view"/>
        {(camera === 'on' || camera === 'starting') && <span className="qr-target" aria-hidden="true"/>}
        {camera !== 'on' && <p className="qr-camera-note" role="status">{camera === 'starting' ? 'Starting the camera…' : camera === 'denied' ? 'Allow the camera for lvz.app in this browser’s settings, then reload.' : 'No camera found. Use the guest list.'}</p>}
        {!shown && ready && camera === 'on' && <p className="qr-hint">Hold your ticket QR code up to the screen</p>}
      </section>
      <section className="qr-side" aria-label="Find a guest">
        <label className="qr-search"><span>Guest list{guests ? ` · ${guests.length}` : ''}</span>
          <input ref={search} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search names" autoComplete="off" autoCorrect="off" spellCheck={false}/>
        </label>
        <ul className="qr-matches qr-guests" aria-label="Guest list">
          {shownGuests.map((m, i) => {
            const letter = initial(m.name);
            const first = i === 0 || initial(shownGuests[i - 1].name) !== letter;
            const line = guestLine(m);
            return <li key={m.id} data-done={m.checkedInAt ? '' : undefined} data-letter={first ? letter : undefined}>
              <div><strong>{m.name}{m.vip && <em className="qr-vip">★ VIP</em>}</strong>{line && <span>{line}</span>}</div>
              {m.checkedInAt ? <span className="qr-done" aria-label="Checked in">✓</span> : <button type="button" aria-label={'Check in ' + m.name} disabled={!ready} onClick={() => void checkIn(m.id)}>Check in</button>}
            </li>;
          })}
          {guests === null && <li className="qr-none">Loading the guest list…</li>}
          {guests !== null && !shownGuests.length && <li className="qr-none">{needle ? `No registration found for “${query.trim()}”. Add them as a walk-in below.` : 'No one has registered yet.'}</li>}
        </ul>
        <button type="button" className="qr-walk-open" ref={walkButton} disabled={!ready} onClick={openWalkIn}>Add a walk-in guest</button>
        {error && <p className="qr-error" role="alert">{error}</p>}
      </section>
    </div>}
    {shown && <button type="button" className="qr-welcome" ref={welcomeButton} data-tone={shown.tone} onClick={dismiss} aria-live="assertive">
      <span className="qr-welcome-icon" aria-hidden="true">{shown.tone === 'bad' ? '!' : '✓'}</span>
      <span className="qr-welcome-kicker">{shown.kicker}</span>
      <strong className="qr-welcome-name">{shown.title}</strong>
      {result?.vip && <em className="qr-welcome-vip">★ VIP guest</em>}
      <span className="qr-welcome-detail">{shown.detail}</span>
      {status?.event?.title && <span className="qr-welcome-event">{status.event.title}</span>}
    </button>}
    {walkIn && <div className="qr-sheet-backdrop">
      <form className="qr-sheet" role="dialog" aria-modal="true" aria-busy={walkBusy} onSubmit={e => void addWalkIn(e)} aria-labelledby="qr-walk-title">
        <header><h2 id="qr-walk-title">Walk-in guest</h2><p>We’ll email their QR tickets.</p></header>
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
          {(!walkMatchesEvent || !ready) && <p className="qr-error" role="status">
            {!walkMatchesEvent ? 'The active event changed. Close this form before starting a new walk-in.' : warning}
          </p>}
          {walkError && <p className="qr-error" role="alert">{walkError}</p>}
        </div>
        <footer>
          <button type="button" className="qr-ghost" onClick={cancelWalkIn} disabled={walkBusy}>Cancel</button>
          <button type="submit" disabled={walkBusy || !ready || !walkMatchesEvent}>{walkBusy ? 'Adding…' : walkIn.names.length > 1 ? `Add ${walkIn.names.length} and check in` : 'Add and check in'}</button>
        </footer>
      </form>
    </div>}
    <canvas ref={canvas} hidden/>
  </main>;
}

export default function QrStation({initialStation}: {initialStation: string | null}) {
  const [station, setStation] = useState(initialStation);
  const lock = useCallback(() => setStation(null), []);
  return station ? <Desk onLock={lock}/> : <Lock onUnlock={setStation}/>;
}

'use client';
import {useState, type ReactNode} from 'react';
import {Bell, BookOpen, Heart, Music, Play, X} from '../home-icons';
import {FEEDBACK_HIGHLIGHTS} from '../../lib/concert/feedback-options';

type Saved = {rating: number; highlight: string | null; comment: string | null; futureUpdates: boolean} | null;

const RATING_WORDS = ['', 'Not for me', 'Fair', 'Good', 'Very good', 'Wonderful'];
const HIGHLIGHT_ART: Record<string, ReactNode> = {
  'Messages': <BookOpen/>, 'Music': <Music/>, 'Performances': <Play/>, 'Welcome and atmosphere': <Heart/>,
};

function Option({selected, onSelect, name, icon, accent, children}: {selected: boolean; onSelect: () => void; name: string; icon: ReactNode; accent: string; children: ReactNode}) {
  return <label className="cc-fb-option" data-selected={selected || undefined} style={{'--fb-accent': accent} as React.CSSProperties}>
    <input type="radio" name={name} checked={selected} onChange={onSelect}/>
    <span className="cc-fb-icon">{icon}</span>
    <span className="cc-fb-option-text">{children}</span>
  </label>;
}

export default function FeedbackForm({token, name, saved, initialRating}: {token: string; name: string; saved: Saved; initialRating?: number}) {
  const [rating, setRating] = useState(saved?.rating ?? initialRating ?? 0);
  const [highlight, setHighlight] = useState(saved?.highlight ?? '');
  const [comment, setComment] = useState(saved?.comment ?? '');
  const [future, setFuture] = useState<boolean | null>(saved ? saved.futureUpdates : null);
  const [state, setState] = useState<'idle' | 'saving' | 'done'>(saved ? 'done' : 'idle');
  const [error, setError] = useState('');
  const saving = state === 'saving';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!rating) { setError('Please choose a rating from 1 to 5 stars.'); return; }
    if (future === null) { setError('Please tell us whether you would like to hear about future events.'); return; }
    setState('saving'); setError('');
    try {
      const response = await fetch('/api/concert/feedback', {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token, rating, highlight, comment, futureUpdates: future})});
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.ok !== true) throw new Error(typeof data?.error === 'string' ? data.error : 'Your answers could not be saved. Please try again.');
      setState('done');
    } catch (x) {
      setError(x instanceof Error ? x.message : 'Your answers could not be saved. Please try again.');
      setState('idle');
    }
  }

  if (state === 'done') return <div className="cc-fb-done" role="status">
    <img src="/concert/heart-seal.png" width="88" height="88" alt=""/>
    <h2>Thank you, {name}</h2>
    <p>Your answers help us prepare each event with care.</p>
    <p className="cc-fb-done-note">{future ? 'We’ll let you know about future events.' : 'We won’t send you event updates.'}</p>
    <button type="button" className="cc-fb-link" onClick={() => setState('idle')}>Change my answers</button>
  </div>;

  return <form className="cc-fb-form" onSubmit={submit} noValidate>
    <h2 className="cc-fb-title">How was your evening, {name}?</h2>

    <div className="cc-fb-section cc-fb-inline">
      <span className="cc-fb-label" id="cc-fb-overall"><span className="cc-fb-step">1</span>Overall</span>
      <div className="cc-fb-stars" role="radiogroup" aria-labelledby="cc-fb-overall">
        {[1, 2, 3, 4, 5].map(value => <label key={value} data-on={value <= rating || undefined}>
          <input type="radio" name="rating" disabled={saving} value={value} checked={rating === value} onChange={() => setRating(value)}/>
          <span aria-hidden="true">★</span><span className="cc-fb-sr">{value} of 5 stars</span>
        </label>)}
      </div>
      <p className="cc-fb-sr" aria-live="polite">{rating ? RATING_WORDS[rating] : 'Tap a star'}</p>
    </div>

    <fieldset className="cc-fb-section" disabled={saving}>
      <legend><span className="cc-fb-step">2</span><span className="cc-fb-legend-text">What touched you most?</span></legend>
      <div className="cc-fb-rows">
        {FEEDBACK_HIGHLIGHTS.map((option, index) => <Option key={option} name="highlight" selected={highlight === option}
          onSelect={() => setHighlight(option)} icon={HIGHLIGHT_ART[option]} accent={['#bbcbe6', '#f7b7c6', '#ffd98a', '#c9dcb8'][index]}>{option}</Option>)}
      </div>
    </fieldset>

    <fieldset className="cc-fb-section" disabled={saving}>
      <legend><span className="cc-fb-step">3</span><span className="cc-fb-legend-text">Anything to share?</span></legend>
      <textarea aria-label="Your comments" maxLength={1000} rows={2} value={comment} placeholder="A moment, a song or a message that stayed with you"
        onChange={e => setComment(e.target.value)}/>
      {comment.length > 800 && <span className="cc-fb-count">{comment.length}/1000</span>}
    </fieldset>

    <fieldset className="cc-fb-section" disabled={saving}>
      <legend><span className="cc-fb-step">4</span><span className="cc-fb-legend-text">Hear about future events?</span></legend>
      <div className="cc-fb-grid">
        <Option name="future" selected={future === true} onSelect={() => setFuture(true)} icon={<Bell/>} accent="#ffd98a">Yes, please</Option>
        <Option name="future" selected={future === false} onSelect={() => setFuture(false)} icon={<X/>} accent="#d8dde6">No, thanks</Option>
      </div>
    </fieldset>

    {error && <p className="cc-fb-error" role="alert">{error}</p>}
    <button type="submit" className="cc-fb-submit" disabled={saving}>{saving ? 'Sending…' : 'Send my answers'}</button>
  </form>;
}

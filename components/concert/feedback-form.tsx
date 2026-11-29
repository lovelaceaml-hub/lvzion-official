'use client';
import {useState} from 'react';
import {FEEDBACK_HIGHLIGHTS} from '../../lib/concert/feedback-options';
import './feedback-form.css';

type Saved = {rating: number; highlight: string | null; comment: string | null; futureUpdates: boolean} | null;

export default function FeedbackForm({token, name, saved}: {token: string; name: string; saved: Saved}) {
  const [rating, setRating] = useState(saved?.rating ?? 0);
  const [highlight, setHighlight] = useState(saved?.highlight ?? '');
  const [comment, setComment] = useState(saved?.comment ?? '');
  const [future, setFuture] = useState<boolean | null>(saved ? saved.futureUpdates : null);
  const [state, setState] = useState<'idle' | 'saving' | 'done'>(saved ? 'done' : 'idle');
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!rating) { setError('Choose a rating from 1 to 5.'); return; }
    if (future === null) { setError('Tell us whether you would like to hear about future events.'); return; }
    setState('saving'); setError('');
    try {
      const response = await fetch('/api/concert/feedback', {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token, rating, highlight, comment, futureUpdates: future})});
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Your answers could not be saved.');
      setState('done');
    } catch (x) {
      setError(x instanceof Error ? x.message : 'Your answers could not be saved.');
      setState('idle');
    }
  }

  if (state === 'done') return <div className="cc-feedback-done" role="status">
    <p><strong>Thank you, {name}.</strong></p>
    <p>{future ? 'We’ll let you know about future events.' : 'We won’t send you event updates.'}</p>
    <button type="button" className="cc-feedback-link" onClick={() => setState('idle')}>Change my answers</button>
  </div>;

  return <form className="cc-feedback" onSubmit={submit} noValidate>
    <p className="cc-feedback-intro">Hi {name}, thank you for coming. This takes about a minute.</p>
    <fieldset>
      <legend>How was your experience?</legend>
      <div className="cc-feedback-stars" role="radiogroup" aria-label="Rating from 1 to 5">
        {[1, 2, 3, 4, 5].map(value => <label key={value} className={value <= rating ? 'on' : ''}>
          <input type="radio" name="rating" value={value} checked={rating === value} onChange={() => setRating(value)}/>
          <span aria-hidden="true">★</span><span className="cc-sr">{value} of 5</span>
        </label>)}
      </div>
    </fieldset>
    <fieldset>
      <legend>What touched you most? <span className="cc-feedback-optional">(optional)</span></legend>
      <div className="cc-feedback-choices">
        {FEEDBACK_HIGHLIGHTS.map(option => <label key={option} className={highlight === option ? 'on' : ''}>
          <input type="radio" name="highlight" value={option} checked={highlight === option} onChange={() => setHighlight(option)}/>{option}
        </label>)}
      </div>
    </fieldset>
    <label className="cc-feedback-comment">Anything you’d like to share? <span className="cc-feedback-optional">(optional)</span>
      <textarea maxLength={1000} rows={4} value={comment} onChange={e => setComment(e.target.value)}/>
    </label>
    <fieldset>
      <legend>Would you like to hear about future events?</legend>
      <div className="cc-feedback-choices">
        <label className={future === true ? 'on' : ''}><input type="radio" name="future" checked={future === true} onChange={() => setFuture(true)}/>Yes, keep me informed</label>
        <label className={future === false ? 'on' : ''}><input type="radio" name="future" checked={future === false} onChange={() => setFuture(false)}/>No, thank you</label>
      </div>
    </fieldset>
    {error && <p className="cc-feedback-error" role="alert">{error}</p>}
    <button type="submit" className="cc-feedback-submit" disabled={state === 'saving'}>{state === 'saving' ? 'Sending…' : 'Send my answers'}</button>
  </form>;
}

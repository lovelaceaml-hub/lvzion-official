'use client';

import {useState, type ReactNode} from 'react';

export default function InvitationLinkActions({name, url, children}: {name:string; url:string; children?:ReactNode}) {
  const [notice, setNotice] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Link copied.');
    } catch {
      setNotice('Touch and hold the invitation link to copy it.');
    }
  }

  async function share() {
    setNotice('');
    if (navigator.share) {
      try { await navigator.share({title:name+'’s concert invitation', url}); return; }
      catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return; }
    }
    await copy();
  }

  return <>
    <button type="button" className="ui-button cc-share-invitation" aria-label={'Share invitation link for '+name}
      onClick={() => void share()}>Share invitation link</button>
    <a className="cc-invitation-url" href={url} aria-label={'Open invitation for '+name}>{url}</a>
    <div className="cc-reg-tools">
      <button type="button" className="cc-reg-link" aria-label={'Copy link for '+name} onClick={() => void copy()}>Copy link</button>
      {children}
    </div>
    {notice && <small role="status">{notice}</small>}
  </>;
}

'use client';

import {useState, type ReactNode} from 'react';

export default function InvitationLinkActions({name, url, children}: {name:string; url:string; children?:ReactNode}) {
  const [notice, setNotice] = useState('');
  const [copyFailed, setCopyFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyFailed(false);
      setNotice('Link copied.');
    } catch {
      setCopyFailed(true);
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
    <div className="cc-invitation-actions">
      <button type="button" className="ui-button cc-share-invitation" aria-label={'Share invitation link for '+name}
        onClick={() => void share()}>Share</button>
      <button type="button" className="ui-button ui-button-secondary" aria-label={'Copy link for '+name}
        onClick={() => void copy()}>Copy link</button>
    </div>
    {copyFailed && <a className="cc-invitation-url" href={url}>{url}</a>}
    {children && <div className="cc-reg-tools">{children}</div>}
    {notice && <small role="status">{notice}</small>}
  </>;
}

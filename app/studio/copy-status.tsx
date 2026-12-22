'use client';

import {useState} from 'react';
import type {StudioSummary} from '../../lib/server/studio-summary';
import styles from './studio.module.css';

export default function CopyStatus({checkedAt, summary}: {checkedAt: string; summary: StudioSummary}) {
 const [feedback, setFeedback] = useState('');

 async function copy() {
  setFeedback('');
  try {
   await navigator.clipboard.writeText(JSON.stringify({schema: 1, checkedAt, summary}));
   setFeedback('Status copied');
  } catch {
   setFeedback('Could not copy status');
  }
 }

 return <div className={styles.copy}>
  <button type="button" className="ui-button ui-button-secondary" onClick={copy}>Copy status</button>
  <span role="status">{feedback}</span>
 </div>;
}

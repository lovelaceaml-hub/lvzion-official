import type {ReactNode} from 'react';
import styles from './morning-prayer.module.css';

/** Compact disclosure row with an icon and optional note. */
export function CardSummary({icon,title,note}:{icon:ReactNode;title:string;note?:ReactNode}){
 return <summary><span className={styles.rowIcon} aria-hidden="true">{icon}</span><span className={styles.summaryTitle}>{title}</span>{note?<small>{note}</small>:null}</summary>;
}

/** Padlock for an action that is not open yet. */
export function Lock({size=20}:{size?:number}){
 return <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
  <rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>
 </svg>;
}

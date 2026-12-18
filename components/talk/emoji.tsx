'use client';
import {useEffect,useRef,useState} from 'react';
import {firstEmoji,isEmoji} from '../../lib/talk/contract';
import {X} from '../home-icons';

/** The five quick reactions shown first (Heart and Amen from the old board, then the plan's ideas). */
export const QUICK=['❤️','🙏','👍','😊','🎉'];
const SETS:[string,string[]][]=[
 ['Hearts and prayer',['❤️','🧡','💛','💚','💙','💜','🤍','💖','💕','🙏','🙌','👏','🤲','✝️','🕊️','✨','🌟','⭐']],
 ['Smiles',['😊','😀','😄','😁','😂','🥹','🥰','😍','😇','🤗','😌','😮','😢','😭','🥺','😅','🤔','😎']],
 ['Hands',['👍','👌','✌️','🤝','💪','👋','🫶','☝️','👆','🤞','✋','🙋']],
 ['Celebrate',['🎉','🎊','🥳','🎂','🎁','🎈','🏆','🥇','💯','🔥','📣','🎶','🎵','🎤','🎹','🎸']],
 ['Nature and food',['🌸','🌷','🌹','🌻','🌿','🍀','☀️','🌈','🌙','❄️','🍎','🍇','🍞','🍰','☕','🍵']],
 ['Things',['📖','📚','✏️','📝','📅','⏰','🏠','⛪','🚗','✈️','📷','💡','🎯','✅','❗','❓']],
];
const RECENT='lvz-talk-recent-emoji';
function recent():string[]{
 try{const v=JSON.parse(localStorage.getItem(RECENT)??'[]');return Array.isArray(v)?v.filter(isEmoji).slice(0,10):[];}catch{return [];}
}
export function remember(emoji:string){
 try{localStorage.setItem(RECENT,JSON.stringify([emoji,...recent().filter(e=>e!==emoji)].slice(0,10)));}catch{/* private browsing */}
}
/** A sheet to pick any emoji: recent ones, a set of common ones, or type any emoji from the keyboard. */
export function EmojiPicker({open,onPick,onClose}:{open:boolean;onPick:(emoji:string)=>void;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const [typed,setTyped]=useState(''),[mine,setMine]=useState<string[]>([]);
 useEffect(()=>{
  const d=ref.current;if(!d)return;
  if(open&&!d.open){setTyped('');setMine(recent());d.showModal();}
  if(!open&&d.open)d.close();
 },[open]);
 const pick=(emoji:string)=>{remember(emoji);onPick(emoji);};
 const fromKeyboard=firstEmoji(typed);
 const grid=(list:string[])=><div className="talk-emoji-grid">{list.map(e=><button key={e} type="button" aria-label={'React with '+e} onClick={()=>pick(e)}>{e}</button>)}</div>;
 return <dialog ref={ref} className="ui-sheet talk-emoji-sheet" aria-label="Choose an emoji" onClose={onClose} onClick={e=>{if(e.target===ref.current)onClose();}}>
  <div className="ui-sheet-body">
   <div className="talk-sheet-head"><h2>Choose an emoji</h2><button type="button" className="talk-round" aria-label="Close" onClick={onClose}><X size={20}/></button></div>
   <form className="talk-emoji-type" onSubmit={e=>{e.preventDefault();if(fromKeyboard)pick(fromKeyboard);}}>
    <label className="ui-field"><span>Any emoji</span>
     <input className="ui-input" value={typed} inputMode="text" autoComplete="off" placeholder="Type or paste any emoji" onChange={e=>setTyped(e.target.value)}/></label>
    <button type="submit" className="ui-button" disabled={!fromKeyboard}>{fromKeyboard?'Use '+fromKeyboard:'Use'}</button>
   </form>
   {mine.length>0&&<section><h3>Recent</h3>{grid(mine)}</section>}
   {SETS.map(([name,list])=><section key={name}><h3>{name}</h3>{grid(list)}</section>)}
  </div>
 </dialog>;
}

'use client';
/** Lets a leader pass on the First time here link through their own phone. The app sends nothing to anyone. */
import {useState} from 'react';
import {signInMessage} from '../lib/not-signed-in';

export default function ShareSignInLink({link}:{link:string}){
 const [notice,setNotice]=useState('');const [show,setShow]=useState(false);
 const text=signInMessage(link);
 async function share(){
  setNotice('');
  if(navigator.share){
   try{await navigator.share({text});return;}
   catch(error){if(error instanceof DOMException&&error.name==='AbortError')return;}
  }
  try{await navigator.clipboard.writeText(text);setShow(false);setNotice('Message copied. Paste it in a text or chat.');}
  catch{setShow(true);setNotice('Touch and hold the message to copy it.');}
 }
 return <div className="member-share-link">
  <button type="button" className="ui-button ui-button-block" onClick={()=>void share()}>Share sign-in link</button>
  {show&&<p className="member-share-text">{text}</p>}
  {notice&&<p role="status" className="member-quiet">{notice}</p>}
 </div>;
}

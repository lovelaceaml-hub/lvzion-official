'use client';
import {useEffect,useRef,useState} from 'react';
import {uuidPattern} from '../../lib/study-rooms/domain';
import type {OwnContact} from '../../lib/study-rooms/domain';
import {handOff} from '../../lib/contacts/hand-off';
import {RoomPicker} from './room-picker';

async function ownContacts():Promise<OwnContact[]>{
 const r=await fetch('/api/study-rooms/contacts',{cache:'no-store'});
 const list=r.ok?await r.json() as OwnContact[]:[];
 return Array.isArray(list)?list.filter(c=>typeof c?.name==='string'&&uuidPattern.test(c.id)):[];
}

/** Picks one of the member's own contacts for a Contact booking, or a typed name. Hidden when there is none to pick. */
export function ContactChoice({value,onChange,disabled}:{value:OwnContact|null;onChange:(contact:OwnContact|null)=>void;disabled?:boolean}){
 const [list,setList]=useState<OwnContact[]>([]);
 const live=useRef(true);
 useEffect(()=>{live.current=true;void ownContacts().then(l=>{if(live.current)setList(l);}).catch(()=>{/* A typed name still works. */});return()=>{live.current=false;};},[]);
 const options=value&&!list.some(c=>c.id===value.id)?[value,...list]:list;
 if(!options.length)return null;
 return <>
  <RoomPicker fieldLabel="Your contact (optional)" label="Your contact" value={value?.id??''} disabled={disabled} onChange={id=>onChange(options.find(c=>c.id===id)??null)}
   options={[{value:'',label:'Type a name instead'},...options.map(c=>({value:c.id,label:c.name}))]}/>
  {value&&<p className="ui-hint sr-field-note">Only you see who it is. Room managers see “Private contact”.</p>}
 </>;
}

/** The linked contact on your own booking. Opens it in Contacts without putting its id in the address. */
export function LinkedContact({contact}:{contact:OwnContact}){
 return <a className="ui-link" href="/modules/contacts" onClick={()=>handOff({id:contact.id})}>{contact.name}</a>;
}

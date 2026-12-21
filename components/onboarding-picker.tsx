'use client';

import {useRef,useState} from 'react';
import Picker,{type PickerOption} from './picker';
import {SearchField} from './ui-kit';
import './onboarding-picker.css';

type Props={
 label:string;
 options:PickerOption[];
 name?:string;
 value?:string;
 onChange?:(value:string)=>void;
 placeholder?:string;
 defaultFirst?:boolean;
 required?:boolean;
 disabled?:boolean;
};

/** Keep Picker's visible control and the surrounding form's validation and payload in sync. */
export default function OnboardingPicker({
 label,options,name,value,onChange,placeholder='Choose',defaultFirst=false,required=false,disabled=false,
}:Props){
 const [chosen,setChosen]=useState<string>();
 const [search,setSearch]=useState('');
 const [missing,setMissing]=useState(false);
 const root=useRef<HTMLDivElement>(null);
 const selected=value??chosen??(defaultFirst?options[0]?.value:'')??'';
 const current=options.find(option=>option.value===selected&&!option.disabled)?.value??'';
 const browse=options.length>20;
 const query=search.trim().toLocaleLowerCase();
 const visible=browse&&query?options.filter(option=>option.value===current||option.label.toLocaleLowerCase().includes(query)):options;
 const focusPicker=()=>root.current?.querySelector<HTMLButtonElement>('.ui-picker-button')?.focus();

 return <div ref={root} className="onboarding-picker">
  {browse&&!disabled&&<SearchField label={'Search '+label.toLowerCase()} value={search} onChange={e=>setSearch(e.target.value)}
    onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/>}
  <Picker label={label} options={visible} value={current} placeholder={placeholder} disabled={disabled}
   onChange={next=>{setChosen(next);onChange?.(next);setMissing(false);setSearch('');focusPicker();}}/>
  {required
   ?<input className="ui-visually-hidden onboarding-picker-value" autoComplete="off" tabIndex={-1} aria-hidden="true" name={name} value={current} disabled={disabled}
    required onChange={()=>{}} onInvalid={e=>{e.preventDefault();setMissing(true);focusPicker();}}/>
   :name&&(current||options.some(option=>option.value===''))&&<input type="hidden" name={name} value={current} disabled={disabled}/>}
  {missing&&!disabled&&!current&&<p className="fine-print" role="alert">Choose {label.toLowerCase()}.</p>}
 </div>;
}

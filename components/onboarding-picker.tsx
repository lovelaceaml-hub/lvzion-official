'use client';

import {useState} from 'react';
import type {PickerOption} from './picker';
import {MemberFormPicker} from './placement-picker';
import {SearchField} from './ui-kit';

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

/** Add search for long onboarding lists while preserving their form values. */
export default function OnboardingPicker({
 label,options,name,value,onChange,placeholder='Choose',defaultFirst=false,required=false,disabled=false,
}:Props){
 const [chosen,setChosen]=useState<string>();
 const [search,setSearch]=useState('');
 const selected=value??chosen??(defaultFirst?options[0]?.value:'')??'';
 const current=options.find(option=>option.value===selected&&!option.disabled)?.value??'';
 const browse=options.length>20;
 const query=search.trim().toLocaleLowerCase();
 const visible=browse&&query?options.filter(option=>option.value===current||option.label.toLocaleLowerCase().includes(query)):options;
 const fieldName=required||current||options.some(option=>option.value==='')?name:undefined;

 return <div>
  {browse&&!disabled&&<SearchField label={'Search '+label.toLowerCase()} value={search} onChange={e=>setSearch(e.target.value)}
    onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/>}
  <MemberFormPicker label={label} options={visible} value={current} placeholder={placeholder} disabled={disabled}
   name={fieldName} required={required} onChange={next=>{setChosen(next);onChange?.(next);setSearch('');}}/>
 </div>;
}

'use client';
import {useRef,useState} from 'react';
import type {Workspace} from '../lib/contracts';
import {groupPath,placementChoice,unitPath} from '../lib/organization';
import Picker,{type PickerOption} from './picker';

type FormPickerProps={
 label:string; name?:string; value?:string; options:PickerOption[];
 onChange?:(value:string)=>void; disabled?:boolean; required?:boolean; placeholder?:string;
};

/** Gives the shared Picker native form submission and required-field validation. */
export function MemberFormPicker({label,name,value,options,onChange,disabled,required,placeholder}:FormPickerProps){
 const [choice,setChoice]=useState<string>();
 const [invalid,setInvalid]=useState(false);
 const wrapper=useRef<HTMLDivElement>(null);
 const selected=value??(options.some(option=>option.value===choice)?choice:options[0]?.value)??'';
 const trigger=()=>wrapper.current?.querySelector<HTMLButtonElement>('.ui-picker-button');
 return <div className="member-form-picker" ref={wrapper}>
  <Picker label={label} value={selected} options={options} placeholder={placeholder} disabled={disabled||!options.length} onChange={next=>{
   setChoice(next);setInvalid(false);onChange?.(next);trigger()?.focus();
  }}/>
  <input className="ui-visually-hidden member-picker-value" name={name} value={selected} required={required} disabled={disabled}
   aria-hidden="true" tabIndex={-1} onChange={()=>{}} onInvalid={event=>{
    event.preventDefault();
    setInvalid(true);
    const firstInvalid=event.currentTarget.form?.querySelector('input:invalid,select:invalid,textarea:invalid');
    if(firstInvalid===event.currentTarget)trigger()?.focus();
   }}/>
  {invalid&&!selected&&!disabled&&<p role="alert" className="fine-print">Choose an option for {label.toLowerCase()}.</p>}
 </div>;
}

// Age category -> Group -> optional Unit. The form includes unitId only when a unit is chosen.
export default function PlacementPicker({data,manageableOnly=false,excludeUnitId,unitLabel='Unit'}:{data:Workspace;manageableOnly?:boolean;excludeUnitId?:string;unitLabel?:string}){
 const [choice,setChoice]=useState({categoryId:'',groupId:'',unitId:''});
 const {category,groups,group,units,unit,groupOnly}=placementChoice(data,choice,manageableOnly,excludeUnitId);
 return <fieldset className="placement-picker"><legend>Choose placement</legend>
 <MemberFormPicker label="Age category" required value={category?.id??''}
  options={[{value:'',label:'Choose age category'},...data.categories.map(c=>({value:c.id,label:c.name}))]}
  onChange={categoryId=>setChoice({categoryId,groupId:'',unitId:''})}/>
 <MemberFormPicker label="Group" name="groupId" required disabled={!category} value={group?.id??''}
  options={[{value:'',label:'Choose group'},...groups.map(g=>({value:g.id,label:g.name}))]}
  onChange={groupId=>setChoice({...choice,groupId,unitId:''})}/>
 {category&&!groups.length&&<p className="fine-print">This age category has no groups yet.</p>}
 <MemberFormPicker label={unitLabel+(groupOnly?' (optional)':'')} name={unit?'unitId':undefined} required={!!group&&!groupOnly}
  disabled={!group} value={unit?.id??''}
  options={[{value:'',label:groupOnly?'No unit (group only)':'Choose unit'},...units.map(u=>({value:u.id,label:u.name}))]}
  onChange={unitId=>setChoice({...choice,unitId})}/>
 {group&&!units.length&&!groupOnly&&<p className="fine-print">No available units. Choose another group or ask an administrator to add one.</p>}
 <div className="placement-summary" aria-live="polite">{unit?<p className="placement-path">{unitPath(data,unit.id)}</p>:group&&groupOnly?<p className="placement-path">{groupPath(data,group.id)} / No unit</p>:null}</div>
 </fieldset>;
}

'use client';
import {useRef,useState,type ComponentProps} from 'react';
import Picker from '../picker';
import {clock} from '../../lib/study-rooms/domain';

type Props=Omit<ComponentProps<typeof Picker>,'hideLabel'>&{fieldLabel?:string;name?:string};

export function RoomPicker({fieldLabel,name,onChange,...props}:Props){
 const root=useRef<HTMLDivElement>(null);
 return <div className={fieldLabel?'sr-picker ui-field':'sr-picker'} ref={root}>
  {fieldLabel&&<span>{fieldLabel}</span>}
  <Picker {...props} hideLabel={Boolean(fieldLabel)} onChange={value=>{
   onChange(value);
   root.current?.querySelector('button')?.focus();
  }}/>
  {name&&<input type="hidden" name={name} value={props.value}/>}
 </div>;
}

export function ClosurePicker({initial,...props}:Omit<Props,'value'|'onChange'>&{initial:string}){
 const [value,setValue]=useState(initial);
 return <RoomPicker {...props} value={value} onChange={setValue}/>;
}

export const timeChoices=(minutes:readonly number[])=>minutes.map(minute=>({value:String(minute),label:clock(minute)}));

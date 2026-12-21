'use client';
import {useState} from 'react';
import {ArrowRight} from '../home-icons';
import {EmptyState,IconBox,Segmented,Tag} from '../ui-kit';
import type {Kind} from '../../lib/study-rooms/domain';
import type {AdminData} from '../../lib/study-rooms/admin';
import {KindIcon} from './parts';

const kinds=[['room','Rooms'],['whiteboard','Whiteboards'],['tv','TVs']] as const;

export function ResourceInventory({resources,onView}:{resources:AdminData['resources'];onView:(kind:Kind)=>void}){
 const [kind,setKind]=useState<Kind>('room');
 const list=resources.filter(r=>r.kind===kind);
 const open=resources.filter(r=>r.active).length;
 return <section className="sr-section sr-inventory" aria-labelledby="sr-inventory-title">
  <header className="ui-heading sr-sub-heading"><h2 id="sr-inventory-title">Resource inventory</h2><p>{open} of {resources.length} {resources.length===1?'resource is':'resources are'} open for reservations.</p></header>
  <Segmented label="Inventory type" options={kinds} value={kind} onChange={setKind}/>
  {list.length?<ul className="sr-resource-grid">{list.map(r=><li key={r.id}><article className="ui-glass sr-resource-card">
   <div className="sr-resource-title"><IconBox><KindIcon kind={r.kind}/></IconBox><h3>{r.name}</h3><Tag tone={r.active?undefined:'warning'}>{r.active?'Open':'Closed'}</Tag></div>
   {r.active&&<button type="button" className="ui-button ui-button-secondary sr-view-button" aria-label={`View availability for ${r.name}`} onClick={()=>onView(r.kind)}>View availability<ArrowRight size={18}/></button>}
  </article></li>)}</ul>
  :<EmptyState icon={<KindIcon kind={kind} size={30}/>} title="Nothing of this kind yet">Add one under Inventory & service calendar.</EmptyState>}
 </section>;
}

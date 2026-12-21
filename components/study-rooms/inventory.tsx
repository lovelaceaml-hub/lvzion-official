'use client';
import {useState} from 'react';
import {ChevronRight} from '../home-icons';
import {EmptyState,Row,Segmented} from '../ui-kit';
import type {Kind} from '../../lib/study-rooms/domain';
import type {AdminData} from '../../lib/study-rooms/admin';
import {KindIcon} from './parts';

const kinds=[['room','Rooms'],['whiteboard','Whiteboards'],['tv','TVs']] as const;

export function ResourceInventory({resources,onView}:{resources:AdminData['resources'];onView:(kind:Kind)=>void}){
 const [kind,setKind]=useState<Kind>('room');
 const list=resources.filter(r=>r.kind===kind);
 return <section className="sr-section sr-inventory" aria-labelledby="sr-inventory-title">
  <header className="ui-heading sr-sub-heading"><h2 id="sr-inventory-title">Resource inventory</h2></header>
  <Segmented label="Inventory type" options={kinds} value={kind} onChange={setKind}/>
  {list.length?<ul className="ui-list sr-inventory-list">{list.map(r=><li key={r.id}>
   <Row lead={<KindIcon kind={r.kind} size={18}/>} title={r.name} detail={r.active?undefined:'Closed'}
    onClick={r.active?()=>onView(r.kind):undefined} chevron={false}
    end={r.active?<ChevronRight size={18} aria-hidden="true"/>:undefined}
    label={r.active?`View availability for ${r.name}`:undefined}/>
  </li>)}</ul>
  :<EmptyState icon={<KindIcon kind={kind} size={18}/>} title="No resources of this type."/>}
 </section>;
}

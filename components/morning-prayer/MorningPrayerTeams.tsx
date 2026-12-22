'use client';

import {useEffect,useState} from 'react';
import Picker from '../picker';
import MorningPrayerLive from './MorningPrayerLive';
import {parseWorkMissionTeam,type WorkMissionTeam} from './shared';
import styles from './morning-prayer.module.css';

const preference='lvz:work-mission-team';
const teams=[{value:'brothers',label:'Brothers'},{value:'sisters',label:'Sisters'}];

export default function MorningPrayerTeams({initialTeam=null}:{initialTeam?:WorkMissionTeam|null}){
 const [team,setTeam]=useState(initialTeam);
 useEffect(()=>{
  function readTeam(){
   const params=new URLSearchParams(window.location.search);
   if(params.has('team')){setTeam(parseWorkMissionTeam(params.get('team')));return;}
   try{setTeam(parseWorkMissionTeam(localStorage.getItem(preference)));}catch{setTeam(null);}
  }
  readTeam();
  window.addEventListener('popstate',readTeam);
  return()=>window.removeEventListener('popstate',readTeam);
 },[]);

 function select(value:string){
  const next=parseWorkMissionTeam(value);
  if(!next||next===team)return;
  const url=new URL(window.location.href);
  url.searchParams.set('team',next);
  window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
  try{localStorage.setItem(preference,next);}catch{/* The link still records the current choice. */}
  setTeam(next);
  window.scrollTo({top:0});
 }

 return <>
  <section className={'ui-main '+styles.teamControl} aria-label="Work Mission team">
   <Picker label="Team" value={team??''} placeholder="Choose a team" options={teams} onChange={select}/>
  </section>
  {team?<MorningPrayerLive key={team} team={team}/>:<main className={'ui-main '+styles.main}>
   <h1>Morning Prayer</h1>
   <p className={styles.quiet}>Choose Brothers or Sisters to see the schedule.</p>
  </main>}
 </>;
}

import {Clock3} from '../home-icons';
import './pending-match.css';

export function PendingMatch({mixed}:{mixed:boolean}){
 return <>
  {mixed&&<Clock3 size={14} className="wd-pending-match-icon" aria-hidden="true"/>}
  <span className="ui-visually-hidden">Match pending</span>
 </>;
}

export function PendingMatchNote({mixed}:{mixed:boolean}){
 return <p className="wd-pending-match-note">
  {mixed&&<Clock3 size={14} aria-hidden="true"/>}
  <span>{mixed?'Clock marks duties awaiting a member match.':'These duties are assigned and awaiting member matches.'}</span>
 </p>;
}

import {MessageCircle} from '../home-icons';
import {EmptyState} from '../ui-kit';

export default function TalkListStatus({label,error,signIn,retry}:{
 label:string;error:{status:number;text:string}|null;signIn:string;retry:()=>void;
}){
 if(!error)return <p className="talk-empty-box" role="status">Loading {label}…</p>;
 return <div className="ui-glass talk-empty">
  <EmptyState icon={<MessageCircle/>} title={error.status===401?'Sign in to open '+label:'Unable to open '+label} role="status"
   action={error.status===401?<a className="ui-button" href={signIn}>Sign in</a>:
    <button type="button" className="ui-button ui-button-secondary" onClick={retry}>Try again</button>}>
   {error.status!==401?error.text:null}
  </EmptyState>
 </div>;
}

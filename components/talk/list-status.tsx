import './lists.css';

export default function TalkListStatus({label,error,signIn,retry}:{
 label:string;error:{status:number;text:string}|null;signIn:string;retry:()=>void;
}){
 if(!error)return <p className="talk-list-state" role="status">Loading {label}…</p>;
 return <div className="talk-list-state" role="status">
  <p>{error.status===401?'Sign in to open '+label+'.':error.text}</p>
  {error.status===401?<a className="ui-text-action" href={signIn}>Sign in</a>:
   <button type="button" className="ui-text-action" onClick={retry}>Try again</button>}
 </div>;
}

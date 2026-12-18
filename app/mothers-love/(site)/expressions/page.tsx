import {EXPRESSIONS} from '../../../../lib/mothers-love/catalog';
export const metadata={title:'The nine expressions'};
export default function Page(){
 return <section aria-labelledby="ml-ex-title">
  <h2 id="ml-ex-title" className="ml-section">Words that make room for peace</h2>
  <ol className="ml-expressions">{EXPRESSIONS.map(e=><li key={e.id} style={{'--ml-tint':e.color} as React.CSSProperties}>
   <img src={`/mothers-love/icons/icon${e.id}.png`} alt="" width={36} height={36}/>
   <div><p className="ml-ex-name">{e.id}. {e.name}</p><h3>{e.phrase}</h3><p className="ml-ex-principle">{e.principle}</p><p>{e.example}</p></div>
  </li>)}</ol>
  <p><a className="ml-primary" href="/mothers-love/send">Send a recognition</a></p>
 </section>;
}

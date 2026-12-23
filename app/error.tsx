'use client';
// Shown inside the app frame when a page fails while it is drawn. The cause is in the server log (lib/failure-log.ts).
export default function PageError({retry,reset}:{error:unknown;retry?:()=>void;reset?:()=>void}){
 const again=()=>{const run=retry??reset;if(run)run();else window.location.reload();};
 return <div className="ui-page">
  <main className="ui-main ui-narrow">
   <h1 className="ui-title">Something went wrong</h1>
   <p className="ui-lede" role="alert">This page did not load. Nothing you entered elsewhere was changed.</p>
   <p style={{display:'flex',gap:12,flexWrap:'wrap'}}>
    <button type="button" className="ui-button" onClick={again}>Try again</button>
    <a className="ui-button ui-button-secondary" href="/members">Go to Home</a>
   </p>
  </main>
 </div>;
}

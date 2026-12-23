'use client';
// Replaces the whole document when the app frame itself fails, so it carries its own few styles and follows the phone's light or dark setting.
const css=`:root{color-scheme:light dark}body{margin:0;min-height:100dvh;display:grid;place-items:center;font:17px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f4f4f5;color:#1c1c1e}
main{max-width:28rem;padding:24px}h1{font-size:28px;margin:0 0 8px}p{margin:0 0 20px;color:#55555a}
button,a{display:inline-flex;align-items:center;min-height:48px;padding:0 24px;border-radius:999px;font:inherit;font-weight:700;text-decoration:none;border:1px solid transparent;cursor:pointer}
button{background:#1c1c1e;color:#fff;margin-right:12px}a{color:#1c1c1e;border-color:#c7c7cc}
@media (prefers-color-scheme:dark){body{background:#0e0e10;color:#f2f2f7}p{color:#aeaeb2}button{background:#f2f2f7;color:#0e0e10}a{color:#f2f2f7;border-color:#48484a}}`;
export default function GlobalError({retry,reset}:{error:unknown;retry?:()=>void;reset?:()=>void}){
 const again=()=>{const run=retry??reset;if(run)run();else window.location.reload();};
 return <html lang="en"><head><title>Something went wrong | LV Zion Official</title><style>{css}</style></head><body><main>
  <h1>Something went wrong</h1>
  <p role="alert">LV Zion did not load. Try again in a moment.</p>
  <button type="button" onClick={again}>Try again</button><a href="/members">Go to Home</a>
 </main></body></html>;
}

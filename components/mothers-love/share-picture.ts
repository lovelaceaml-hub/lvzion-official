'use client';
import {CAMPAIGN_TAGLINE,CAMPAIGN_TITLE,expressionById} from '../../lib/mothers-love/catalog';
import type {FeedItem} from '../../lib/mothers-love/contract';

/**
 * Share as a picture (plan suggestion s02): draws one published recognition in the warm campaign look on a
 * 1080 x 1350 canvas in the browser (nothing is uploaded), then opens the phone's share sheet, or saves the
 * picture where sharing files is not available. Only what the public page already shows: recipient, message,
 * expressions and the date; never who sent it.
 */
const W=1080,H=1350,PAD=96;
const graphemes=(t:string)=>typeof Intl!=='undefined'&&'Segmenter' in Intl?[...new Intl.Segmenter().segment(t)].map(x=>x.segment):[...t];
/** Wraps text to the width; a word wider than the line (or text without spaces) is split between characters. */
function lines(ctx:CanvasRenderingContext2D,text:string,width:number){
 const out:string[]=[];for(const para of text.split(/\n+/)){let line='';
  for(const word of para.split(/\s+/).filter(Boolean)){
   const next=line?line+' '+word:word;
   if(ctx.measureText(next).width<=width){line=next;continue;}
   if(line)out.push(line);line='';
   if(ctx.measureText(word).width<=width){line=word;continue;}
   for(const g of graphemes(word)){if(line&&ctx.measureText(line+g).width>width){out.push(line);line=g;}else line+=g;}
  }
  if(line)out.push(line);}
 return out;
}
async function icon(id:number){
 const img=new Image();img.src=`/mothers-love/icons/icon${id}.png`;
 try{await img.decode();return img;}catch{return null;}
}
export async function recognitionPicture(item:FeedItem):Promise<Blob>{
 const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Pictures are not available in this browser.');
 const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,'#ffe9e2');g.addColorStop(.45,'#fff6dc');g.addColorStop(1,'#f3e6f5');
 ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
 ctx.fillStyle='#fffdf6';ctx.beginPath();ctx.roundRect(56,56,W-112,H-112,48);ctx.fill();
 ctx.textAlign='center';ctx.fillStyle='#693b53';ctx.font='600 40px Georgia, serif';
 ctx.fillText(CAMPAIGN_TITLE,W/2,170);
 ctx.fillStyle='#626674';ctx.font='italic 30px Georgia, serif';ctx.fillText(CAMPAIGN_TAGLINE,W/2,222);
 ctx.textAlign='left';ctx.fillStyle='#626674';ctx.font='600 30px system-ui, sans-serif';ctx.fillText('THANK YOU,',PAD+24,340);
 // The whole recipient always shows: up to 3 lines at 60px, smaller when a longer list of names needs more.
 ctx.fillStyle='#303342';let rs=60,who:string[]=[];
 for(;rs>=28;rs-=4){ctx.font=`700 ${rs}px system-ui, sans-serif`;who=lines(ctx,item.recipient,W-2*PAD-48);if(who.length*rs*1.2<=216)break;}
 let y=350+rs;for(const l of who){ctx.fillText(l,PAD+24,y);y+=rs*1.2;}
 // Expression chips sit at the bottom, above the address; lay them out first so the message knows its room.
 ctx.font='600 28px system-ui, sans-serif';
 const chips:{id:number;name:string;color:string;w:number;row:number;x:number}[]=[];let cx=PAD+24,row=0;
 for(const id of item.expressionIds){const e=expressionById(id);if(!e)continue;const w=ctx.measureText(e.name).width+92;
  if(cx+w>W-PAD&&cx>PAD+24){cx=PAD+24;row++;}chips.push({id,name:e.name,color:e.color,w,row,x:cx});cx+=w+14;}
 const chipsTop=H-170-72*row-44;
 // The whole message always fits: shrink first, and if many line breaks still do not fit, run the lines together.
 const room=chipsTop-40-(y+30),width=W-2*PAD-48;let size=44,body:string[]=[];
 for(const text of [item.message,item.message.replace(/\s*\n+\s*/g,' ')]){
  for(size=44;size>=14;size-=2){ctx.font=`400 ${size}px Georgia, serif`;body=lines(ctx,text,width);if(body.length*size*1.4<=room)break;}
  if(body.length*size*1.4<=room)break;
 }
 y+=30+size;ctx.fillStyle='#303342';for(const l of body){ctx.fillText(l,PAD+24,y);y+=size*1.4;}
 ctx.font='600 28px system-ui, sans-serif';
 for(const c of chips){const cy=H-170-72*(row-c.row);
  ctx.fillStyle=c.color+'33';ctx.beginPath();ctx.roundRect(c.x,cy-44,c.w,60,30);ctx.fill();
  const img=await icon(c.id);if(img)ctx.drawImage(img,c.x+14,cy-36,44,44);
  ctx.fillStyle='#303342';ctx.fillText(c.name,c.x+68,cy-4);}
 ctx.fillStyle='#626674';ctx.font='400 28px system-ui, sans-serif';ctx.textAlign='center';
 ctx.fillText('lvz.app/mothers-love',W/2,H-110);
 return await new Promise<Blob>((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('The picture could not be made.')),'image/png'));
}
/** Opens the share sheet with the picture, or saves it. Returns what happened, for a short notice. */
export async function shareRecognition(file:File):Promise<'shared'|'saved'|'cancelled'|'ready'>{
 if(navigator.canShare?.({files:[file]})){
  // Rendering the image may outlast the browser's permission to open a share sheet.
  if(navigator.userActivation?.isActive===false)return 'ready';
  try{await navigator.share({files:[file],title:CAMPAIGN_TITLE});return 'shared';}
  catch(e){if(e instanceof DOMException&&e.name==='AbortError')return 'cancelled';}
 }
 const url=URL.createObjectURL(file);const a=document.createElement('a');a.href=url;a.download=file.name;a.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 return 'saved';
}

/** Counting what a person sees as one character (an emoji with skin tone is one). */
export function countGraphemes(value:string):number{
 const S=(Intl as unknown as {Segmenter?:new(l?:string,o?:{granularity:'grapheme'})=>{segment(v:string):Iterable<unknown>}}).Segmenter;
 return S?Array.from(new S(undefined,{granularity:'grapheme'}).segment(value)).length:Array.from(value).length;
}
const INVISIBLE=/[\s\p{Cc}\p{Default_Ignorable_Code_Point}]/gu;
export const hasVisibleText=(value:string)=>value.replace(INVISIBLE,'').length>0;

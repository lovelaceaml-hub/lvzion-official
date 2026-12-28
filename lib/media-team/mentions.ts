import type {AiModelHandle} from './model';

export type AiModelSpec={
 handle:AiModelHandle;
 label:string;
 role:string;
};

export const AI_MODELS:readonly AiModelSpec[]=[
 {handle:'claude',label:'@claude',role:'Scripts, story & creative direction'},
 {handle:'gemini',label:'@gemini',role:'Visual review, storyboard & multimodal'},
 {handle:'codex',label:'@codex',role:'App automation, graphics & code'},
 {handle:'gpt',label:'@gpt',role:'Planning, outlines & copywriting'},
 {handle:'resolve',label:'@resolve',role:'DaVinci Resolve edits & color'},
 {handle:'little',label:'@little',role:'LVZ assistant & task coordination'},
] as const;

const MENTION_RE=/(?:^|\s)@(claude|codex|gemini|gpt|little|resolve)\b/gi;

/** Extract the first valid @model mention from a project update or Slack message. */
export function extractAiMention(text:string):{handle:AiModelHandle;prompt:string}|null{
 const trimmed=text.trim();
 if(!trimmed)return null;
 MENTION_RE.lastIndex=0;
 const match=MENTION_RE.exec(trimmed);
 if(!match)return null;
 return {
  handle:match[1].toLowerCase() as AiModelHandle,
  prompt:trimmed,
 };
}

/** Extract all distinct @model handles referenced in a message. */
export function extractAllAiMentions(text:string):AiModelHandle[]{
 const found=new Set<AiModelHandle>();
 MENTION_RE.lastIndex=0;
 let match:RegExpExecArray|null;
 while((match=MENTION_RE.exec(text))!==null){
  found.add(match[1].toLowerCase() as AiModelHandle);
 }
 return [...found];
}

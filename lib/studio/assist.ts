import {LOOKS, PROPS, RANGES, readChange, type Change} from './changes.ts';

/** What the workbench tells the assistant: the part he chose and his own words. Never the words on the page. */
export type AssistInput = {note: string; page: string; size: string; look: string;
  selected: {selector: string; shared: string; what: string; styles: Record<string, string>; pages: number} | null;
  changes: Change[]; tokens: {name: string; value: string}[]};

export function assistPrompt() {
  return `You help the owner of lvz.app, a church app, design changes to it. He is not a programmer. You propose. You never change the app.
Answer with one JSON object and nothing else: {"say": string, "changes": [...]}.
"say": at most three short plain sentences: what you propose, what else it touches, and whether it needs code. Everything here needs code before members see it. No jargon, no long dashes.
"changes": 0 to 12 objects {"kind","scope","selector","what","prop","before","after","range","look"}.
kind is "style", "token", "hide" or "behaviour". For "style", prop is one of: ${Object.keys(PROPS).join(', ')}. For "token", prop is a --lvz- name from the list and selector is "".
scope is "one" or "shared". Use only the selector given as "selector" for one, or "shared" for every one like it. Never invent a selector.
"what" is copied from the selected part. "before" is the value now. "after" is a plain CSS value, or var(--lvz-...) from the list. No url().
range is one of ${Object.keys(RANGES).join(', ')}. look is one of ${Object.keys(LOOKS).join(', ')}.
Design rules: near colorless, color only for meaning, flat surfaces, text at least 13px and controls at least 44px high, readable contrast in light and dark, motion small. Prefer a shared value to a one-off.
For what a part does rather than how it looks, use kind "behaviour" with "after" describing it in plain words.
If nothing is selected and he asks about looks, use tokens, or ask him in "say" to point at the part.`;
}
export function readAssist(text: string, input: AssistInput): {say: string; changes: Change[]} | null {
  const raw = /\{[\s\S]*\}/.exec(text)?.[0];
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as {say?: unknown; changes?: unknown};
    const allowed = new Set([input.selected?.selector, input.selected?.shared].filter(Boolean)), tokens = new Map(input.tokens.map(t => [t.name, t.value]));
    const changes = (Array.isArray(v.changes) ? v.changes.slice(0, 12) : []).flatMap((c, i) => {
      const change = readChange({...c as object, id: 'a' + i, what: (c as {kind?: string})?.kind === 'token' ? String((c as {prop?: unknown}).prop) : input.selected?.what || 'This page'});
      if (!change || (change.kind === 'text') || (change.kind === 'token' && !tokens.has(change.prop))) return [];
      if (change.selector && !allowed.has(change.selector)) return [];
      if (change.kind === 'token') change.before = tokens.get(change.prop) || '';
      if (change.kind === 'style') change.before = input.selected?.styles[change.prop] || '';
      return [change];
    });
    return {say: typeof v.say === 'string' ? v.say.replace(/[\u2013\u2014]/g, ',').slice(0, 800) : '', changes};
  } catch { return null; }
}

import {assistantConfigured, openaiAi} from '../../../../lib/assistant/openai';
import {body, reply} from '../../../../lib/server/http';
import {studioOwner} from '../../../../lib/server/studio-workbench';
import {assistPrompt, readAssist, type AssistInput} from '../../../../lib/studio/assist';
import {readChange} from '../../../../lib/studio/changes';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const text = (v: unknown, max: number) => typeof v === 'string' ? v.slice(0, max) : '';

export async function POST(request: Request) {
  const status = await studioOwner();
  if (status !== 200) return reply({error: 'Owner only.'}, status);
  if (!assistantConfigured()) return reply({error: 'The assistant is not turned on.', code: 'disabled'}, 503);
  let input: AssistInput;
  try {
    const v = await body(request, 65_536), s = v.selected as Record<string, unknown> | null;
    input = {note: text(v.note, 2000), page: text(v.page, 120), size: text(v.size, 40), look: text(v.look, 20),
      selected: s && typeof s === 'object' ? {selector: text(s.selector, 600), shared: text(s.shared, 600), what: text(s.what, 160), pages: Number(s.pages) || 0,
        styles: Object.fromEntries(Object.entries(s.styles as object || {}).slice(0, 40).map(([k, x]) => [k.slice(0, 40), text(x, 160)]))} : null,
      changes: (Array.isArray(v.changes) ? v.changes : []).slice(0, 60).flatMap(c => readChange(c) ?? []),
      tokens: (Array.isArray(v.tokens) ? v.tokens : []).slice(0, 120).map(t => ({name: text(t?.name, 60), value: text(t?.value, 160)}))};
  } catch { return reply({error: 'Request rejected.'}, 400); }
  if (!input.note.trim()) return reply({error: 'Write what you want first.'}, 400);
  try {
    const answer = await openaiAi({system: assistPrompt(), messages: [{role: 'user', content: JSON.stringify(input)}], tools: []});
    const result = readAssist(answer.content.flatMap(b => b.type === 'text' ? [b.text] : []).join(''), input);
    return result ? reply(result) : reply({error: 'The answer could not be used. Try other words.'}, 502);
  } catch { return reply({error: 'The assistant did not answer. Try again.', code: 'studio_assist'}, 503); }
}

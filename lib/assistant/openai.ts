import 'server-only';
import OpenAI from 'openai';
import type {ChatCompletionMessageParam} from 'openai/resources/chat/completions';
import type {Ai, AiBlock} from './planner.ts';

export const assistantModel = (env: Record<string, string | undefined> = process.env) =>
  env.LVZ_ASSISTANT_MODEL?.trim() || 'gpt-6-luna';

export const assistantConfigured = (env: Record<string, string | undefined> = process.env) =>
  env.LVZ_ASSISTANT_ENABLED === 'true' && !!env.OPENAI_API_KEY?.trim();

function parseArguments(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    // The planner handles an invalid tool request without running it.
    return null;
  }
}

let client: OpenAI | undefined;

export const openaiAi: Ai = async ({system, messages, tools}) => {
  client ??= new OpenAI({apiKey: process.env.OPENAI_API_KEY?.trim(), timeout: 45_000, maxRetries: 1});
  const conversation: ChatCompletionMessageParam[] = [{role: 'developer', content: system}];
  for (const message of messages) {
    if (message.role === 'assistant') {
      const text = message.content.flatMap(block => block.type === 'text' ? [block.text] : []);
      const calls = message.content.flatMap(block => block.type === 'tool_use' ? [{
        type: 'function' as const,
        id: block.id,
        function: {name: block.name, arguments: JSON.stringify(block.input ?? {})},
      }] : []);
      conversation.push({role: 'assistant', content: text.join('') || null, tool_calls: calls.length ? calls : undefined});
    } else if (typeof message.content === 'string') {
      conversation.push({role: 'user', content: message.content});
    } else {
      for (const result of message.content) {
        conversation.push({role: 'tool', tool_call_id: result.tool_use_id, content: result.content});
      }
    }
  }

  const model = assistantModel();
  const luna = model === 'gpt-6-luna' || model.startsWith('gpt-6-luna-');
  const {choices} = await client.chat.completions.create({
    model,
    // Luna requires reasoning_effort: none for function calling in Chat Completions.
    ...(luna ? {reasoning_effort: 'none' as const} : {}),
    max_completion_tokens: 8192,
    messages: conversation,
    tools: tools.map(tool => ({
      type: 'function',
      function: {name: tool.name, description: tool.description, parameters: tool.input_schema, strict: false},
    })),
    store: false,
  });
  const choice = choices[0];
  if (!choice || !['stop', 'tool_calls'].includes(choice.finish_reason)) {
    throw new Error('Assistant response incomplete');
  }

  const content: AiBlock[] = [];
  if (choice.message.content) content.push({type: 'text', text: choice.message.content});
  if (choice.finish_reason === 'tool_calls') {
    const calls = choice.message.tool_calls;
    if (!calls?.length) throw new Error('Assistant tool response incomplete');
    for (const call of calls) {
      if (call.type !== 'function') throw new Error('Assistant tool response invalid');
      content.push({type: 'tool_use', id: call.id, name: call.function.name, input: parseArguments(call.function.arguments)});
    }
    return {content, stop_reason: 'tool_use'};
  }
  return {content, stop_reason: 'end_turn'};
};

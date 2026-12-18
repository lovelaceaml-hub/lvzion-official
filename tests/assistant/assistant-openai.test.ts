import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {test} from 'node:test';
import type {AiRequest} from '../../lib/assistant/planner.ts';

const hook = registerHooks({
  resolve(specifier, context, resolve) {
    return resolve(specifier, specifier === 'server-only'
      ? {...context, conditions: [...context.conditions, 'react-server']}
      : context);
  },
});
const {assistantConfigured, assistantModel, openaiAi} = await import('../../lib/assistant/openai.ts');
hook.deregister();

test('OpenAI tool calls and results round-trip without storing the completion', async t => {
  assert.equal(assistantConfigured({LVZ_ASSISTANT_ENABLED: 'true', ANTHROPIC_API_KEY: 'old'}), false);
  assert.equal(assistantConfigured({OPENAI_API_KEY: 'fictional'}), false);
  assert.equal(assistantConfigured({LVZ_ASSISTANT_ENABLED: 'true', OPENAI_API_KEY: 'fictional'}), true);
  assert.equal(assistantModel({LVZ_ASSISTANT_MODEL: '  '}), 'gpt-6-luna');
  assert.equal(assistantModel({LVZ_ASSISTANT_MODEL: ' gpt-5.4-mini '}), 'gpt-5.4-mini');
  const previousModel = process.env.LVZ_ASSISTANT_MODEL;
  delete process.env.LVZ_ASSISTANT_MODEL;
  const previousKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'fictional';
  t.after(() => {
    if (previousModel !== undefined) process.env.LVZ_ASSISTANT_MODEL = previousModel;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
  });

  const request: AiRequest = {
    system: 'Use fictional data.',
    messages: [{role: 'user', content: 'Check the fictional room schedule.'}],
    tools: [{name: 'read_area', description: 'Read the schedule.', input_schema: {type: 'object'}}],
  };
  const argumentsJson = '{"area":"study-rooms"}';
  const toolCall = {id: 'call_room', type: 'function', function: {name: 'read_area', arguments: argumentsJson}};
  let turn = 0;
  t.mock.method(globalThis, 'fetch', async (url: URL | string, options: RequestInit) => {
    assert.equal(String(url), 'https://api.openai.com/v1/chat/completions');
    assert.equal(new Headers(options.headers).get('authorization'), 'Bearer fictional');
    assert.equal(typeof options.body, 'string');
    const body = JSON.parse(options.body as string);
    assert.equal(body.model, 'gpt-6-luna');
    assert.equal(body.reasoning_effort, 'none');
    assert.equal(body.store, false);
    assert.equal(body.tools[0].function.strict, false);
    assert.equal(body.messages[0].role, 'developer');
    if (++turn === 1) {
      return Response.json({choices: [{finish_reason: 'tool_calls', message: {content: null, tool_calls: [toolCall]}}]});
    }
    assert.deepEqual(body.messages.slice(2), [
      {role: 'assistant', content: null, tool_calls: [toolCall]},
      {role: 'tool', tool_call_id: 'call_room', content: '{"free":true}'},
    ]);
    return Response.json({choices: [{
      finish_reason: turn === 2 ? 'stop' : 'length',
      message: {content: 'The fictional room is free.'},
    }]});
  });

  const first = await openaiAi(request);
  assert.deepEqual(first, {
    stop_reason: 'tool_use',
    content: [{type: 'tool_use', id: 'call_room', name: 'read_area', input: {area: 'study-rooms'}}],
  });
  request.messages.push(
    {role: 'assistant', content: first.content},
    {role: 'user', content: [{type: 'tool_result', tool_use_id: 'call_room', content: '{"free":true}'}]},
  );
  assert.deepEqual(await openaiAi(request), {
    stop_reason: 'end_turn',
    content: [{type: 'text', text: 'The fictional room is free.'}],
  });
  await assert.rejects(openaiAi(request), /Assistant response incomplete/);
});

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import {ATTACHMENT_MAX_BYTES,parseAttachment} from '../../lib/assistant/attachments.ts';
import {handleAssistantRequest,type AssistantDependencies} from '../../lib/assistant/handler.ts';

test('validates attachment type, bytes and size with a normalized filename', () => {
  const data = Buffer.from('fictional schedule').toString('base64');
  assert.deepEqual(parseAttachment({name:'Private name.TXT',data}), {filename:'attachment.txt',mime:'text/plain',data});
  for (const input of [
    {name:'schedule.svg',data},
    {name:'schedule.png',data},
    {name:'schedule.pdf',data:'!!!'},
    {name:'schedule.txt',data:Buffer.alloc(ATTACHMENT_MAX_BYTES + 1,65).toString('base64')},
  ]) assert.throws(()=>parseAttachment(input));
});

test('an attachment turn shares no module data and stores only its prompt and reply', async () => {
  const data = Buffer.from('fictional attachment contents').toString('base64');
  const chat = 'a0000000-0000-4000-8000-000000000001';
  const calls: Array<[string,Record<string,unknown> | undefined]> = [];
  const deps: AssistantDependencies = {
    authorize:async()=>({readOnlyPilot:true,rpc:async(name,args)=>{
      calls.push([name,args]);
      if(name==='assistant_begin_v2')return {data:{chatId:chat,questionId:'1',history:[{text:'not included'}]},error:null};
      return {data:{remaining:29},error:null};
    }}),
    readBody:r=>r.json(),
    ai:async()=>assert.fail('Attachment must not invoke the module assistant'),
    areas:()=>new Set(['worship-duty']),
    attachmentAi:async(message,attachment)=>{
      assert.equal(message,'Read this');
      assert.deepEqual(attachment,{filename:'attachment.txt',mime:'text/plain',data});
      return 'The fictional schedule is blank.';
    },
  };
  const send=(name:string)=>handleAssistantRequest(new Request('https://lvz.example/api/assistant/ask',{
    method:'POST',body:JSON.stringify({message:'Read this',page:'/modules/worship-duty',attachment:{name,data}}),
  }),'ask',deps);

  assert.equal((await send('invalid.png')).status,400);
  assert.deepEqual(calls,[]);
  const response=await send('fictional.txt');
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{chatId:chat,reply:'The fictional schedule is blank.',remaining:29});
  assert.deepEqual(calls,[
    ['assistant_begin_v2',{p_chat:null,p_message:'Read this'}],
    ['assistant_reply_v2',{p_chat:chat,p_question:'1',p_text:'The fictional schedule is blank.',p_proposal:null}],
  ]);
});

test('OpenAI attachment requests use Responses without saving files or passing app tools', async t => {
  const savedKey=process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY='fictional';
  t.after(()=>{if(savedKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=savedKey;});
  const hook=registerHooks({resolve(specifier,context,resolve){
    return resolve(specifier,specifier==='server-only'?{...context,conditions:[...context.conditions,'react-server']}:context);
  }});
  const {openaiAttachmentAi}=await import('../../lib/assistant/openai.ts').finally(()=>hook.deregister());
  const seen: unknown[][] = [];
  t.mock.method(globalThis, 'fetch', async (url: URL | string, options: RequestInit) => {
    assert.equal(String(url), 'https://api.openai.com/v1/responses');
    const body = JSON.parse(options.body as string);
    assert.equal(body.store, false);
    assert.equal(body.tools, undefined);
    assert.equal(body.previous_response_id, undefined);
    seen.push(body.input);
    return Response.json({object:'response',status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'Fictional answer'}]}]});
  });
  const data = 'dGVzdA==';
  assert.equal(await openaiAttachmentAi('Read this', {filename:'attachment.txt',mime:'text/plain',data}), 'Fictional answer');
  assert.equal(await openaiAttachmentAi('What is pictured?', {filename:'attachment.png',mime:'image/png',data}), 'Fictional answer');
  assert.deepEqual(seen, [
    [{role:'user',content:[{type:'input_text',text:'Read this'},{type:'input_file',filename:'attachment.txt',file_data:'data:text/plain;base64,'+data}]}],
    [{role:'user',content:[{type:'input_text',text:'What is pictured?'},{type:'input_image',image_url:'data:image/png;base64,'+data,detail:'high'}]}],
  ]);
});

test('phone photo and document limits keep the encoded request under Vercel capacity', async()=>{
 const {ATTACHMENT_BODY_LIMIT}=await import('../../lib/assistant/attachments.ts');
 const {attachmentIssue,photoExtension}=await import('../../lib/assistant/photo.ts');
 assert.equal(photoExtension({name:'moving-image',type:'image/heic'}),'heic');
 assert.equal(attachmentIssue({name:'IMG_1000.HEIC',type:'',size:7*1024*1024}),undefined);
 assert.match(attachmentIssue({name:'report.pdf',type:'application/pdf',size:4*1024*1024})??'',/3 MB/);
 assert.match(attachmentIssue({name:'image.jpg',type:'image/jpeg',size:31*1024*1024})??'',/30 MB/);
 assert.ok(ATTACHMENT_BODY_LIMIT < 4_500_000);
 const data=Buffer.alloc(ATTACHMENT_MAX_BYTES,65).toString('base64');
 assert.equal(parseAttachment({name:'large.txt',data})?.data.length,data.length);
});

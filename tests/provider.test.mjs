import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server/app.mjs';
import { generate } from '../server/providers.mjs';

const sample = {
  provider: 'openai', apiKey: 'fake-credential', model: 'fictional-model',
  prompt: 'Describe an invented planet.', format: 'Custom', words: 100,
  skills: [{name:'Style', instructions:'Use short words.'}]
};
const output = {status:'completed', output:[{content:[{type:'output_text',text:'A small blue world.'}]}]};

test('only the selected endpoint receives the credential, outside the writing brief', async () => {
  for (const [provider, domain, data] of [
    ['openai', 'api.openai.com', output],
    ['openrouter', 'openrouter.ai', {choices:[{message:{content:'Text'},finish_reason:'stop'}]}],
    ['anthropic', 'api.anthropic.com', {content:[{type:'text',text:'Text'}],stop_reason:'end_turn'}],
    ['google', 'generativelanguage.googleapis.com', {candidates:[{content:{parts:[{text:'Text'}]},finishReason:'STOP'}]}],
  ]) {
    const result = await generate({...sample,provider}, {fetcher:async(url, opts)=>{
      assert.equal(new URL(url).hostname,domain);
      assert.ok(Object.values(opts.headers).some(v=>v.includes(sample.apiKey)));
      assert.equal(opts.body.includes(sample.apiKey),false);
      assert.ok(opts.body.includes(sample.prompt));
      assert.ok(opts.body.includes(sample.skills[0].instructions));
      return Response.json(data);
    }});
    assert.equal(result.incomplete,false);
    assert.deepEqual(Object.keys(result).sort(),['incomplete','text']);
  }
});

test('reject unknown providers and missing keys before a network request', async () => {
  const fetcher = async()=>assert.fail('unexpected network call');
  await assert.rejects(generate({...sample,provider:'unknown'}, {fetcher}),/provider/);
  await assert.rejects(generate({...sample,apiKey:''}, {fetcher}),/key/);
});

test('local API rejects foreign origins and withholds raw provider errors', async t => {
  let calls=0;
  const app=createApp({fetcher:async()=>{
    calls++;
    return new Response(sample.apiKey,{status:401});
  }});
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const local='http://127.0.0.1:'+server.address().port;
  const submit=origin=>fetch(local+'/api/generate',{
    method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(sample)
  });
  assert.equal((await submit('https://example.invalid')).status,403);
  assert.equal(calls,0);
  const res=await submit(local);
  assert.equal(res.status,502);
  assert.equal(calls,1);
  assert.equal(res.headers.get('cache-control'),'no-store');
  assert.equal((await res.text()).includes(sample.apiKey),false);
});

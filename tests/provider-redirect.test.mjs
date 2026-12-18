import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from '../server/providers.mjs';

test('provider requests use edge-compatible manual redirects and reject a redirect without forwarding credentials', async () => {
 let calls=0;
 const fetcher=async (url,options)=>{
  calls++;
  assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(options.redirect,'manual');
  return new Response(null,{status:302,headers:{Location:'https://other.invalid/collect'}});
 };
 await assert.rejects(request('https://openrouter.ai/api/v1/chat/completions',{headers:{Authorization:'Bearer test-only'}},fetcher),/HTTP 302/);
 assert.equal(calls,1);
});

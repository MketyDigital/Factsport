import test from 'node:test';
import assert from 'node:assert/strict';
import {createProviderReader} from '../workers/factsport-competition-sync.mjs';
const endpoint='https://api.football-data.org/v4/competitions/PL/standings';
test('provider fetch uses compatible manual mode, rejects redirect without following or exposing key',async()=>{
 let calls=0;
 const read=createProviderReader({spacingMs:0,fetchImpl:async(url,options)=>{
  calls++;assert.equal(url,endpoint);assert.equal(options.redirect,'manual');assert.equal(options.headers['X-Auth-Token'],'test-token');
  return new Response(null,{status:302,headers:{Location:'https://example.invalid/'}});
 }});
 assert.deepEqual(await read(endpoint,'test-token'),{ok:false,status:302,reason:'redirect_rejected'});
 assert.equal(calls,1);
});
test('provider receipt distinguishes valid JSON, HTTP, runtime and parsing errors',async()=>{
 for(const [fetchImpl,expected] of [
  [async()=>Response.json({standings:[]}),{ok:true,payload:{standings:[]}}],
  [async()=>new Response('denied',{status:429}),{ok:false,status:429,reason:'upstream_http'}],
  [async()=>{throw new TypeError('private message');},{ok:false,status:502,reason:'fetch_type_error'}],
  [async()=>new Response('not json'),{ok:false,status:502,reason:'invalid_json'}],
  [async()=>new Response('[]'),{ok:false,status:502,reason:'invalid_json_shape'}],
  [async()=>{throw new DOMException('private timeout','TimeoutError');},{ok:false,status:504,reason:'timeout'}],
 ])assert.deepEqual(await createProviderReader({spacingMs:0,fetchImpl})(endpoint),expected);
});

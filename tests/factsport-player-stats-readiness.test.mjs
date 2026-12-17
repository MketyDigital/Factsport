import test from 'node:test';
import assert from 'node:assert/strict';
import {openVerifiedWriter} from '../workers/factsport-player-stats-sync.mjs';

test('transient read-only connection failures close the connection and retry before any transaction',async()=>{
 let calls=0,closed=0,probes=0;
 const pauses=[];
 const result=await openVerifiedWriter({},{
  connect(){const attempt=++calls;const sql=async()=>{if(attempt<3)throw Object.assign(Error('socket closed'),{code:'CONNECTION_CLOSED'});return [{ready:1}];};sql.end=async()=>{closed++};return sql;},
  probe:async()=>{probes++;return true;},
  pause:async ms=>{pauses.push(ms);},
 });
 assert.equal(result.ok,true);assert.equal(result.attempts,3);
 assert.equal(closed,2);assert.equal(probes,1);assert.deepEqual(pauses,[1500,3000]);
 await result.sql.end();
});
test('wrong writer identity fails closed without retries',async()=>{
 let calls=0,closed=0;
 const result=await openVerifiedWriter({},{
  connect(){calls++;const sql=async()=>[{ready:1}];sql.end=async()=>{closed++};return sql;},
  probe:async()=>false,pause:async()=>{throw Error('unexpected retry');},
 });
 assert.deepEqual(result,{ok:false,error:'writer_identity',phase:'role_identity',attempts:1});
 assert.equal(calls,1);assert.equal(closed,1);
});
test('exhausted readiness reports only sanitized phase and transport details',async()=>{
 const result=await openVerifiedWriter({},{
  connect(){throw Error('connection timeout private details');},pause:async()=>{},attempts:2,
 });
 assert.equal(result.ok,false);assert.equal(result.transport,'timeout');assert.equal(result.attempts,2);
 assert.equal(JSON.stringify(result).includes('private details'),false);
});

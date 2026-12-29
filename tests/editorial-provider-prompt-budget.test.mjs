import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

// Exercise the real adapters without network, credits, or credentials.
async function loadAdapter(path, name, config) {
  const source=readFileSync(path,'utf8');
  const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
  const module=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
  return new module[name](config);
}
const definitions=[
  ['lib/adapters/mkety-assist-ai.ts','MketyAssistRawModelAdapter',{baseUrl:'https://example.invalid',apiKey:'test-only',modelAlias:'test-model'}],
  ['lib/adapters/mkety-ai.ts','MketyAiAdapter',{baseUrl:'https://example.invalid',apiKey:'test-only',model:'test-model'}],
];
const request=promptVersion=>({task:'editorial-preview',promptVersion,sourceIds:['fixture'],input:{jobRunKey:'test-editorial-budget',outputContract:'Return JSON only'}});
test('both adapters preserve the current v8 newsroom output budget and older contracts',async t=>{
  const route=readFileSync('app/api/internal/editorial-ai/generate/route.ts','utf8');
  assert.match(route,/promptVersion:\s*'factsport-media-newsroom-v8'/);
  for(const [path,name,config] of definitions){
    const adapter=await loadAdapter(path,name,config);
    let calls=[];
    const mock=t.mock.method(globalThis,'fetch',async(_url,options)=>{
      calls.push({body:JSON.parse(options.body),headers:options.headers});
      return new Response(JSON.stringify({choices:[{message:{content:'{}'}}]}),{status:200});
    });
    try{
      for(const [version,maxTokens] of [['factsport-media-newsroom-v8',4096],['factsport-media-newsroom-v7',4096],['factsport-media-verified-draft-v6',2048]]){
        calls=[];
        await adapter.generateDraft(request(version));
        assert.equal(calls.length,1);
        assert.equal(calls[0].body.max_tokens,maxTokens,version+' '+name);
        assert.equal(calls[0].body.stream,false);
        assert.equal(calls[0].headers['Idempotency-Key'],'test-editorial-budget');
        if(name==='MketyAssistRawModelAdapter')assert.equal(calls[0].body.temperature,maxTokens===4096?0.3:0.2);
      }
      calls=[];
      await adapter.generateDraft(request('other-contract'));
      assert.equal(calls[0].body.max_tokens,undefined);
    }finally{mock.mock.restore();}
  }
});
test('a provider 503 is not replayed automatically',async t=>{
  for(const [path,name,config] of definitions){
    const adapter=await loadAdapter(path,name,config);
    let count=0;
    const mock=t.mock.method(globalThis,'fetch',async()=>{count++;return new Response('',{status:503});});
    try{
      await assert.rejects(()=>adapter.generateDraft(request('factsport-media-newsroom-v8')),/http_503_review_before_retry/);
      assert.equal(count,1);
    }finally{mock.mock.restore();}
  }
});

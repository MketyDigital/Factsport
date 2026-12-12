// Exact deployment check: never request provider generation.
const origin=process.env.FACTSPORT_STAGING_BASE;
const token=process.env.AI_AUTOMATION_TOKEN;
if(origin!=='https://factsport-v2-staging.dry-glitter-7e16.workers.dev'||!token||token.length<32)throw Error('Unexpected staging origin or missing credential');
const modes=[{task:'editorial-preview',digest:true},{task:'editorial-preview',digest:false},{task:'match-analysis',digest:false},{task:'results-roundup',digest:true}];
let failures=0;
for(const mode of modes){
  try{
    const res=await fetch(origin+'/api/internal/editorial-ai/generate',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({...mode,dryRun:true}),signal:AbortSignal.timeout(45000)});
    const data=await res.json();
    const code=typeof data.error==='string'&&/^[A-Za-z0-9_.-]{1,100}$/.test(data.error)?data.error:undefined;
    const state=typeof data.sqlState==='string'&&/^[A-Z0-9]{5}$/.test(data.sqlState)?data.sqlState:undefined;
    const phase=['request','candidate_selection','evidence_catalog','coverage_render','generation_preflight'].includes(data.phase)?data.phase:undefined;
    const counts=Object.fromEntries(['lineups','referees','recentResults','standings','progression'].map(k=>[k,Number.isInteger(data.contextCoverage?.[k])?data.contextCoverage[k]:null]));
    const empty=data.status==='no_candidate';
    const valid=res.ok&&data.ok===true&&data.dryRun===true&&(empty||(data.task===mode.task&&data.contextVersion===10&&Number.isInteger(data.sourceCount)&&data.sourceCount>0&&data.sourceCount<=12&&Number.isInteger(data.coverageCount)&&data.coverageCount>=data.sourceCount&&data.coverageCount<=300));
    console.log(JSON.stringify({...mode,httpStatus:res.status,valid,status:empty?'no_candidate':valid?'candidate_available':'error',contextVersion:Number.isInteger(data.contextVersion)?data.contextVersion:undefined,sourceCount:Number.isInteger(data.sourceCount)?data.sourceCount:undefined,coverageCount:Number.isInteger(data.coverageCount)?data.coverageCount:undefined,counts,errorCode:code,sqlState:state,phase}));
    if(!valid)failures++;
  }catch{
    failures++;
    console.log(JSON.stringify({...mode,valid:false,errorCode:'transport_or_non_json'}));
  }
}
if(failures)throw Error('Read-only candidate checks failed for '+failures+' editorial modes');

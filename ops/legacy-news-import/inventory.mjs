import fs from 'node:fs/promises';
import {uuid,columns,digest,selectAuditedCandidates,archiveCounts} from './cohort.mjs';
async function readLegacy(env){
 const u=new URL(env.NEXT_PUBLIC_SUPABASE_URL||'');
 if(u.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/')throw Error('Unexpected legacy origin');
 const key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(!key||/[\r\n]/.test(key))throw Error('Legacy credential missing');
 const rows=[];
 for(let offset=0;offset<20000;offset+=100){
  const url=new URL('/rest/v1/news',u);
  url.searchParams.set('select',columns);url.searchParams.set('order','id.asc');
  url.searchParams.set('limit','100');url.searchParams.set('offset',String(offset));
  const res=await fetch(url,{headers:{apikey:key,Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
  if(!res.ok)throw Error('Legacy read refused');
  const batch=await res.json();if(!Array.isArray(batch)||batch.length>100)throw Error('Unexpected legacy page');
  rows.push(...batch);
  if(batch.length<100){if(new Set(rows.map(r=>r.id)).size!==rows.length||rows.some(r=>!uuid.test(r.id)))throw Error('Unexpected source identity');return rows;}
 }
 throw Error('Inventory limit exceeded');
}

try{
 const first=selectAuditedCandidates(await readLegacy(process.env)),second=selectAuditedCandidates(await readLegacy(process.env));
 const hashes=first.map(digest);
 if(JSON.stringify(hashes)!==JSON.stringify(second.map(digest)))throw Error('source_changed');
 const payload=JSON.stringify({rows:first,hashes});
 if(Buffer.byteLength(payload)>8000000)throw Error('payload_bound');
 await fs.writeFile(process.argv[2],payload,{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({auditedCandidates:42,sourceStable:true,provenance:'unverified',sourceWrites:0,...archiveCounts(first)}));
}catch(e){console.error('STOP: '+(['audit_cohort_mismatch','candidate_validation','archive_slug_conflict','source_changed','payload_bound'].includes(e?.message)?e.message:'private_inventory_failed'));process.exitCode=1;}

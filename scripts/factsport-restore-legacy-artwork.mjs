import fs from 'node:fs';
import crypto from 'node:crypto';
import {legacyArtworkUrl} from '../lib/media/legacy-artwork-recovery.mjs';
const [base,out]=process.argv.slice(2),token=process.env.ARTWORK_TOKEN;
if(!token||!/^https:\/\/factsport-artwork-[0-9]+-[0-9]+\.dry-glitter-7e16\.workers\.dev$/.test(base))throw Error('invalid temporary target');
const auth={Authorization:'Bearer '+token};
const inv=await fetch(base+'/inventory',{method:'POST',headers:auth,signal:AbortSignal.timeout(45000)});
const list=await inv.json();
if(!inv.ok||!list.ok||!Array.isArray(list.entries)||list.entries.length>300)throw Error('inventory failed');
const report={articles:list.articles,eligible:list.entries.length,unsupported:list.unsupported,items:[]};
const limit=8*1024*1024;
for(const row of list.entries){
 const result={id:row.id,slot:row.slot,host:new URL(row.source).hostname};
 try{
  if(legacyArtworkUrl(row.source,row.slot)!==row.source)throw Error('unapproved_url');
  const r=await fetch(row.source,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Accept:'image/jpeg,image/png,image/webp'}});
  const type=(r.headers.get('content-type')||'').split(';')[0];
  if(!r.ok||!['image/jpeg','image/png','image/webp'].includes(type)||Number(r.headers.get('content-length')||0)>limit||!r.body){await r.body?.cancel();throw Error('source_HTTP_'+r.status+'_or_invalid_type');}
  const chunks=[];let total=0;
  const reader=r.body.getReader();
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit)throw Error('image_too_large');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const body=Buffer.concat(chunks);
  if(!body.length)throw Error('empty_image');
  const sourceHash=crypto.createHash('sha256').update(row.source).digest('hex');
  const q=new URLSearchParams({apply:'1',id:row.id,slot:row.slot});
  const u=await fetch(base+'/restore?'+q,{method:'POST',headers:{...auth,'content-type':type,'content-length':String(body.length),'x-source-sha256':sourceHash},body,signal:AbortSignal.timeout(45000)});
  const data=await u.json();
  if(!u.ok||!data.ok){result.error=data.error||'upload_failed';result.sqlState=data.sqlState||null;}else Object.assign(result,{restored:true,existing:data.existing,attached:data.attached});
 }catch(e){result.error=/^(source_HTTP_\d+_or_invalid_type|unapproved_url|image_too_large|empty_image)$/.test(e.message)?e.message:'transport_failed';}
 report.items.push(result);fs.writeFileSync(out,JSON.stringify(report,null,2));
 await new Promise(r=>setTimeout(r,250));
}
report.summary={restored:report.items.filter(x=>x.restored&&!x.existing).length,existing:report.items.filter(x=>x.existing).length,attached:report.items.filter(x=>x.attached).length,failed:report.items.filter(x=>x.error).length,unsupported:report.unsupported};
fs.writeFileSync(out,JSON.stringify(report,null,2));console.log(JSON.stringify(report.summary));
if(report.summary.failed||report.unsupported)process.exitCode=1;

// One synthetic PNG upload, no post creation, no real match content.
import fs from 'node:fs';
import {BUFFER_ENDPOINT,BUFFER_UPLOAD_ENDPOINT,bufferUploadMetadata,bufferUploadedImage,bufferAssetStatusRequest,bufferAssetStatus} from './lib/media/direct-social-provider-policy.mjs';
const key=process.env.BUFFER_KEY||'',org=process.env.BUFFER_ORG||'';
const result={postsCreated:0,syntheticUploadAttempts:0,credentialConfigured:key.length>=32,organizationConfigured:!!bufferUploadMetadata(org),organizationConfirmed:false,upload:null,assetRead:null};
const request=async(url,options)=>{
 const r=await fetch(url,{...options,headers:{Authorization:'Bearer '+key,...options.headers},redirect:'error',signal:AbortSignal.timeout(30000)});
 const raw=await r.text();let data=null;try{if(raw.length<=131072)data=JSON.parse(raw);}catch{}
 const reason=/scope|permission|not authorized|forbidden|insufficient access/i.test(raw)?'permission_or_scope':/invalid.*(token|key)|unauthenticated/i.test(raw)?'credential':/rate.limit|too many requests/i.test(raw)?'rate_limit':/invalid.*(file|image|format)|unsupported.*(file|image|format)/i.test(raw)?'file_format':'unspecified';
 return {status:r.status,data,reason};
};
const graph=body=>request(BUFFER_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
try{
 if(result.credentialConfigured&&result.organizationConfigured){
  const account=await graph({query:'query FactsportAssetProbeOrganization { account { organizations { id } } }'});
  result.organizationHttp=account.status;
  result.organizationConfirmed=account.status===200&&!account.data?.errors?.length&&Array.isArray(account.data?.data?.account?.organizations)&&account.data.data.account.organizations.filter(o=>o.id===org).length===1;
  if(result.organizationConfirmed){
   const bytes=fs.readFileSync(process.argv[2]);
   if(bytes.length<64||bytes.length>10000||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('fixture_invalid');
   result.syntheticUploadAttempts=1;
   const upload=await request(BUFFER_UPLOAD_ENDPOINT,{method:'POST',headers:{'Tus-Resumable':'1.0.0','Content-Type':'application/offset+octet-stream','Upload-Length':String(bytes.length),'Upload-Metadata':bufferUploadMetadata(org)},body:bytes});
   const id=bufferUploadedImage(upload.status,upload.data);
   result.upload={http:upload.status,ready:!!id,reason:id?null:upload.reason};
   if(id){
    const read=await graph(bufferAssetStatusRequest(org,id));
    result.assetRead={http:read.status,ready:bufferAssetStatus(read.data,id)==='ready',reason:read.reason};
   }
  }
 }
}catch{result.transportOrFixtureFailure=true;}
console.log(JSON.stringify(result));
fs.writeFileSync(process.argv[3],JSON.stringify(result,null,2));

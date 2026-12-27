'use client';
import {useState,useTransition} from 'react';
import {verifyRestoredPublicProviderIdentities} from './provider-identity-actions';
import {previewLegacyDestinationRestore,applyLegacyDestinationRestore} from './legacy-destination-actions';
type Review={reviewKey:string;changes:{key:string;provider:string;daily:string[]}[]};
export default function LegacyDestinationRestore(){
 const [pending,start]=useTransition(),[review,setReview]=useState<Review|null>(null),[confirmed,setConfirmed]=useState(false),[message,setMessage]=useState('');
 const [identity,setIdentity]=useState<Extract<Awaited<ReturnType<typeof verifyRestoredPublicProviderIdentities>>,{success:true}>['report']|null>(null);
 return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
  <h2 className="text-xl font-black">Recover reviewed legacy public destinations</h2>
  <p className="text-sm text-slate-600">Restore the verified Buffer, Facebook and two independent Telegram account mappings from the staged private handoff. Existing settings are never replaced. All automation and channels must remain disabled.</p>
  <button className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50" disabled={pending} onClick={()=>start(async()=>{setConfirmed(false);setReview(null);const r=await previewLegacyDestinationRestore();if(r.success&&r.reviewKey&&r.changes){setReview({reviewKey:r.reviewKey,changes:r.changes});setMessage(r.changes.length?'Review the mappings below.':'All six mappings already match.');}else setMessage(r.error||'Preview unavailable.');})}>Review staged mappings</button>
  {review&&review.changes.length>0&&<>
   <div className="divide-y divide-slate-100">{review.changes.map(c=><div className="py-2 text-sm" key={c.key}><strong>{c.key}</strong> · {c.provider} · account mapping{c.daily.length?' · '+c.daily.join(', '):''}</div>)}</div>
   <label className="block text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I reviewed these destination mappings; keep publishing disabled.</label>
   <button disabled={pending||!confirmed} className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50" onClick={()=>start(async()=>{const r=await applyLegacyDestinationRestore(review.reviewKey);setReview(null);setConfirmed(false);setMessage(r.success?'Restored '+r.changed+' destination mappings. Publishing remains disabled. Reload to see saved settings.':r.error||'Restore refused.');})}>Save reviewed mappings</button>
  </>}
  <div className="space-y-2 border-t pt-3">
   <h3 className="font-bold">Read-only provider identity verification</h3>
   <p className="text-sm text-slate-600">After saving the mappings, check authentication, connected accounts and Telegram posting permissions. This sends no social posts and does not change readiness.</p>
   <button disabled={pending} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50" onClick={()=>start(async()=>{setIdentity(null);const r=await verifyRestoredPublicProviderIdentities();if(r.success){setIdentity(r.report);setMessage('Read-only identity check finished; review each result.');}else setMessage(r.error);})}>Verify provider identities</button>
   {identity&&<div className="space-y-1 text-sm" role="status">
    <p>Buffer authentication: {identity.buffer.authenticationConfirmed?'Confirmed':'Not confirmed'}</p>
    {identity.buffer.channels.map((c:any)=><p key={c.key}>{c.key}: {c.identityConfirmed?'Identity matched':'Identity unconfirmed'} · {c.connected?'Connected':'Connection unconfirmed'} · {c.queueUnpaused?'Queue unpaused':'Queue state unconfirmed or paused'}</p>)}
    <p>Buffer organization: {identity.buffer.organizationResolved?'Resolved':'Not resolved'} · upload organization binding: {identity.buffer.organizationMatchesConfigured?'Matches':'Not confirmed'}</p>
    <p>Buffer Facebook and direct Facebook: {identity.buffer.sameFacebookDestination===null?'Overlap unconfirmed':identity.buffer.sameFacebookDestination?'Same page — avoid duplicate routes':'Distinct page identifiers'}</p>
    <p>Direct Facebook: {identity.facebook.identityConfirmed?'Page matched':'Identity unconfirmed'}</p>
    <p>Telegram bot: {identity.telegram.botAuthenticated?'Authenticated':'Not confirmed'}</p>
    {identity.telegram.channels.map((c:any)=><p key={c.key}>{c.key}: {c.identityConfirmed?'Identity matched':'Identity unconfirmed'} · {c.postingPermissionConfirmed?'Admin posting permission confirmed':'Posting permission unconfirmed'}</p>)}
    <p>Provider messages sent: {identity.providerMessagesSent}</p>
   </div>}
  </div>
  {message&&<p role="status" className="text-sm text-slate-700">{message}</p>}
 </section>;
}

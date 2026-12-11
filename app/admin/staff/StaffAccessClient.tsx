'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { inspectStaffRequest, grantStaffAccess, revokeStaffAccess, createStaffInvitation } from './actions';

type Staff = { user_id: string; email_hint: string | null; email_verified: boolean; role_key: string; granted_at: string };
type Preview = { email: string | null; emailVerified: boolean; reference: string; role: string };
const roles = [
  ['writer','Writer — drafts'], ['editor','Editor — review and media'], ['publisher','Publisher — publishing'],
  ['social_manager','Social manager — distribution'], ['media_admin','Media administrator — full Media access'],
];

export default function StaffAccessClient({ currentUserId, roster }: { currentUserId: string; roster: Staff[] }) {
  const router = useRouter();
  const [code,setCode] = useState('');
  const [role,setRole] = useState('media_admin');
  const [inviteEmail,setInviteEmail] = useState('');
  const [inviteCode,setInviteCode] = useState('');
  const [preview,setPreview] = useState<Preview | null>(null);
  const [verifiedCode,setVerifiedCode] = useState('');
  const [notice,setNotice] = useState('');
  const [pending,startTransition] = useTransition();
  const [revoking,setRevoking] = useState<Staff | null>(null);
  const [reason,setReason] = useState('');
  return <section className="mx-auto max-w-4xl space-y-6">
    <header><p className="text-xs font-bold uppercase tracking-widest text-blue-700">Media access management</p><h1 className="text-3xl font-black">Staff &amp; administrators</h1><p className="mt-2 text-sm text-slate-600">Only existing Media administrators can create staff invitations and approve verified identities. Ordinary users register only on Prediction.</p></header>
    {notice && <p role="status" className="rounded-xl border bg-slate-50 p-3 text-sm">{notice}</p>}
    <div className="space-y-3 rounded-xl border bg-white p-5">
      <h2 className="text-xl font-bold">Create administrator or staff invitation</h2>
      <label htmlFor="invite-email" className="block font-semibold">Staff email</label>
      <input id="invite-email" type="email" value={inviteEmail} onChange={event=>{setInviteEmail(event.target.value);setInviteCode('');}} className="w-full rounded border p-2" />
      <label htmlFor="invite-role" className="block font-semibold">Assigned role</label>
      <select id="invite-role" value={role} onChange={event=>{setRole(event.target.value);setInviteCode('');}} className="w-full rounded border bg-white p-2">{roles.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
      <button type="button" disabled={pending||!inviteEmail.trim()} onClick={()=>startTransition(async()=>{const result=await createStaffInvitation(inviteEmail,role);if(result.ok){setInviteCode(result.code);setNotice('Invitation created. Share only with the intended staff member.');}else setNotice(result.error);})} className="rounded bg-blue-800 px-4 py-2 font-bold text-white disabled:opacity-50">Create private invitation</button>
      {inviteCode && <div className="space-y-2 rounded bg-blue-50 p-3"><p className="text-sm">Valid for 24 hours. Send this code privately with the Media login URL. The recipient must authenticate, then you approve the verified request below. Entra identity enrollment must also be allowed for this invited person.</p><textarea readOnly value={inviteCode} rows={4} aria-label="Private invitation code" className="w-full rounded border bg-white p-2 font-mono text-xs"/></div>}
    </div>
    <div className="space-y-4 rounded-xl border bg-white p-5">
      <h2 className="text-xl font-bold">Approve staff request</h2>
      <label htmlFor="staff-code" className="block font-semibold">Private access request code</label>
      <textarea id="staff-code" rows={4} value={code} maxLength={4096} onChange={event=>{setCode(event.target.value);setPreview(null);}} className="w-full rounded border p-3 font-mono text-sm" />
      <button type="button" disabled={pending||!code.trim()} onClick={()=>startTransition(async()=>{setNotice('');const submitted=code;const result=await inspectStaffRequest(submitted);if(result.ok){setPreview(result);setVerifiedCode(submitted);}else {setPreview(null);setNotice(result.error);}})} className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50">Verify request</button>
      {preview && code===verifiedCode && <div className="space-y-3 rounded bg-blue-50 p-4">
        <p><strong>Identity:</strong> {preview.email || 'No email claim'} {preview.emailVerified ? '(provider verified)' : '(informational claim only)'}</p>
        <p className="text-xs">Identity reference: {preview.reference}. Confirm the person through your approved staff channel before granting access.</p>
        <p><strong>Invited role:</strong> {preview.role}</p>
        <button type="button" disabled={pending} onClick={()=>startTransition(async()=>{const result=await grantStaffAccess(verifiedCode,preview.role);if(result.ok){setCode('');setPreview(null);setNotice('Access granted. Ask the staff member to sign in again.');router.refresh();}else setNotice(result.error);})} className="rounded bg-blue-700 px-4 py-2 font-bold text-white disabled:opacity-50">Approve selected role</button>
      </div>}
    </div>
    <div className="space-y-3 rounded-xl border bg-white p-5">
      <h2 className="text-xl font-bold">Active Media memberships</h2>
      {roster.length===0 && <p>No active memberships.</p>}
      {roster.map(staff=><div key={staff.user_id+staff.role_key} className="flex flex-wrap items-center justify-between gap-3 border-t py-3">
        <div><p className="font-semibold">{staff.email_hint || staff.user_id}</p><p className="text-xs text-slate-600">{staff.role_key} {staff.user_id===currentUserId?'· Your account':''}</p></div>
        {staff.user_id!==currentUserId && <button type="button" disabled={pending} onClick={()=>{setRevoking(staff);setReason('');}} className="rounded border border-red-300 px-3 py-1 text-red-800">Revoke role</button>}
      </div>)}
      {revoking && <div className="space-y-3 rounded border border-red-300 bg-red-50 p-3">
        <p>Revoke {revoking.role_key} for {revoking.email_hint || revoking.user_id}?</p>
        <label htmlFor="revocation-reason" className="block font-bold">Reason</label>
        <input id="revocation-reason" value={reason} maxLength={500} onChange={event=>setReason(event.target.value)} className="w-full rounded border p-2"/>
        <button type="button" disabled={pending||reason.trim().length<3} onClick={()=>startTransition(async()=>{const result=await revokeStaffAccess(revoking.user_id,revoking.role_key,reason);if(result.ok){setRevoking(null);setNotice('Role revoked.');router.refresh();}else setNotice(result.error);})} className="rounded bg-red-700 px-3 py-2 text-white">Confirm revocation</button>
        <button type="button" onClick={()=>setRevoking(null)} className="ml-3 underline">Cancel</button>
      </div>}
    </div>
  </section>;
}

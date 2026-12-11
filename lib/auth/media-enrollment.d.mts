export const MEDIA_ENROLLMENT_TTL_SECONDS: number;
export const MEDIA_ACCESS_ROLES: readonly string[];
export type MediaEnrollmentIdentity = { issuer: string; subject: string; email: string | null; emailVerified: boolean };
export function createMediaEnrollmentProof(identity: MediaEnrollmentIdentity, secret: string, expectedIssuer: string, inviteCode?: string | null): Promise<string>;
export function readMediaEnrollmentProof(code: string, secret: string, expectedIssuer: string): Promise<MediaEnrollmentIdentity & { issuedAt: number; invite?: MediaStaffInvite }>;
export type MediaStaffInvite = { identityIssuer:string; actor:string; email:string; role:string; invitationId:string; expiresAt:number };
export function createMediaStaffInvite(input:{actor:string;email:string;role:string},secret:string,expectedIssuer:string):Promise<string>;
export function readMediaStaffInvite(code:string,secret:string,expectedIssuer:string):Promise<MediaStaffInvite>;

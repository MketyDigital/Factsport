export const MEDIA_ENROLLMENT_TTL_SECONDS: number;
export const MEDIA_ACCESS_ROLES: readonly string[];
export type MediaEnrollmentIdentity = { issuer: string; subject: string; email: string | null; emailVerified: boolean };
export function createMediaEnrollmentProof(identity: MediaEnrollmentIdentity, secret: string, expectedIssuer: string): Promise<string>;
export function readMediaEnrollmentProof(code: string, secret: string, expectedIssuer: string): Promise<MediaEnrollmentIdentity & { issuedAt: number }>;

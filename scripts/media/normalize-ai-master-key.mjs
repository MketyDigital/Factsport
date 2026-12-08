import { normalizeAiCredentialMasterKey } from '../../lib/media/ai-credential-master-key.mjs';

try {
  const input = process.env.FACTSPORT_AI_CREDENTIALS_MASTER_KEY;
  process.stdout.write(`${normalizeAiCredentialMasterKey(input)}\n`);
} catch {
  process.stderr.write('FACTSPORT_AI_CREDENTIALS_MASTER_KEY must encode exactly 32 bytes as base64url, base64, or 64-character hex.\n');
  process.exitCode = 1;
}

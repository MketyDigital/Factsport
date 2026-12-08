import { normalizeAiCredentialMasterKey } from '../../lib/media/ai-credential-master-key.mjs';

try {
  const input = process.env.FACTSPORT_AI_CREDENTIALS_MASTER_KEY;
  process.stdout.write(`${normalizeAiCredentialMasterKey(input)}\n`);
} catch {
  process.stderr.write('FACTSPORT_AI_CREDENTIALS_MASTER_KEY must not be empty.\n');
  process.exitCode = 1;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const route=fs.readFileSync('app/api/internal/editorial-ai/generate/route.ts','utf8');
test('scheduler isolation is identical in preflight and advisory-locked claim',()=>{
 const guard=String.raw`AND status IN ('generating','needs_reconciliation')
      AND (NOT \${scheduler}::boolean OR status='generating'
        OR regexp_replace(subject_key,'-retry1$','')=regexp_replace(\${candidate.subjectKey}::text,'-retry1$','')
        OR article_id IS NOT NULL OR revision_id IS NOT NULL
        OR updated_at >= now()-interval '12 hours') LIMIT 1`;
 assert.equal(route.split(guard.replaceAll('\\$','$')).length,3);
 assert.ok(route.indexOf('pg_advisory_xact_lock')<route.lastIndexOf("AND status IN ('generating','needs_reconciliation')"));
 assert.match(route,/WHERE task=\$\{task\} AND subject_key=\$\{candidate.subjectKey\}\s+FOR UPDATE/);
 assert.match(route,/media_ai_generation_runs r\s+WHERE r.task='match-analysis' AND r.subject_key=m.id::text/);
 assert.match(route,/const selected = selectRoundupSubject\(primary,prior/);
 assert.match(route,/TASK_DAILY_LIMIT\[task\]/);
});

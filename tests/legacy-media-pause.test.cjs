const test=require('node:test');
const assert=require('node:assert/strict');
const {prepare,transform,blob}=require('../scripts/prepare-legacy-media-pause.cjs');
const workflow=`      - name: Run AI Pro Slip Engine
        if: >
          github.event.schedule == '0 2-12 * * *'
        env:
          GEMINI_API_KEY: secret-reference
        run: node scripts/generate-pro-slips.js
      - name: Run Daily Morning Preview
        if: >
          github.event.schedule == '0 8 * * *' ||
          (github.event_name == 'workflow_dispatch' && (inputs.script_to_run == 'morning-preview' || inputs.script_to_run == 'run-all-safely'))
        env:
          GEMINI_NEWS_KEY: secret-reference
        run: node scripts/daily-preview.js
      - name: Run Daily Matchday Round-Up
        if: >
          github.event.schedule == '40 22 * * *' ||
          (github.event_name == 'workflow_dispatch' && (inputs.script_to_run == 'evening-summary' || inputs.script_to_run == 'run-all-safely'))
        env:
          GEMINI_NEWS_KEY: secret-reference
        run: node scripts/daily-summary.js
`;
const script="async function runProSlipEngine(){\n  privateGeneration();\n    console.log(`\\n🎁 Evaluating Free Bet of the Day...`);\n  publicDelivery();\n}\n";
test('legacy pause candidate preserves private schedule and gates both public news steps and public free-tip delivery',()=>{
 const files=transform(workflow,script);
 const w=files['.github/workflows/allInOne.yml'];
 const s=files['scripts/generate-pro-slips.js'];
 assert.match(w,/github.event.schedule == '0 2-12 \* \* \*'/);
 assert.equal(w.split("vars.FACTSPORT_LEGACY_PUBLIC_MEDIA_PAUSED != 'true'").length,3);
 assert.match(w,/FACTSPORT_LEGACY_PUBLIC_MEDIA_PAUSED: \$\{\{ vars.FACTSPORT_LEGACY_PUBLIC_MEDIA_PAUSED \}\}/);
 assert.ok(s.indexOf('privateGeneration()')<s.indexOf('FACTSPORT_LEGACY_PUBLIC_MEDIA_PAUSED'));
 assert.ok(s.indexOf('return;')<s.indexOf('publicDelivery()'));
 assert.throws(()=>transform(workflow.replace('Run Daily Morning Preview','Changed'),script));
 assert.throws(()=>prepare(workflow,script),/Legacy source changed/);
 assert.equal(blob('test\n'),'9daeafb9864cf43055ae93beb0afd6c7d144bfa4');
});

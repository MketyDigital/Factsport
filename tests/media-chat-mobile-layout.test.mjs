import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('chat fits narrow viewports while preserving local scrolling and bot verification',()=>{
 const chat=fs.readFileSync('app/components/FanZoneChat.tsx','utf8');
 assert.match(chat,/size: 'flexible', appearance: joined\?'interaction-only':'always'/);
 assert.match(chat,/\[overflow-wrap:anywhere\]/);
 assert.match(chat,/text-base md:text-xs/);
 const css=fs.readFileSync('app/globals.css','utf8');
 assert.match(css,/overscroll-behavior-x: none/);
 const audit=fs.readFileSync('scripts/staging-media-visual-audit.cjs','utf8');
 assert.match(audit,/getByRole\('tab', \{ name: tabName, exact:true \}\)/);
 assert.match(audit,/\[320, 375, 768, 1440\]\.includes/);
});

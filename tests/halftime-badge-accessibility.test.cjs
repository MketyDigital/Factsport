const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
function luminance(hex){
 const rgb=hex.match(/.{2}/g).map(n=>parseInt(n,16)/255).map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
 return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
}
test('shared half-time badge uses dark text on amber with WCAG AA contrast',()=>{
 const source=fs.readFileSync('app/components/LiveScoreLabel.tsx','utf8');
 assert.match(source,/if \(isHT\) return <span className="bg-amber-500 text-slate-950 text-\[9px\]/);
 assert.ok((luminance('f59e0b')+0.05)/(luminance('020617')+0.05)>=4.5);
});

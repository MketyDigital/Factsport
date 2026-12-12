import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeArtworkMotion,MOTION_FRAMES} from '../lib/media/artwork-motion.mjs';
import fs from 'node:fs';
// Parse image descriptors and independently decode fixed-width literal LZW.
// The encoder resets before 9-bit overflow; check every frame's pixel count.
function decodeFrames(bytes){
 assert.equal(Buffer.from(bytes.slice(0,6)).toString(),'GIF89a');
 const w=bytes[6]+bytes[7]*256,h=bytes[8]+bytes[9]*256;
 let i=13+768;const frames=[];
 while(i<bytes.length){
  const marker=bytes[i++];
  if(marker===0x3b){assert.equal(i,bytes.length);return frames;}
  if(marker===0x21){i++;while(bytes[i]){i+=1+bytes[i];}i++;continue;}
  assert.equal(marker,0x2c);i+=9;assert.equal(bytes[i++],8);
  const chunks=[];while(bytes[i]){const n=bytes[i++];chunks.push(...bytes.slice(i,i+n));i+=n;}i++;
  let b=0,used=0,pixels=[],terminated=false,clear=false;
  for(const v of chunks){b|=v<<used;used+=8;while(used>=9){const c=b&511;b>>>=9;used-=9;if(c===256){clear=true;continue;}if(c===257){terminated=true;break;}assert.ok(clear&&c<256);pixels.push(c);}if(terminated)break;}
  assert.ok(terminated);assert.equal(pixels.length,w*h);frames.push(pixels);
 }
 throw Error('missing GIF trailer');
}
test('animated artwork contains six complete distinct frames and unchanged headline pixels',()=>{
 const w=30,h=20,rgba=new Uint8Array(w*h*4);
 for(let i=0;i<w*h;i++)rgba.set([70,70,120,255],i*4);
 const frames=decodeFrames(encodeArtworkMotion(rgba,w,h));
 assert.equal(frames.length,MOTION_FRAMES);
 assert.ok(frames.some(f=>f.some((v,i)=>v!==frames[0][i])));
 for(const f of frames)for(let i=0;i<w*h;i++)if(i%w<18)assert.equal(f[i],frames[0][i]);
 assert.throws(()=>encodeArtworkMotion(new Uint8Array(4),601,1));
});
test('motion export remains authenticated and restricted to original non-revoked artwork',()=>{
 const r=fs.readFileSync('app/api/admin/media/[id]/route.ts','utf8');
 assert.ok(r.indexOf("authorizeMediaEditorialAction('media')")<r.indexOf("searchParams.get('motion')"));
 assert.match(r,/startsWith\('editorial\/generated\/'\)/);
 assert.match(r,/\['rejected','expired'\]/);
 assert.match(r,/'Content-Type':'image\/gif'/);
});

// Prepare reviewed replacement files for the LEGACY main branch; never
// checkout, commit, push, change a repository variable or run a provider.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const WORKFLOW='.github/workflows/allInOne.yml';
const SCRIPT='scripts/generate-pro-slips.js';
const EXPECTED={
 [WORKFLOW]:'9876ed45ceb55e90f06ec3375931d4d965c98cb3',
 [SCRIPT]:'3fc301cbee4b8360aab23d47764de6f508431be7'
};
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
function once(source,anchor,replacement){
 if(source.split(anchor).length!==2)throw Error('Legacy source anchor changed');
 return source.replace(anchor,()=>replacement);
}
function prepare(workflow,script){
 if(blob(workflow)!==EXPECTED[WORKFLOW]||blob(script)!==EXPECTED[SCRIPT])throw Error('Legacy source changed; review both files before preparing a new candidate');
 return transform(workflow,script);
}
function transform(workflow,script){
 let next=once(workflow,'        run: node scripts/generate-pro-slips.js','          FACTSPORT_LEGACY_PUBLIC_MEDIA_PAUSED: ${{ vars.FACTSPORT_LEGACY_PUBLIC_MEDIA_PAUSED }}\n        run: node scripts/generate-pro-slips.js');
 for(const name of ['Run Daily Morning Preview','Run Daily Matchday Round-Up']){
  const marker='      - name: '+name+'\n        if: >\n';
  const start=next.indexOf(marker),end=next.indexOf('\n        env:',start);
  if(start<0||end<0||next.indexOf(marker,start+1)>=0)throw Error('Legacy public job condition changed');
  const old=next.slice(start+marker.length,end).trim().replace(/\s+/g,' ');
  if(!old.startsWith('github.event.schedule == ')||!old.endsWith('))'))throw Error('Unexpected legacy public job condition');
  next=next.slice(0,start+marker.length)+"          vars.FACTSPORT_LEGACY_PUBLIC_MEDIA_PAUSED != 'true' && ("+old+")"+next.slice(end);
 }
 const anchor='    console.log(`\\n🎁 Evaluating Free Bet of the Day...`);';
 const privateOnly=once(script,anchor,
  "    // Media cutover keeps the existing private generation/VIP path above.\n"+
  "    if (process.env.FACTSPORT_LEGACY_PUBLIC_MEDIA_PAUSED === 'true') {\n"+
  "        console.log('Legacy public free-tip delivery paused; private generation path retained.');\n"+
  "        return;\n"+
  "    }\n\n"+anchor);
 return {[WORKFLOW]:next,[SCRIPT]:privateOnly};
}
if(require.main===module){
 try{
  const out=process.argv[2];
  if(!out||process.argv.length!==3)throw Error('Supply a new output directory outside the repository');
  const root=fs.realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim());
  const dest=path.resolve(out);
  if(dest===root||dest.startsWith(root+path.sep)||fs.existsSync(dest))throw Error('Use a new directory outside the working tree');
  const parent=fs.realpathSync(path.dirname(dest));
  if(parent===root||parent.startsWith(root+path.sep))throw Error('Output parent must be outside the working tree');
  const ref='refs/remotes/origin/main';
  const main=execFileSync('git',['rev-parse','--verify',ref+'^{commit}'],{encoding:'utf8'}).trim();
  const read=p=>execFileSync('git',['show',main+':'+p],{encoding:'utf8',maxBuffer:1024*1024});
  const files=prepare(read(WORKFLOW),read(SCRIPT));
  fs.mkdirSync(dest,{mode:0o700});
  for(const [name,source] of Object.entries(files)){
   const file=path.join(dest,name);fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});fs.writeFileSync(file,source,{mode:0o600,flag:'wx'});
  }
  fs.writeFileSync(path.join(dest,'manifest.json'),JSON.stringify({reviewedMain:main,originalBlobs:EXPECTED,replacementBlobs:Object.fromEntries(Object.entries(files).map(([p,s])=>[p,blob(s)])),productionChanged:false,requiresSeparateReviewedMainPR:true},null,2)+'\n',{mode:0o600,flag:'wx'});
  console.log('Legacy candidate prepared only; no branch, variable, workflow or production change.');
 }catch(e){console.error('STOP: '+e.message);process.exitCode=1;}
}
module.exports={prepare,transform,blob};

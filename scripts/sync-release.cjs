const fs=require('node:fs');const path=require('node:path');const crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');const name=process.argv[2];
if(process.cwd()!==root||!/^(prelaunch|preview)-[a-z0-9-]+$/.test(name||''))throw Error('Identified release folder required');
const target=path.join(root,'release',name);const file=path.join(target,'source-manifest.json');
const manifest=JSON.parse(fs.readFileSync(file,'utf8'));let changed=0;
const expected = [];
for (const dir of ['src','public','supabase/migrations']) {
  for (const relative of fs.readdirSync(path.join(root,dir),{recursive:true})) {
    if (fs.statSync(path.join(root,dir,relative)).isFile()) expected.push(path.join(dir,relative).replaceAll('\\','/'));
  }
}
expected.push('package.json','package-lock.json','next.config.ts','next-env.d.ts','tsconfig.json','postcss.config.mjs','redirects.json',
  name.startsWith('preview-') ? 'scripts/staging-netlify.toml' : 'netlify.toml', 'netlify/edge-functions/preview.js');
const actual = manifest.inputs.map(item=>item.path);
if (new Set(actual).size!==actual.length || JSON.stringify([...actual].sort())!==JSON.stringify(expected.sort()))
  throw Error('Release inventory changed; prepare a fresh package instead of synchronizing an incomplete manifest.');
const packaged=[];
for(const dir of ['src','public','supabase/migrations','netlify/edge-functions']) {
  const base=path.join(target,dir);
  if(!fs.existsSync(base))throw Error('Release destination is missing a managed directory.');
  for(const relative of fs.readdirSync(base,{recursive:true})) {
    if(fs.statSync(path.join(base,relative)).isFile())packaged.push(path.join(dir,relative).replaceAll('\\','/'));
  }
}
const managed=actual.filter(item=>/^(src\/|public\/|supabase\/migrations\/|netlify\/edge-functions\/)/.test(item));
if(JSON.stringify(packaged.sort())!==JSON.stringify(managed.sort()))
  throw Error('Release destination inventory changed; preserve it and prepare a fresh package.');
for(const item of manifest.inputs) {
  const relative=item.path==='scripts/staging-netlify.toml'?'netlify.toml':item.path;
  const destination=path.join(target,relative);
  if(!fs.existsSync(destination)||crypto.createHash('sha256').update(fs.readFileSync(destination)).digest('hex')!==item.sha256)
    throw Error('Release destination bytes differ from the recorded manifest; preserve it and prepare a fresh package.');
}
for(const item of manifest.inputs){
  if(!/^(src\/|public\/|supabase\/migrations\/|netlify\/edge-functions\/|scripts\/staging-netlify\.toml$|(?:netlify\.toml|package(?:-lock)?\.json|next(?:-env\.d)?\.config\.ts|next-env\.d\.ts|tsconfig\.json|postcss\.config\.mjs|redirects\.json)$)/.test(item.path))throw Error('Unexpected release manifest path');
  const data=fs.readFileSync(path.join(root,item.path));const hash=crypto.createHash('sha256').update(data).digest('hex');
  if(hash===item.sha256)continue;
  const relative=item.path==='scripts/staging-netlify.toml'?'netlify.toml':item.path;
  fs.writeFileSync(path.join(target,relative),data);item.sha256=hash;changed++;
}
manifest.synchronizedAt=new Date().toISOString();fs.writeFileSync(file,JSON.stringify(manifest,null,2));
console.log(JSON.stringify({changed,inputs:manifest.inputs.length}));

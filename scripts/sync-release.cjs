const fs=require('node:fs');const path=require('node:path');const crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');const name=process.argv[2];
if(process.cwd()!==root||!/^(prelaunch|preview)-[a-z0-9-]+$/.test(name||''))throw Error('Identified release folder required');
const target=path.join(root,'release',name);const file=path.join(target,'source-manifest.json');
const manifest=JSON.parse(fs.readFileSync(file,'utf8'));let changed=0;
for(const item of manifest.inputs){
  if(!/^(src\/|public\/|supabase\/migrations\/|netlify\/edge-functions\/|scripts\/staging-netlify\.toml$|(?:package(?:-lock)?\.json|next(?:-env\.d)?\.config\.ts|next-env\.d\.ts|tsconfig\.json|postcss\.config\.mjs|redirects\.json)$)/.test(item.path))throw Error('Unexpected release manifest path');
  const data=fs.readFileSync(path.join(root,item.path));const hash=crypto.createHash('sha256').update(data).digest('hex');
  if(hash===item.sha256)continue;
  const relative=item.path==='scripts/staging-netlify.toml'?'netlify.toml':item.path;
  fs.writeFileSync(path.join(target,relative),data);item.sha256=hash;changed++;
}
manifest.synchronizedAt=new Date().toISOString();fs.writeFileSync(file,JSON.stringify(manifest,null,2));
console.log(JSON.stringify({changed,inputs:manifest.inputs.length}));

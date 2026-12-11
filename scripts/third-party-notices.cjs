const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..');const visited=new Set();const notices=['# Bundled third-party licenses\n'];
function visit(name,from){
 let directory=path.dirname(require.resolve(name,{paths:[from]}));
 while(true){const file=path.join(directory,'package.json');if(fs.existsSync(file)&&JSON.parse(fs.readFileSync(file,'utf8')).name===name)break;const parent=path.dirname(directory);if(parent===directory)throw Error('Missing package '+name);directory=parent;}
 const metadata=JSON.parse(fs.readFileSync(path.join(directory,'package.json'),'utf8'));const key=name+'@'+metadata.version;if(visited.has(key))return;visited.add(key);
 const license=fs.readdirSync(directory).find(file=>/^licen[sc]e(?:[-.]|$)/i.test(file));if(!license)throw Error('Missing license for '+key);
 notices.push('\n## '+key+'\n\n'+fs.readFileSync(path.join(directory,license),'utf8')+'\n');
 for(const dependency of Object.keys(metadata.dependencies??{}).sort())visit(dependency,directory);
}
const manifest=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
for(const name of Object.keys(manifest.dependencies??{}).sort())visit(name,root);
fs.writeFileSync(path.join(root,'THIRD_PARTY_NOTICES.md'),notices.join(''));
console.log('Collected runtime licenses:',visited.size);

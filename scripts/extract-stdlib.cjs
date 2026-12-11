// Run after changing the sibling compiler: node scripts/extract-stdlib.cjs
const fs=require('node:fs');const path=require('node:path');const {indexSource}=require('../out/core');
const root=path.resolve(__dirname,'../../compiler/crates/adamantium-cli/src/stdlib');
const catalog={};
for(const file of fs.readdirSync(root).filter(file=>file.endsWith('.ad')).sort()){
 const source=fs.readFileSync(path.join(root,file),'utf8');
 catalog['std/'+file.slice(0,-3)]=indexSource(source).filter(symbol=>symbol.exported&&symbol.scopeStart===0).map(({name,kind,detail})=>({name,kind,detail}));
}
fs.writeFileSync(path.resolve(__dirname,'../src/stdlib.json'),JSON.stringify(catalog,null,2)+'\n');

const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');const {SourceWorkspace}=require('../out/server/workspace');const {CompilerService}=require('../out/server/compiler');
test('a stale disk comparison cannot suppress diagnostics after a newer saved document',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'adamantium-diagnostics-'));let service;
 try{
 await fs.mkdir(path.join(root,'code'));await fs.writeFile(path.join(root,'settings.toml'),'[heading]\nname="DiagnosticTest"\nversion="0.1.0"\ndescription="Diagnostic race"\nauthors=[]\n');await fs.writeFile(path.join(root,'requirement.toml'),'[packages]\n');const file=path.join(root,'code/main.ad'),uri=pathToFileURL(file).href;
 await fs.writeFile(file,'fun main() {}\n');let release;const gate=new Promise(resolve=>release=resolve);let delayed=true;class DelayedWorkspace extends SourceWorkspace{async read(uri){const source=await super.read(uri);if(delayed){delayed=false;await gate;}return source;}}const workspace=new DelayedWorkspace();workspace.open(uri,'fun main() {}\n',1);
 const published=[];service=new CompilerService(workspace,async()=>path.resolve('../compiler/target/debug/adamantium'),async()=>({enableDiagnostics:true}),(uri,diagnostics)=>published.push(...diagnostics),()=>{});
 const stale=service.opened(uri);await Promise.resolve();
 const text='fun main() { print.newline(unknown_value); }\n';await fs.writeFile(file,text);workspace.open(uri,text,2);await service.changed(uri,false);release();await stale;
 for(let attempt=0;attempt<100&&!published.some(report=>report.code==='E201');attempt++)await new Promise(resolve=>setTimeout(resolve,10));
 assert.ok(published.some(report=>report.code==='E201'));
 }finally{service?.dispose();await fs.rm(root,{recursive:true,force:true});}
});

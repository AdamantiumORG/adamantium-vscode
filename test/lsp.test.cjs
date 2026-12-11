const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');const {fork}=require('node:child_process');const rpc=require('vscode-jsonrpc/node');
test('real LSP process negotiates and serves completion, references, rename, hover and formatting',async()=>{
 const entry=path.resolve('out/server/main.js');assert.equal(await fs.access(entry).then(()=>true,()=>false),true,'Language server entry point must exist');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'adamantium-lsp-'));await fs.mkdir(path.join(root,'code'));await fs.writeFile(path.join(root,'settings.toml'),'[heading]\nname="LspTest"\nversion="0.1.0"\ndescription="Protocol tests"\nauthors=[]\n');await fs.writeFile(path.join(root,'requirement.toml'),'[packages]\n');
 const source='fun twice(value:int) result:int { result=value*2; }\nfun main() { print.newline(twice(21)); }\n';const file=path.join(root,'code/main.ad');await fs.writeFile(file,source);const uri=pathToFileURL(file).href;
 const child=fork(entry,['--node-ipc'],{stdio:['ignore','pipe','pipe','ipc']});const connection=rpc.createMessageConnection(new rpc.IPCMessageReader(child),new rpc.IPCMessageWriter(child));const published=new Map();connection.onNotification('textDocument/publishDiagnostics',params=>published.set(params.uri,params.diagnostics));connection.listen();
 try{
 const init=await connection.sendRequest('initialize',{processId:process.pid,capabilities:{},rootUri:pathToFileURL(root).href,initializationOptions:{allowCompilerExecution:true,compilerPath:path.resolve('../compiler/target/debug/adamantium'),settings:{enableDiagnostics:false}}});
 for(const name of ['completionProvider','definitionProvider','referencesProvider','renameProvider','documentFormattingProvider'])assert.ok(init.capabilities[name],name);
 await connection.sendNotification('initialized',{});await connection.sendNotification('textDocument/didOpen',{textDocument:{uri,languageId:'adamantium',version:1,text:source}});
 const position={line:1,character:source.split('\n')[1].indexOf('twice')+2};const textDocument={uri};
 const refs=await connection.sendRequest('textDocument/references',{textDocument,position,context:{includeDeclaration:true}});assert.equal(refs.length,2);
 const rename=await connection.sendRequest('textDocument/rename',{textDocument,position,newName:'double'});assert.equal(rename.documentChanges[0].edits.length,2);
 assert.ok(await connection.sendRequest('textDocument/hover',{textDocument,position}));
 const definition=await connection.sendRequest('textDocument/definition',{textDocument,position});assert.equal(definition.range.start.line,0);
 const completions=await connection.sendRequest('textDocument/completion',{textDocument,position});assert.ok(completions.some(item=>item.label==='twice'));
 const edits=await connection.sendRequest('textDocument/formatting',{textDocument,options:{tabSize:4,insertSpaces:true}});assert.match(edits[0].newText,/result = value \* 2/);
 const checked=await connection.sendRequest('adamantium/execute',{uri,action:'check'});assert.equal(checked.code,0);
 const invalid='fun main() { print.newline(unknown_value); }\n';await fs.writeFile(file,invalid);await connection.sendNotification('textDocument/didChange',{textDocument:{uri,version:2},contentChanges:[{text:invalid}]});await connection.sendNotification('textDocument/didSave',{textDocument:{uri},text:invalid});
 const failed=await connection.sendRequest('adamantium/execute',{uri,action:'check'});assert.notEqual(failed.code,0);
 for(let attempt=0;attempt<50&&!published.get(uri)?.some(report=>report.code==='E201');attempt++)await new Promise(resolve=>setTimeout(resolve,10));assert.ok(published.get(uri).some(report=>report.code==='E201'));
 await connection.sendNotification('adamantium/trust',false);await assert.rejects(connection.sendRequest('textDocument/formatting',{textDocument,options:{tabSize:4,insertSpaces:true}}),/Trust/);
 await connection.sendRequest('shutdown');await connection.sendNotification('exit');
 }finally{connection.dispose();child.kill();await fs.rm(root,{recursive:true,force:true});}
});
test('standalone language server speaks LSP over stdio',async()=>{
 const {spawn}=require('node:child_process');const child=spawn(process.execPath,['out/server/main.js','--stdio'],{stdio:['pipe','pipe','pipe']});const connection=rpc.createMessageConnection(new rpc.StreamMessageReader(child.stdout),new rpc.StreamMessageWriter(child.stdin));connection.listen();let timer;
 try{const initialized=await Promise.race([connection.sendRequest('initialize',{processId:process.pid,capabilities:{}}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('stdio initialization timed out')),5000);})]);assert.equal(initialized.serverInfo.name,'Adamantium Language Server');await connection.sendRequest('shutdown');await connection.sendNotification('exit');}finally{clearTimeout(timer);connection.dispose();child.kill();}
});

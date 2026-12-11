const vscode=require('vscode'); const assert=require('node:assert/strict'); const fs=require('node:fs/promises'); const path=require('node:path');
async function run(){
 const results=[];
 const root=vscode.workspace.workspaceFolders[0].uri.fsPath;
 const main=vscode.Uri.file(path.join(root,'code/main.ad'));
 const document=await vscode.workspace.openTextDocument(main); await vscode.window.showTextDocument(document);
 const extension=vscode.extensions.getExtension('adamantium-language.adamantium'); assert.ok(extension); await extension.activate();
 const commands=await vscode.commands.getCommands(); for(const name of ['build','buildRelease','check','run','version','selectCompiler','formatProject','debug','refreshTests','runTests']) assert.ok(commands.includes('adamantium.'+name));
 results.push('LSP activation and ten command registrations');
 const symbols=await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider',main); assert.ok(symbols.some(s=>s.name==='main')); results.push('document symbols');
 const source=document.getText(); const offset=source.indexOf('twice(21)');
 const location=await vscode.commands.executeCommand('vscode.executeDefinitionProvider',main,document.positionAt(offset+2)); assert.equal(location[0].range.start.line,0); results.push('local function definition');
 const hover=await vscode.commands.executeCommand('vscode.executeHoverProvider',main,document.positionAt(offset+2)); assert.ok(hover.length); results.push('function hover');
 const completion=await vscode.commands.executeCommand('vscode.executeCompletionItemProvider',main,document.positionAt(offset)); assert.ok(completion.items.some(i=>i.label==='twice')); results.push('function completion');
 const references=await vscode.commands.executeCommand('vscode.executeReferenceProvider',main,document.positionAt(offset+2));assert.equal(references.length,2);results.push('LSP references');
 const rename=await vscode.commands.executeCommand('vscode.executeDocumentRenameProvider',main,document.positionAt(offset+2),'doubled');assert.equal(rename.get(main).length,2);results.push('LSP rename edits');
 const beforeFormat=await fs.readFile(main.fsPath,'utf8');const formatting=await vscode.commands.executeCommand('vscode.executeFormatDocumentProvider',main,{tabSize:4,insertSpaces:true});assert.ok(formatting.length);let formatted=document.getText();for(const edit of [...formatting].sort((a,b)=>document.offsetAt(b.range.start)-document.offsetAt(a.range.start)))formatted=formatted.slice(0,document.offsetAt(edit.range.start))+edit.newText+formatted.slice(document.offsetAt(edit.range.end));assert.match(formatted,/result = value \* 2/);assert.equal(await fs.readFile(main.fsPath,'utf8'),beforeFormat);results.push('LSP document formatting without disk edits');
 for(const name of ['check','build','buildRelease','version','formatProject']) { await vscode.commands.executeCommand('adamantium.'+name); results.push(name); }
 const ended=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('run timeout')),20000);const subscription=vscode.tasks.onDidEndTaskProcess(event=>{if(event.execution.task.source==='Adamantium'){clearTimeout(timer);subscription.dispose();resolve(event.exitCode);}});});
 await vscode.commands.executeCommand('adamantium.run'); assert.equal(await ended,0); results.push('interactive run task');
 await vscode.commands.executeCommand('workbench.action.files.revert');
 for(let attempt=0;attempt<100 && document.getText()!==await fs.readFile(main.fsPath,'utf8');attempt++) await new Promise(resolve=>setTimeout(resolve,50));
 assert.equal(document.getText(),await fs.readFile(main.fsPath,'utf8'));
 const edit=new vscode.WorkspaceEdit(); edit.replace(main,new vscode.Range(document.positionAt(0),document.positionAt(document.getText().length)),'fun main() { print.newline(unknown_value); }\n');
 await vscode.workspace.applyEdit(edit); assert.equal(await document.save(),true); await vscode.commands.executeCommand('adamantium.check');
 for(let attempt=0;attempt<100 && !vscode.languages.getDiagnostics(main).length;attempt++) await new Promise(resolve=>setTimeout(resolve,50));
 const diagnostics=vscode.languages.getDiagnostics(main); assert.ok(diagnostics.some(d=>d.code==='E201'&&d.message.includes('unknown_value'))); results.push('compiler errors in Problems');
 const config=vscode.workspace.getConfiguration('adamantium',main);
 await config.update('enableDiagnostics',true,vscode.ConfigurationTarget.Workspace);
 const replace=async text=>{const edit=new vscode.WorkspaceEdit();edit.replace(main,new vscode.Range(document.positionAt(0),document.positionAt(document.getText().length)),text);await vscode.workspace.applyEdit(edit);};
 const unicode='fun main() { print.newline("😀"); print.newline(missing); }\n';
 await replace(unicode); assert.equal(await document.save(),true);
 for(let attempt=0;attempt<100&&!vscode.languages.getDiagnostics(main).some(d=>d.code==='E201');attempt++) await new Promise(resolve=>setTimeout(resolve,50));
 assert.equal(vscode.languages.getDiagnostics(main).find(d=>d.code==='E201').range.start.character,unicode.indexOf('missing'));
 results.push('automatic save diagnostics and Unicode location');
 await replace('pack std/');
 let suggestions=await vscode.commands.executeCommand('vscode.executeCompletionItemProvider',main,document.positionAt(document.getText().length));
 assert.ok(suggestions.items.some(item=>item.label==='std/io'));results.push('module path completion');
 await replace('use std/io:[');
 suggestions=await vscode.commands.executeCommand('vscode.executeCompletionItemProvider',main,document.positionAt(document.getText().length));
 assert.ok(suggestions.items.some(item=>item.label==='read_line'));results.push('compiler-derived standard import completion');
 await fs.writeFile(path.join(root,'code/utils.ad'),'pub fun visible() {}\nfun hidden() {}\n');
 await replace('use utils:[');
 suggestions=await vscode.commands.executeCommand('vscode.executeCompletionItemProvider',main,document.positionAt(document.getText().length));
 assert.ok(suggestions.items.some(item=>item.label==='visible'));assert.ok(!suggestions.items.some(item=>item.label==='hidden'));results.push('public local import completion');
 await replace('fun sample(value:');
 suggestions=await vscode.commands.executeCommand('vscode.executeCompletionItemProvider',main,document.positionAt(document.getText().length));
 assert.ok(suggestions.items.some(item=>item.label==='i32'));results.push('type context completion');
 await config.update('enableCompletion',false,vscode.ConfigurationTarget.Workspace);
 suggestions=await vscode.commands.executeCommand('vscode.executeCompletionItemProvider',main,document.positionAt(document.getText().length));
 assert.ok(!suggestions.items.some(item=>item.label==='i32'));results.push('completion setting');
 await config.update('enableCompletion',true,vscode.ConfigurationTarget.Workspace);
 await replace('fun main() { print.newline(42); }\n');await document.save();

 const catalog=await vscode.commands.executeCommand('adamantium.refreshTests');assert.equal(catalog.length,1);assert.deepEqual(catalog[0].tests,['works','fails']);results.push('compiler test discovery in Test Explorer');
 const testResults=await vscode.commands.executeCommand('adamantium.runTests');assert.deepEqual(testResults.passed,['works']);assert.deepEqual(testResults.failed,['fails']);results.push('Test Explorer passing and failing results');
 if(vscode.extensions.getExtension('vadimcn.vscode-lldb')){
   const started=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('debug start timeout')),30000);const subscription=vscode.debug.onDidStartDebugSession(session=>{clearTimeout(timer);subscription.dispose();resolve(session);});});
   await vscode.commands.executeCommand('adamantium.debug');const session=await started;assert.equal(session.type,'lldb');
   let threads;for(let attempt=0;attempt<100;attempt++){threads=await session.customRequest('threads');if(threads.threads?.length)break;await new Promise(resolve=>setTimeout(resolve,100));}
   assert.ok(threads.threads.length);let frames;
   for(let attempt=0;attempt<100;attempt++){try{frames=await session.customRequest('stackTrace',{threadId:threads.threads[0].id});if(frames.stackFrames.some(frame=>frame.source?.path?.endsWith('.c')))break;}catch{}await new Promise(resolve=>setTimeout(resolve,50));}
   assert.ok(frames?.stackFrames.some(frame=>frame.source?.path?.endsWith('.c')));results.push('native debugger launch and generated C stack frames');
   await vscode.debug.stopDebugging(session);
 }
 await fs.writeFile(path.join(root,'host-results.json'),JSON.stringify({passed:results},null,2));
}
exports.run=async()=>{try{await run();}catch(error){const root=vscode.workspace.workspaceFolders[0].uri.fsPath;await fs.writeFile(path.join(root,'host-results.json'),JSON.stringify({error:error.stack}));throw error;}};

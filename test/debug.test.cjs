const {test}=require('node:test');const assert=require('node:assert/strict');let model;try{model=require('../out/debug/model');}catch{}
test('debug builds use the verified native debug profile and preserve artifact paths',()=>{
 assert.deepEqual(model?.debugArguments('/workspace'),['--no-color','build','/workspace','--profile','debug','--target','native','--emit','executable']);
 assert.equal(model?.builtArtifact('Built /workspace with spaces/target/program\n'),'/workspace with spaces/target/program');
 assert.throws(()=>model.builtArtifact('build failed'),/artifact/);
});
test('debug artifact parsing excludes Windows line endings',()=>{assert.equal(model.builtArtifact('Built C:\\project\\target\\program.exe\r\n'),'C:\\project\\target\\program.exe');});
test('CodeLLDB stops at generated C main instead of the native loader',()=>{
 const config=model.nativeLaunch('lldb','/project/program','/project',[],true);
 assert.equal(config.stopOnEntry,false);assert.deepEqual(config.preRunCommands,['breakpoint set --name main --one-shot true']);
 assert.equal(model.nativeLaunch('cppdbg','/project/program','/project',[],true).stopAtEntry,true);
});

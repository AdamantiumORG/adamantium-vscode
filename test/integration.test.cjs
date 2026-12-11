const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs/promises'); const path=require('node:path'); const os=require('node:os');
const {execute}=require('../out/compiler/process'); const {commandArguments,parseDiagnostics,indexSource}=require('../out/core');
const compiler=path.resolve(process.env.ADAMANTIUM_COMPILER||'../compiler/target/debug/adamantium'+(process.platform==='win32'?'.exe':''));
test('checks actual compiler example and preserves warnings',async()=>{
 const result=await execute(compiler,commandArguments('check',path.resolve('../compiler/example-project'),'dev'),process.cwd());
 assert.equal(result.code,0,result.stderr); const warning=parseDiagnostics(result.stderr).find(d=>d.code==='W004');
 assert.ok(warning); assert.match(warning.file,/main\.ad$/); assert.ok(warning.message.includes('deprecated'));
 const source=await fs.readFile('../compiler/example-project/code/main.ad','utf8');
 assert.ok(indexSource(source).some(s=>s.name==='main'&&s.kind==='function'));
});
test('builds, runs, formats and diagnoses real temporary projects',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'adamantium-extension-'));
 try {
  await fs.mkdir(path.join(root,'code'));
  await fs.writeFile(path.join(root,'settings.toml'),'[heading]\nname="ExtensionTest"\nversion="0.1.0"\ndescription="Extension integration test"\nauthors=[]\n[dev]\n[release]\n');
  await fs.writeFile(path.join(root,'requirement.toml'),'[packages]\n');
  const main=path.join(root,'code/main.ad'); await fs.writeFile(main,'fun main() { print.newline(42); }\n');
  for(const action of ['check','build','buildRelease','run','formatProject']) {
   const result=await execute(compiler,commandArguments(action,root,'dev'),root);
   assert.equal(result.code,0,`${action}: ${result.stderr}`);
   if(action==='run') assert.match(result.stdout,/42/);
  }
  await fs.writeFile(main,'fun main() { print.newline(unknown_value); }\n');
  let result=await execute(compiler,commandArguments('check',root,'dev'),root);
  assert.notEqual(result.code,0); let report=parseDiagnostics(result.stderr)[0];
  assert.equal(report.code,'E201'); assert.equal(report.file,main); assert.equal(report.line,0); assert.match(report.message,/unknown_value/);
  await fs.writeFile(main,'fun main() { var x = ; }\n');
  result=await execute(compiler,commandArguments('check',root,'dev'),root);
  assert.notEqual(result.code,0); assert.ok(parseDiagnostics(result.stderr).some(d=>d.severity==='error'));
  const version=await execute(compiler,['--version'],root); assert.match(version.stdout,/adamantium 0\.1\.0/i);
 } finally {await fs.rm(root,{recursive:true,force:true});}
});

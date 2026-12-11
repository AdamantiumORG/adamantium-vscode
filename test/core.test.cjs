const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
// Wrong CLI arguments, lost warning locations, and declarations inside comments must fail these tests.
let core;
try {core=require('../out/core');} catch {core={};}
test('maps verified compiler commands',()=>{
 assert.deepEqual(core.commandArguments?.('build','/project','dev'),['--no-color','build','/project']);
 assert.deepEqual(core.commandArguments?.('build','/project','release'),['--no-color','build','/project','--release']);
 assert.deepEqual(core.commandArguments?.('buildRelease','/project','dev'),['--no-color','build','/project','--release']);
 assert.deepEqual(core.commandArguments?.('run','/project','release'),['--no-color','run','/project','-O2']);
 assert.deepEqual(core.commandArguments?.('check','/project','release'),['--no-color','check','/project']);
});
test('preserves diagnostic messages and Windows locations',()=>{
 assert.deepEqual(core.parseDiagnostics?.("warning[W002]: unused variable 'x'\n  --> C:\\project\\code\\main.ad:2:14\n   |\n 2 | var x=1;\n   |              ^^^\n   = context: semantic analysis"),[{severity:'warning',code:'W002',message:"unused variable 'x'\n   = context: semantic analysis",file:'C:\\project\\code\\main.ad',line:1,column:13,length:3}]);
});
test('indexes functions, parameters, variables and types without strings or comments',()=>{
 const source='// fun fake() {}\nclass Item() {}\nfun add(a:int,b:int) result:int { var sum=a+b; result=sum; }\nfun main() { var text="var fake=1;"; }';
 const symbols=core.indexSource?.(source) ?? [];
 assert.deepEqual(symbols.map(s=>s.name),['Item','add','a','b','result','sum','main','text']);
 assert.equal(core.resolveSymbol?.(symbols,'a',source.indexOf('a+b'))?.kind,'parameter');
 assert.equal(core.resolveSymbol?.(symbols,'sum',source.length),undefined);
});
test('finds nearest actual project rather than workspace root',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'adamantium-test-'));
 try {await fs.mkdir(path.join(root,'code','nested'),{recursive:true}); await fs.writeFile(path.join(root,'settings.toml'),'[heading]'); assert.equal(await core.findProject?.(path.join(root,'code','nested','module.ad')),root);} finally {await fs.rm(root,{recursive:true,force:true});}
});
test('marks public imports and distinguishes private declarations',()=>{
 const symbols=core.indexSource('pub fun visible() {}\nfun hidden() {}\ntrait Named {}');
 assert.equal(symbols.find(s=>s.name==='visible').exported,true);
 assert.equal(symbols.find(s=>s.name==='hidden').exported,false);
 assert.equal(symbols.find(s=>s.name==='Named').exported,true);
});
test('does not expose local variables outside their block',()=>{
 const source='fun main() { var x=1; if true { var x=2; print.newline(x); } print.newline(x); }';
 const symbols=core.indexSource(source);
 assert.equal(core.resolveSymbol(symbols,'x',source.indexOf('print.newline(x)')).start,source.indexOf('x=2'));
 assert.equal(core.resolveSymbol(symbols,'x',source.lastIndexOf('print.newline(x)')).start,source.indexOf('x=1'));
});
test('indexes module paths and excludes generic bounds from function parameters',()=>{
 const symbols=core.indexSource('pack utils/tools;\nfun identity<T:Named>(value:T) result:T { result=value; }');
 assert.equal(symbols[0].name,'utils/tools');
 assert.deepEqual(symbols.filter(s=>s.kind==='parameter').map(s=>s.name),['value','result']);
});
test('maps compiler display columns to UTF-16 for wide characters, tabs and combining marks',()=>{
 assert.equal(core.displayColumnToUtf16?.('a😀b',3),3);
 assert.equal(core.displayColumnToUtf16?.('\tvar x',4),1);
 assert.equal(core.displayColumnToUtf16?.('e\u0301x',1),2);
 assert.equal(core.displayColumnToUtf16?.('界x',2),1);
 assert.equal(core.displayColumnToUtf16?.('👨‍👩‍👧‍👦x',2),11);
});

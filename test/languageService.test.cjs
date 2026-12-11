const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
let Workspace;try{({SourceWorkspace:Workspace}=require('../out/server/workspace'));}catch{}
async function fixture(action){const root=await fs.mkdtemp(path.join(os.tmpdir(),'adamantium-symbols-'));try{await fs.mkdir(path.join(root,'code'));await fs.writeFile(path.join(root,'settings.toml'),'[heading]');const uri=name=>pathToFileURL(path.join(root,'code',name+'.ad')).href;const texts={main:'pack utils; use utils:double;\nfun main() { var x=double(2); if true { var x=3; print.newline(x); } print.newline(x); print.newline(utils:double(4)); }',utils:'pub fun double(value:int) result:int { result=value*2; }\nfun hidden() {}'};for(const [name,text]of Object.entries(texts))await fs.writeFile(path.join(root,'code',name+'.ad'),text);assert.equal(typeof Workspace,'function');const workspace=new Workspace();await action({root,uri,texts,workspace});}finally{await fs.rm(root,{recursive:true,force:true});}}
test('resolves imported and qualified function references to their declaration',()=>fixture(async({uri,texts,workspace})=>{const target=await workspace.definition(uri('main'),texts.main.indexOf('double(2)'));assert.equal(target.uri,uri('utils'));assert.equal(target.symbol.name,'double');const refs=await workspace.references(uri('utils'),texts.utils.indexOf('double'),true);assert.equal(refs.length,4);assert.ok(refs.some(ref=>ref.uri===uri('main')&&ref.start===texts.main.indexOf('double(4)')));}));
test('references respect shadowing and omit comments, strings and members',()=>fixture(async({uri,texts,workspace})=>{const source=texts.main+'\n// x\nfun f() { var text="x"; }';workspace.open(uri('main'),source,1);const refs=await workspace.references(uri('main'),source.indexOf('x='),true);assert.equal(refs.length,2);assert.ok(refs.every(ref=>ref.start!==source.indexOf('x=3')));}));
test('renames imported function declarations, import lists and calls together',()=>fixture(async({uri,texts,workspace})=>{const edits=await workspace.rename(uri('main'),texts.main.indexOf('double(2)'),'twice');assert.equal(edits.length,4);assert.ok(edits.every(edit=>edit.newText==='twice'));await assert.rejects(workspace.rename(uri('main'),texts.main.indexOf('double(2)'),'fun'),/reserved|identifier/);await assert.rejects(workspace.rename(uri('utils'),texts.utils.indexOf('double'),'hidden'),/conflict|capture/);}));
test('unsaved source overlays replace disk symbols and rename refuses capture',()=>fixture(async({uri,workspace})=>{const source='fun main() { var item=1; if true { var replacement=2; print.newline(item); } }';workspace.open(uri('main'),source,2);const target=await workspace.definition(uri('main'),source.indexOf('item);'));assert.equal(target.symbol.start,source.indexOf('item='));await assert.rejects(workspace.rename(uri('main'),source.indexOf('item='),'replacement'),/conflict|capture/);}));
test('rename preserves module paths and rejects compiler entry points and unresolved methods',()=>fixture(async({uri,workspace})=>{
 const source='pack utils;\nclass utils() { pub fun method() {} }\nfun main() { var value=utils(); value.method(); }';workspace.open(uri('main'),source,1);
 const refs=await workspace.references(uri('main'),source.indexOf('utils()'),true);assert.equal(refs.length,2);
 await assert.rejects(workspace.rename(uri('main'),source.indexOf('main()'),'entry'),/entry/);
 await assert.rejects(workspace.rename(uri('main'),source.indexOf('method()'),'other'),/method|member/);
}));
test('navigation rejects modules that escape code through symlinks',{skip:process.platform==='win32'},()=>fixture(async({root,uri,workspace})=>{
 await fs.writeFile(path.join(root,'secret.ad'),'pub fun secret() {}');await fs.symlink('../secret.ad',path.join(root,'code/escape.ad'));workspace.open(uri('main'),'pack escape; use escape:secret; fun main() { secret(); }',1);
 assert.equal(await workspace.moduleUri(uri('main'),'escape'),undefined);
}));
test('completion includes explicitly imported functions and standard API hover signatures',()=>fixture(async({uri,texts,workspace})=>{
 const {LanguageFeatures}=require('../out/server/features');const features=new LanguageFeatures(workspace);let source=await workspace.read(uri('main'));
 const items=await features.completion(uri('main'),source.document.positionAt(texts.main.indexOf('double(2)')));assert.ok(items.some(item=>item.label==='double'));
 const standard='pack std/io; use std/io:read_line; fun main() { var line=read_line(); }';workspace.open(uri('main'),standard,2);source=await workspace.read(uri('main'));
 const hover=await features.hover(uri('main'),source.document.positionAt(standard.lastIndexOf('read_line')+2));assert.match(hover.contents.value,/read_line\(\).*result:string/);
}));
test('references ignore identifiers in an unfinished string buffer',()=>fixture(async({uri,workspace})=>{
 const source='fun main() { var value=1; print.newline(value); var text="value';workspace.open(uri('main'),source,1);const refs=await workspace.references(uri('main'),source.indexOf('value='),true);assert.equal(refs.length,2);
}));
test('hover and keyboard navigation work at identifier boundaries',()=>fixture(async({uri,texts,workspace})=>{
 const {LanguageFeatures}=require('../out/server/features');const features=new LanguageFeatures(workspace);const source=await workspace.read(uri('utils'));
 assert.equal((await workspace.definition(uri('utils'),texts.utils.indexOf('double')+6))?.symbol.name,'double');
 const hover=await features.hover(uri('utils'),source.document.positionAt(texts.utils.indexOf('value')));assert.match(hover.contents.value,/value:int/);
}));

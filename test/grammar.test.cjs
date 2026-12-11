const {test}=require('node:test'); const assert=require('node:assert/strict'); const fs=require('node:fs');
const {Registry}=require('vscode-textmate'); const onig=require('vscode-oniguruma');
test('tokenizes real Adamantium declarations, comments, imports and literals',async()=>{
 await onig.loadWASM(fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')).buffer);
 const registry=new Registry({onigLib:Promise.resolve({createOnigScanner:p=>new onig.OnigScanner(p),createOnigString:s=>new onig.OnigString(s)}),loadGrammar:async()=>JSON.parse(fs.readFileSync('syntaxes/adamantium.tmLanguage.json','utf8'))});
 const grammar=await registry.loadGrammar('source.adamantium');
 for (const [source,word,scope] of [
 ['fun add(a:int) result:int {','add','entity.name.function'],['fun add(a:int) result:int {','a:int','variable.parameter'],
 ['var count=1_000:i16;','1_000','constant.numeric'],['print.newline(true);','print.newline','support.function'],
 ['pack std/io;','std/io','entity.name.namespace'],['// fun fake() {}','fake','comment.line'],
 ['var text="hi";','hi','string.quoted.double'],['var enabled=true;','true','constant.language'],
 ['var value=0..10;','..','keyword.operator']]) {
  const tokens=grammar.tokenizeLine(source).tokens; const offset=source.indexOf(word);
  assert.ok(tokens.some(t=>t.startIndex<=offset&&t.endIndex>offset&&t.scopes.some(s=>s.startsWith(scope))),`${source}: ${word} missing ${scope}`);
 }
});

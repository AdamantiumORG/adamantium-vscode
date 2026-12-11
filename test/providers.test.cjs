const {test}=require('node:test'); const assert=require('node:assert/strict');
// Actual VS Code provider results are tested inside the extension host (host.cjs).
let language; try {language=require('../out/providers/context');} catch {language={};}
test('offers module paths in import context and types after colon',()=>{
 assert.deepEqual(language.completionContext?.('pack std/'),{kind:'module',prefix:'std/'});
 assert.deepEqual(language.completionContext?.('use utils:['),{kind:'import',module:'utils',prefix:''});
 assert.deepEqual(language.completionContext?.('fun f(value:'),{kind:'type',prefix:''});
 assert.deepEqual(language.completionContext?.('print.'),{kind:'member',prefix:'print.'});
});

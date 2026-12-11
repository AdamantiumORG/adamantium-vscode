const {test}=require('node:test');
const assert=require('node:assert/strict');
let execute; try {({execute}=require('../out/compiler/process'));} catch {}
test('executes asynchronously without a shell and preserves failing output',async()=>{
 assert.equal(typeof execute,'function');
 const result=await execute(process.execPath,['-e','require("node:fs").writeSync(2,"compiler failure");process.exitCode=3'],process.cwd());
 assert.equal(result.code,3); assert.equal(result.stderr,'compiler failure');
});
test('reports missing executable and timeouts',async()=>{
 assert.equal(typeof execute,'function');
 await assert.rejects(execute('/missing/adamantium',[],process.cwd()));
 await assert.rejects(execute(process.execPath,['-e','setInterval(()=>{},1000)'],process.cwd(),50),/timed out/);
});
test('preserves UTF-8 diagnostic text across output chunks',async()=>{
 const code='const fs=require("node:fs");fs.writeSync(2,Buffer.from([0xf0,0x9f]));setTimeout(()=>fs.writeSync(2,Buffer.from([0x98,0x80])),30)';
 const result=await execute(process.execPath,['-e',code],process.cwd()); assert.equal(result.stderr,'😀');
});
test('cancellation stops descendant compiler processes', {skip:process.platform==='win32'}, async()=>{
 const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');const root=await fs.mkdtemp(path.join(os.tmpdir(),'adamantium-cancel-'));const marker=path.join(root,'orphan');
 const grandchild=`setTimeout(()=>require('node:fs').writeFileSync(${JSON.stringify(marker)},'orphan'),500)`;
 const parent=`require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(grandchild)}],{stdio:'inherit'});setInterval(()=>{},1000)`;
 const abort=new AbortController();const timer=setTimeout(()=>abort.abort(),150);
 try{await assert.rejects(execute(process.execPath,['-e',parent],root,5000,abort.signal));await new Promise(resolve=>setTimeout(resolve,700));assert.equal(await fs.access(marker).then(()=>true,()=>false),false);}finally{clearTimeout(timer);await fs.rm(root,{recursive:true,force:true});}
});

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

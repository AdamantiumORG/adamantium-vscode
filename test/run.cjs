// Run in-process: some Node/Electron environments suppress child test-runner output.
const fs=require('node:fs');const path=require('node:path');
for(const file of fs.readdirSync(__dirname).filter(file=>file.endsWith('.test.cjs')).sort()) require(path.join(__dirname,file));

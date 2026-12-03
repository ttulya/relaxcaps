'use strict';
const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
function check(folder) {
  for(const entry of fs.readdirSync(folder,{withFileTypes:true})) {
    if(['node_modules','work','.git','vendor'].includes(entry.name)) continue;
    const file=path.join(folder,entry.name);
    if(entry.isDirectory()) check(file);
    else if(/\.(c?js|mjs)$/.test(entry.name)) {
      const result=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});
      if(result.status!==0) {console.error(result.stderr);process.exitCode=1;}
    }
  }
}
check(path.resolve(__dirname,'..'));
if(!process.exitCode) console.log('Syntax OK: all JavaScript files');

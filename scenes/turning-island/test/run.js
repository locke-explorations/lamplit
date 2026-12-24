// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// node run.js rom refreshes out "from-to:KEY+KEY,..." [wav]: every refresh as 160x144x3 bytes (5 bit colors) + 160 bytes of sprites + 128 bytes of high memory
const fs=require('fs');const create=require(process.env.LIGHTCORE||'./lightcore.js');
(async()=>{const core=await create();const gb=core({light:false});gb.load(new Uint8Array(fs.readFileSync(process.argv[2])),1);
const ks=(process.argv[5]||'').split(',').filter(Boolean).map(s=>{const m=s.match(/(\d+)-(\d+):(.*)/);return[+m[1],+m[2],m[3].split('+').reduce((a,k)=>a|core[k],0)]});const fd=process.argv[4]==='-'?0:fs.openSync(process.argv[4],'w');
for(let i=0;i<+process.argv[3];i++){let k=0;for(const[a,b,x]of ks)if(i>=a&&i<b)k|=x;gb.setKeys(k);gb.frame();if(fd){const p=gb.lit();const o=Buffer.alloc(69120+288);for(let j=0;j<23040;j++){o[j*3]=p[j*4]*31/255+.5|0;o[1+j*3]=p[j*4+1]*31/255+.5|0;o[2+j*3]=p[j*4+2]*31/255+.5|0;}const oam=gb.memory('oam'),h=gb.memory('hram');Buffer.from(oam.slice(0,160)).copy(o,69120);Buffer.from(h.slice(0,127)).copy(o,69280);fs.writeSync(fd,o);}}})()

// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// build.js: puts the program and the pictures into one 4 MB cartridge. node build.js code.gbc out.gbc, see build.sh
'use strict';
const fs=require('fs'),B='baked',Rom=require('../../baked/rom.js'),groups=JSON.parse(fs.readFileSync('groups.json'));
const code=fs.readFileSync(process.argv[2]); if(code.subarray(0x4000).some(v=>v!==0&&v!==255))throw new Error('the program has to fit into bank 0');
const rom=new Uint8Array(0x400000),n=groups.reduce((a,g)=>a+g.length,0),NG=groups.length,START=+fs.readFileSync('program/places.h','utf8').match(/START_MOMENT (\d+)/)[1],DARK=7,LB=Math.ceil((n+DARK)/7); rom.set(code.subarray(0,0x4000)); let used=(1+NG+2*LB+2)*0x4000; if(used>rom.length)throw new Error('too big');
const attributes=(t,at,cols,bank,base)=>{ // 18 rows of 32. For the first picture two columns more on the sides, turned copies, for when the water moves
  for(let r=0;r<18;r++)for(let c=0;c<32;c++){let v=bank; if(c<cols)v|=t[at+r*cols+c]; else if(cols===20&&c===20)v|=t[at+r*20+19]|0x20; else if(cols===20&&c===31)v|=t[at+r*20]|0x20; rom[base+r*32+c]=v;}};
groups.forEach((ids,g)=>{
  const base=(1+g)*0x4000,a=fs.readFileSync(`${B}/${g}.a.tiles`),b=fs.readFileSync(`${B}/${g}.b.tiles`); rom.set(a.subarray(0,5760),base); attributes(a,5760,20,0,base+5760); rom.set(b.subarray(0,6048),base+0x18C0); attributes(b,6048,21,8,base+0x18C0+6048);
  ['a','b'].forEach((k,w)=>{const l=fs.readFileSync(`${B}/${g}.${k}.looks`); ids.forEach((id,i)=>rom.set(l.subarray(i*2336,i*2336+2336),(1+NG+w*LB+Math.floor(id/7))*0x4000+id%7*2336));});
});
// after the title the light comes up in seven steps: the colors of the first moment, darker
for(let w=0;w<2;w++){const at=id=>(1+NG+w*LB+Math.floor(id/7))*0x4000+id%7*2336; for(let k=0;k<DARK;k++)for(let i=0;i<2336;i+=2){const c=rom[at(START)+i]|rom[at(START)+i+1]<<8,f=((k+1)/8)**1.4,v=[0,5,10].reduce((a,q)=>a|Math.round((c>>q&31)*f)<<q,0); rom[at(n+k)+i]=v&255; rom[at(n+k)+i+1]=v>>8;}}
rom.set(fs.readFileSync('program/sprites.bin'),0x4000+0x3300);
// the title: tiles and the last four sets of colors in one bank, the first seven in the next
const T=1+NG+2*LB,t=fs.readFileSync('../title/baked/firefly.looks'); rom.set(fs.readFileSync('../title/baked/firefly.tiles'),T*0x4000); rom.set(t.subarray(7*2336),T*0x4000+0x1800); rom.set(t.subarray(0,7*2336),(T+1)*0x4000);
Rom.header(rom,'FIREFLY'); fs.writeFileSync(process.argv[3],rom); console.log(process.argv[3],rom.length,'bytes, used',used);

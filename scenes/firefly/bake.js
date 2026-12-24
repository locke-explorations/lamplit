// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// node bake.js [groups...]: every group of places becomes two pictures' tiles, <group>.a.tiles and .b.tiles, and their colors for each place, .looks.
// steady: how much the two pictures are held to the same brightness, against flicker. More of it costs smoothness
'use strict';
const fs=require('fs'),{fork}=require('child_process'),G=require('./two-pictures.js'),groups=JSON.parse(fs.readFileSync('groups.json')),dir=process.env.OUT||'baked',opt=Object.assign({tries:4,rounds:160,axes:15,keep:1,late:0,steady:1},JSON.parse(process.env.OPT||'{}'));
if(process.argv[2]!=='one'){
  fs.mkdirSync(dir,{recursive:true});const todo=(process.argv.length>2?process.argv.slice(2).map(Number):groups.map((_,i)=>i)).filter(g=>process.env.AGAIN||!fs.existsSync(`${dir}/${g}.done`));
  const go=()=>{if(todo.length)fork(__filename,['one',String(todo.shift())]).on('exit',c=>{if(c)process.exit(c);go();});};for(let i=0;i<4;i++)go();
}else{
  const g=+process.argv[3],f=fs.openSync(process.env.WORK+'/looks.u8','r'),ids=groups[g],looks=ids.map(i=>{const b=Buffer.alloc(69120);fs.readSync(f,b,0,69120,i*69120);return Float32Array.from(b,v=>v/255);});
  const n=Math.min(14,looks.length),on=[...new Set(Array.from({length:n},(_,i)=>Math.round(i*(looks.length-1)/(n-1))))],t=Date.now();
  const two=G.bakeTwin(looks,Object.assign({},opt,{}),on);
  two.forEach((b,k)=>{
    const cols=b.shift?21:20,o=new Uint8Array(cols*18*17);
    for(let c=0;c<cols*18;c++)for(let y=0;y<8;y++)for(let x=0;x<8;x++){const X=(c%cols)*8+x-b.shift,Y=Math.floor(c/cols)*8+y,v=X<0||X>159?b.dots[Y*160+Math.min(159,Math.max(0,X))]:b.dots[Y*160+X];if(v&1)o[c*16+y*2]|=0x80>>x;if(v&2)o[c*16+y*2+1]|=0x80>>x;}
    o.set(b.tile,cols*18*16);fs.writeFileSync(`${dir}/${g}.${'ab'[k]}.tiles`,o);
    fs.writeFileSync(`${dir}/${g}.${'ab'[k]}.looks`,Buffer.concat(looks.map((_,i)=>Buffer.from(G.colors(b,i)))));
  });
  fs.writeFileSync(`${dir}/${g}.done`,'');console.log('group',g,looks.length,'looks',((Date.now()-t)/1000).toFixed(0),'s');
}

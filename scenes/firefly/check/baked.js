// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// what a console should show for a moment, worked out from the stored tiles and colors alone. picture(moment, 'a' or 'b'): 160 x 144 colors of 15 bits
// node baked.js folder: writes them all as <group>.<a|b>.rgb, for flicker.py
'use strict';
const fs=require('fs'),path=require('path'),H=path.join(__dirname,'..'),groups=JSON.parse(fs.readFileSync(H+'/groups.json')),where=[],files={};
groups.forEach((g,k)=>g.forEach((id,i)=>where[id]=[k,i]));
const file=n=>files[n]||(files[n]=fs.readFileSync(`${H}/baked/${n}`));
function picture(id,k){
  const [g,i]=where[id],t=file(`${g}.${k}.tiles`),l=file(`${g}.${k}.looks`),cols=k==='a'?20:21,shift=k==='a'?0:4,o=new Uint16Array(23040);
  for(let y=0;y<144;y++){ const b=y>>1; for(let x=0;x<160;x++){ const c=(y>>3)*cols+(x+shift>>3),at=c*16+(y&7)*2,bit=7-(x+shift&7),v=(t[at]>>bit&1)|(t[at+1]>>bit&1)<<1,p=t[cols*18*16+c],set=p>>2,step=(set===(b&1)?b:b-1)+1,w=i*2336+step*32+(p&3)*8+v*2; o[y*160+x]=l[w]|l[w+1]<<8; } }
  return o;
}
module.exports={picture,where,groups};
if(require.main===module) groups.forEach((g,n)=>{ for(const k of 'ab') fs.writeFileSync(path.join(process.argv[2],`${n}.${k}.rgb`),Buffer.concat(g.map(id=>{const p=picture(id,k),o=Buffer.alloc(69120); p.forEach((v,i)=>{for(let q=0;q<3;q++)o[i*3+q]=Math.round((v>>5*q&31)*255/31);}); return o;}))); });

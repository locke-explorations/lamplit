// SPDX-License-Identifier: GPL-3.0-only
// node sb.js rom.gbc pictures keys out.u16 out.mask: the same for SameBoy, plus which dots belong to a sprite
const fs=require('fs');const [,,rom,n,keys,out,mask]=process.argv,list=(keys||'').split(',').filter(k=>k.includes(':')).map(k=>k.split(':'));
require('../../../emulator/core/lightcore.js')().then(core=>{const gb=core({light:true});gb.load(new Uint8Array(fs.readFileSync(rom)),1);const f=fs.openSync(out,'w');
for(let i=0;i<+n;i++){let k=0;for(const [a,l,b] of list)if(i>=+a&&i<+a+ +l)k|=core[b];gb.setKeys(k);gb.frame();const p=Uint16Array.from(gb.pixels(),v=>v&32767);fs.writeSync(f,Buffer.from(p.buffer));}});

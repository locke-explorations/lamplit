// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// node stills.js rom.gbc out.rgb mix|plain n1,n2,...: single pictures, mix: averaged with the one before
const fs=require('fs');const [,,rom,out,mix,list]=process.argv,at=list.split(',').map(Number);
require('../../../emulator/core/lightcore.js')().then(core=>{const gb=core({light:true});gb.load(new Uint8Array(fs.readFileSync(rom)),1);const f=fs.openSync(out,'w');let was=null;const want=new Set(at),max=Math.max(...at);
for(let n=0;n<=max;n++){gb.frame();if(!want.has(n)&&!want.has(n+1))continue;const p=Uint8Array.from(gb.lit());if(want.has(n)){const o=Buffer.alloc(69120);for(let i=0,j=0;i<92160;i+=4)for(let q=0;q<3;q++,j++)o[j]=mix==='mix'&&was?(p[i+q]+was[i+q]+1)>>1:p[i+q];fs.writeSync(f,o);}was=p;}});

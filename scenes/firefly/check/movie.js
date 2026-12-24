// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// node movie.js rom.gbc from to mix|plain keys light > raw RGB24 160x144 to stdout, sound (float32 stereo 48 kHz) to the file in SOUND
const fs=require('fs');const [,,rom,from,to,mix,keys,light]=process.argv;const list=(keys||'').split(',').filter(k=>k.includes(':')).map(k=>k.split(':'));
require('../../../emulator/core/lightcore.js')().then(core=>{const gb=core({light:light!=='nolight'});gb.load(new Uint8Array(fs.readFileSync(rom)),1);const snd=process.env.SOUND?fs.openSync(process.env.SOUND,'w'):0;let was=null;
for(let n=0;n<+to;n++){let k=0;for(const [a,l,b] of list)if(n>=+a&&n<+a+ +l)k|=core[b];gb.setKeys(k);gb.frame();const s=gb.sound();if(n<+from-1)continue;const p=Uint8Array.from(gb.lit());if(n>=+from){const o=Buffer.alloc(69120);for(let i=0,j=0;i<92160;i+=4)for(let q=0;q<3;q++,j++)o[j]=mix==='mix'&&was?(p[i+q]+was[i+q]+1)>>1:p[i+q];fs.writeSync(1,o);if(snd)fs.writeSync(snd,Buffer.from(s.buffer,s.byteOffset,s.byteLength));}was=p;}});

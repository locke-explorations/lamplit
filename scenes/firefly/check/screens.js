// SPDX-License-Identifier: GPL-3.0-only
// node screens.js rom.gbc from to [keys]: plays the cartridge in SameBoy and compares every picture, dot by dot, with the one that was baked.
// keys: "frame:length:BUTTON,..." or RANDOM. Dots under sprites are left out, and the seven darker steps after the title. Prints the pictures with wrong dots.
'use strict';
const fs=require('fs'),S=require('./state.js'),{picture,where,groups}=require('./baked.js'),cache=new Map(),pic=(id,k)=>{const n=id+k; if(!cache.has(n)){if(cache.size>60)cache.clear(); cache.set(n,picture(id,k));} return cache.get(n);};
const [,,rom,from,to,keys]=process.argv,NG=groups.length,LB=+fs.readFileSync(__dirname+'/../program/places.h','utf8').match(/LOOKS_BANKS (\d+)/)[1];
require('../../../emulator/core/lightcore.js')().then(core=>{
  const gb=core({light:true}); gb.load(new Uint8Array(fs.readFileSync(rom)),+(process.env.SEED||1)); let was=null,bad=0,dots=0,seen=0,worst=0,only=[0,0,0],lines={},rnd=7,held=0,looks=new Set(),crowd=0,dark=0; const list=(keys||'').split(',').filter(Boolean).map(k=>k.split(':'));
  for(let n=0;n<+to;n++){
    let k=0; if(keys==='RANDOM'){ if(n%23===0){rnd=(rnd*1103515245+12345)&0x7fffffff;held=(rnd>>16)%3?0:[core.UP,core.DOWN,core.LEFT,core.RIGHT,core.UP|core.RIGHT,core.DOWN|core.LEFT|core.B,core.RIGHT|core.B,core.SELECT,core.A,core.START][(rnd>>8)%10];} k=held; } else for(const [a,l,b] of list) if(n>=+a&&n<+a+ +l)k|=core[b]; gb.setKeys(k);
    const shown=gb.frame(); if(n<+from-1)continue; const r=S.ram(gb),h=a=>r.h[a-0xFF80];
    if(was&&!shown){ const p=was,mode=p.h[0x78],last=p.h[0x7B],b=mode===0?last===0:mode===2,bank=p.h[b?0x73:0x72]-1-NG-(b?LB:0),at=p.h[b?0x76:0x74]|p.h[b?0x77:0x75]<<8,id=bank*7+(at-0x4000)/2336; if(!where[id]||id%1){was=null;dark++;continue;} const want=pic(id,b?'b':'a'),px=gb.pixels(),lb=gb.labels(); let wrong=0; only[mode]++; looks.add(id+(b?'b':'a'));
      for(let y=0;y<144;y++){ let sh=0; if(y>=80&&y<112){sh=r.w[0x600+(y-80>>1)+(b?64:0)]-(b?4:0); if(sh>128)sh-=256;}
        for(let x=0;x<160;x++){ const i=y*160+x; if(lb[i]&32)continue; const X=x+sh; if(X<0||X>159)continue; if((px[i]&32767)!==want[y*160+X]){wrong++;lines[y]=(lines[y]||0)+1;} } }
      seen++; if(wrong){bad++;dots+=wrong;if(wrong>worst)worst=wrong;if(bad<13)console.log('picture',n,'moment',id,b?'second':'first','mode',mode,'stage',p.h[0x79],'wrong dots',wrong);} }
    const oam=gb.memory('oam'); for(let y=0;y<144;y+=2){let c=0;for(let i=0;i<160;i+=4){const t=oam[i]-16;if(y>=t&&y<t+16&&oam[i+1]>0&&oam[i+1]<168)c++;}if(c>crowd)crowd=c;}
    was={h:Buffer.from(r.h),w:Buffer.from(r.w.subarray(0,0x1000))};
  }
  console.log(seen,'pictures, (left out, the light still comes up:',dark,')',bad,'with wrong dots,',dots,'dots, worst',worst,'| turns, first only, second only:',only.join(' '),'| looks seen',looks.size,'| most sprites on a line',crowd,'| lines',JSON.stringify(Object.entries(lines).sort((a,b)=>b[1]-a[1]).slice(0,8)));
});

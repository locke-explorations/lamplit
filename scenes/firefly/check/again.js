// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// node again.js rom.gbc seed pictures: random buttons from the very start, then all four buttons together. After that it has to run like just switched on, picture for picture, also through the end and round again.
// Then the pause: the picture holds, the sound stops, and it goes on where it was.
'use strict';
const fs=require('fs');const [,,rom,seed,n]=process.argv,data=new Uint8Array(fs.readFileSync(rom)),same=(a,b)=>{for(let i=0;i<a.length;i++)if((a[i]^b[i])&32767)return false;return true;};
require('../../../emulator/core/lightcore.js')().then(core=>{
  const make=s=>{const g=core({light:true});g.load(data,s);return g;},go=(g,k)=>{g.setKeys(k);g.frame();},all=core.A|core.B|core.SELECT|core.START,K=[core.UP,core.DOWN,core.LEFT,core.RIGHT,core.B,core.A,core.SELECT,core.START]; let r=+seed*7919+1,k=0;
  const a=make(+seed);for(let i=0;i<+n;i++){if(i%11===0){r=(r*1103515245+12345)&0x7fffffff;k=(r>>16)&(r>>8)&255;k=K.reduce((s,v,j)=>k>>j&1?s|v:s,0);if((k&all)===all)k&=~core.START;}go(a,k);}
  for(let i=0;i<4;i++)go(a,all); const b=make(1); let lead=null; const A=[],B=[]; for(let i=0;i<700;i++){go(a,0);A.push(a.pixels().slice());go(b,0);B.push(b.pixels().slice());}
  for(let s=-60;s<=60&&lead===null;s++)if([400,433,500,571].every(i=>same(A[i],B[i+s])))lead=s; if(lead===null){console.log('seed',seed,'NOT like just switched on');process.exit(1);}
  for(let i=0;i<lead;i++)go(b,0);for(let i=0;i<-lead;i++)go(a,0); let bad=0;for(let i=0;i<+(process.env.LONG||4200);i++){go(a,0);go(b,0);if(!same(a.pixels(),b.pixels()))bad++;}
  // the pause, at a random moment. b waits, a goes on with it
  const wait=(r>>4)%300;for(let i=0;i<wait;i++)go(a,0); go(a,core.START);go(a,core.START);for(let i=0;i<30;i++)go(a,0); a.sound(); const s0=a.pixels().slice();go(a,0);const s1=a.pixels().slice();let moved=0,loud=0;for(let i=0;i<200;i++){go(a,0);const p=a.pixels();if(!same(p,s0)&&!same(p,s1))moved++;const q=a.sound();let lo=9,hi=-9;for(const v of q){if(v<lo)lo=v;if(v>hi)hi=v;}loud=Math.max(loud,hi-lo);}
  go(a,core.START);go(a,core.START);let after=0;for(let i=0;i<300;i++){go(a,0);const p=a.pixels();if(!same(p,s0)&&!same(p,s1))after++;}
  console.log('seed',seed,'| after',n,'pictures with random buttons and a restart: starts',lead,'pictures apart,',bad,'of the next pictures differ | pause: moved in',moved,'of 200, loudest',loud.toFixed(4),', then goes on:',after>250);
});

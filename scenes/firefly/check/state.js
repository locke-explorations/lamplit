// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 locke-explorations
// state.js: work memory of a running game, out of the emulator's save state. sym(map) gives the addresses
const fs=require('fs');
exports.sym=f=>{const m={}; for(const l of fs.readFileSync(f,'utf8').split('\n')){ const q=l.match(/^\s*(?:DEF\s+)?_?(?:0x)?([0-9A-Fa-f]{4,8})\s+_?(\w+)/)||l.match(/DEF _(\w+) 0x([0-9A-Fa-f]+)/); if(q){ if(l.startsWith('DEF')) m[q[1]]=parseInt(q[2],16)&0xffff; else m[q[2]]=parseInt(q[1],16)&0xffff; } } return m };
exports.ram=gb=>{ const s=Buffer.from(gb.saveState()); let p=s.readUInt32LE(s.length-8); if(s.toString('latin1',s.length-4)!='BESS') throw 'no BESS';
 for(;;){ const id=s.toString('latin1',p,p+4),n=s.readUInt32LE(p+4); if(id=='CORE'){ const c=p+8,sz=s.readUInt32LE(c+0x98),o=s.readUInt32LE(c+0x9C),hs=s.readUInt32LE(c+0xB8),ho=s.readUInt32LE(c+0xBC); return {w:s.subarray(o,o+sz),bank:s[c+0x18+0x70]&7||1,h:s.subarray(ho,ho+hs)} } if(id=='END ') throw 'no CORE'; p+=8+n; } };
exports.at=(r,a,bank)=>a>=0xFF80?r.h[a-0xFF80]:a<0xD000?r.w[a-0xC000]:r.w[(bank||1)*0x1000+a-0xD000];

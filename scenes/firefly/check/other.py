# SPDX-License-Identifier: GPL-3.0-only
"""python3 other.py core_libretro.so rom.gbc pictures keys out.u16: plays the cartridge in another emulator (libretro) and stores every picture as 15-bit colors.
keys: "frame:length:BUTTON,...", or nothing"""
import sys,ctypes as C,numpy as np
so,rom,n,keys,out=sys.argv[1:6]; n=int(n); L=C.CDLL(so); f=open(out,'wb'); fmt=[0]; last=[None]; now=[0]; hold=[]
ID=dict(B=0,SELECT=2,START=3,UP=4,DOWN=5,LEFT=6,RIGHT=7,A=8); keys=[(int(a),int(a)+int(b),ID[k]) for a,b,k in (x.split(':') for x in keys.split(',') if x)]
OPT={b'gambatte_gbc_color_correction':b'disabled',b'gambatte_mix_frames':b'disabled',b'gambatte_gb_hwmode':b'GBC',b'mgba_color_correction':b'OFF',b'mgba_interframe_blending':b'OFF',b'mgba_gb_model':b'Game Boy Color',b'mgba_skip_bios':b'ON',b'mgba_frameskip':b'0'}
class Var(C.Structure): _fields_=[('k',C.c_char_p),('v',C.c_char_p)]
class Game(C.Structure): _fields_=[('path',C.c_char_p),('data',C.c_void_p),('size',C.c_size_t),('meta',C.c_char_p)]
ENV=C.CFUNCTYPE(C.c_bool,C.c_uint,C.c_void_p); VID=C.CFUNCTYPE(None,C.c_void_p,C.c_uint,C.c_uint,C.c_size_t); AUD=C.CFUNCTYPE(None,C.c_int16,C.c_int16); AUB=C.CFUNCTYPE(C.c_size_t,C.c_void_p,C.c_size_t); POLL=C.CFUNCTYPE(None); INP=C.CFUNCTYPE(C.c_int16,C.c_uint,C.c_uint,C.c_uint,C.c_uint)
tmp=C.create_string_buffer(b'/tmp')
def env(cmd,p):
    cmd&=0xFFFF
    if cmd==10: fmt[0]=C.cast(p,C.POINTER(C.c_int))[0]; return True
    if cmd==15:
        v=C.cast(p,C.POINTER(Var))[0]
        if v.k in OPT: C.cast(p,C.POINTER(Var))[0].v=OPT[v.k]; return True
        return False
    if cmd in (9,31): C.cast(p,C.POINTER(C.c_void_p))[0]=C.addressof(tmp); return True
    if cmd==3: C.cast(p,C.POINTER(C.c_bool))[0]=True; return True
    if cmd==17: C.cast(p,C.POINTER(C.c_bool))[0]=False; return True
    return False
def vid(d,w,h,pitch):
    if not d: 
        if last[0] is not None: last[0].tofile(f)
        return
    b=np.ctypeslib.as_array(C.cast(d,C.POINTER(C.c_uint8)),(h*pitch,)).reshape(h,pitch)
    if fmt[0]==1: a=b.view(np.uint32)[:,:w]; r,g,q=a>>19&31,a>>11&31,a>>3&31
    else:
        a=b.view(np.uint16)[:,:w].astype(np.uint32)
        if fmt[0]==2: r,g,q=a>>11,a>>6&31,a&31
        else: r,g,q=a>>10&31,a>>5&31,a&31
    y,x=(h-144)//2,(w-160)//2; last[0]=(r|g<<5|q<<10).astype(np.uint16)[y:y+144,x:x+160]; last[0].tofile(f)
cb=[ENV(env),VID(vid),AUD(lambda l,r:None),AUB(lambda d,k:k),POLL(lambda:None),INP(lambda p,d,i,k:int(any(a<=now[0]<b and k==q for a,b,q in keys)) if d&255==1 and k<16 else 0)]
for name,c in zip(('environment','video_refresh','audio_sample','audio_sample_batch','input_poll','input_state'),cb): getattr(L,'retro_set_'+name)(c)
data=open(rom,'rb').read(); buf=C.create_string_buffer(data,len(data)); g=Game(rom.encode(),C.addressof(buf),len(data),None); L.retro_init(); L.retro_load_game.restype=C.c_bool; assert L.retro_load_game(C.byref(g))
for i in range(n): now[0]=i; L.retro_run()
print(so.split('/')[-1],n,'pictures, format',fmt[0])

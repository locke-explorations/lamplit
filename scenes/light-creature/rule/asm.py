# SPDX-License-Identifier: GPL-3.0-only
# a very small assembler for the Game Boy: only the instructions the generated code needs. Counts bytes, resolves jumps
class Asm:
    R=dict(b=0,c=1,d=2,e=3,h=4,l=5,m=6,a=7); RR=dict(bc=0,de=1,hl=2,sp=3,af=3)
    def __init__(s,org): s.org=org; s.o=bytearray(); s.lab={}; s.fix=[]
    def pc(s): return s.org+len(s.o)
    def b(s,*v): s.o+=bytes(x&255 for x in v)
    def L(s,n): assert n not in s.lab,n; s.lab[n]=s.pc()
    def ld(s,d,r): s.b(0x40|s.R[d]<<3|s.R[r])
    def ldi(s,d,n): s.b(6|s.R[d]<<3,n)
    def ldw(s,rr,n): s.b(1|s.RR[rr]<<4,n,n>>8)
    def lda(s,rr): s.b({'bc':0x0A,'de':0x1A,'hl+':0x2A,'hl-':0x3A}[rr])
    def sta(s,rr): s.b({'bc':0x02,'de':0x12,'hl+':0x22,'hl-':0x32}[rr])
    def inc(s,r): s.b(4|s.R[r]<<3)
    def dec(s,r): s.b(5|s.R[r]<<3)
    def incw(s,rr): s.b(3|s.RR[rr]<<4)
    def addhl(s,rr): s.b(9|s.RR[rr]<<4)
    def alu(s,op,r): s.b(0x80|'add adc sub sbc and xor or cp'.split().index(op)<<3|s.R[r])
    def alui(s,op,n): s.b(0xC6|'add adc sub sbc and xor or cp'.split().index(op)<<3,n)
    def rl(s,r): s.b(0xCB,0x10|s.R[r])
    def swap(s,r): s.b(0xCB,0x30|s.R[r])
    def srl(s,r): s.b(0xCB,0x38|s.R[r])
    def rra(s): s.b(0x1F)
    def rrca(s): s.b(0x0F)
    def rlca(s): s.b(0x07)
    def ldhr(s,n): s.b(0xF0,n)      # ldh a,(n)
    def ldhw(s,n): s.b(0xE0,n)      # ldh (n),a
    def ldaa(s,n): s.b(0xFA,n,n>>8)
    def staa(s,n): s.b(0xEA,n,n>>8)
    def push(s,rr): s.b(0xC5|s.RR[rr]<<4)
    def pop(s,rr): s.b(0xC1|s.RR[rr]<<4)
    def ret(s,c=None): s.b(0xC9 if c is None else 0xC0|'nz z nc c'.split().index(c)<<3)
    def jp(s,t,c=None): s.b(0xC3 if c is None else 0xC2|'nz z nc c'.split().index(c)<<3); s.fix.append((len(s.o),t,2)); s.b(0,0)
    def call(s,t,c=None): s.b(0xCD if c is None else 0xC4|'nz z nc c'.split().index(c)<<3); s.fix.append((len(s.o),t,2)); s.b(0,0)
    def jr(s,t,c=None): s.b(0x18 if c is None else 0x20|'nz z nc c'.split().index(c)<<3); s.fix.append((len(s.o),t,1)); s.b(0)
    def done(s):
        for at,t,n in s.fix:
            v=t if isinstance(t,int) else s.lab[t]
            if n==2: s.o[at]=v&255; s.o[at+1]=v>>8
            else:
                d=v-(s.org+at+1); assert -128<=d<128,(t,d); s.o[at]=d&255
        return bytes(s.o)

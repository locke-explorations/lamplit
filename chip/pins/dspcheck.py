# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# every multiplier block: the settings its cells ask for (left-out ones at Gowin's own default) against the ones read
# back from the file. dspcheck.py file.fs layout.json
import sys,json,re

def gow(src,t):
    m=re.search(r'\nmodule %s\b(.*?)\nendmodule'%t,src,re.S)
    return {k:v.strip().strip('"') for k,v in re.findall(r'parameter\s+(?:\[[^\]]*\]\s*)?(\w+)\s*=\s*([^;,\n]+)',m[1])}

def num(v):
    m=re.match(r"\d+'([bh])([0-9a-fA-F_]+)$",v)
    return str(int(m[2],2 if m[1]=='b' else 16)) if m else (str(int(v,2)) if re.fullmatch('[01]+',v) else v)

def check_cell(t,p,i,d):
    e=[]
    def ck(what,ok):
        if not ok: e.append(what)
    if t=='MULTALU27X18':
        ck('ALU',d.get('ALU')=='ENABLE'); ck('not 12x12',d.get('MULT12X12_EN')!='TRUE' and d.get('MULT12_1_EN')!='TRUE')
        for s in('C_SEL','P_SEL','A_SEL','ACC_SEL','CASI_SEL','P_ADDSUB','ADD_SUB_0','ADD_SUB_1'):
            dyn=p.get('DYN_'+s,'FALSE')=='TRUE'
            ck('DYN_'+s,(d.get('DYN_'+s)=='TRUE')==dyn)
            if not dyn: ck(s+' wanted '+p[s],(d.get(s)=='1')==(p[s]=='1'))
    else: ck('12x12',d.get('MULT12_1_EN' if i else 'MULT12X12_EN')=='TRUE')
    ck('reset mode',(d.get('MULT_RESET_MODE')=='ASYNC')==(p['MULT_RESET_MODE']=='ASYNC'))
    o=[d.get('O%dREG_CLK'%k) for k in ((0,1) if t=='MULTALU27X18' else (i,))]; ck('output register',all(o)==(p['OREG_CLK']!='BYPASS'))
    for a,b in(('AREG_CLK','A0REG_CLK'),('BREG_CLK','B0REG_CLK'),('PREG_CLK','P0REG_CLK')): ck(a,(d.get(b) is not None)==(p[a]!='BYPASS') or t=='MULT12X12')
    return e

def main():
    sys.path.insert(0,'.'); sys.path.insert(0,'APYCULA')
    from io_ import load,attrids,db,U
    with open('YOSYS_SHARE/yosys/gowin/cells_xtra_gw5a.v') as f: S=f.read()
    D={t:gow(S,t) for t in('MULTALU27X18','MULT12X12')}
    tb=load(sys.argv[1])[0]
    with open(sys.argv[2]) as f: M=json.load(f)['modules']
    M=max(M.values(),key=lambda m:len(m.get('cells',{})))
    inv={}
    for k,v in attrids.dsp_5a_attrvals.items(): inv.setdefault(v,k)
    def dec(r,c):
        o={}
        for k in range(3):
            tab=db.shortval.get(db[r,c+k].ttyp,{}).get('5A_DSP')
            if tab: o.update({a:inv.get(v,v) for a,v in U.parse_attrvals(tb[r,c+k],db.rev_logicinfo('5A_DSP'),tab,attrids.dsp_5a_attrids,'5A_DSP').items()})
        return o
    bad=0; n=0
    for name,c in M['cells'].items():
        t=c['type']
        if t not in D: continue
        n+=1; p={k:num(v) for k,v in D[t].items()}; p.update({k:num(v) for k,v in c['parameters'].items() if k in p})
        q=re.match(r'X(\d+)Y(\d+)/.*(\d)$',c['attributes']['NEXTPNR_BEL'])
        if not q: bad+=1; print('   ',name,c['attributes']['NEXTPNR_BEL'],['unexpected BEL']); continue
        x,y,i=int(q[1]),int(q[2]),int(q[3])
        e=check_cell(t,p,i,dec(y,x))
        if e: bad+=1; print('   ',name,c['attributes']['NEXTPNR_BEL'],e)
    print('multipliers',n,'as asked for',n-bad,'different',bad)

if __name__=='__main__':
    main()

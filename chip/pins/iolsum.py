# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# iolsum.py ours.fs names-regex: serializer settings, vendor against ours, grouped
import ast,collections,subprocess,sys
if len(sys.argv)<3:
    sys.exit('usage: iolsum.py ours.fs names-regex')
r=subprocess.run([sys.executable,'-I','./iol.py',sys.argv[1],sys.argv[2]],capture_output=True,text=True)
if r.returncode!=0:
    if r.stderr: sys.stderr.write(r.stderr)
    sys.exit(r.returncode)
t=r.stdout.split('\n')
g=collections.defaultdict(list)
for i in range(0,len(t)-2,3):
    v=ast.literal_eval(t[i+1].split('vendor',1)[1].strip()) or {}
    o=ast.literal_eval(t[i+2].split('ours',1)[1].strip()) or {}
    g[str({k:(v.get(k),o.get(k)) for k in sorted(set(v)|set(o),key=str) if v.get(k)!=o.get(k)})].append(t[i].split()[2]+' '+str(o.get('OUTMODE'))+'/'+str(o.get('INMODE')))
for k,v in g.items(): print(len(v),v,'\n   (vendor, ours):',k)

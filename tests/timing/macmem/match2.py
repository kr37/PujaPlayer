import subprocess,re
lib='/tmp/pp-stab/target-ios/aarch64-apple-ios/debug/libplayer37_desktop_lib.dylib'
p=subprocess.Popen(['xcrun','llvm-objdump','-d','--no-show-raw-insn','--section=__text',lib],stdout=subprocess.PIPE,text=True)
want={'write_piece':r'5files11write_piece$','append_at':r'5files9append_at$','append':r'5files6append$','write':r'5files5write$','write_replacing':r'5files15write_replacing$','closure':r'5files8fs_write00','offering_read':r'8offering4read$'}
calls={k:[] for k in want}; cur=None; start={}
for l in p.stdout:
    if l.endswith('>:\n'):
        a,n=l.split(' ',1); n=n[1:-3]; cur=next((k for k,r in want.items() if re.search(r,re.sub(r'B\w_$','',n)) or re.search(r,n)),None)
        if cur: start[cur]=int(a,16)
        continue
    m=re.match(r'\s*([0-9a-f]+):\s+bl\s+\S+\s*<?([^>]*)',l)
    if cur and m: calls[cur].append((int(m[1],16)+4,m[2]))
for k in want: print(k,hex(start.get(k,0)),len(calls[k]))
def ret(k,callee): return [a for a,t in calls[k] if re.search(callee,t)]
c=ret('closure','write_piece'); wp_a=ret('write_piece','9append_at'); wp_w=ret('write_piece','5files5write$'); aa=ret('append_at','6append$'); ap=ret('append','write_all'); w=ret('write','15write_replacing'); wr=ret('write_replacing','write_all')
print('rebuilt:', dict(c=c,wp_a=wp_a,wp_w=wp_w,aa=aa,ap=ap,w=w,wr=wr))
S=(2391844,1683796,1732116,1719256)
print('report, 87 samples: write_piece->x',S[2]-S[1],' x->y',S[3]-S[2]); print('report, 2 samples :',1718232-1683736,1700896-1718232,' branch gap in write_piece',1683796-1683736)
if wp_a and aa and ap: print('append path rebuilt  :',aa[0]-wp_a[0],ap[0]-aa[0],'closure',c[0]-wp_a[0] if c else None,'report',S[0]-S[1])
if wp_w and w and wr: print('write path rebuilt   :',w[0]-wp_w[0],wr[0]-w[0]); print('branch gap rebuilt:',wp_a[0]-wp_w[0])

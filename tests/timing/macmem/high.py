import json,subprocess,sys,time
R='/tmp/pp-stab/results/'; top=int(sys.argv[1]); end=time.time()+50; hi=None
while time.time()<end:
    m=json.loads(open(R+'mem.jsonl').readlines()[-1]); v=m.get('WebContent',0)
    if v>top:
        o=subprocess.run(['footprint',str(m['WebContent_pid'])],capture_output=True,text=True).stdout; top=v+40; hi=(v,o)
    time.sleep(.5)
if hi: print(hi[0]); print('\n'.join(hi[1].splitlines()[:14])); open(R+'snap-g-WebContent-%d.txt'%hi[0],'w').write(hi[1])

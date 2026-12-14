# Bilder laden: python3 dl.py cards.json <feld small|normal> <ordner> [ids.json]
import json, os, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
cards=json.load(open(sys.argv[1])); field=sys.argv[2]; out=sys.argv[3]; os.makedirs(out,exist_ok=True)
if len(sys.argv)>4:
    want=set(json.load(open(sys.argv[4]))); cards=[c for c in cards if c["id"] in want]
def one(c):
    p=f"{out}/{c['id']}.jpg"
    if os.path.exists(p) and os.path.getsize(p)>0: return 0
    for a in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(c[field],headers={"User-Agent":"mtg-scan-pack/1.0"}),timeout=60) as r: data=r.read()
            open(p,"wb").write(data); return 1
        except Exception: time.sleep(1+a*2)
    return -1
done=0
with ThreadPoolExecutor(16) as ex:
    for i,r in enumerate(ex.map(one,cards)):
        if r<0: done+=1
        if i%5000==0: print(i,len(cards),"fail",done,flush=True)
print("fertig",len(cards),"fail",done)

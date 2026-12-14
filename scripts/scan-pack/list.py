# Alle Papier-Drucke je Set per Scryfall-Suche (wie default-cards)
import json, sys, time, urllib.request, urllib.parse
UA={"User-Agent":"mtg-scan-pack/1.0","Accept":"application/json"}
def get(url):
    for a in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers=UA),timeout=60) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code==404: return {}
            time.sleep(2*(a+1))
        except Exception: time.sleep(2*(a+1))
    raise SystemExit("fail "+url)
out=sys.argv[1]
sets=[s for s in get("https://api.scryfall.com/sets")["data"] if not s.get("digital") and s.get("card_count",0)>0]
cards=[]
for i,s in enumerate(sets):
    url="https://api.scryfall.com/cards/search?"+urllib.parse.urlencode({"q":f"e:{s['code']} game:paper","unique":"prints","include_extras":"true","include_variations":"true","order":"set"})
    while url:
        d=get(url); time.sleep(0.11)
        for c in d.get("data",[]):
            faces=c.get("card_faces") or []
            iu=c.get("image_uris") or (faces[0].get("image_uris") if faces else None)
            if not iu: continue
            cards.append({"id":c["id"],"o":c.get("oracle_id") or (faces[0].get("oracle_id") if faces else None),"ill":c.get("illustration_id") or (faces[0].get("illustration_id") if faces else None),"name":c["name"],"set":c["set"],"n":c["collector_number"],"lang":c.get("lang"),"layout":c.get("layout"),"frame":c.get("frame"),"small":iu.get("small"),"normal":iu.get("normal"),"rel":c.get("released_at")})
        url=d.get("next_page") if d.get("has_more") else None
    if i%50==0: print(i,len(sets),len(cards),flush=True)
json.dump(cards,open(out,"w"))
print("done",len(cards))

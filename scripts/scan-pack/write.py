# Paket schreiben: python3 write.py <out-dir> → base/{meta.json,arts.bin,prints.bin}, proj.{json,bin}
import json, os, sys, uuid, numpy as np
out = sys.argv[1]; os.makedirs(f"{out}/base", exist_ok=True)
cards = json.load(open("cards.json"))
rids = json.load(open("db_ids.json")); DBq = np.load("db_int8.npy"); sc = np.load("db_scale.npy")
pj = np.load("proj.npz"); hashes = json.load(open("hashes.json"))
byid = {c["id"]: c for c in cards}
ill = lambda c: c["ill"] or c["id"]
art_of_ill = {ill(byid[i]): k for k, i in enumerate(rids)}
names = sorted({byid[i]["name"] for i in rids}); nidx = {n: k for k, n in enumerate(names)}
artName = [nidx[byid[i]["name"]] for i in rids]
prints = [c for c in cards if ill(c) in art_of_ill and hashes.get(c["id"])]
n, D = DBq.shape
meta = {"version": "v1", "dims": int(D), "arts": int(n), "prints": len(prints), "names": names, "artName": artName}
json.dump(meta, open(f"{out}/base/meta.json", "w"), separators=(",", ":"))
with open(f"{out}/base/arts.bin", "wb") as f:
    f.write(DBq.astype(np.int8).tobytes()); f.write(sc.astype("<f4").tobytes())
with open(f"{out}/base/prints.bin", "wb") as f:
    f.write(b"".join(uuid.UUID(c["id"]).bytes for c in prints))
    f.write(np.array([art_of_ill[ill(c)] for c in prints], dtype="<u4").tobytes())
    f.write(b"".join(bytes.fromhex(hashes[c["id"]]) for c in prints))
c_dim = pj["P1"].shape[1]
json.dump({"inDim": 1280, "regions": 9, "c": int(c_dim), "dims": int(D)}, open(f"{out}/proj.json", "w"))
with open(f"{out}/proj.bin", "wb") as f:
    for k in ["mu1", "P1", "mu2", "P2"]: f.write(pj[k].astype("<f4").tobytes())
print("Artworks", n, "Drucke", len(prints), "Namen", len(names))

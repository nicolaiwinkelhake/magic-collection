# Projektion lernen + testen (im Arbeitsordner, s. README).
# TRAIN=emb/qt TEST=emb/q TESTMETA=q/queries.json python3 learn.py <c> <D> [save] → Kanal-PCA (1280→c je Bereich), gelernte Weißung über Paare, PCA auf D, int8
import json, os, sys, numpy as np, collections
c_dim, D_dim = int(sys.argv[1]), int(sys.argv[2])
cards = {c["id"]: c for c in json.load(open("cards.json"))}
def load(prefix):
    ids = json.load(open(prefix + ".ids.json"))
    return ids, np.fromfile(prefix + ".sp.f32", dtype=np.float32).reshape(len(ids), 9, 1280)
rids, R = load(os.environ.get("REPS", "emb/reps"))
ridx = {i: k for k, i in enumerate(rids)}
ill = lambda i: cards[i]["ill"] or i
rep_of_ill = {ill(i): k for k, i in enumerate(rids)}
# 1) Kanal-PCA über DB-Bereiche (Stichprobe)
rng = np.random.default_rng(0)
S = R[rng.choice(len(R), 8000, replace=False)].reshape(-1, 1280)
mu1 = S.mean(0); w, V = np.linalg.eigh(np.cov((S - mu1).T)); P1 = V[:, ::-1][:, :c_dim].astype(np.float32)
def stage1(X):
    Y = ((X - mu1) @ P1).reshape(len(X), -1)
    return Y / np.linalg.norm(Y, axis=1, keepdims=True)
Rd = np.concatenate([stage1(R[i:i + 4000]) for i in range(0, len(R), 4000)])
# 2) Paare aus Trainingsbildern
tl = [load(p) for p in os.environ.get("TRAIN", "emb/qt").split(",")]
tids = sum((t[0] for t in tl), []); T = np.concatenate([t[1] for t in tl])
Tq = stage1(T); Td = Rd[[rep_of_ill[ill(i)] for i in tids]]
mu2 = Rd.mean(0)
Cs = np.cov((Tq - Td).T) + 1e-4 * np.eye(Tq.shape[1])
w, V = np.linalg.eigh(Cs); Pw = (V / np.sqrt(w)) @ V.T
Xw = (Rd[rng.choice(len(Rd), 20000, replace=False)] - mu2) @ Pw
w2, V2 = np.linalg.eigh(np.cov(Xw.T)); P2 = (Pw @ V2[:, ::-1][:, :D_dim]).astype(np.float32)
def stage2(Y):
    Z = (Y - mu2) @ P2
    return Z / np.linalg.norm(Z, axis=1, keepdims=True)
DB = stage2(Rd)
sc = np.abs(DB).max(1, keepdims=True) / 127; DBq = np.round(DB / sc).astype(np.int8)
DBf = DBq.astype(np.float32) * sc
qids, Q = load(os.environ.get("TEST", "emb/q")); Qf = stage2(stage1(Q))
qmeta = json.load(open(os.environ.get("TESTMETA", "q/queries.json")))
Sim = Qf @ DBf.T
res = collections.defaultdict(collections.Counter); mg = []
names = [cards[i]["name"] for i in rids]
for k, (qi, m) in enumerate(zip(qids, qmeta)):
    order = np.argpartition(-Sim[k], 50)[:50]; order = order[np.argsort(-Sim[k][order])]
    top = order[0]; okn = names[top] == cards[qi]["name"]
    other = next((j for j in order[1:] if names[j] != names[top]), order[-1])
    mg.append((Sim[k, top] - Sim[k, other], okn, Sim[k, top]))
    r = res[m["cond"]]; r["n"] += 1; r["name"] += okn; r["top5"] += any(names[j] == cards[qi]["name"] for j in order[:5]); r["top20"] += any(names[j] == cards[qi]["name"] for j in order[:20])
for cnd, r in res.items():
    print(f"{cnd:8s} n={r['n']} top1 {r['name']/r['n']:.1%}  top5 {r['top5']/r['n']:.1%}  top20 {r['top20']/r['n']:.1%}")
mg = np.array(mg)
for t in [0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2]:
    sel = mg[:, 0] >= t
    print(f"Vorsprung>={t}: angenommen {sel.mean():.1%}, falsch {int(((mg[:,1]==0)&sel).sum())}")
if len(sys.argv) > 3:
    np.savez("proj.npz", mu1=mu1, P1=P1, mu2=mu2, P2=P2)
    np.save("db_int8.npy", DBq); np.save("db_scale.npy", sc[:, 0].astype(np.float32))
    json.dump(rids, open("db_ids.json", "w"))

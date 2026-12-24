import re,json,os
from PIL import Image
R="/home/claude/guilded/mobile/"; P=R+"src/play/"; A=R+"assets/play/"
def load(f): return {k:tuple(map(int,v.split(","))) for k,v in re.findall(r'"([^"]+)": \[([\d, ]+)\]',open(P+f).read())}
M=load("atlas.ts");C=load("atlas-campaign.ts");F=load("atlas-foes.ts")
im={"M":Image.open(A+"atlas.png").convert("RGBA"),"C":Image.open(A+"atlas-campaign.png").convert("RGBA"),"F":Image.open(A+"atlas-foes-vale.webp").convert("RGBA")}
want=[]
def add(src,d,pref,px):
    for k,b in d.items():
        if any(k==p or (p.endswith("*") and k.startswith(p[:-1])) for p in pref): want.append((k,src,b,px))
add("M",M,["hero:mage_t2:*","fx:*","shot:*","shard:*","hz:slam","hz:fire","decal:crack","decal:bones"],2.5)
add("C",C,["m:meadow_wolf:l0","m:meadow_wolf:l1","m:meadow_wolf:r0","m:meadow_wolf:r1","m:candle_digger:l0","m:candle_digger:l1","m:candle_digger:r0","m:candle_digger:r1","m:bristle_boar:l0","m:bristle_boar:l1","m:bristle_boar:r0","m:bristle_boar:r1","m:thicket_bear:l0","m:thicket_bear:l1","m:thicket_bear:r0","m:thicket_bear:r1","m:digger_overseer:l0","m:digger_overseer:l1","m:digger_overseer:r0","m:digger_overseer:r1","env:pillar:vale","env:grave:vale","decal:grass","decal:stones","decal:flowers"],2)
add("F",F,["boss:gnashfang:*"],2)
# shelf pack
want.sort(key=lambda w:-w[2][3]); W=2048;x=y=h=0;pos=[]
for k,s,b,px in want:
    w,hh=b[2],b[3]
    if x+w+2>W: x=0;y+=h+2;h=0
    pos.append((k,s,b,px,x,y)); x+=w+2; h=max(h,hh)
H=y+h; out=Image.new("RGBA",(W,H)); J={}
for k,s,b,px,x,y in pos:
    out.paste(im[s].crop((b[0],b[1],b[0]+b[2],b[1]+b[3])),(x,y)); J[k]=[x,y,b[2],b[3],px]
os.makedirs("art",exist_ok=True); out.save("art/atlas.webp",quality=88,method=6); json.dump(J,open("art/atlas.json","w"),separators=(",",":"))
print(W,H,len(J),os.path.getsize("art/atlas.webp"))
bg=Image.new("RGBA",(W,H),(40,60,40,255)); bg.alpha_composite(out); bg.convert("RGB").save("/tmp/a.jpg")

B=R+"assets/"
def cp(src,dst,size=None,q=84):
    i=Image.open(B+src); i=i.convert("RGBA" if not src.endswith("jpg") else "RGB")
    if size: i.thumbnail(size)
    i.save("art/"+dst,quality=q,method=6)
for n in ["ember_bolt","chain_spark","frost_orbit","hourglass","winters_breath","kindled_mind","swift_boots"]: cp(f"play/icons/{n}.png",n+".webp")
for a,b in [("play/ui/kind-boss.webp","boss"),("play/ui/kind-gate.webp","gate"),("play/ui/kind-hold.webp","hold"),("play/ui/up-heat.webp","embers"),("play/ui/up-greed.webp","greed"),("play/ui/heat-hordes.webp","hordes"),("play/ui/slot-head.webp","heroes"),("play/ui/item-shoulders-pauldrons.webp","loot"),("play/ui/kind-hunt.webp","hunt")]: cp(a,b+".webp",(150,150))
cp("game/hub/hero-mage.webp","heromage.webp",None,90); cp("game/logo-en.png","logo.webp",(700,400)); cp("game/logo-fr.png","logofr.webp",(700,400))
for z in ["gloamwood","brightvale"]: cp(f"play/banners/{z}.jpg",z+".webp",None,80)
for p in ["gnashfang","old_grimjaw","tusker","waxwick","obsidra"]: cp(f"play/portraits/{p}.png","p_"+p+".webp",(160,160))

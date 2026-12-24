# /home/claude/page (hashed export) -> /home/claude/pub (few files): big files keep a plain name, small ones go in data packs.
import os,re,json,base64,io,shutil,sys
from PIL import Image
src,out=sys.argv[1:3]; shutil.rmtree(out,ignore_errors=True); os.makedirs(out)
js=[os.path.join(src,"_expo/static/js/web",f) for f in os.listdir(src+"/_expo/static/js/web")]
text={os.path.basename(f):open(f).read() for f in js}
refs=sorted({r for t in text.values() for r in re.findall(r'(?<!\\)"(\./assets/[^"\\]+)"',t)})
MIME={"png":"image/png","webp":"image/webp","jpg":"image/jpeg","mp3":"audio/mpeg","wav":"audio/wav","ttf":"font/ttf"}
name={};pack=[];big=[]
for i,r in enumerate(refs):
    p=os.path.join(src,r[2:])
    if not os.path.exists(p): continue
    data=open(p,"rb").read(); ext=p.rsplit(".",1)[1]
    if len(data)>450_000:
        short=os.path.basename(p).split(".")[0]+"."+ext; assert short not in big; big.append(short)
        shutil.copy(p,f"{out}/{short}"); name[r]=f'"./{short}"'
    else:
        if ext=="png":
            b=io.BytesIO(); Image.open(io.BytesIO(data)).convert("RGBA").save(b,"WEBP",quality=90,method=5)
            if b.tell()<len(data): data,ext=b.getvalue(),"webp"
        k=f"f{len(pack)}"; pack.append((k,MIME[ext],base64.b64encode(data).decode())); name[r]=f"self.TP.{k}"
packs=[];cur=[];n=0
for rec in pack:
    if n+len(rec[2])>7_500_000: packs.append(cur);cur=[];n=0
    cur.append(rec);n+=len(rec[2])
packs.append(cur)
sizes=[]
for i,p in enumerate(packs):
    f=f"{out}/pictures-{i+1}.json"; open(f,"w").write("[\n"+",\n".join(json.dumps(list(r)) for r in p)+"\n]\n"); sizes.append(os.path.getsize(f))
new={}
for b in text: new[b]=re.sub(r"-[0-9a-f]{32}\.js$",".js",b)
assert True
main=re.findall(r'src="\./_expo/static/js/web/([^"]+)"',open(src+"/index.html").read())[0]
seen=set()
for b,t in text.items():
    if b==main: new[b]="game.js"
    elif new[b]=="index.js": new[b]="extra.js"
for b,t in text.items():
    t=re.sub(r'(?<!\\)"(\./assets/[^"\\]+)"',lambda m:name.get(m.group(1),'""'),t)
    for o,q in new.items(): t=t.replace("./_expo/static/js/web/"+o,"./"+q)
    open(f"{out}/{new[b]}","w").write(t)
shutil.copy(src+"/canvaskit.wasm",out)
h=open(src+"/index.html").read()
h=re.sub(r'\s*<script src="[^"]*" defer></script>','',h)
h=re.sub(r"<!--.*?-->","",h,flags=re.S).replace('<meta httpEquiv="X-UA-Compatible" content="IE=edge" />','').replace("<!doctype html>","<!DOCTYPE html>")
h=h.replace("</style>","""
      #wait { position: fixed; inset: 0; display: grid; place-content: center; justify-items: center; gap: 14px; color: #ffe9b8; font: 700 18px/1.4 system-ui, sans-serif; text-align: center; padding: 24px; }
      #wait progress { width: 220px; accent-color: #ffb52e; }
    </style>""",1)
h=h.replace('<div id="root"></div>','<div id="root"></div>\n    <div id="wait"><span id="say">Loading Trash Pull</span><progress id="bar" max="1" value="0"></progress></div>\n'+'''    <script>
      // The game's small pictures and sounds come first, as addresses the game's own code reads (self.TP), then the game itself.
      const PACKS = %s, all = PACKS.reduce((n, p) => n + p[1], 0), got = PACKS.map(() => 0);
      self.TP = {};
      async function read([name], i) {
        const r = await fetch("./" + name);
        if (!r.ok) throw new Error(name + " " + r.status);
        const parts = [], reader = r.body.getReader();
        for (let c = await reader.read(); !c.done; c = await reader.read()) { parts.push(c.value); got[i] += c.value.length; document.getElementById("bar").value = got.reduce((a, b) => a + b, 0) / all; }
        for (const [key, type, data] of JSON.parse(await new Blob(parts).text())) {
          const raw = atob(data), bytes = new Uint8Array(raw.length);
          for (let n = 0; n < raw.length; n++) bytes[n] = raw.charCodeAt(n);
          self.TP[key] = URL.createObjectURL(new Blob([bytes], { type }));
        }
      }
      Promise.all(PACKS.map(read)).then(() => {
        const s = document.createElement("script");
        s.src = "./game.js"; s.onload = () => document.getElementById("wait").remove();
        s.onerror = () => { document.getElementById("say").textContent = "The game did not load. Close the page and open it again."; };
        document.body.append(s);
      }).catch(() => { document.getElementById("say").textContent = "The game did not load. Check the connection, then open the page again."; });
    </script>''' % json.dumps([[f"pictures-{i+1}.json",s] for i,s in enumerate(sizes)]))
open(out+"/index.html","w").write(h)
left=[r for t in os.listdir(out) if t.endswith(".js") for r in re.findall(r'\./(?:_expo|assets)/[^"]*',open(f"{out}/{t}").read())]
print("left",left[:5]); 
for f in sorted(os.listdir(out)): print(f,os.path.getsize(f"{out}/{f}"))
print(sum(os.path.getsize(f"{out}/{f}") for f in os.listdir(out)))

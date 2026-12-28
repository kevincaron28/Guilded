import os,sys,math,random
from PIL import Image,ImageDraw,ImageFont,ImageFilter,ImageChops,ImageEnhance
A='/home/claude/guilded/mobile/assets/play/'; P=A+'painted/'; OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True)
T=lambda s: ImageFont.truetype(A+'fonts/trash-pull-title.ttf',s)
B=lambda s,w='Bold': ImageFont.truetype(f'/usr/share/fonts/opentype/inter/Inter-{w}.otf',s)
cache={}
def art(n,size,rot=0,flip=False,tint=None,alpha=1.0):
    k=(n,size,rot,flip,tint,alpha)
    if k in cache: return cache[k]
    a=Image.open(P+n+'.png').convert('RGBA'); w,h=a.size
    if isinstance(size,tuple): a=a.resize(size,Image.LANCZOS)
    else: s=size/max(w,h); a=a.resize((max(1,int(w*s)),max(1,int(h*s))),Image.LANCZOS)
    if flip: a=a.transpose(Image.FLIP_LEFT_RIGHT)
    if tint:
        g=ImageEnhance.Brightness(a.convert('L')).enhance(1.35).convert('L'); c=Image.new('RGBA',a.size); 
        bands=[g.point(lambda v,t=t: min(255,int(v*t/255*1.0+max(0,v-190)*0.8))) for t in tint]; c=Image.merge('RGBA',(*bands,a.getchannel('A'))); a=c
    if rot: a=a.rotate(rot,expand=True,resample=Image.BICUBIC)
    if alpha<1: a.putalpha(a.getchannel('A').point(lambda v:int(v*alpha)))
    cache[k]=a; return a
def put(im,a,x,y): im.alpha_composite(a,(max(-10**6,int(x-a.width/2)),int(y-a.height/2))) if 0<=int(x-a.width/2) and 0<=int(y-a.height/2) and int(x-a.width/2)+a.width<=im.width and int(y-a.height/2)+a.height<=im.height else clipput(im,a,x,y)
def clipput(im,a,x,y):
    l=Image.new('RGBA',im.size); l.paste(a,(int(x-a.width/2),int(y-a.height/2))); im.alpha_composite(l)
def glow(im,x,y,r,col,a=0.7):
    s=128; g=Image.new('L',(s,s)); px=g.load()
    for i in range(s):
        for j in range(s):
            d=math.hypot(i-s/2,j-s/2)/(s/2); px[i,j]=int(255*a*max(0,1-d)**1.6)
    g=g.resize((int(2*r),int(2*r)),Image.BICUBIC); l=Image.new('RGBA',g.size,col+(255,)); l.putalpha(g); clipput(im,l,x,y)
def shadow(im,x,y,w): 
    l=Image.new('RGBA',im.size); ImageDraw.Draw(l).ellipse((x-w/2,y-w/7,x+w/2,y+w/7),fill=(0,0,0,110)); im.alpha_composite(l)
def num(im,x,y,t,s=34,col='white'): ImageDraw.Draw(im).text((x,y),t,font=T(s),fill=col,anchor='mm',stroke_width=4,stroke_fill='black')
def bolt(im,pts,col=(140,190,255)):
    l=Image.new('RGBA',im.size); d=ImageDraw.Draw(l); path=[]
    for (x0,y0),(x1,y1) in zip(pts,pts[1:]):
        n=max(3,int(math.hypot(x1-x0,y1-y0)/28))
        for i in range(n):
            f=i/n; j=0 if i==0 else 13; path.append((x0+(x1-x0)*f+random.uniform(-j,j),y0+(y1-y0)*f+random.uniform(-j,j)))
    path.append(pts[-1]); d.line(path,fill=col+(255,),width=14,joint='curve'); l=l.filter(ImageFilter.GaussianBlur(7)); im.alpha_composite(l); im.alpha_composite(l)
    d=ImageDraw.Draw(im); d.line(path,fill=(235,245,255,255),width=5,joint='curve')
W,SH=1080,900; CX,CY=540,470
def crowd(im,kinds,n,seed,inner=190,size=118,cond=None,hurt=None,skip=None):
    r=random.Random(seed); pts=[]; tries=0
    while len(pts)<n and tries<9000:
        tries+=1; x,y=r.uniform(-20,W+20),r.uniform(150,SH+10); d=math.hypot(x-CX,(y-CY)*1.1)
        if d<inner or any(math.hypot(x-a,y-b)<66 for a,b in pts) or (skip and skip(x,y)): continue
        pts.append((x,y))
    pts.sort(key=lambda p:p[1]); res=[]
    for i,(x,y) in enumerate(pts):
        k=kinds[r.randrange(len(kinds))]; st=('-hurt' if hurt and hurt(x,y) else r.choice(['','-walk','-atk'])); f=P+f'm-{k}{st}.png'; nm=f'm-{k}{st}' if os.path.exists(f) else f'm-{k}'
        shadow(im,x,y+size*.42,size*.6); put(im,art(nm,size,flip=x<CX and False or x>CX),x,y); res.append((x,y))
    return res
def scene(floor,seed):
    im=Image.new('RGBA',(W,SH)); f=Image.open(A+f'floor-{floor}.jpg').convert('RGBA').resize((640,640),Image.LANCZOS)
    for x in range(0,W,640):
        for y in range(0,SH,640): im.paste(f,(x,y))
    v=Image.new('RGBA',(W,SH),(0,0,0,70)); im.alpha_composite(v); return im
def hero(im,c,x=CX,y=CY,atk=True,size=196,flip=False): shadow(im,x,y+size*.45,size*.7); put(im,art(f'hero-{c}'+('-atk' if atk else ''),size,flip=flip),x,y)
def icon(spec,s=150,back=(30,34,60)):
    if isinstance(spec,str):
        return Image.open(A+f'icons/{spec}.png').convert('RGBA').resize((s,s),Image.LANCZOS)
    im=Image.new('RGBA',(300,300),(8,8,14,255)); glow(im,150,150,190,spec[0],1.0)
    for a in spec[1:]:
        n,size,rot,dx,dy,*t=a; put(im,art(n,size,rot,tint=t[0] if t else None),150+dx,150+dy)
    m=Image.new('L',(300,300)); ImageDraw.Draw(m).rounded_rectangle((6,6,294,294),44,fill=255); o=Image.new('RGBA',(300,300)); o.paste(im,(0,0),m); ImageDraw.Draw(o).rounded_rectangle((6,6,294,294),44,outline=(196,154,82),width=12); return o.resize((s,s),Image.LANCZOS)
def wrap(d,t,f,w):
    out=[];cur=''
    for x in t.split():
        n=(cur+' '+x).strip()
        if d.textlength(n,font=f)<=w: cur=n
        else: out.append(cur);cur=x
    out.append(cur); return [o for o in out if o]
def card(im,x,y,w,h,name,ic,txt,edge,tag,nt=33,big=False):
    d=ImageDraw.Draw(im); d.rounded_rectangle((x,y,x+w,y+h),30,fill=(26,18,30,245),outline=edge,width=8 if big else 6)
    f=B(20,'ExtraBold'); tw=d.textlength(tag,font=f)+34; d.rounded_rectangle((x+w/2-tw/2,y,x+w/2+tw/2,y+36),12,fill=edge); d.text((x+w/2,y+18),tag,font=f,fill=(26,14,6),anchor='mm')
    im.alpha_composite(icon(ic,136),(int(x+w/2-68),int(y+50)))
    size=nt; lines=wrap(d,name,T(size),w-20)
    while max(d.textlength(l,font=T(size)) for l in lines)>w-16: size-=1
    for i,l in enumerate(lines[:2]): d.text((x+w/2,y+212+i*size*1.02+(0 if len(lines)>1 else size/2)),l,font=T(size),fill=(255,246,224),anchor='mm')
    f=B(23,'Medium'); 
    for i,l in enumerate(wrap(d,txt,f,w-24)): d.text((x+w/2,y+288+i*30),l,font=f,fill=(232,220,203),anchor='mm')
GOLD=(255,211,106)
def poster(cid,name,motto,pullname,pulltxt,cards,draw,col):
    random.seed(cid); s=draw(); H=100+SH+470+130+34; im=Image.new('RGBA',(W,H),(17,12,20,255)); im.paste(s,(0,100)); d=ImageDraw.Draw(im)
    d.rectangle((0,0,W,100),fill=(17,12,20)); d.text((34,52),name,font=T(62),fill=col,anchor='lm'); d.text((W-34,54),motto,font=B(30,'SemiBold'),fill=(255,240,214),anchor='rm')
    d.rectangle((0,100,W,104),fill=col); f=B(22,'Bold'); d.rounded_rectangle((W-196,SH+50,W-18,SH+88),14,fill=(0,0,0,170)); d.text((W-107,SH+69),'MOCK-UP',font=f,fill=(255,255,255,235),anchor='mm')
    y=100+SH+20
    d.rounded_rectangle((18,y,W-18,y+100),26,fill=(66,30,10),outline=(255,122,40),width=5); d.ellipse((34,y+8,118,y+92),fill=(255,106,26),outline=(255,224,138),width=4); d.text((76,y+51),'PULL!',font=T(25),fill=(255,248,224),anchor='mm')
    d.text((138,y+30),pullname,font=T(34),fill=(255,224,138),anchor='lm'); ff=28
    while d.textlength(pulltxt,font=B(ff,'Medium'))>W-175: ff-=1
    d.text((138,y+72),pulltxt,font=B(ff,'Medium'),fill=(255,240,214),anchor='lm')
    y+=122; w=(W-36-3*12)/4
    for i,(n,ic,t) in enumerate(cards): card(im,18+i*(w+12),y,w,438,n,ic,t,col if i==0 else GOLD,'SIGNATURE' if i==0 else 'CLASS',big=i==0)
    d.text((W/2,H-24),'Numbers are for a level 2 card (of 3). Not final: every class gets balanced before release.',font=B(22,'Medium'),fill=(170,158,170),anchor='mm')
    im.convert('RGB').save(f'{OUT}/{cid}.jpg',quality=88); print(cid)

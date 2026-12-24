from PIL import Image,ImageDraw,ImageFont
import os
O="/mnt/project-files/redesign/"; B="/mnt/project-files/polish/before-after/"
from PIL import ImageFont
F=lambda s: ImageFont.truetype("/tmp/skr.ttf",s)
BG=(13,4,22)
def lab(d,x,y,t,s=34,c=(243,226,184)): d.text((x,y),t,font=F(s),fill=c,anchor="mm")
# 1 home: today / new
h=Image.open(B+"hub-veteran.jpg"); now=h.crop((433,49,831,1757)); 
new=Image.open("/tmp/s9-home.jpg"); H=1380; n=new.resize((int(780*H/1688),H)); w=n.width
W=Image.new("RGB",(w*2+90,H+110),BG); d=ImageDraw.Draw(W); s=w/now.width; t=now.resize((w,int(now.height*s))); vis=t.crop((0,0,w,H)); W.paste(vis,(30,90)); W.paste(n,(w+60,90)); lab(d,30+w/2,46,"TODAY: a long page to scroll"); lab(d,60+w*1.5,46,"NEW: one screen, one button",34,(255,211,77)); W.save(O+"1-home.jpg",quality=86)
# 2 fight at 5 and 15 s
f=Image.open(B+"fight-later.jpg"); now=f.crop((432,47,832,759)); hh=1200; a=now.resize((int(400*hh/712),hh)); b=Image.open("/tmp/s2-t15.jpg"); b=b.resize((int(780*hh/1688),hh)); c=Image.open("/tmp/s11-pull.jpg").resize(b.size)
W=Image.new("RGB",(a.width+b.width+c.width+120,hh+110),BG); d=ImageDraw.Draw(W); x=30
for im,t,col in[(a,"TODAY, at 0:13",(243,226,184)),(b,"NEW, at 0:13",(255,211,77)),(c,"NEW: the PULL",(255,211,77))]: W.paste(im,(x,90)); lab(d,x+im.width/2,46,t,34,col); x+=im.width+30
W.save(O+"2-fight.jpg",quality=86)
# 3 the minute
S=[("t1","0:01 crowd at once"),("card","pick, no pause"),("boom","0:12 the PULL"),("t30","0:33 screen full"),("frenzy","0:53 boss + horde"),("result","1:00 next, in one tap")]
w=430;h2=int(w*1688/780); W=Image.new("RGB",(3*(w+24)+24,2*(h2+76)+20),BG); d=ImageDraw.Draw(W)
for i,(k,t) in enumerate(S): x=24+(i%3)*(w+24); y=70+(i//3)*(h2+76); W.paste(Image.open(f"/tmp/s9-{k}.jpg").resize((w,h2)),(x,y)); lab(d,x+w/2,y-32,t,30,(255,211,77))
W.save(O+"3-the-minute.jpg",quality=84)

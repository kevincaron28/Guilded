import sys
exec(open('/home/claude/lab/poster.py').read())
src=Image.open('/home/claude/guilded/mobile/store/trash-pull/screens/launch/5-level-up.jpg').convert('RGBA')
def hand(cards,col,tags):
    im=src.copy()
    for i,((n,ic,t),tag) in enumerate(zip(cards,tags)):
        x,y,w,h=[(24,974,333,486),(374,953,332,487),(723,974,333,486)][i]; d=ImageDraw.Draw(im); c=col if tag!='SPELL' else (255,138,74)
        d.rounded_rectangle((x,y,x+w,y+h),36,fill=(30,20,34,255),outline=c,width=9); f=B(28,'ExtraBold'); tw=d.textlength(tag,font=f)+44
        d.rounded_rectangle((x+w/2-tw/2,y,x+w/2+tw/2,y+58),18,fill=c); d.text((x+w/2,y+30),tag,font=f,fill=(26,14,6),anchor='mm'); im.alpha_composite(icon(ic,158),(int(x+w/2-79),int(y+76)))
        s=46
        while d.textlength(n,font=T(s))>w-30: s-=1
        d.text((x+w/2,y+278),n,font=T(s),fill=(255,246,224),anchor='mm')
        for k,l in enumerate(wrap(d,t,B(34,'SemiBold'),w-40)): d.text((x+w/2,y+350+k*42),l,font=B(34,'SemiBold'),fill=(238,228,212),anchor='mm')
    return im.crop((0,620,1080,1600))
w_=(150,60,20)
a=src.crop((0,620,1080,1600)); b=hand([('Wildfire','ember_seed','Fire spreads'),('Falling Star',(w_,('fx-shot-ember_bolt',280,-45,0,0)),'Stars hit heaps'),('Clear Mind','kindled_mind','+70% while unhurt')],(63,199,235),['MAGE ONLY']*3)
out=Image.new('RGB',(1080,2*980+2*92+24),(17,12,20)); d=ImageDraw.Draw(out)
d.text((30,48),'TODAY',font=T(54),fill=(255,150,120),anchor='lm'); d.text((1050,50),'The mage is offered the warrior’s own sword',font=B(33,'SemiBold'),fill=(255,240,214),anchor='rm'); out.paste(a.convert('RGB'),(0,92))
y=92+980+24; d.text((30,y+46),'PROPOSED',font=T(54),fill=(63,199,235),anchor='lm'); d.text((1050,y+48),'First hand: all mage, few words (mock-up)',font=B(33,'SemiBold'),fill=(255,240,214),anchor='rm'); out.paste(b.convert('RGB'),(0,y+92))
out.save(sys.argv[1]+'/mage-cards-today-and-proposed.jpg',quality=88)

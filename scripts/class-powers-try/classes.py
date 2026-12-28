exec(open('/home/claude/lab/poster.py').read())
def warrior():
    im=scene('cinder',1); 
    crowd(im,['cinder_imp','magma_hound','ash_cultist'],46,3,inner=205,hurt=lambda x,y: math.hypot(x-CX,y-CY)<330)
    glow(im,CX,CY,360,(255,120,40),.55)
    for i in range(4): put(im,art('fx-arc',(470,300),rot=90*i,tint=(255,150,50),alpha=.9),CX-math.sin(math.radians(90*i))*170,CY-math.cos(math.radians(90*i))*170)
    hero(im,'warrior'); 
    for x,y,t in [(300,300,'186'),(770,330,'186'),(250,560,'174'),(800,610,'192'),(560,190,'186')]: put(im,art('fx-hit',90),x,y+40); num(im,x,y,t,46,(255,214,90))
    return im
def paladin():
    im=scene('hollow_crown',2); glow(im,CX,CY,430,(255,205,90),.95); 
    put(im,art('fx-soak',600,alpha=.35),CX,CY+30); put(im,art('fx-levelup',640),CX,CY+30)
    for i in range(14):
        a=i*math.pi/7; l=Image.new('RGBA',im.size); ImageDraw.Draw(l).line((CX+230*math.cos(a),CY+30+230*math.sin(a),CX+230*math.cos(a),CY-90+230*math.sin(a)),fill=(255,232,150,120),width=16); im.alpha_composite(l.filter(ImageFilter.GaussianBlur(7)))
    crowd(im,['barrow_knight','hollow_wraith','bone_archer'],36,8,inner=250,hurt=lambda x,y: math.hypot(x-CX,y-CY)<320); hero(im,'paladin')
    for x,y,t in [(310,360,'48'),(760,350,'52'),(300,640,'48'),(790,620,'50')]: num(im,x,y,t,42,(255,236,150))
    num(im,CX,CY-150,'HALF HARM',34,(190,255,170)); return im
def hunter():
    im=scene('vale',3); c=crowd(im,['kerchief_thug','candle_digger','bristle_boar'],38,21,inner=215,skip=lambda x,y: 640<x<960 and 200<y<420)
    for x,y in [(330,650),(700,690),(450,730)]: put(im,art('fx-shot-caltrops',120),x,y)
    put(im,art('fx-shot-bone_spear',170,rot=150),330,330); hero(im,'hunter')
    glow(im,800,320,150,(255,255,255),.35); shadow(im,790,392,190); put(im,art('m-meadow_wolf-atk',250),790,315); put(im,art('fx-arc',(190,110),rot=-95),925,320); put(im,art('fx-hit',110),965,300); num(im,965,235,'100',52,(255,214,90)); num(im,790,190,'YOUR WOLF',30,(170,240,130)); return im
def rogue():
    im=scene('crypt',4); crowd(im,['crypt_rat','bone_archer','gloam_ghoul'],42,31,inner=220,skip=lambda x,y: abs((y-CY)-(x-CX)*.32)<95 and x<CX)
    for i,a in enumerate([.12,.2,.32,.48,.66]): put(im,art('hero-rogue-atk',196,alpha=a),CX-360+72*i,CY-115+23*i)
    glow(im,CX,CY,200,(190,90,255),.6); hero(im,'rogue')
    for i in range(9): a=-.62+i*.155; put(im,art('fx-shot-knives',112,rot=-math.degrees(a)),CX+(210+34*(i%2))*math.cos(a),CY+(210+34*(i%2))*math.sin(a))
    d=ImageDraw.Draw(im); d.rounded_rectangle((CX-110,CY+128,CX+110,CY+152),12,fill=(0,0,0,190)); d.rounded_rectangle((CX-106,CY+132,CX+92,CY+148),8,fill=(255,235,90)); num(im,CX,CY+182,'+94% SPEED',32,(255,244,104)); return im
def priest():
    im=scene('sunken_court',5); crowd(im,['hollow_wraith','bat','mirejaw'],38,41,inner=265,hurt=lambda x,y: math.hypot(x-CX,y-CY)<345)
    glow(im,CX,CY,380,(255,236,160),.8); put(im,art('fx-ring',640,tint=(255,226,140)),CX,CY); put(im,art('fx-bubble',300,tint=(255,240,190)),CX,CY)
    for i in range(6): a=i*math.pi/3+.3; put(im,art('fx-shot-frost_orbit',118,rot=-math.degrees(a+math.pi/2),tint=(255,222,120)),CX+215*math.cos(a),CY+215*math.sin(a))
    hero(im,'priest'); 
    for x,y,t in [(270,300,'396'),(810,300,'396'),(250,640,'396'),(830,660,'396')]: num(im,x,y,t,48,(255,240,170))
    return im
def shaman():
    im=scene('fen',6); c=crowd(im,['bog_lurker','moss_hulk','fen_hexer'],36,51,inner=205,skip=lambda x,y: any(math.hypot(x-a,y-b)<92 for a,b in [(300,330),(790,350),(560,740)]))
    tot=[(300,320),(790,340),(560,745)]
    for x,y in tot: glow(im,x,y,170,(70,140,255),.7)
    hero(im,'shaman')
    for (x,y) in tot:
        near=sorted(c,key=lambda p: math.hypot(p[0]-x,p[1]-y))[:4]
        for q in near: bolt(im,[(x,y-60),q])
        shadow(im,x,y+72,90); put(im,art('fx-shot-storm_totem',178),x,y); 
        for q in near[:2]: num(im,q[0],q[1]-52,'125',38,(170,215,255))
    bolt(im,[(CX+80,CY-60),tot[1],tot[0]]); return im
def mage():
    im=scene('frost',7); hx,hy=330,620; X,Y=700,330
    crowd(im,['rime_wolf','frost_wisp','rime_trapper'],48,61,inner=60,skip=lambda x,y: math.hypot(x-hx,y-hy)<165,hurt=lambda x,y: math.hypot(x-X,y-Y)<240)
    glow(im,X,Y,420,(255,110,30),1); put(im,art('fx-hz-slam',(560,440)),X,Y+30); put(im,art('fx-hz-breath',400),X,Y); glow(im,X,Y,170,(255,250,210),1)
    put(im,art('fx-shot-ember_bolt',(620,250),rot=235),X+150,Y-190); hero(im,'mage',hx,hy)
    for x,y,t in [(560,215,'420'),(860,300,'420'),(690,505,'420')]: num(im,x,y,t,62,(255,220,90))
    return im
def warlock():
    im=scene('blight',8); 
    for x,y in [(CX,CY+190),(300,620)]: put(im,art('fx-hz-puddle',230),x,y)
    c=crowd(im,['plaguebearer','stitched_brute','blight_gargoyle'],36,71,inner=205); sick=[p for i,p in enumerate(c) if p[0]>380][:17]
    for x,y in sick: glow(im,x,y,92,(120,255,40),.75)
    for (a,b) in zip(sick,sick[2:]): 
        if math.hypot(a[0]-b[0],a[1]-b[1])<230: bolt(im,[a,b],(110,240,60))
    hero(im,'warlock')
    for x,y in sick[::2]: num(im,x,y-58,'10',34,(190,255,110))
    put(im,art('fx-hz-hex',130,rot=20),710,400); return im
def druid():
    im=scene('gloam',9); crowd(im,['night_howler','gloam_widow','gloam_ghoul'],42,81,inner=235,hurt=lambda x,y: math.hypot(x-CX,y-CY)<350)
    glow(im,CX,CY,350,(90,220,80),.65); shadow(im,CX,CY+125,300); put(im,art('m-thicket_bear-atk',380),CX,CY)
    for r,dx,dy in [(-60,190,-70),(120,-190,90)]: 
        for k in range(3): put(im,art('fx-arc',(210+50*k,120),rot=r,tint=(210,255,150)),CX+dx+k*26*(1 if dx>0 else -1),CY+dy+k*10)
    for x,y,t in [(300,330,'105'),(780,300,'105'),(280,640,'105'),(800,640,'105')]: num(im,x,y,t,46,(214,255,130))
    d=ImageDraw.Draw(im); d.rounded_rectangle((CX-110,CY+168,CX+110,CY+192),12,fill=(0,0,0,190)); d.rounded_rectangle((CX-106,CY+172,CX+50,CY+188),8,fill=(255,140,40)); num(im,CX,CY+222,'BEAR 6 s',32,(255,190,110)); return im
w=(150,60,20);g=(150,120,40);n=(40,90,30);p=(90,30,130);b=(30,60,150)
ALL=[
('warrior','Warrior','Dive into the heap',"Ground Slam",'Elites and bosses are stunned for 2 s',[('Full Circle','cleave','Every 2nd swing spins all around for triple damage'),('Thick of It','battle_hunger','More monsters close, faster swings: up to +90%'),('Earth Crack',(w,('fx-hz-slam',290,0,0,0)),'Swings split the ground ahead: 70 damage'),('Red Fury','red_fury','Below half Health: +50% damage')],warrior,(230,170,110)),
('paladin','Paladin','Hold the light',"Sunrise",'Leaves burning light where the horde fell, for 5 s',[('Circle of Light',(g,('fx-levelup',260,0,0,0)),'Fight inside: +100% damage, half harm'),('Returned Blow','burning_halo','Each blow you take bursts out: 110 damage'),('Second Lantern','sun_lantern','Leave a lantern behind you for 5 s'),('Dawn’s Mercy','dawns_mercy','Heal 14 every 12 s')],paladin,(244,150,196)),
('hunter','Hunter','Let the pack do it',"Snare Ring",'Six traps snap open around you',[('Loyal Wolf',(n,('m-meadow_wolf',270,0,0,10)),'A wolf hunts beside you: 100 a bite'),('Long Shot','twin_spears','Spears hit harder the farther they fly: up to +100%'),('Trip Wire','barbed_traps','A monster dying in a trap sets off a blast: 70'),('Hawk’s Eye','hawk_eye','12% chance to hit twice')],hunter,(170,211,114)),
('rogue','Rogue','Never stop moving',"Into Smoke",'Nothing can touch you for 2 s',[('Never Still','smoke_step','Keep moving unhurt: up to +100% attack speed'),('Both Ways','flurry_of_steel','Knives fly behind you too'),('Marked Prey',(p,('fx-warn',250,0,0,0),('m-bone_archer',150,0,0,0)),'The toughest monster takes +80% damage'),('Final Cut','final_cut','Monsters under 20% Health fall at once')],rogue,(255,244,104)),
('priest','Priest','Light that overflows',"Mercy",'Heals the whole party; the rest becomes shield',[('Overflowing Light','veil_of_light','A shield refills by itself, then bursts: 396'),('Pillar of Light','radiant_burst','Every 5 s, light strikes the toughest: 240'),('Kind Souls',(g,('fx-shot-hunting_spirits',260,0,0,-20,(255,235,170))),'Every 20 kills, a spirit fights for you'),('Quiet Prayer','quiet_prayer','Heal 16 every 12 s, partners too')],priest,(255,244,214)),
('shaman','Shaman','Build your storm',"Sky Strike",'Each monster pulled adds to one bolt on the strongest',[('Totem Ring','storm_totem','A totem every 5 s: 125 a zap'),('Conductors','storm_chorus','Your lightning jumps again from every totem'),('Spring Totem','spring_water','Stand near it: 3% Health a second'),('Forked Sky','static_skin','Every 4th spark splits in two')],shaman,(80,160,255)),
('mage','Mage','Big bangs, thin robe',"Frozen Heap",'Elites and bosses are frozen for 2 s',[('Falling Star',(w,('fx-shot-ember_bolt',280,-45,0,0)),'Every 6th cast, a star hits the thickest heap: 420'),('Wildfire','ember_seed','Burning monsters pass the fire on as they fall'),('Cold Step','winters_breath','Hit? You slip away and leave a frost blast'),('Clear Mind','kindled_mind','+70% damage while nobody has hit you for 5 s')],mage,(63,199,235)),
('warlock','Warlock','Everything rots',"Soul Toll",'Every 10 pulled: +1% damage until the fight ends',[('Creeping Curse','hex_bloom','Your hits rot; the fallen pass it on to two more'),('Hungry Pools',(n,('fx-hz-puddle',270,0,0,0)),'Pools grow with each monster that dies in them'),('Blood Price','soul_siphon','Spells cost Health, but hit 90% harder'),('Great Hand','demon_hide','Every 8 s a giant hand slams the toughest: 320')],warlock,(165,140,250)),
('druid','Druid','Change shape',"Deep Roots",'Roots hold elites and bosses for 2 s',[('Great Bear',(n,('m-thicket_bear',270,0,0,0)),'The PULL turns you into a bear for 8 s'),('Thorn Path','bramble_hide','Brambles grow where you walk: 35, and hold'),('Full Moon','moonlit_ring','Every 8 s your shards fly out and come back'),('Night Owl',(b,('m-harvest_crow',250,0,0,0,(170,200,255))),'An owl dives at the nearest every second: 80')],druid,(255,150,50)),
]
if __name__=='__main__':
    for a in ALL:
        if len(sys.argv)<3 or a[0] in sys.argv[2].split(','): poster(*a)

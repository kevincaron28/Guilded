# Run: python3 mobile/scripts/trash-pull-maps.py, then paste the JSON it writes into mobile/src/campaign/maps.ts (overworld maps drop T: wall lights are for dungeons).
# Authoring helper for Trash Pull's hand-made campaign maps: draws each zone's layout with simple strokes, checks the rules
# (2x2 pillars, 1x1 graves, open centre, 2-cell margin, no wall longer than 3 cells), prints the ASCII.
import math
N=25
def blank(): return [['.']*N for _ in range(N)]
def ok(g,x,y,w,h):
    if x<2 or y<2 or x+w>N-2 or y+h>N-2: return False
    for i in range(x-1,x+w+1):
        for j in range(y-1,y+h+1):
            if 0<=i<N and 0<=j<N and g[j][i] in 'Pg': return False
    for i in range(x,x+w):
        for j in range(y,y+h):
            if 9<=i<=15 and 9<=j<=15: return False
    return True
def P(g,x,y):
    if ok(g,x,y,2,2):
        for i in (0,1):
            for j in (0,1): g[y+j][x+i]='P'
def G(g,x,y):
    if ok(g,x,y,1,1): g[y][x]='g'
def T(g,x,y):
    if 0<=x<N and 0<=y<N and g[y][x]=='.': g[y][x]='T'
def mirror(g):
    return [row[::-1] for row in g]
def rot(g):
    return [[g[N-1-i][j] for i in range(N)] for j in range(N)]
maps={}
# Brightvale: a road from the south-west to the north-east between two lines of oaks, bushes in the meadows, campfires on the road
g=blank()
for k in range(0,25,3):
    P(g,k-4,26-k-5); P(g,k+2,26-k+1-5)
for (x,y) in [(3,3),(6,5),(18,18),(21,15),(3,12),(20,6),(12,20),(16,3)]: G(g,x,y)
for (x,y) in [(6,18),(18,6),(12,12)]: T(g,x,y)
maps['brightvale']=g
# Harrowfields: fence rows of bales with gates, haystacks in the fields
g=blank()
for y in (5,19):
    for x in range(2,23):
        if x%5 not in (0,4): G(g,x,y) if (x%2==0) else None
for x in (5,19):
    for y in range(8,18,3): G(g,x,y)
for (x,y) in [(9,2),(15,21),(2,15),(21,9)]: P(g,x,y)
for (x,y) in [(12,4),(12,20)]: T(g,x,y)
maps['harrowfields']=g
# Gloamwood: a ring of dark trees round the clearing with four ways in, more trees outside
g=blank()
for a in range(0,360,30):
    if a%90==0: continue
    r=7.5; x=int(round(12+r*math.cos(math.radians(a))))-1; y=int(round(12+r*math.sin(math.radians(a))))-1
    P(g,x,y)
for (x,y) in [(2,2),(21,2),(2,21),(21,21),(4,8),(19,16)]: P(g,x,y)
for (x,y) in [(12,3),(3,12),(21,12),(12,21)]: G(g,x,y)
for (x,y) in [(9,9),(15,15)]: T(g,x,y)
maps['gloamwood']=g
# Mirefen: little islands of mangroves scattered in the bog, reeds between
g=blank()
for (x,y) in [(3,3),(8,4),(15,3),(20,5),(4,9),(19,11),(3,16),(8,20),(14,19),(20,19),(16,8),(7,14)]: P(g,x,y)
for (x,y) in [(11,6),(6,12),(18,15),(12,18),(22,2),(2,22)]: G(g,x,y)
for (x,y) in [(12,8),(16,16)]: T(g,x,y)
maps['mirefen']=g
# Dunes: two broken colonnades of a sunken temple either side of the hero, rubble around
g=blank()
for y in range(2,23,4):
    if y in (10,): continue
    P(g,5,y); P(g,18,y)
for (x,y) in [(9,3),(15,3),(9,21),(15,21),(2,12),(22,12)]: G(g,x,y)
for (x,y) in [(8,12),(16,12)]: T(g,x,y)
maps['dunes']=g
# Frost: ice spires in a broken spiral out from the centre
g=blank()
for k in range(14):
    a=k*0.75; r=5.5+k*0.62
    P(g,int(round(12+r*math.cos(a)))-1,int(round(12+r*math.sin(a)))-1)
for (x,y) in [(3,3),(21,21),(21,3),(3,21)]: G(g,x,y)
for (x,y) in [(12,7),(12,17)]: T(g,x,y)
maps['frost']=g
# Cinder: basalt columns along the four roads out, lava rocks on the diagonals
g=blank()
for d in (3,6):
    for (x,y) in [(12-1,12-d-6),(12-1,12+d+4),(12-d-6,12-1),(12+d+4,12-1)]: P(g,x,y)
for k in (4,7):
    for (sx,sy) in [(-1,-1),(1,-1),(-1,1),(1,1)]:
        G(g,12+sx*k,12+sy*k)
for (x,y) in [(9,9),(15,9),(9,15),(15,15)]: T(g,x,y)
maps['cinder']=g
# Blight: a plague graveyard, rows of tombs with paths between, dead trees at the corners
g=blank()
for (x,y) in [(2,2),(21,2),(2,21),(21,21)]: P(g,x,y)
for y in range(3,22,3):
    for x in range(3,22,3):
        G(g,x,y)
for (x,y) in [(12,5),(12,19)]: T(g,x,y)
maps['blight']=g
# dungeons: a pillared hall, four chambers, a ring chamber (rotated per zone)
def hall():
    g=blank()
    for y in range(2,23,4):
        P(g,7,y); P(g,16,y)
    for (x,y) in [(3,4),(3,20),(21,4),(21,20)]: G(g,x,y)
    for y in (3,9,15,21): T(g,2,y); T(g,22,y)
    return g
def chambers():
    g=blank()
    for (x,y) in [(6,2),(6,6),(2,6),(17,2),(17,6),(21,6),(6,17),(6,21),(2,17),(17,17),(17,21),(21,17)]: P(g,x,y)
    for (x,y) in [(4,4),(20,4),(4,20),(20,20)]: T(g,x,y)
    for (x,y) in [(12,4),(12,20),(4,12),(20,12)]: G(g,x,y)
    return g
def ringroom():
    g=blank()
    for a in range(0,360,24):
        r=9; x=int(round(12+r*math.cos(math.radians(a))))-1; y=int(round(12+r*math.sin(math.radians(a))))-1
        P(g,x,y)
    for (x,y) in [(12,7),(7,12),(17,12),(12,17)]: T(g,x,y)
    return g
zones=['brightvale','harrowfields','gloamwood','mirefen','dunes','frost','cinder','blight']
base=[hall,chambers,ringroom]
for i,z in enumerate(zones):
    g=base[i%3]()
    for _ in range(i//3): g=rot(g)
    maps[z+'-dungeon']=g
for k,g in maps.items():
    P_=sum(r.count('P') for r in g)//4; G_=sum(r.count('g') for r in g); T_=sum(r.count('T') for r in g)
    print(k,P_,G_,T_)
import json; json.dump({k:[''.join(r) for r in g] for k,g in maps.items()}, open('/tmp/maps/maps.json','w'))

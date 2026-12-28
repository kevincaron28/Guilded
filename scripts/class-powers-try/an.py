import sys,json,glob,statistics as S,itertools,collections as C
R=[x for f in sorted(glob.glob((sys.argv[1] if len(sys.argv)>1 else 'rows')+'-*.json')) for x in json.load(open(f))]
H=sorted({r['hero'] for r in R}); med=S.median; mean=S.mean
own=dict(warrior='cleave',paladin='lantern',hunter='bone_spear',rogue='knives',priest='frost_orbit',shaman='chain_spark',mage='ember_bolt',warlock='caltrops',druid='frost_orbit')
print('fights',len(R))
won1=[r['won'] for r in R if r['tries']==1]; print('FIRST TRY',round(mean(won1),3)); print('kind: n, game s med, hands')
for k in ['hunt','hold','elite','zone','dungeon']:
    q=[r for r in R if r['kind']==k and r['won']]; print(k,len(q),round(med(r['ticks'] for r in q)/30,1),round(mean(len(r['hands']) for r in q),1),'boss s',round(med(r['boss'] for r in q)/30,1),'pulls',round(mean(r['pulls'] for r in q),1),'kills',med(r['kills'] for r in q))
W=[r for r in R if r['won'] and r['kind']!='dungeon']
gaps=[(b['t']-a['t'])/30 for r in W for a,b in zip(r['hands'],r['hands'][1:])]
print('first card s',med(r['hands'][0]['t']/30 for r in W if r['hands']),'gap med',round(med(gaps),1),'p10',round(S.quantiles(gaps,n=10)[0],1))
for n in range(7):
    q=[r['hands'][n]['t']/30 for r in W if len(r['hands'])>n]; print('card',n+1,'share of fights',round(len(q)/len(W),2),'at',round(med(q),1))
w=[sum(o['w'] for o in h['o']) for r in R for h in r['hands']]; print('words per hand med',med(w),'max',max(w))
offers=[o for r in R for h in r['hands'] for o in h['o']]; K=C.Counter(o['k'] for o in offers); print('offers',{k:round(v/len(offers),2) for k,v in K.items()})
print('hands with a class card',round(mean(any(o['k']=='feat' for o in h['o']) for r in R for h in r['hands']),2),' fights with none offered',round(mean(not any(o['k']=='feat' for h in r['hands'] for o in h['o']) for r in W),2),' class cards picked per fight',round(mean(sum(h['o'][h['pick']]['k']=='feat' for h in r['hands'] if 'pick' in h) for r in W),2),'of',round(mean(len(r['hands']) for r in W),1), 'none picked', round(mean(not r['feats'] for r in W),2))
print('middle card is class', round(mean(h['o'][min(1,len(h['o'])-1)]['k']=='feat' for r in R for h in r['hands']),2),'middle evolved',round(mean(h['o'][min(1,len(h['o'])-1)]['aw'] for r in R for h in r['hands']),2))
print('share of damage by own spell(s), rest shared')
for h in H:
    q=[r for r in W if r['hero']==h]; o=mean(sum(v for k,v in r['dealt'].items() if k==own[h] or (h=='hunter' and k=='caltrops'))/max(1,sum(r['dealt'].values())) for r in q)
    print(' ',h,round(o,2),'won first',round(mean(r['won'] for r in R if r['hero']==h and r['tries']==1),2),'n',sum(r['tries']==1 for r in R if r['hero']==h))
# how alike two classes' choices are: the cards offered
off={h:C.Counter(o['id'] for r in R if r['hero']==h for x in r['hands'] for o in x['o']) for h in H}
def ov(a,b):
    A,B=sum(a.values()),sum(b.values()); return sum(min(a[k]/A,b[k]/B) for k in set(a)|set(b))
P=[ov(off[a],off[b]) for a,b in itertools.combinations(H,2)]; print('offer overlap between classes mean',round(mean(P),2),'min',round(min(P),2),'max',round(max(P),2))
fin={h:C.Counter(w['id'] for r in W if r['hero']==h for w in r['weapons']) for h in H}
P=[ov(fin[a],fin[b]) for a,b in itertools.combinations(H,2)]; print('spells held overlap',round(mean(P),2))
print('power damage share',{h:round(mean(r.get('did',0)/max(1,r.get('total',1)) for r in W if r['hero']==h),2) for h in H})
print('spells at end',round(mean(len(r['weapons']) for r in W),1))
json.dump({},open('/dev/null','w'))

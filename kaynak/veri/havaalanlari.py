import csv,json,math,re,collections
D='/home/claude/dl/oa/'; A={}
for r in csv.DictReader(open(D+'airports.csv',encoding='utf8')):
    if r['type'] in('small_airport','medium_airport','large_airport'): A[r['ident']]=r
hv=lambda a,b,c,d:2*6371000*math.asin(math.sqrt(math.sin(math.radians(c-a)/2)**2+math.cos(math.radians(a))*math.cos(math.radians(c))*math.sin(math.radians(d-b)/2)**2))
R=collections.defaultdict(list); st=collections.Counter()
pv=re.compile(r'ASP|CON|PEM|BIT|TAR|PAV|COP|MAC|PSP',re.I); un=re.compile(r'TURF|GRA|GRS|GRE|DIRT|SAND|WATER|ICE|SNOW|CLAY|SOIL|EARTH|LAT|COR|GVL',re.I)
for r in csv.DictReader(open(D+'runways.csv',encoding='utf8')):
    a=A.get(r['airport_ident'])
    if not a or r['closed']!='0': continue
    try: L=int(float(r['length_ft'])); c=[float(r[k]) for k in('le_latitude_deg','le_longitude_deg','he_latitude_deg','he_longitude_deg')]
    except: st['nocoord']+=1; continue
    if L<1800: continue
    s=r['surface']; big=a['type']!='small_airport'
    if un.match(s) or (not pv.search(s) and not(big or r['lighted']=='1')): st['unpaved']+=1; continue
    d=hv(*c)
    if abs(d-L*.3048)>max(120,.12*L*.3048): st['mismatch']+=1; continue
    n=[r['le_ident'].strip().upper(),r['he_ident'].strip().upper()]
    if not all(re.fullmatch(r'\d{1,2}[LRC]?',x) for x in n): st['name']+=1; continue
    n=[re.sub(r'^(\d)(?!\d)',r'0\1',x) for x in n]
    # yön denetimi: numara ile gerçek yön uyuşmuyorsa at (manyetik sapma payı 45)
    br=math.degrees(math.atan2((c[3]-c[1])*math.cos(math.radians(c[0])),c[2]-c[0]))%360; dv=abs((br-int(n[0][:2])*10+180)%360-180)
    if dv>90: c=c[2:]+c[:2]; st['flip']+=1; dv=180-dv
    if dv>50: st['yon']+=1
    el=float(a['elevation_ft'] or 0)
    def e(k):
        try: v=float(r[k]); return round(v) if abs(v-el)<900 else round(el)
        except: return round(el)
    e1,e2=e('le_elevation_ft'),e('he_elevation_ft')
    if abs(e1-e2)*.3048>d*.09: e1=e2=round(el)
    try: w=int(float(r['width_ft'])); 
    except: w=0
    w=w if 30<=w<=330 else (150 if L>6500 else 100 if L>4500 else 75)
    R[a['ident']].append([w,n[0],round(c[0],6),round(c[1],6),e1,n[1],round(c[2],6),round(c[3],6),e2])
T={'small_airport':0,'medium_airport':1,'large_airport':2}; out=[]
for k,v in R.items():
    a=A[k]; nm=re.sub(r'\s+(International\s+)?(Airport|Airfield|Aerodrome|Field)$',lambda m:' International' if m.group(1) else '',a['name']).strip()
    out.append([k,nm,a['municipality'],a['iso_country'],T[a['type']],1 if re.fullmatch('[A-Z]{4}',k) else 0,v])
json.dump(out,open('/home/claude/game/public/data/airports.json','w',encoding='utf8'),ensure_ascii=False,separators=(',',':'))
print(len(out),sum(len(x[-1]) for x in out),st)
for k in('KSFO','KLAX','LTFM','LTAC','KPIT','EGLL','LTAZ'): print([x for x in out if x[0]==k])

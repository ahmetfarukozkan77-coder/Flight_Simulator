from ac2glb import *
import xml.etree.ElementTree as ET
OUT='/home/claude/game/public/models/'
EX=re.compile(r'HotSpot|Hotspot|TieDown|tiedown|CowlPlugs|blocker|BeaconOffX|courtesyon|^landinglight$|^taxilight$|Propeller\.Fast|RearNavLight\.|_D$|glas_.*side|leftwindow_interior|rightwindow_interior|glas_interior|ruddercable|glas_front|fuelport|fuelcompartment|oilcompartment|carpethole')
INEX=re.compile(r'FuelSelector(Left|Right|Off)|LeftBag|gloveboxfull|glass_panel|DomeLightRed|DomeLightWhite')
g=GLB(); mats,O=parse(B+'c172-common.ac'); 
for o in O:
    if len(o['v']) and o['s'] and not EX.search(o['name']): g.add(o['name'],o,mats,glass=(o['name'] in('glas','leftwindow','rightwindow','landinglightcover')))
g.save(OUT+'exterior.glb')
g=GLB(); anim=[]; 
def P(x): return os.path.join(B,x.replace('Aircraft/c172p/Models/',''))
def fl(x):
    m=re.match(r'\s*-?[\d.]*?\d+(\.\d+)?',x); return float(m.group(0))
def grab(xml):
    r=ET.parse(xml).getroot()
    def ax(e):
        if e is None: return None
        q=lambda k: float(e.findtext(k) or 0)
        if e.find('x1-m') is not None:
            a=[q('x1-m'),q('y1-m'),q('z1-m')]; b=[q('x2-m'),q('y2-m'),q('z2-m')]; return dict(d=[b[i]-a[i] for i in range(3)],c=a)
        return dict(d=[q('x'),q('y'),q('z')])
    res=[]
    for a in r.findall('animation'):
        t=a.findtext('type'); on=[x.text for x in a.findall('object-name')]
        if t not in('rotate','translate','spin') or not on or a.find('axis') is None: continue
        A=ax(a.find('axis')); c=a.find('center'); C=[float(c.findtext(k) or 0) for k in('x-m','y-m','z-m')] if c is not None and c.find('x-m') is not None else A.get('c',[0,0,0])
        it=a.find('interpolation'); T=[[fl(e.findtext('ind')),fl(e.findtext('dep'))] for e in it.findall('entry')] if it is not None else None
        pr=a.findtext('property') or (a.find('property').attrib.get('alias') if a.find('property') is not None else None)
        res.append(dict(t=t,o=on,p=pr,f=float(a.findtext('factor') or 1),off=float(a.findtext('offset-deg') or a.findtext('offset-m') or 0),d=A['d'],c=C,T=T))
    return r,res
MAT=mats
def addac(xmlrel,prefix,offs=(0,0,0),pitch=0,skip=None):
    xml=P(xmlrel); r,an=grab(xml); ac=os.path.join(os.path.dirname(xml),r.findtext('path')) if not r.findtext('path').startswith('Aircraft') else P(r.findtext('path'))
    m,O=parse(ac); o0=np.array(offs,float); rename={}
    for o in O:
        if len(o['v']) and o['s'] and not (skip and re.search(skip,o['name'])): g.add(prefix+o['name'],o,m,xf=lambda p,n:(p+o0,n))
    for a in an:
        a['o']=[prefix+x for x in a['o']]; a['c']=[a['c'][i]+o0[i] for i in range(3)]; a['i']=prefix.strip(':'); anim.append(a)
    print(prefix,[o['name'] for o in O if len(o['v'])])
m,O=parse(B+'Interior/Panel/c172p-panel/c172p-interior.ac')
for o in O:
    if len(o['v']) and o['s'] and not INEX.search(o['name']): g.add(o['name'],o,m)
_,an=grab(B+'Interior/Panel/c172p-panel/c172p.xml'); anim+=[{**a,'i':'panel'} for a in an if any(re.search('Throttle|Mixture|CarbHeat|ElevatorTrimPos|TrimWheel|ParkingBrake',x) for x in a['o'])]
I='Interior/Panel/Instruments/'
for p,x in [('asi','asi/asi'),('ai','AI/AI'),('alt','alt/alt'),('tc','tc/tc'),('hi','hi/hi'),('vsi','VSI/VSI'),('rpm','RPM/RPM'),('fuel','FuelOilAmps/c172fuel'),('oil','FuelOilAmps/c172oil'),('vac','vac/vac'),('cmp','mag-compass/mag-compass'),('vor1','vor/vor'),('vor2','vor/vor2'),('adf','kr87-adf/ki227_228'),('egt','EGT/EGT'),('batt','BatteryGauge/BatteryGauge'),('clk','clock/clock'),('mag','magneto-switch/magneto-switch'),('nav1','kx165/kx165-1'),('nav2','kx165/kx165-2'),('aud','kma20/kma20'),('adfr','kr87-adf/kr87'),('xpdr','kt76a/kt76a'),('ap','kap140/kap140'),('dme','dme/ki266'),('hob','hobbs/hobbs')]:
    try: addac(I+x+'.xml',p+':')
    except Exception as e: print('SKIP',p,e)
addac('Interior/Yoke/yoke.xml','yoke:'); addac('Interior/Panel/Flaps/flaps.xml','flap:')
addac('Interior/Pedals/pedals-pilot.xml','pp:',(-.56,-.24,-.61)); addac('Interior/Pedals/pedals-copilot.xml','pc:',(-.56,.24,-.61))
g.save(OUT+'interior.glb')
_,an=grab(B+'c172p.xml'); keep=re.compile('aileron$|^flaps$|elevator|rudder_1|RearNavLight|NoseWheel$|NoseWheelStrut$|^Axle$|fairing|WheelStrut$|WheelBrake$|^(Left|Right)Wheel$|Propeller$|Spinner|Link$')
ea=[]
for a in an:
    a['o']=[x for x in a['o'] if keep.search(x)]
    if a['o'] and not('Propeller.Fast' in a['o']): ea.append({**a,'i':'ext'})
json.dump(dict(ext=ea,int=anim),open('/home/claude/game/src/anims.json','w'))
print(len(ea),len(anim)); print(sorted({str(a['p']) for a in anim}))

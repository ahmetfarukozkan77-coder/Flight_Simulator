# F-16C dış model + kokpit -> glb + anims (FlightGear NikolaiVChr/f16, GPL-2.0). İşaretler ve kuyruk bandı bize ait; gerçek filo işareti yok.
import ac2glb as A, build737 as B7, json,os,re,math,sys
import numpy as np
from grab7 import grab
from PIL import Image,ImageDraw
A.B='/home/claude/f16/yv/Models/'; B=A.B; OUT='/home/claude/game/public/models/f16/'; os.makedirs(OUT,exist_ok=True); LIV='/tmp/f16-livery.png'
PV={**{f'gear/gear[{i}]/position-norm':1 for i in range(3)},'sim/variant-id':5,'sim/multiplay/generic/int[9]':5}
def val(p):
    p=p.strip().lstrip('/')
    if p in PV: return PV[p]
    if re.search(r'electric|bus|power',p): return 28.
    return 0.
B7.val=val
def path(p): return B+re.sub(r'^/?(Aircraft/f16/)?Models/','',p)
def livery():
    im=Image.open(B+'f16.png').convert('RGB'); S=2048/900; d=ImageDraw.Draw(im); P=lambda q:[(x*S,y*S) for x,y in q]
    navy=(22,40,72); gold=(222,168,48); sky=(92,140,186)
    for k,c in enumerate((navy,gold,sky)): # kuyruk ucunda üç nehir şeridi (iki yüz)
        a=790-k*9
        d.polygon(P([(a,28+k*9*.62),(a+9,28+k*9*.62-3),(856,25),(856,25)][:2]+[(a+9,60),(a,60)]),fill=None)
    for y0,y1,cs in ((25,45,1),(298,318,-1)):
        for k,c in enumerate((navy,gold,navy)):
            h=(y1-y0)/3; d.rectangle([P([(770,y0+k*h)])[0],P([(853,y0+(k+1)*h)])[0]],fill=c)
    a=np.asarray(im).copy(); cy,cx=(715*S,60*S); yy,xx=np.mgrid[0:2048,0:2048]; r=np.hypot(yy-cy,xx-cx); m=(r>27*S)&(r<56*S)&(xx<118*S)&(yy>659*S)&(yy<773*S); a[m]=(26,26,27) # lastik yazısı silinir
    Image.fromarray(a).save(LIV)
def grab16(xml):
    # grab7 min/max sınırlarını okumaz: tekerlek kapakları gibi parçalar için tabloya çevrilir
    r,res=grab(xml); L=[a for a in r.findall('animation') if a.findtext('type') in('rotate','translate','spin') and a.find('axis') is not None]
    for a,q in zip(L,res):
        lo,hi=a.findtext('min-deg'),a.findtext('max-deg')
        if (lo or hi) and q['f'] and not q['T']:
            lo=float(lo) if lo else -1e9; hi=float(hi) if hi else 1e9; X=sorted({0,1}|{round((v-q['off'])/q['f'],5) for v in (lo,hi) if 0<(v-q['off'])/q['f']<1}); q['T']=[[x,max(lo,min(hi,x*q['f']+q['off']))] for x in X]; print('   sinir',q['o'][:2],q['T'])
    return r,res
class Build(B7.Build):
    def model(s,xml,pre,M=B7.ID,skip=None,glass=None,extra=(),small=0,keep=None,ac=None):
        r,an=grab16(xml); p=r.findtext('path'); ac=ac or (path(p) if p.startswith(('Aircraft','/Aircraft')) else os.path.join(os.path.dirname(xml),p))
        if not os.path.exists(ac): print('YOK',ac); return r
        an=[a for a in an if a['p'] or a['t']=='spin']; an=[a for a in an if keep is None or keep.search(a['p'])]
        try:
            _,OO=A.parse(ac); K={}
            for o in OO: K.setdefault(o.get('parent') or '',[]).append(o['name'])
            def sub(n,d=0): return [n]+[y for k in (K.get(n,[]) if n and d<8 else []) if k!=n for y in sub(k,d+1)]
            for q in an: # nesne grubu adı verilmişse alt parçaların tamamı döner
                L=list(dict.fromkeys(y for x in q['o'] for y in sub(x)))
                if len(L)>len(q['o']): print('   grup',q['p'],q['o'][:3],'->',len(L)); q['o']=L
        except RecursionError: print('dongu',ac)
        if 'left-aux' in xml: extra=[dict(t='rotate',o=['gear_lever','gear_lever_light'],p='controls/gear/gear-down',f=90,off=-45,d=[0,-1,0],c=[-.18,-.28,0],T=None)]
        s.ac(ac,xml,r,list(an)+list(extra),pre,M,skip,glass,small); return r
_ac0=B7.Build.ac
if __name__=='__main__':
    livery(); _parse=A.parse
    def parse(p):
        m,O=_parse(p)
        for o in O:
            if o['tex'] and os.path.basename(o['tex'])=='f16.png': o['tex']=LIV
        return m,O
    A.parse=parse; _tex=A.GLB.tex
    A.GLB.tex=lambda s,p,mx=4096:_tex(s,p,512 if re.search(r'Tex_|marked-iron|mfd_mount|f16trans_misc|patch',p) else 1024 if 'livery' not in p else 2048)
    e=Build(); SK=re.compile(r'Chute|ArresterHook$|ExternalFlame|InternalFlame|Station|FanRHighSpeed|FanSpinning|^FanR\.001|RNLAF|PosLight1|Inside$|Logo|Logos|[Ww]inglogo|Rect|Band|Link16|LogoPilot|^Fan$|canopy-|Blender')
    e.model(B+'F-16.xml','F:',skip=SK,glass=re.compile(r'^Canopy(Forward|Back)Outside'))
    N=sys.argv[1] if len(sys.argv)>1 else 'pw'
    if N=='pw': e.model(B+'nozzle.xml','Z:',(np.eye(3),np.array([4.617,0,0])))
    else: k=.82; c=np.array([4.61285,0,0]); off=np.array([4.61285-7.74,-1.4827,1.25336]); e.model(B+'nozzle-GE.xml','Z:',(np.diag([1,1,1.]),off),skip=re.compile('ROpen'))
    e.model(B+'pilot_externalview.xml','Y:',skip=re.compile(r'^(mount|paper|spring|Torus|eye-balls|L-head|patch)'),keep=re.compile(r'^$'))
    e.g.save(OUT+'exterior.glb')
    c=Build(); IK=re.compile(r'flight/(elevator|aileron|rudder)$|throttle-movement|brake-(left|right)$|indicated-altitude-ft|indicated-speed-kt|roll-deg|pitch-deg|slip-skid|turn-rate|vvi-indicated|n2$|ftit|nozzle-pos|oil-pressure|heading-magnetic|velocities/mach|magnetic-compass|gear/gear-down$|gear-handle|gear-pos')
    CS=re.compile(r'click|pick|Pick|^HMCS|-off$|flag|^HUD(edge)?$|bore|Cross')
    tot=0
    def rec(xml,M,depth=0,name=''):
        r,_=grab(xml); hid=set()
        for a in r.findall('animation'):
            if a.findtext('type')=='select' and a.find('condition') is not None and not B7.cond(a.find('condition')): hid|={(x.text or '').strip() for x in a.findall('object-name')}
        for m in r.findall('model'):
            p=m.findtext('path'); n=(m.findtext('name') or '').strip()
            if not p or n in hid or (m.find('condition') is not None and not B7.cond(m.find('condition'))): 
                if p: print('  gizli model',n,p)
                continue
            q=path(p) if p.startswith(('Aircraft','/Aircraft')) else os.path.join(os.path.dirname(xml),p)
            b=os.path.basename(q)[:-4]
            if re.search(r'kneeboard|pilot|gamma|hmcs|hud_basic|f16_war|ejection_handle$|Effects|threat_warning|patch',p) or not os.path.exists(q): print('  atla',p); continue
            Mk=B7.mul(M,B7.off(m)); k=cnt.get(b,0); cnt[b]=k+1; pre=b[-14:]+('' if not k else str(k+1))+':'
            if q.endswith('.ac'): continue
            c.model(q,pre,Mk,skip=CS,keep=IK,small=.004); rec(q,Mk,depth+1)
    cnt={}; c.model(B+'Cockpit/Main/cockpit.xml','C:',skip=CS,keep=IK); rec(B+'Cockpit/Main/cockpit.xml',B7.ID)
    c.g.save(OUT+'interior.glb')
    n=lambda g: sum(g.j['accessors'][p['indices']]['count']//3 for m in g.j['meshes'] for p in m['primitives']); print('ucgen',n(e.g),n(c.g),'resim',[(i['name'],g.j['bufferViews'][i['bufferView']]['byteLength']//1024) for g in(e.g,c.g) for i in g.j['images']])
    T=[x['name'] for x in e.g.j['nodes']]; f=lambda p:[x for x in T if re.search(p,x)]
    PT=dict(left=f(r'^F:Left(MainTire|InnerStrut|Outer.*Strut|.*MainStrut)'),right=f(r'^F:Right(MainTire|InnerStrut|Outer.*Strut|.*MainStrut)'),nose=f(r'^F:Front.*(Strut|Tire)'),prop=[],wingL=f(r'^F:Left.*(Aileron|Flap|Lef)$|WingRed'),wingR=f(r'^F:Right.*(Aileron|Flap|Lef)$|WingGreen'),tail=f(r'^F:(Tail$|Rudder|.*HorizonTail|Tail-ant|FlashLight|AntiColl)'))
    print({k:len(v) for k,v in PT.items()})
    json.dump(dict(parts=PT,ext=e.an,int=c.an),open('/home/claude/game/src/anims16.json','w'),separators=(',',':')); print(len(e.an),len(c.an)); print(sorted({a['p'] for a in e.an})); print(sorted({a['p'] for a in c.an}))

# Boeing 737-800 dış model + kokpit -> glb + anims (FlightGear YV3399/737-800YV, GPL-2.0). Boya bize ait.
import ac2glb as A, json,os,re,sys,math
import numpy as np
from grab7 import grab
from PIL import Image,ImageDraw,ImageFont,ImageFilter
import xml.etree.ElementTree as ET
A.B='/home/claude/b737/yv/Models/'; B=A.B; OUT='/home/claude/game/public/models/b738/'; os.makedirs(OUT,exist_ok=True)
LIV='/tmp/b738-livery.png'
def livery():
    im=Image.open(B+'Liveries-800/blnk.png').convert('RGB'); a=np.asarray(im).astype('f4')/255; S=2; W=2048
    # boya maskesi: renk katmanı griye çarpılır, panel çizgileri ve gölge kalır
    navy=(16,42,84); gold=(242,182,50); sky=(74,132,190); L=Image.new('RGB',(W*S,W*S),(255,255,255)); d=ImageDraw.Draw(L)
    def tail(m):
        X=lambda x:(W-x if m else x)*S; P=lambda q:[(X(x*2),y*2*S) for x,y in q]
        d.polygon(P([(8,798),(74,798),(210,966),(352,1000),(352,1010),(56,1024),(30,960)]),fill=navy)
        for k,(c,w) in enumerate([(gold,9),(sky,9),((235,238,242),9)]): # üç nehir: kuyrukta birleşen üç çizgi
            o=k*17; q=[(60+t*300,812+o*1.0+150*t**.8+34*math.sin(t*4+.3)*(1-t)+o*1.5*(1-t)) for t in [i/40 for i in range(41)]]
            d.line([(X(x*2),y*2*S) for x,y in q],fill=c,width=w*S*2,joint='curve')
        d.polygon(P([(74,797),(215,968),(352,1000),(400,990),(400,790)]),fill=(255,255,255))
        for q in ([(146,802),(186,802),(242,912),(156,912)],[(242,866),(276,866),(338,974),(254,978)]): d.polygon(P(q),fill=navy)
    tail(0); tail(1)
    # gövde: kapıların altından kuyruğa yükselen iki şerit ve yazı
    def body(x0,x1,y0,flip):
        n=60
        for c,off,w in((navy,0,15),(gold,11,4)):
            q=[]
            for i in range(n+1):
                t=i/n; u=x1+(x0-x1)*t if flip else x0+(x1-x0)*t; f=(1-t) if False else t; y=y0+off-46*max(0,(f-.62)/.38)**1.6; q.append((u*2*S,y*2*S))
            d.line(q,fill=c,width=w*S,joint='curve')
    body(28,998,76,True); body(32,998,189,False)
    f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',38*S) if os.path.exists('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf') else ImageFont.load_default()
    d.text((745*2*S,17*2*S),'THREE RIVERS',fill=navy,font=f,anchor='mm'); d.text((300*2*S,133*2*S),'THREE RIVERS',fill=navy,font=f,anchor='mm')
    L=np.asarray(L.resize((W,W),Image.LANCZOS)).astype('f4')/255; base=np.clip(a*1.09,0,1); out=base*L
    # sarı/mavi şablon artıkları kuyrukta kalmasın
    Image.fromarray((np.clip(out,0,1)*255).astype('u1')).save(LIV)
ID=(np.eye(3),np.zeros(3))
def off(m):
    of=m.find('offsets'); q=lambda k: float((of.findtext(k) or '0').strip() or 0) if of is not None else 0.; p,r,h=[math.radians(q(k)) for k in('pitch-deg','roll-deg','heading-deg')]
    c,s=math.cos(p),math.sin(p); Ry=np.array([[c,0,s],[0,1,0],[-s,0,c]]); c,s=math.cos(r),math.sin(r); Rx=np.array([[1,0,0],[0,c,-s],[0,s,c]]); c,s=math.cos(h),math.sin(h); Rz=np.array([[c,-s,0],[s,c,0],[0,0,1]])
    return Rz@Rx@Ry,np.array([q('x-m'),q('y-m'),q('z-m')])
def mul(a,b): return a[0]@b[0],a[0]@b[1]+a[1]
def path(p): return B+re.sub(r'^(Aircraft/737-800YV/)?Models/','',p)
# --- select koşulları: uçuşa hazır, elektrikli durum
PV={'/sim/signals/fdm-initialized':1}
def val(p):
    p=p.strip().lstrip('/')
    if re.search(r'volt|bus|power|electric.*(sw|on)|serviceable',p): return 28.
    if re.search(r'battery',p): return 1.
    return 0.
def cond(e):
    r=[]
    for c in e:
        t=c.tag
        if t=='property': r.append(val(c.text or '')!=0)
        elif t=='not': r.append(not cond(c))
        elif t=='and': r.append(cond(c))
        elif t=='or': r.append(any(cond([x]) for x in c))
        elif t in('equals','not-equals','greater-than','less-than','greater-than-equals','less-than-equals'):
            ps=[val(x.text or '') for x in c.findall('property')]; vs=[]
            for x in c.findall('value'):
                tx=(x.text or '').strip().lower(); vs.append(1. if tx=='true' else 0. if tx in('false','') else float(tx) if re.match(r'^-?[\d.]+$',tx) else 99.)
            q=ps+vs
            if len(q)<2: r.append(True); continue
            a,b=q[0],q[1]; r.append({'equals':a==b,'not-equals':a!=b,'greater-than':a>b,'less-than':a<b,'greater-than-equals':a>=b,'less-than-equals':a<=b}[t])
    return all(r)
class Build:
    def __init__(s): s.g=A.GLB(); s.an=[]; s.used={}
    def model(s,xml,pre,M=ID,skip=None,glass=None,own=None,extra=(),ptmap=None,small=0,sub=True):
        r,an=grab(xml); ac=r.findtext('path'); ac=os.path.join(os.path.dirname(xml),ac) if not ac.startswith('Aircraft') else path(ac)
        s.ac(ac,xml,r,list(an)+list(extra),pre,M,skip,glass,small)
        return r
    def ac(s,ac,xml,r,an,pre,M,skip,glass,small):
        hid=set()
        for a in r.findall('animation'):
            t=a.findtext('type'); on=[(x.text or '').strip() for x in a.findall('object-name')]
            if t=='select' and 'yoke' not in ac and a.find('condition') is not None and not cond(a.find('condition')): hid|=set(on)
            if t=='textranslate' and re.search('autopilot-panel|pedestal|clock|cockpit',ac+xml): hid|=set(on)
        m,O=A.parse(ac); names={}; R,t=M; n=0
        for o in O:
            if not len(o['v']) or not o['s'] or o['name'] in hid or (skip and skip.search(o['name'])): continue
            V=A.fr(o['v']+o['off']); sz=np.linalg.norm(V.max(0)-V.min(0))
            if sz<small: continue
            if o['tex'] and os.path.basename(o['tex'])=='737-800.png': o['tex']=LIV
            nm=pre+o['name']; t2=R@np.array([.012,0,0])+t if re.search(r'Screen|EFIS\.bezel',o['name']) else t
            k=s.used.get(nm,0); s.used[nm]=k+1; nm=nm if not k else nm+f'#{k}'
            s.g.add(nm,o,m,xf=None if M is ID else (lambda p,q,t2=t2:(p@R.T+t2,q@R.T)),glass=bool(glass and glass.search(o['name']))); names.setdefault(o['name'],[]).append(nm); n+=len(o['s'])
        for a in an:
            on=[y for x in a['o'] for y in names.get(x,[])]
            if not on or not a['p'] or re.search(r'doors?/|shake|efis/|it-auto|input/|OH/|lighting|electri|fuel/|deice|anti-ice|hydraulic/[ab]-|APU|switches|crossfeed|air/|fires|special|apoff|nav\[',a['p']): continue
            d=R@np.array(a['d']); c=R@np.array(a['c'])+t; s.an.append(dict(t=a['t'],o=on,p=a['p'],f=a['f'],off=a['off'],d=[round(float(x),5) for x in d],c=[round(float(x),5) for x in c],T=a['T']))
        print(f'{pre:6s} {os.path.basename(ac):22s} nesne {sum(len(v) for v in names.values())} yüz {n} gizli {len(hid)}')
if __name__=='__main__':
    livery(); e=Build()
    e.model(B+'737-800.xml','F:',skip=re.compile(r'windows\.int|windows\.frame\.x|^shield|toggle'),glass=re.compile(r'^windows\.ext'))
    for f,p in(('LWing','L:'),('RWing','R:'),('NoseGear','N:'),('VertStab','V:'),('HorzStab','H:'),('winglet2','W:')): e.model(B+f+'.xml',p)
    e.g.save(OUT+'exterior.glb')
    c=Build(); C=(np.eye(3),np.array([-18.32,0,0])); SK=re.compile(r'click|pick|Pick|^EFB$|^dorrhfront_|Cross_Feed|\.lit$|Lit$|^Off$|Power\.off')
    ra=grab(B+'cockpit.xml'); fromck=ra[1]
    c.model(B+'cockpit.xml','C:',C,re.compile(SK.pattern+r'|^Btn\.'))
    fd=ET.parse  # yer tutucu
    def kids(xml): 
        r,_=grab(xml); return [(m.findtext('path'),off(m)) for m in r.findall('model') if m.findtext('path')]
    cnt={}
    def rec(xml,M,depth=0):
        for p,o in kids(xml):
            q=path(p) if p.startswith(('Aircraft','Models/')) else os.path.join(os.path.dirname(xml),p)
            b=os.path.basename(q)[:-4]
            if 'landinglight' in b or 'display-text' in b or b=='apu_egt' or not os.path.exists(q): continue
            k=cnt.get(b,0); cnt[b]=k+1; pre={'flightdesk':'D','Overhead':'O','pedestal':'P','PFD':'PFD','nd_l':'NDL','nd_r':'NDR','eicas':'EIC','standby':'SBY','autopilot-panel':'MCP','captain':'CDL','fo':'CDR'}.get(b,b[:5])+('' if not k else str(k+1))+':'
            N=mul(M,o); c.model(q,pre,N,re.compile(SK.pattern+r'|^(ALT|VS|MACH|IAS|HDG|CRS|FO-CRS)\.(\d|led)') if b=='autopilot-panel' else SK,extra=fromck if b in('pedestal','flightdesk') else (),small=.006 if b=='Overhead' else 0); rec(q,N,depth+1)
    rec(B+'cockpit.xml',C)
    c.g.save(OUT+'interior.glb')
    for a in e.an:
        if a['t']=='translate' and 'compression' in a['p']: a['off']=.2 # tekerlek yere otursun
    N=[n['name'] for n in e.g.j['nodes']]; gear=re.compile(r'^[LR]:(mg|[lr]hdragstrut|sidestrut|Bearing|Tires|geardoor|[lr]hgdmid|[lr]hmgdouter)'); keep=re.compile(r'^[LR]:(fuselage|[lr]hfairing|Group|[lr]hww|[lr]hwtob)')
    P={}
    for s,k in(('L','left'),('R','right')): P[k]=[x for x in N if x.startswith(s+':') and gear.search(x)]
    for s,k,w in(('L','wingL','W:lh'),('R','wingR','W:rh')): P[k]=[x for x in N if x.startswith(s+':') and not gear.search(x) and not keep.search(x) or x.startswith(w)]
    P['nose']=[x for x in N if x.startswith('N:') and 'door' not in x]; P['tail']=[x for x in N if x.startswith(('H:','V:'))]; P['prop']=[]
    print({k:len(v) for k,v in P.items()},[x for x in N if x.startswith('L:') and keep.search(x)])
    json.dump(dict(parts=P,ext=e.an,int=c.an),open('/home/claude/game/src/anims738.json','w'),separators=(',',':'))
    print(len(e.an),len(c.an)); print(sorted({a['p'] for a in e.an+c.an}))

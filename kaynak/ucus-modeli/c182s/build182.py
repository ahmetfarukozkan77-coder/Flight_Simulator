# Cessna 182S dış model + kokpit -> glb + anims
import ac2glb as A, xml.etree.ElementTree as ET, re, os, json, sys
import numpy as np
A.B='/tmp/c1/Models/'; B=A.B; OUT='/home/claude/game/public/models/c182/'; os.makedirs(OUT,exist_ok=True)
LIV=sys.argv[1] if len(sys.argv)>1 else 'Default.png'
EX=re.compile(r'\.cs(\.|$)|^chokes|^ExtLight|FastProp|SlowProp|chrome_spinner|^LandingLight$|^TaxiLight$|^NavLight(Green|Red)$|^Navlight|Plane\.00|^PlaneX|PlaneTailLight|HotSpot|^Strobe$|Window\.[LR]\.001|Windscreen\.(Int|Side)|WinterKit|winterkit')
INX=re.compile(r'^CS\.|^click|CompassString_0|\.Ann$|DomeLight\dEm|^Plane\.002|^GaugeMesh')
def fl(x): return float(re.match(r'\s*-?\d*\.?\d+',x).group(0))
def grab(xml):
    r=ET.parse(xml).getroot(); res=[]
    q=lambda e,k: float((e.findtext(k) or '0').strip() or 0)
    for a in r.findall('animation'):
        t=a.findtext('type'); on=[x.text.strip() for x in a.findall('object-name')]
        if t not in('rotate','translate','spin') or not on or a.find('axis') is None or a.find('condition') is not None: continue
        ax=a.find('axis'); D=[q(ax,k) for k in 'xyz']; c=a.find('center'); C=[q(c,k) for k in('x-m','y-m','z-m')] if c is not None else [0,0,0]
        it=a.find('interpolation'); T=[[fl(e.findtext('ind')),fl(e.findtext('dep'))] for e in it.findall('entry')] if it is not None else None
        p=a.find('property'); pr=(p.text.strip() if p is not None and p.text else p.attrib.get('alias')) if p is not None else None; f=float(a.findtext('factor') or 1)
        if a.find('expression') is not None:
            n=on[0]
            if n.startswith('Yoke'): pr,f=('/params/aileron',90) if t=='rotate' else ('/params/elevator',-.11)
            elif n=='ParkingBrake': pr='/params/parking'; T=[[0,0],[.2,.02],[.4,.03],[.6,.035],[.7,.04]] if t=='translate' else [[.85,0],[1,90]]
            elif n=='key': pr,f='/params/key',30
            else: continue
        if pr and re.search(r'door-pos|flashlight|SunVisor|z-position|setting-m|caged|align-deg|tas-face',pr): continue
        res.append(dict(t=t,o=on,p=pr,f=f,off=float(a.findtext('offset-deg') or a.findtext('offset-m') or 0),d=D,c=C,T=T))
    return r,res
def glass(n): return n in('Windscreen','Window.L','Window.R','llglas')
if __name__=='__main__':
    g=A.GLB(); mats,O=A.parse(B+'c182s.ac')
    for o in O:
        if len(o['v']) and o['s'] and not EX.search(o['name']):
            if o['tex'] and os.path.basename(o['tex'])=='Default.png' and LIV!='Default.png': o['tex']=B+'Liveries/'+LIV
            if o['name']!='Airframe': g.add(o['name'],o,mats,glass=glass(o['name'])); continue
            # kanat ve yatay kuyruk kazada kopabilsin diye gövdeden ayrılır
            V=A.fr(o['v']+o['off']); G={'Airframe':set(),'Wing.L':set(),'Wing.R':set(),'Hstab':set()}
            for i,(f,m,ref) in enumerate(o['s']):
                c=V[[int(r[0]) for r in ref]].mean(0); k='Airframe'
                if abs(c[1])>.72 and .7<c[0]<2.3 and c[2]>.55: k='Wing.L' if c[1]<0 else 'Wing.R'
                elif abs(c[1])>.1 and c[0]>5.0 and .3<c[2]<.52: k='Hstab'
                G[k].add(i)
            print({k:len(v) for k,v in G.items()})
            for k,v in G.items(): g.add(k,{**o,'only':v},mats)
    g.save(OUT+'exterior.glb')
    _,an=grab(B+'c182s.xml'); have={n['name'] for n in g.j['nodes']}; ea=[]
    for a in an:
        a['o']=[x for x in a['o'] if x in have]
        if a['o']: ea.append({**a,'i':'ext'})
    g=A.GLB(); mats,O=A.parse(B+'interior-model-c182s.ac')
    for o in O:
        if len(o['v']) and o['s'] and not INX.search(o['name']): g.add(o['name'],o,mats)
    r,anim=grab(B+'interior-model-c182s.xml'); anim=[{**a,'i':'panel'} for a in anim]
    PX={'Compass':'cmp','Airspeed':'asi','ai-gauge':'ai','altimeter':'alt','vsi':'vsi','hi':'hi','vor':'vor1','vor2':'vor2','ki227_228':'adf','turn':'tc','Tach':'rpm','ManPressFuelFlow':'mp','vacamp':'vac','oil':'oil','egt':'egt','fuelqty':'fuel','davtron803':'clk','Pointer3000-11_ELT':'elt','hobbs':'hob','CompassCorrectionCard':'ccc','gma340':'aud','kn62a':'dme','kx165-1':'nav1','kx165-2':'nav2','kr87':'kr87','kap140':'ap','kt76c':'xpdr'}
    for m in r.findall('model'):
        p=m.findtext('path').replace('Aircraft/c182s/Models/',''); k=os.path.basename(p)[:-4]
        if k=='yoke-cable': continue
        of=m.find('offsets'); q=lambda t: float((of.findtext(t) or '0').strip() or 0); o0=np.array([q('x-m'),q('y-m'),q('z-m')]); pre=PX[k]+':'; xml=B+p
        rr,an=grab(xml); ac=rr.findtext('path'); ac=os.path.join(os.path.dirname(xml),ac) if not ac.startswith('Aircraft') else B+ac.replace('Aircraft/c182s/Models/','')
        pt=np.radians(q('pitch-deg')); hd=np.radians(q('heading-deg'))
        m2,O2=A.parse(ac); names=[]
        for o in O2:
            if len(o['v']) and o['s']: g.add(pre+o['name'],o,m2,xf=lambda P,n:(P+o0,n)); names.append(o['name'])
        for a in an: a['o']=[pre+x for x in a['o']]; a['c']=[a['c'][i]+o0[i] for i in range(3)]; a['i']=pre[:-1]; anim.append(a)
        print(pre,names if len(names)<40 else len(names), q('pitch-deg') or '')
    g.save(OUT+'interior.glb')
    json.dump(dict(ext=ea,int=anim),open('/home/claude/game/src/anims182.json','w'),separators=(',',':'))
    print(len(ea),len(anim)); print(sorted({str(a['p']) for a in ea+anim}))

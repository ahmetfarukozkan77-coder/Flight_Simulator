import json,struct,math,os,sys,io,re
import numpy as np
from PIL import Image
B='/home/claude/dl/fg/Models/'
def parse(path):
    L=open(path,errors='replace').read().split('\n'); i=0; mats=[]
    assert L[0].startswith('AC3D'); i=1
    objs=[]
    def readobj(i,off,pname):
        o=dict(name='',tex=None,loc=np.zeros(3),v=[],s=[],crease=61,rep=(1,1),parent=pname)
        if i>=len(L) or not L[i].startswith('OBJECT'): return i
        i+=1
        while i<len(L):
            t=L[i].strip().split(' ',1); k=t[0]; r=t[1] if len(t)>1 else ''
            if k=='name': o['name']=r.strip('"')
            elif k=='texture': o['tex']=os.path.normpath(os.path.join(os.path.dirname(path),r.strip('"')))
            elif k=='texrep': o['rep']=tuple(map(float,r.split()))
            elif k=='loc': o['loc']=np.array(list(map(float,r.split())))
            elif k=='crease': o['crease']=float(r)
            elif k=='data': i+=1
            elif k=='numvert':
                n=int(r); o['v']=np.array([list(map(float,x.split()[:3])) for x in L[i+1:i+1+n]]).reshape(-1,3); i+=n
            elif k=='numsurf':
                n=int(r)
                for _ in range(n):
                    i+=1; fl=int(L[i].split()[1],16); mat=0
                    i+=1
                    while not L[i].startswith('refs'):
                        if L[i].startswith('mat'): mat=int(L[i].split()[1])
                        i+=1
                    m=int(L[i].split()[1]); ref=[tuple(map(float,x.split())) for x in L[i+1:i+1+m]]; i+=m
                    o['s'].append((fl,mat,ref))
            elif k=='kids':
                n=int(r); off2=off+o['loc']; o['off']=off2; objs.append(o); i+=1
                for _ in range(n): i=readobj(i,off2,o['name'])
                return i
            i+=1
        return i
    while i<len(L):
        if L[i].startswith('MATERIAL'):
            t=L[i].split(); g=lambda k,n:[float(x) for x in t[t.index(k)+1:t.index(k)+1+n]]
            mats.append(dict(rgb=g('rgb',3),spec=g('spec',3),emis=g('emis',3),shi=g('shi',1)[0],trans=g('trans',1)[0])); i+=1
        elif L[i].startswith('OBJECT'): i=readobj(i,np.zeros(3),'')
        else: i+=1
    return mats,objs
def fr(v): v=np.asarray(v,float).reshape(-1,3); return np.stack([v[:,0],-v[:,2],v[:,1]],1)
def geom(o):
    V=fr(o['v']+o['off']) if len(o['v']) else np.zeros((0,3)); tri={}
    faces=[]; ony=o.get('only'); keep=[]
    for qi,(fl,mat,ref) in enumerate(o['s']):
        if (fl&0xF)!=0 or len(ref)<3: continue
        ids=[int(r[0]) for r in ref]; P=V[ids]; n=np.zeros(3)
        for a in range(len(P)): n+=np.cross(P[a],P[(a+1)%len(P)])
        ln=np.linalg.norm(n); 
        if ln<1e-12: continue
        faces.append((fl,mat,ref,ids,n/ln,ln)); keep.append(ony is None or qi in ony)
    vf={}
    for k,f in enumerate(faces):
        for x in f[3]: vf.setdefault(x,[]).append(k)
    cc=math.cos(math.radians(o['crease']))
    out={}
    for kk,(fl,mat,ref,ids,n,ar) in enumerate(faces):
        if not keep[kk]: continue
        dbl=bool(fl&0x20); key=(mat,dbl); D=out.setdefault(key,([],[],[]))
        c=[]
        for (vi,u,v) in ref:
            vi=int(vi); nn=n
            if fl&0x10:
                s=np.zeros(3)
                for k in vf[vi]:
                    if faces[k][4]@n>=cc: s+=faces[k][4]*faces[k][5]
                l=np.linalg.norm(s); nn=s/l if l>1e-12 else n
            c.append((V[vi],nn,(u*o['rep'][0],1-v*o['rep'][1])))
        for a in range(1,len(c)-1):
            for q in (c[0],c[a],c[a+1]): D[0].append(q[0]);D[1].append(q[1]);D[2].append(q[2])
    return out
class GLB:
    def __init__(s): s.bin=bytearray(); s.j=dict(asset=dict(version='2.0',generator='ac2glb'),scene=0,scenes=[dict(nodes=[])],nodes=[],meshes=[],accessors=[],bufferViews=[],materials=[],textures=[],images=[],samplers=[dict(magFilter=9729,minFilter=9987,wrapS=10497,wrapT=10497)]); s.tx={}; s.mt={}
    def view(s,b,t=None):
        while len(s.bin)%4: s.bin.append(0)
        o=len(s.bin); s.bin+=b; v=dict(buffer=0,byteOffset=o,byteLength=len(b)); 
        if t: v['target']=t
        s.j['bufferViews'].append(v); return len(s.j['bufferViews'])-1
    def acc(s,a,ty,ct=5126,tg=34962):
        a=np.asarray(a); v=s.view(a.tobytes(),tg); d=dict(bufferView=v,componentType=ct,count=len(a),type=ty)
        if ty=='VEC3': d['min']=[float(x) for x in a.min(0)]; d['max']=[float(x) for x in a.max(0)]
        s.j['accessors'].append(d); return len(s.j['accessors'])-1
    def tex(s,p,mx=4096):
        if not os.path.exists(p):
            q=B+os.path.basename(p)
            if not os.path.exists(q):
                import glob; g=glob.glob(B+'**/'+os.path.basename(p),recursive=True); q=g[0]
            p=q
        if p in s.tx: return s.tx[p]
        im=Image.open(p); im.load(); 
        if im.mode in('P','LA'): im=im.convert('RGBA')
        if max(im.size)>mx: k=mx/max(im.size); im=im.resize((int(im.width*k),int(im.height*k)),Image.LANCZOS)
        al=False
        if im.mode=='RGBA':
            lo=np.asarray(im)[:,:,3].min(); al=lo<250
            if not al: im=im.convert('RGB')
        b=io.BytesIO(); 
        if al: im.save(b,'PNG'); mt='image/png'
        else: im.convert('RGB').save(b,'JPEG',quality=90); mt='image/jpeg'
        v=s.view(b.getvalue()); s.j['images'].append(dict(bufferView=v,mimeType=mt,name=os.path.basename(p))); s.j['textures'].append(dict(source=len(s.j['images'])-1,sampler=0))
        s.tx[p]=(len(s.j['textures'])-1,al); return s.tx[p]
    def mat(s,m,t,dbl,glass=False):
        k=(tuple(m['rgb']),m['trans'],tuple(m['emis']),m['shi'],t,dbl,glass)
        if k in s.mt: return s.mt[k]
        d=dict(name=(os.path.basename(t) if t else 'm')+('_glass' if glass else ''),doubleSided=dbl,pbrMetallicRoughness=dict(baseColorFactor=[c**2.2 if not t else min(1,c) for c in m['rgb']]+[1-m['trans']],metallicFactor=0.0,roughnessFactor=float(max(.25,min(.95,1-m['shi']/160)))))
        al=False
        if t: ti,al=s.tex(t); d['pbrMetallicRoughness']['baseColorTexture']=dict(index=ti); d['pbrMetallicRoughness']['baseColorFactor']=[1,1,1,1-m['trans']]
        if m['trans']>0.01 or glass: d['alphaMode']='BLEND'
        elif al: d['alphaMode']='MASK'; d['alphaCutoff']=0.4
        s.j['materials'].append(d); s.mt[k]=len(s.j['materials'])-1; return s.mt[k]
    def add(s,name,o,mats,xf=None,glass=False,extra=None):
        pr=[]
        for (m,dbl),(p,n,u) in geom(o).items():
            p=np.array(p,np.float64); n=np.array(n,np.float64)
            if xf is not None: p,n=xf(p,n)
            # index
            A=np.concatenate([p.astype('f4'),n.astype('f4'),np.array(u,'f4')],1); uq,inv=np.unique(np.round(A,5),axis=0,return_inverse=True); inv=inv.reshape(-1)
            uq=uq.astype('f4'); ct=5123 if len(uq)<65535 else 5125
            pr.append(dict(attributes=dict(POSITION=s.acc(uq[:,:3],'VEC3'),NORMAL=s.acc(uq[:,3:6],'VEC3'),TEXCOORD_0=s.acc(uq[:,6:8],'VEC2')),indices=s.acc(inv.astype('u2' if ct==5123 else 'u4'),'SCALAR',ct,34963),material=s.mat(mats[m],o['tex'],dbl,glass)))
        if not pr: return
        s.j['meshes'].append(dict(primitives=pr,name=name)); nd=dict(name=name,mesh=len(s.j['meshes'])-1)
        if extra: nd['extras']=extra
        s.j['nodes'].append(nd); s.j['scenes'][0]['nodes'].append(len(s.j['nodes'])-1)
    def save(s,p):
        while len(s.bin)%4: s.bin.append(0)
        s.j['buffers']=[dict(byteLength=len(s.bin))]; J=json.dumps(s.j).encode(); J+=b' '*(-len(J)%4)
        open(p,'wb').write(struct.pack('<4sII',b'glTF',2,12+8+len(J)+8+len(s.bin))+struct.pack('<I4s',len(J),b'JSON')+J+struct.pack('<I4s',len(s.bin),b'BIN\0')+s.bin); print(p,os.path.getsize(p)//1024,'KB',len(s.j['nodes']),'nodes')
if __name__=='__main__':
    for f in ['c172-common.ac','Interior/Panel/c172p-panel/c172p-interior.ac']:
        m,O=parse(B+f); print(f,len(m))
        for o in O:
            if len(o['v']): 
                V=fr(o['v']+o['off']); print(f"{o['name']}|{os.path.basename(o['tex'] or '-')}|{len(o['s'])}|{V.min(0).round(2)}{V.max(0).round(2)}")

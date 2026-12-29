import xml.etree.ElementTree as ET,re,math
def num(t):
    t=(t or '').strip(); m=re.match(r'-?\d*\.?\d+(e-?\d+)?',t.replace('--','-')); return float(m.group(0)) if m else 0.0
def grab(xml):
    r=ET.fromstring(re.sub(r'<\?xml-stylesheet.*?\?>','',open(xml,encoding='utf8',errors='replace').read()).strip()); res=[]
    for a in r.findall('animation'):
        t=a.findtext('type'); on=[(x.text or '').strip() for x in a.findall('object-name')]
        if t not in('rotate','translate','spin') or a.find('axis') is None: continue
        ax=a.find('axis'); c=a.find('center'); C=[num(c.findtext(k)) for k in('x-m','y-m','z-m')] if c is not None else [0,0,0]
        if ax.find('x1-m') is not None or ax.find('x2-m') is not None:
            p1=[num(ax.findtext(k)) for k in('x1-m','y1-m','z1-m')]; p2=[num(ax.findtext(k)) for k in('x2-m','y2-m','z2-m')]; D=[p2[i]-p1[i] for i in range(3)]; l=math.sqrt(sum(d*d for d in D)) or 1; D=[d/l for d in D]; C=C if c is not None else p1
        else: D=[num(ax.findtext(k)) for k in 'xyz']
        it=a.find('interpolation'); T=[[num(e.findtext('ind')),num(e.findtext('dep'))] for e in it.findall('entry')] if it is not None else None
        p=a.findtext('property'); f=num(a.findtext('factor')) if a.findtext('factor') else 1.0
        res.append(dict(t=t,o=on,p=(p or '').strip(),f=f,off=num(a.findtext('offset-deg') or a.findtext('offset-m')),d=D,c=C,T=T,cond=a.find('condition') is not None))
    return r,res

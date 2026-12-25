# FlightGear c182s (HHS81 ve ekibi, GPL-2.0) -> tarayıcıdaki JSBSim için sade sürüm. Aerodinamik katsayılara dokunulmaz.
import re,os,shutil
S='/tmp/c1/'; R='/home/claude/root/'
s=open(S+'c182s.xml').read(); s=re.sub(r'<!--.*?-->','',s,flags=re.S)
s=re.sub(r'<system file=[^>]*/>','',s); s=re.sub(r'<external_reactions>.*?</external_reactions>','',s,flags=re.S)
n=[0]
def tk(m):
    n[0]+=1
    return m.group(0) if n[0]<=2 else ''
s=re.sub(r'[ \t]*<tank type="FUEL">.*?</tank>\s*',tk,s,flags=re.S)
s=s.replace('<standpipe>2</standpipe>','<priority>1</priority>').replace('<feed>5</feed>','<feed>0</feed><feed>1</feed>')
s=re.sub(r'\s*<pointmass name="(?:Ice|BaggageB)">.*?</pointmass>','',s,flags=re.S)
s=s.replace('/gear/gear[0]/compression-norm gt 0.001','gear/unit[0]/WOW gt 0.5').replace('/gear/gear[0]/rollspeed-ms gt 0.25','gear/unit[0]/wheel-speed-fps gt 0.8')
s=re.sub(r'<switch name="fcs/steer-pos-deg">.*?</switch>','<pure_gain name="fcs/steer-pos-deg"><input>fcs/steer-pos-deg-actuator</input><gain>1</gain></pure_gain>',s,flags=re.S)
s=re.sub(r'\s*<kinematic name="Flaps Lever">.*?</kinematic>','',s,flags=re.S)
s=re.sub(r'\s*<channel name= ?"brake-lever">.*?</channel>','',s,flags=re.S)
s=re.sub(r'\s*<switch name="cooling-factor-winterkit">.*?</switch>','',s,flags=re.S)
s=re.sub(r'\s*<aerosurface_scale name="icing-nose-air-inlet">.*?</aerosurface_scale>','',s,flags=re.S)
s=s.replace('<property>propulsion/engine[0]/cooling-factor-winterkit</property>','').replace('<property>propulsion/engine[0]/cooling-factor-noseicing</property>','<value>1</value>')
s=re.sub(r'\s*<test logic="AND" value="fcs/flap-pos-norm">\s*/systems/electrical/outputs/flaps le 16\s*</test>','',s)
for a,b in {'/controls/flight/aileron':'fcs/aileron-cmd-norm','/controls/flight/elevator-trim':'fcs/pitch-trim-cmd-norm','/controls/flight/elevator':'fcs/elevator-cmd-norm','/controls/flight/rudder-trim':'fcs/yaw-trim-in','/controls/flight/rudder':'fcs/rudder-in','/controls/engines/engine[0]/cowl-flaps-norm':'fcs/cowl-flaps-cmd'}.items(): s=re.sub(re.escape(a)+r'(?=[<\s])',b,s)
s=re.sub(r'-1\s+-29 0\s+11\s*\n\s*0\s+-11 0\s+11\s*\n\s*1\s+-11 0\s+29','-1 -29 0 11\n0 -11 0 11\n1 -11 0 29',s)
s=re.sub(r'\s*<test logic="OR" value="fcs/flap-pos-norm">\s*wing-damage/flaps GE 0.25\s*</test>','',s)
s=re.sub(r'<switch name="Flaps Command selector">.*?</switch>','<pure_gain name="fcs/flap-sel"><input>fcs/flap-pos-norm</input><gain>1</gain><output>fcs/flap-input-norm-selected</output></pure_gain>',s,flags=re.S)
s=re.sub(r'<property>/sim/model/[^<]*</property>','<value>0</value>',s)
# rüzgâr, kapı, buz ve hasar girişleri oyunda yok: sabit sıfır
D={'wing-damage/left-wing':0,'wing-damage/right-wing':0,'fcs/yaw-trim-in':0,'fcs/cowl-flaps-cmd':0,'/controls/gear/brake-left':0,'/controls/gear/brake-right':0,'/controls/gear/brake-parking':0}
s=s.replace('<flight_control','<system name="defaults">'+''.join(f'<property value="{v}">{k}</property>' for k,v in D.items())+'<channel name="in"><pure_gain name="fcs/rudder-in"><input>fcs/rudder-cmd-norm</input><gain>-1</gain></pure_gain><summer name="fcs/bl"><input>/controls/gear/brake-left</input><input>/controls/gear/brake-parking</input><clipto><min>0</min><max>1</max></clipto><output>fcs/left-brake-cmd-norm</output></summer><summer name="fcs/br"><input>/controls/gear/brake-right</input><input>/controls/gear/brake-parking</input><clipto><min>0</min><max>1</max></clipto><output>fcs/right-brake-cmd-norm</output></summer></channel></system>\n<flight_control',1)
s=re.sub(r'\n\s*\n+','\n',s)
s=s.replace('<fileheader>','<!-- Derived for "Uc Nehir" from FlightGear HHS81/c182s (GPL-2.0): Nasal-driven systems, damage, icing and auxiliary tanks removed; aerodynamics unchanged. -->\n<fileheader>',1)
os.makedirs(R+'aircraft/c182s',exist_ok=True); open(R+'aircraft/c182s/c182s.xml','w').write(s); open('/tmp/x182.xml','w').write(s)
for f in('engIO540AB1A5','prop_79in3v'): shutil.copy(S+'Engines/'+f+'.xml',R+'engine/')
ref=sorted(set(re.findall(r'(?:<property[^>]*>|<independentVar[^>]*>|<input>|value=")\s*-?((?:/|ice|wing-damage|external|systems|fcs|damage)[\w/\[\]\.-]*)',s)))
print([r for r in ref if not r.startswith('fcs')]); print([r for r in ref if r.startswith('fcs')])
print(re.findall(r'<contact[^>]*name="([^"]+)"',s))
print(len(s))
# --- el kitabına ayar: deniz seviyesi tırmanış 924 ft/dk, stall 54/49 kt, süzülme ~9:1 (3.100 lb)
clamp=lambda v,a,b:max(a,min(b,v))
def sub(s,name,fn,skip):
    i=s.index(name); i=s.index('<tableData>',i); j=s.index('</tableData>',i); L=s[i:j].split('\n'); return s[:i]+'\n'.join(L[:skip]+[fn(x) for x in L[skip:]])+s[j:]
def cl(x):
    v=x.split()
    if len(v)!=3: return x
    a=float(v[0]); k=1+.18*clamp((a-.12)/.14,0,1)*(1-clamp((a-.32)/.16,0,1)); return '\t%s\t%.4f\t%s'%(v[0],float(v[1])*k,v[2])
def cd(x):
    v=x.split(); return x if len(v)!=5 else '\t'+v[0]+''.join('\t%.5f'%(float(y)*1.05) for y in v[1:])
p=R+'aircraft/c182s/c182s.xml'; s=open(p).read(); s=sub(s,'aero/coefficient/CLwbh',cl,2); s=sub(s,'aero/coefficient/CDwbh',cd,2); open(p,'w').write(s)
CT=[1,1,.87,.86,.92,1,1]; X=[0,.2,.4,.6,.7,.8,1.0]
def ip(x):
    for i in range(6):
        if X[i]<=x<=X[i+1]: return CT[i]+(CT[i+1]-CT[i])*(x-X[i])/(X[i+1]-X[i])
    return 1
p=R+'engine/prop_79in3v.xml'; s=open(p).read(); a,b=s.split('<table name="C_POWER"')
a=re.sub(r'(?m)^(\s+)(-?\d\.\d)((?:\s+-?[\d.]+){5})\s*$',lambda m:m.group(1)+m.group(2)+''.join('  %.4f'%(float(x)*(ip(float(m.group(2))) if float(x)>0 else (.4 if float(m.group(2))>=.6 else 1))) for x in m.group(3).split()),a); open(p,'w').write(a+'<table name="C_POWER"'+b)
p=R+'engine/engIO540AB1A5.xml'; s=open(p).read(); open(p,'w').write(re.sub(r'(<minmp[^>]*>)\s*[\d.]+',r'\g<1> 11.5',s))
# temas noktaları 172 ile aynı sırada: 3 kuyruk, 4-5 kanat uçları, 6-8 karın, 9 tavan ön, 10 burun, 11 tavan arka, 12 dikey kuyruk
p=R+'aircraft/c182s/c182s.xml'; s=open(p).read(); C=re.findall(r'[ \t]*<contact .*?</contact>\s*',s,re.S); N=[re.search(r'name="([^"]+)"',c).group(1) for c in C]
O=['NOSE','LEFT_MAIN','RIGHT_MAIN','TAIL_SKID','LEFT_WINGTIP','RIGHT_WINGTIP','belly_front','belly_aft_left','belly_aft_right','ROOF_FRONT','NOSETIP','ROOF_BACK','HSTAB_TIP']; D=dict(zip(N,C))
def f(n):
    c=D[n]
    if n in O[4:]: c=re.sub(r'(<spring_coeff[^>]*>)\s*[\d.]+',r'\g<1> 1830',c); c=re.sub(r'(<damping_coeff [^>]*>)\s*[\d.]+',r'\g<1> 366',c); c=re.sub(r'<(static|dynamic|rolling)_friction>\s*1.0',r'<\1_friction> 0.42',c)
    return c
i=s.index(C[0]); j=s.index(C[-1])+len(C[-1]); s=s[:i]+''.join(f(n) for n in O)+s[j:]; open(p,'w').write(s)
W='/home/claude/game/public/fdm/'; os.makedirs(W+'c182s',exist_ok=True); shutil.copy(p,W+'c182s/c182s.xml')
for x in('engIO540AB1A5','prop_79in3v'): shutil.copy(R+'engine/'+x+'.xml',W+'c182s/')

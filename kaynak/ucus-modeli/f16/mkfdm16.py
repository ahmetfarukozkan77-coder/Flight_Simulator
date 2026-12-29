# JSBSim F-16A (Erik Hofman, GPL) -> tarayıcıdaki JSBSim için. Aerodinamik katsayılara dokunulmaz.
import re,os,shutil
S='/home/claude/f16/js/'; R='/home/claude/root/'
s=open(S+'aircraft/f16/f16.xml').read(); s=re.sub(r'<!--.*?-->','',s,flags=re.S); s=re.sub(r'<\?xml-stylesheet[^>]*\?>','',s)
s=re.sub(r'<system file="pushback">.*?</system>','',s,flags=re.S); s=re.sub(r'<system file=[^>]*/>','',s); s=re.sub(r'<external_reactions>.*?</external_reactions>','',s,flags=re.S)
def ch(name,new=''):
    global s; n=len(s); s=re.sub(r'\s*<channel name="'+name+r'">.*?</channel>',lambda m:'\n'+new,s,count=1,flags=re.S); assert len(s)!=n,name
n=[0]
def tk(m): n[0]+=1; return m.group(0) if n[0]<=2 else ''
s=re.sub(r'[ \t]*<tank type="FUEL">.*?</tank>\s*',tk,s,flags=re.S); s=re.sub(r'<feed>[23]</feed>','',s)
ch('Hook'); ch('Canopy')
assert s.count('17250')==1; s=s.replace('17250','42000').replace('4250','7000',1) # frende burun fazla çökmesin
# gaz: %80'e kadar kuru itki, üstü art yakıcı
ch('Throttle','''<channel name="Throttle"><fcs_function name="fcs/thr-map"><function><table><independentVar>fcs/throttle-cmd-norm</independentVar><tableData>0 0
0.8 1
0.82 1
1 2</tableData></table></function><output>fcs/throttle-pos-norm</output></fcs_function></channel>
<channel name="Brakes">
<summer name="fcs/bl"><input>/controls/gear/brake-left</input><input>/controls/gear/brake-parking</input><clipto><min>0</min><max>1</max></clipto><output>fcs/left-brake-cmd-norm</output></summer>
<summer name="fcs/br"><input>/controls/gear/brake-right</input><input>/controls/gear/brake-parking</input><clipto><min>0</min><max>1</max></clipto><output>fcs/right-brake-cmd-norm</output></summer>
<fcs_function name="fcs/steer-f"><function><product><property>fcs/rudder-cmd-norm</property><value>-1</value><table><independentVar>velocities/vg-fps</independentVar><tableData>0 32
20 28
50 12
100 5
170 2
250 1</tableData></table></product></function><output>fcs/steer-tgt</output></fcs_function>
<lag_filter name="fcs/steer-lag"><input>fcs/steer-tgt</input><c1>4</c1><output>fcs/steer-pos-deg</output></lag_filter>
</channel>''')
s=re.sub(r'<scheduled_gain name="fcs/scheduled-steer-pos-deg">.*?</scheduled_gain>','',s,flags=re.S)
D={'/controls/gear/brake-left':0,'/controls/gear/brake-right':0,'/controls/gear/brake-parking':0}
s=s.replace('<flight_control','<system name="defaults">'+''.join(f'<property value="{v}">{k}</property>' for k,v in D.items())+'</system>\n<flight_control',1)
s=s.replace('<property>fcs/fbw-override</property>','<property value="0">fcs/fbw-override</property>')
# Orijinal yunuslama yasası kolu bırakınca 0,5 g'ye çöküyor. Üstüne yavaş bir tutucu eklenir: kol ortadayken uçuş yolu korunur
# rot: kalkışta hafif çekişte de burun kalksın diye kol komutu güçlenir (yalnızca yerde, gaz açıkken)
# (hafif yatışta kaldırma kaybı da telafi edilir), kol oynayınca tutucu son değerinde bekler.
HOLD='''<fcs_function name="fcs/hold-n"><function><quotient><value>1</value><max><value>0.77</value><cos><property>attitude/phi-rad</property></cos></max></quotient></function></fcs_function>
<fcs_function name="fcs/hold-err"><function><difference><product><quotient><value>32.174</value><max><value>150</value><property>velocities/vt-fps</property></max></quotient><difference><product><property>fcs/hold-n</property><table><independentVar>attitude/phi-rad</independentVar><tableData>-1.2 0.6
-0.75 1
0.75 1
1.2 0.6</tableData></table></product><table><independentVar>fcs/elevator-cmd-norm</independentVar><tableData>-1 -7.6
-0.04 0
0.04 0
1 3</tableData></table><product><cos><property>attitude/phi-rad</property></cos><cos><property>attitude/theta-rad</property></cos></product></difference></product><property>velocities/q-rad_sec</property></difference></function></fcs_function>
<switch name="fcs/hold-trig"><default value="0"/><test logic="OR" value="-1">gear/unit[1]/WOW gt 0.5
gear/unit[2]/WOW gt 0.5
velocities/vc-kts lt 60</test><test logic="OR" value="1">aero/alpha-deg gt 16
aero/alpha-deg lt -8
fcs/elevator-cmd-norm lt -0.05
fcs/elevator-cmd-norm gt 0.05</test></switch>
<pid name="fcs/hold-pid"><trigger>fcs/hold-trig</trigger><input>fcs/hold-err</input><kp>-2.5</kp><ki>-3.0</ki><kd>0</kd><clipto><min>-0.6</min><max>0.3</max></clipto></pid>
<fcs_function name="fcs/rot-f"><function><product><property>gear/unit[1]/WOW</property><table><independentVar>velocities/vc-kts</independentVar><tableData>110 0
150 1</tableData></table><table><independentVar>fcs/throttle-cmd-norm</independentVar><tableData>0.5 0
0.7 1</tableData></table><table><independentVar>fcs/elevator-cmd-norm</independentVar><tableData>-1 0
-0.45 -0.55
-0.1 -0.45
-0.03 0
1 0</tableData></table><table><independentVar>attitude/theta-deg</independentVar><tableData>5 1
11 0</tableData></table></product></function></fcs_function>
<lag_filter name="fcs/rot-lag"><input>fcs/rot-f</input><c1>2.5</c1></lag_filter>
'''
KR,KB,ARI=[float(x) for x in os.environ.get('YAW','3,6,-1.5').split(',')]
# Orijinal sapma sönümleyici dönüşün kendi dönme hızına da karşı koyuyordu; koordineli dönüş payı çıkarıldı, yana kayma tutucusu eklendi
ch('Yaw',f'''<channel name="Yaw">
<fcs_function name="fcs/yaw-law"><function><product><table><independentVar>velocities/vc-kts</independentVar><tableData>50 0
110 1</tableData></table><sum>
<product><value>{KR}</value><difference><property>velocities/r-rad_sec</property><product><quotient><value>32.174</value><max><value>150</value><property>velocities/vt-fps</property></max></quotient><sin><property>attitude/phi-rad</property></sin><cos><property>attitude/theta-rad</property></cos></product></difference></product>
<product><value>-{KB}</value><difference><value>1</value><property>gear/unit[1]/WOW</property></difference><property>aero/beta-rad</property></product>
<product><value>{ARI}</value><property>fcs/left-aileron-pos-norm</property><table><independentVar>aero/alpha-rad</independentVar><tableData>0 0
0.35 1</tableData></table></product></sum></product></function></fcs_function>
<fcs_function name="fcs/yaw-ped"><function><product><property>fcs/rudder-cmd-norm</property><table><independentVar>velocities/vc-kts</independentVar><tableData>200 1
450 0.35</tableData></table></product></function></fcs_function>
<summer name="fcs/yaw-scheduler"><input>fcs/yaw-ped</input><input>fcs/yaw-law</input><clipto><min>-1</min><max>1</max></clipto></summer>
<kinematic name="fcs/rudder-position"><input>fcs/yaw-scheduler</input><traverse><setting><position>-1</position><time>0</time></setting><setting><position>1</position><time>0.6</time></setting></traverse><output>fcs/rudder-pos-norm</output></kinematic>
<aerosurface_scale name="fcs/rudder-control"><input>fcs/rudder-pos-norm</input><range><min>-0.524</min><max>0.524</max></range><output>fcs/rudder-pos-rad</output></aerosurface_scale>
</channel>''')
k='<summer name="fcs/elevator-cmd-limiter">'; assert s.count(k)==1; s=s.replace(k,HOLD+k)
q='<input>fcs/pitch-trim-cmd-norm</input>'; assert s.count(q)==1; s=s.replace(q,'<input>fcs/hold-pid</input>\n<input>fcs/rot-lag</input>')
def con(n,x,y,z,mu=.4,k=30000,c=6000): return f'''<contact type="STRUCTURE" name="{n}"><location unit="IN"><x> {x} </x><y> {y} </y><z> {z} </z></location><static_friction> {mu} </static_friction><dynamic_friction> {mu} </dynamic_friction><rolling_friction> {mu} </rolling_friction><spring_coeff unit="LBS/FT"> {k} </spring_coeff><damping_coeff unit="LBS/FT/SEC"> {c} </damping_coeff><max_steer unit="DEG"> 0 </max_steer><brake_group> NONE </brake_group><retractable> 0 </retractable></contact>'''
CON=[('TAIL',-15,0,-22),('LEFT_WINGTIP',-121.3,-189,0),('RIGHT_WINGTIP',-121.3,189,0),('BELLY',-190,0,-40),('VENTRAL_L',-97.6,-24.8,-48),('VENTRAL_R',-97.6,24.8,-48),('CANOPY',-325,0,42),('NOSE',-486.6,0,-8.7),('SPINE',-170,0,34),('FIN',-27.2,0,123.2)]
i=s.index('<contact type="STRUCTURE" name="LEFT_WT">'); j=s.index('</ground_reactions>')
s=s[:i]+'\n'.join(con(*p) for p in CON)+'\n'+s[j:]
s=re.sub(r'\n\s*\n+','\n',s); s=re.sub(r'(?m)^[ \t]+','',s); s=s.replace('thruster file="direct"','thruster file="direct16"')
s=s.replace('<fileheader>','<!-- Derived for "Three Rivers Flight Sim" from the JSBSim f16.xml (Erik Hofman, GPL): external tanks, hook, canopy and pushback removed; brakes, steering and throttle mapping replaced; aerodynamics unchanged. -->\n<fileheader>',1)
os.makedirs(R+'aircraft/f16',exist_ok=True); s=re.sub(r'name="General Dynamics F-16A"','name="f16"',s); open(R+'aircraft/f16/f16.xml','w').write(s)
shutil.copy(S+'engine/F100-PW-229.xml',R+'engine/F100-PW-229.xml'); shutil.copy(S+'engine/direct.xml',R+'engine/direct16.xml')
W='/home/claude/game/public/fdm/f16/'; os.makedirs(W,exist_ok=True)
for a,b in (('aircraft/f16/','f16.xml'),('engine/','F100-PW-229.xml'),('engine/','direct16.xml')): shutil.copy(R+a+b,W+b)
print(len(s))

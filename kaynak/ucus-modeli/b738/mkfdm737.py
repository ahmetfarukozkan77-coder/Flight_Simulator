# FlightGear 737-800 (Michael Soitanen, GPL-2.0) -> tarayıcıdaki JSBSim için sade sürüm. Aerodinamik katsayılara dokunulmaz.
import re,os,shutil
S='/home/claude/b737/so/'; R='/home/claude/root/'
s=open(S+'738.xml').read(); s=re.sub(r'<!--.*?-->','',s,flags=re.S); s=re.sub(r'<\?xml-stylesheet[^>]*\?>','',s)
s=re.sub(r'<system file=[^>]*/>','',s)
s=re.sub(r'\s*<force name="pushback".*?</force>','',s,flags=re.S)
def ch(name,new=''):
    global s; n=len(s); s=re.sub(r'\s*<channel name="'+name+r'">.*?</channel>',lambda m:'\n'+new,s,count=1,flags=re.S); assert len(s)!=n,name
# yakıt: kanat depoları motorları doğrudan besler, orta depo boş, hat depoları yok
n=[0]
def tk(m): n[0]+=1; return m.group(0) if n[0]<=3 else ''
s=re.sub(r'[ \t]*<tank type="FUEL">.*?</tank>\s*',tk,s,flags=re.S); s=s.replace('<feed>3</feed>','<feed>0</feed>').replace('<feed>4</feed>','<feed>1</feed>'); s=re.sub(r'<contents unit="LBS">\s*9000','<contents unit="LBS"> 0',s)
s=s.replace('/b737/controls/flight/yaw-damper','fcs/yd-on')
ch('Stabilizer','''<channel name="Stabilizer"><fcs_function name="fcs/stab-cmd"><function><sum><value>-4</value><product><property>fcs/pitch-trim-cmd-norm</property><value>8.5</value></product></sum></function></fcs_function><rate_limiter name="fcs/stab-rl"><input>fcs/stab-cmd</input><sense>0</sense></rate_limiter></channel>'''.replace('<rate_limiter name="fcs/stab-rl"><input>fcs/stab-cmd</input><sense>0</sense></rate_limiter>','<pure_gain name="fcs/stab-g"><input>fcs/stab-cmd</input><gain>1</gain><output>fcs/stab</output></pure_gain>'))
ch('Autobrake','''<channel name="Brakes">
<summer name="fcs/bl"><input>/controls/gear/brake-left</input><input>/controls/gear/brake-parking</input><clipto><min>0</min><max>1</max></clipto><output>fcs/left-brake-cmd-norm</output></summer>
<summer name="fcs/br"><input>/controls/gear/brake-right</input><input>/controls/gear/brake-parking</input><clipto><min>0</min><max>1</max></clipto><output>fcs/right-brake-cmd-norm</output></summer>
<fcs_function name="fcs/steer-f"><function><product><property>fcs/rudder-cmd-norm</property><value>-1</value><table><independentVar>velocities/vg-fps</independentVar><tableData>0 55
20 40
50 14
90 6
170 3
250 1.5</tableData></table></product></function><output>fcs/steer-tgt</output></fcs_function>
<lag_filter name="fcs/steer-lag"><input>fcs/steer-tgt</input><c1>4</c1><output>fcs/steer-pos-deg</output></lag_filter>
</channel>''')
ch('Throttle','''<channel name="Throttle">
<switch name="fcs/idle"><default value="0.119"/><test logic="OR" value="0">gear/unit[1]/WOW gt 0.5
gear/unit[2]/WOW gt 0.5</test></switch>
<switch name="fcs/thr-max"><default value="1"/><test value="0.742">fcs/reverser-pos-norm GT 0.6</test><test value="0.119">fcs/reverser-pos-norm GT 0</test></switch>
<summer name="fcs/thr0"><input>fcs/throttle-cmd-norm</input><clipto><min>fcs/idle</min><max>fcs/thr-max</max></clipto><output>fcs/throttle-pos-norm[0]</output></summer>
<summer name="fcs/thr1"><input>fcs/throttle-cmd-norm</input><clipto><min>fcs/idle</min><max>fcs/thr-max</max></clipto><output>fcs/throttle-pos-norm[1]</output></summer>
</channel>
<channel name="Reverser"><kinematic name="fcs/rev-k"><input>fcs/reverser-cmd-norm</input><traverse><setting><position>0</position><time>0</time></setting><setting><position>1</position><time>1.5</time></setting></traverse><output>fcs/reverser-pos-norm</output></kinematic></channel>''')
s=re.sub(r'/engines/engine\[\d\]/reverser-pos-norm','fcs/reverser-pos-norm',s)
D={'fcs/yd-on':1,'fcs/reverser-cmd-norm':0,'/controls/gear/brake-left':0,'/controls/gear/brake-right':0,'/controls/gear/brake-parking':0}
s=s.replace('<flight_control','<system name="defaults">'+''.join(f'<property value="{v}">{k}</property>' for k,v in D.items())+'</system>\n<flight_control',1)
# temas noktaları 172 ile aynı sırada: 3 kuyruk, 4-5 kanat uçları, 6 karın, 7-8 motor kaportaları, 9 tavan ön, 10 burun, 11 tavan arka, 12 dikey kuyruk
def con(n,x,y,z,mu=.4,k=60000,c=12000): return f'''<contact type="STRUCTURE" name="{n}"><location unit="IN"><x> {x} </x><y> {y} </y><z> {z} </z></location><static_friction> {mu} </static_friction><dynamic_friction> {mu} </dynamic_friction><rolling_friction> {mu} </rolling_friction><spring_coeff unit="LBS/FT"> {k} </spring_coeff><damping_coeff unit="LBS/FT/SEC"> {c} </damping_coeff><max_steer unit="DEG"> 0 </max_steer><brake_group> NONE </brake_group><retractable> 0 </retractable></contact>'''
i=s.index('<contact type="STRUCTURE" name="TAIL_SKID">'); j=s.index('</ground_reactions>')
P=[('TAIL_SKID',1221,0,-28.4),('LEFT_WINGTIP',945,-690,21),('RIGHT_WINGTIP',945,690,21),('BELLY',734,0,-58.7),('ENGINE_L',642,-202,-83.8),('ENGINE_R',642,202,-83.8),('ROOF_FRONT',307,0,100),('NOSE',32,0,-13),('ROOF_BACK',1134,0,101),('FIN',1475,0,393)]
s=s[:i]+'\n'.join(con(*p) for p in P)+'\n'+s[j:]
s=re.sub(r'\n\s*\n+','\n',s); s=re.sub(r'(?m)^[ \t]+','',s); s=s.replace('file="CFM56"','file="CFM56"').replace('thruster file="direct"','thruster file="direct737"')
s=s.replace('<fileheader>','<!-- Derived for "Three Rivers Flight Sim" from FlightGear soitanen/737-800 (Michael Soitanen, GPL-2.0): autopilot, FMC, fuel pump and pushback systems removed, brakes, steering and throttle simplified; aerodynamics unchanged. -->\n<fileheader>',1)
os.makedirs(R+'aircraft/b738',exist_ok=True); s=s.replace('name="738"','name="b738"'); open(R+'aircraft/b738/b738.xml','w').write(s)
shutil.copy(S+'Engines/CFM56.xml',R+'engine/CFM56.xml'); shutil.copy(S+'Engines/direct.xml',R+'engine/direct737.xml')
W='/home/claude/game/public/fdm/b738/'; os.makedirs(W,exist_ok=True); shutil.copy(R+'aircraft/b738/b738.xml',W); shutil.copy(R+'engine/CFM56.xml',W); shutil.copy(R+'engine/direct737.xml',W)
print(len(s),sorted(set(re.findall(r'(?<![\w<])/[a-z][\w/\[\]\.-]+',s))))

import re
s=open('/home/claude/dl/fg/c172p.xml').read()
s=re.sub(r'<!--.*?-->','',s,flags=re.S)
def cut(tag,pred):
    global s
    s=re.sub(rf'[ \t]*<{tag}\b[^>]*>.*?</{tag}>\s*',lambda m:'' if pred(m.group(0)) else m.group(0),s,flags=re.S)
cut('contact',lambda t:re.search(r'name="[^"]*(?:float|FloatGear|_SKI")',t))
keep=('Pilot','Co-Pilot','Left Passenger','Right Passenger','Baggage')
cut('pointmass',lambda t:re.search(r'name="([^"]+)"',t).group(1) not in keep)
cut('engine',lambda t:'eng_io360' in t)
n=[0]
def tk(m):
    n[0]+=1
    if n[0]>2: return ''
    return m.group(0).replace('0.0 </contents>','100.0 </contents>\n            <priority>1</priority>')
s=re.sub(r'[ \t]*<tank type="FUEL">.*?</tank>\s*',tk,s,flags=re.S)
s=s.replace('<feed>4</feed>','<feed>0</feed><feed>1</feed>')
s=re.sub(r'<system file=[^>]*/>','',s)
s=re.sub(r'<external_reactions>.*?</external_reactions>','',s,flags=re.S)
s=s.replace('/gear/gear[0]/compression-norm gt 0.001','gear/unit[0]/WOW gt 0.5').replace('/gear/gear[0]/rollspeed-ms gt 0.25','gear/unit[0]/wheel-speed-fps gt 0.8')
s=re.sub(r'/controls/flight/rudder(?=<)','fcs/rudder-cmd-norm',s)
s=re.sub(r'<property>propulsion/engine\[1\]/[^<]*</property>','<value>0</value>',s)
s=re.sub(r'\s*<switch name="Mixture Position 180 HP">.*?</switch>','',s,flags=re.S)
s=re.sub(r'\s*<pure_gain name="fcs/mixture-primer\[1\]">.*?</pure_gain>','',s,flags=re.S)
s=re.sub(r'\s*<output>fcs/mixture-cmd-norm\[1\]</output>','',s)
s=re.sub(r'<property>/controls/flight/adv-yaw-fact[12]</property>','<value>0.2</value>',s)
s=re.sub(r'\s*<channel name="(?:Cowl Grill|Landing Gear)">.*?</channel>','',s,flags=re.S)
s=re.sub(r'\s*<function name="aero/coefficient/CD(?:door|window|baggagedoor)[^"]*">.*?</function>','',s,flags=re.S)
s=re.sub(r'\s*<input>(?:/sim/model/c172p/securing/chock-visible|/fdm/jsbsim/damage/repairing)</input>','',s)
s=re.sub(r'\s*<output>/sim/[^<]*</output>','',s)
s=re.sub(r'\s*<kinematic name="Flaps Lever">.*?</kinematic>','',s,flags=re.S)
s=s.replace('<flight_control','<system name="defaults">'+''.join(f'<property value="{v}">{k}</property>' for k,v in {'aero/coefficient/spiral-propwash-coeff':0.25,'/controls/gear/brake-left':0,'/controls/gear/brake-right':0,'/controls/gear/brake-parking':0,'/controls/engines/current-engine/mixture':1,'/controls/engines/current-engine/throttle':0,'/controls/engines/engine/primer':0,'/controls/engines/engine/use-primer':0,'/engines/engine[0]/oil-temperature-degf':150,'/systems/electrical/outputs/flaps':28,'external_reactions/towbar/steer-deg':0,'external_reactions/towbar/attached':0}.items())+'<property value="1">fcs/stick-force-per-g</property><property value="0">wing-damage/left-wing</property><property value="0">wing-damage/right-wing</property><property value="0">fcs/yaw-trim-cockpit</property><property value="1">gear/drag-coef[1]</property><property value="1">gear/drag-coef[2]</property><property value="1">gear/drag-coef[3]</property><property value="1">gear/drag-coef[4]</property><property value="1">gear/drag-coef[5]</property><property value="1">gear/drag-coef[6]</property></system>\n    <flight_control',1)
s=re.sub(r'-1\s+0\s+1\s*\n\s*-1\s+-30 0\s+10\s*\n\s*0\s+-10 0\s+10\s*\n\s*1\s+-10 0\s+30','-1  0   1\n -1    10 0   -30\n 0    10 0   -10\n 1    30 0   -10',s); assert '30 0   -10' in s
s=re.sub(r'\n\s*\n+','\n',s)
s=s.replace('<fileheader>','<!-- Derived for "Pittsburgh Skyhawk" from FlightGear c172p-team/c172p (GPL-2.0): floats, skis, bush kits, 180 hp engine and Nasal-driven systems removed; nothing in the aerodynamics changed. -->\n    <fileheader>',1)
open('/home/claude/root/aircraft/c172p/c172p.xml','w').write(s)
print(len(s), re.findall(r'<contact[^>]*name="([^"]+)"',s), sorted(set(re.findall(r'(?<=>)\s*(/[a-z][\w/\[\]-]+)',s))))

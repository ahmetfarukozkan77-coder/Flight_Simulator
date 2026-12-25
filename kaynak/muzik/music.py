import mido,random,subprocess,numpy as np,scipy.signal as sg,scipy.io.wavfile as wf
random.seed(5); BPM=70; TPB=480; SR=44100
N={'C':0,'C#':1,'D':2,'Eb':3,'E':4,'F':5,'F#':6,'G':7,'G#':8,'A':9,'Bb':10,'B':11}
def n(s): 
    p=s[:-1]; return N[p]+12*(int(s[-1])+1)
# akor: bas, yaylı sesleri (tenor..sopran)
C={'D':('D2','D3 A3 D4 F#4 A4'),'A/C#':('C#2','E3 A3 C#4 E4 A4'),'Bm7':('B1','F#3 A3 D4 F#4 B4'),'G':('G1','G3 B3 D4 G4 B4'),'Gmaj7':('G1','G3 B3 D4 F#4 B4'),'D/F#':('F#1','F#3 A3 D4 F#4 A4'),'Asus':('A1','E3 A3 D4 E4 A4'),'A':('A1','E3 A3 C#4 E4 A4'),'Bm':('B1','F#3 B3 D4 F#4 B4'),'Em7':('E2','G3 B3 D4 E4 G4'),'F#m':('F#1','F#3 A3 C#4 F#4 A4'),'Dadd9':('D2','D3 A3 E4 F#4 A4'),'G/A':('A1','G3 B3 D4 G4 B4')}
A=['D','A/C#','Bm7','G','D/F#','G','Asus','A']; B=['Bm','Gmaj7','D/F#','A','Bm','G','Em7','G/A']; Br=['Gmaj7','A','F#m','Bm','Em7','G','Asus','A']
form=[('i',A),('a',A),('b',B),('a2',A),('c',Br),('o',['D','A/C#','Bm7','G','D/F#','G','Dadd9','Asus'])]
M={'a':[('A4',0,1.5),('D5',1.5,.5),('E5',2,1),('F#5',3,1),('E5',4,2.5),('A4',6.5,.5),('C#5',7,1),('D5',8,1.5),('F#5',9.5,.5),('A5',10,2),('G5',12,2),('F#5',14,1),('E5',15,1),('F#5',16,1.5),('E5',17.5,.5),('D5',18,2),('B4',20,1.5),('D5',21.5,.5),('E5',22,1),('F#5',23,1),('E5',24,4),('C#5',28,2.5),('A4',30.5,1.5)],
   'b':[('F#5',0,2),('B5',2,1.5),('A5',3.5,.5),('F#5',4,3),('D5',7,1),('F#5',8,2),('A5',10,1),('F#5',11,1),('E5',12,4),('D5',16,2),('F#5',18,1.5),('B5',19.5,.5),('A5',20,2),('G5',22,2),('G5',24,1.5),('F#5',25.5,.5),('E5',26,2),('D5',28,2),('E5',30,2)],
   'c':[('B5',0,2),('A5',2,1),('F#5',3,1),('E5',4,3),('A4',7,1),('C#5',8,2),('E5',10,1),('A5',11,1),('F#5',12,4),('G5',16,2),('E5',18,1),('G5',19,1),('B5',20,2.5),('A5',22.5,1.5),('A5',24,4),('E5',28,4)]}
P={'piano':(0,0),'str':(1,48),'horn':(2,60),'pad':(3,89),'cello':(4,42),'harp':(5,46),'vln':(6,49),'flute':(7,73),'choir':(8,52)}
ev={k:[] for k in P}
def note(tr,p,b,d,v,h=.012):
    t=b+random.gauss(0,h if tr in('piano','harp') else h*.6); t=max(0,t); ev[tr].append((t,'on',p,int(max(1,min(127,v+random.gauss(0,3)))))); ev[tr].append((t+d,'off',p,0))
def cc(tr,b,c,v): ev[tr].append((b,'cc',c,int(max(0,min(127,v)))))
def swell(tr,b0,b1,v0,v1):
    k=max(2,int((b1-b0)*4))
    for i in range(k+1): cc(tr,b0+(b1-b0)*i/k,11,v0+(v1-v0)*i/k)
b=0; I={'i':0,'a':1,'b':2,'a2':3,'c':4,'o':1}
for sec,ch in form:
    lv=I[sec]
    for i,c in enumerate(ch):
        bs,vo=C[c]; V=[n(x) for x in vo.split()]; t=b+i*4; root=n(bs)
        # piyano kırık akor
        pat=[V[0],V[1],V[2],V[3],V[4],V[3],V[2],V[1]] if lv!=0 else [V[0],V[2],V[3],V[4],V[3],V[2]]
        step=4/len(pat)
        if sec!='c':
            for k,p in enumerate(pat): note('piano',p,t+k*step,step*1.9,(44 if k else 52)+lv*3-(6 if sec=='o' else 0))
            note('piano',root+12,t,3.9,50+lv*4)
        else:
            for k in range(4): 
                for p in V[1:4]: note('piano',p,t+k,.95,46+ (8 if k==0 else 0))
            note('piano',root,t,3.9,62); note('piano',root+12,t,3.9,58)
        if lv>=1 and sec!='o' or sec=='o' and i<6:
            for p in V[:4]: note('str',p,t-.05,4.15,58+lv*7)
            note('cello',root+12,t-.05,4.1,60+lv*7)
        if lv>=3: note('cello',root,t,4.1,74); [note('vln',p+12,t-.05,4.1,60+lv*5) for p in V[2:5:2]]
        if lv>=2: note('pad',V[1],t,4,48); note('pad',V[3],t,4,48)
        if lv in(2,4): 
            for k,p in enumerate([V[2]+12,V[3]+12,V[4]+12,V[3]+12]): note('harp',p,t+k*.5+.0,1.6,44+lv*3)
        if lv==4: [note('choir',p,t,4.05,50) for p in V[1:4]]
    L=len(ch)*4
    mel=M['a' if sec in('a','a2') else 'b' if sec=='b' else 'c' if sec=='c' else 'a']
    if sec=='i':
        for p,o,d in mel[:11]: note('piano',n(p),b+o,d*1.1,60)
    elif sec=='a':
        for p,o,d in mel: note('piano',n(p),b+o,d*1.05,72); 
    elif sec=='b':
        for p,o,d in mel: note('horn',n(p)-12,b+o-.04,d*.98,78); note('piano',n(p),b+o,d,52)
    elif sec=='a2':
        for p,o,d in mel: note('vln',n(p),b+o-.05,d*1.02,92); note('vln',n(p)+12,b+o-.05,d*1.02,74); note('horn',n(p)-12,b+o-.04,d,66); note('piano',n(p)+12,b+o,d,56)
    elif sec=='c':
        for p,o,d in mel: note('vln',n(p),b+o-.05,d*1.02,104); note('vln',n(p)+12,b+o-.05,d*1.02,84); note('horn',n(p)-12,b+o-.04,d,88); note('flute',n(p)+12,b+o,d,60)
    else:
        for p,o,d in mel[:14]: note('piano',n(p),b+o,d*1.1,58)
    e0,e1={'i':(40,50),'a':(54,82),'b':(74,96),'a2':(88,108),'c':(100,120),'o':(86,38)}[sec]
    for tr in('str','cello','vln','horn','pad','choir','flute'): swell(tr,b,b+L-.5,e0,e1)
    b+=L
total=b
mid=mido.MidiFile(ticks_per_beat=TPB)
def track(k):
    ch,pg=P[k]; ch=ch if ch<9 else ch+1; t=mido.MidiTrack(); t.append(mido.MetaMessage('set_tempo',tempo=mido.bpm2tempo(BPM))); t.append(mido.Message('program_change',channel=ch,program=pg)); pan={'piano':60,'str':64,'horn':44,'cello':84,'harp':34,'vln':42,'pad':64,'flute':70,'choir':64}[k]; vol={'piano':104,'str':86,'horn':82,'pad':52,'cello':90,'harp':74,'vln':78,'flute':58,'choir':46}[k]
    t+= [mido.Message('control_change',channel=ch,control=7,value=vol),mido.Message('control_change',channel=ch,control=10,value=pan),mido.Message('control_change',channel=ch,control=91,value=0)]
    if k=='piano': # pedal
        for i in range(int(total/4)): ev[k].append((i*4+.03,'cc',64,127)); ev[k].append((i*4+3.93,'cc',64,0))
    last=0
    for tm,ty,a,v in sorted(ev[k],key=lambda e:(e[0],e[1]!='off')):
        tk=int(max(0,tm)*TPB); m=mido.Message('note_on',channel=ch,note=a,velocity=v,time=tk-last) if ty=='on' else mido.Message('note_off',channel=ch,note=a,velocity=0,time=tk-last) if ty=='off' else mido.Message('control_change',channel=ch,control=a,value=v,time=tk-last); last=tk; t.append(m)
    t.append(mido.Message('control_change',channel=ch,control=1,value=0,time=TPB*8)); mid.tracks.append(t)
for k in P: track(k)
mid.save('/tmp/tema.mid')
subprocess.run(['fluidsynth','-ni','-g','0.5','-r',str(SR),'-R','0','-C','0','-F','/tmp/tema.wav','/usr/share/sounds/sf2/FluidR3_GM.sf2','/tmp/tema.mid'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
sr,x=wf.read('/tmp/tema.wav'); x=x.astype(float)/32768
# salon yankısı: üstel sönümlü, yüksek frekansı erken sönen iki kanallı gürültü
L=int(SR*3.4); t=np.arange(L)/SR; rs=np.random.RandomState(2); ir=np.stack([rs.randn(L),rs.randn(L)],1)
lo=sg.sosfilt(sg.butter(2,1800,'low',fs=SR,output='sos'),ir,axis=0)*np.exp(-t*2.0)[:,None]*1.5; hi=sg.sosfilt(sg.butter(2,[1800,7000],'band',fs=SR,output='sos'),ir,axis=0)*np.exp(-t*4.2)[:,None]
ir=lo+hi; ir[:int(.018*SR)]=0; ir=sg.sosfilt(sg.butter(2,160,'high',fs=SR,output='sos'),ir,axis=0); ir/=np.sqrt((ir**2).sum(0))
wet=np.stack([sg.fftconvolve(x[:,c]*.75+x[:,1-c]*.25,ir[:,c]) for c in(0,1)],1); y=np.zeros_like(wet); y[:len(x)]+=x; y+=wet*.42
loop=int(total*60/BPM*SR); out=y[:loop].copy(); tail=y[loop:loop*2]; out[:len(tail)]+=tail   # kuyruk başa sarılır: dikişsiz döngü
out=sg.sosfilt(sg.butter(1,7500,'low',fs=SR,output='sos'),out,axis=0)*.35+out*.65
out/=np.abs(out).max()/ .89; out=np.tanh(out*1.25)/np.tanh(1.25)*.9
wf.write('/tmp/tema_final.wav',SR,(out*32767).astype('i2')); print('sn',loop/SR,'rms',np.sqrt((out**2).mean()), [round(float(np.sqrt((s**2).mean())),3) for s in np.array_split(out,12)])

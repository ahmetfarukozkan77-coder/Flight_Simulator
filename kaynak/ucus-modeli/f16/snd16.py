import numpy as np,os
from scipy.io import wavfile
from scipy.signal import resample_poly
D='/home/claude/f16/yv/Sounds/'; O='/home/claude/game/public/sounds/f16/'; os.makedirs(O,exist_ok=True); R=32000
def ld(n):
    import warnings; warnings.filterwarnings('ignore'); r,d=wavfile.read(D+n+'.wav'); d=d.astype(float)/32768; d=d.mean(1) if d.ndim>1 else d
    from math import gcd; g=gcd(r,R); return resample_poly(d,R//g,r//g) if r!=R else d
def sv(n,d): wavfile.write(O+n+'.wav',R,(np.clip(d,-1,1)*32767).astype('<i2')); print(n,round(len(d)/R,1),'sn rms',round(20*np.log10(d.std()),1),os.path.getsize(O+n+'.wav')//1024,'KB')
def loop(d,T,x=.4):
    n=int(T*R); x=int(x*R); d=d[:n+x]; n=len(d)-x; o=d[:n].copy(); t=np.linspace(0,1,x); o[:x]=d[:x]*np.sqrt(t)+d[n:n+x]*np.sqrt(1-t); return o
nr=lambda d,db:d/d.std()*10**(db/20)
for n,a in dict(in1='Idle',in2='N2_88',in3='N100').items():
    d=ld(f'Timi/F-16_In_{a}_Low-left')+ld(f'Timi/F-16_In_{a}_High-left')*1.0; sv(n,nr(loop(d[R//2:],6),-17))
sv('in4',nr(loop(ld('Timi/F-16_In_Afterburner-left')[R//2:],6),-17)); sv('in5',nr(loop(ld('Timi/F-16_In_G-left')[R//2:],5),-17))
sv('out1',nr(loop(ld('GEED/exterior_ground_idle_loop_mono'),6),-17)); sv('out2',nr(loop(ld('GEED/mil_exterior'),3.9),-17)); sv('out3',nr(loop(ld('GEED/afterburner_exterior')[:int(4.6*R)],4.1),-15))
for n,a in dict(pullup='betty/pullup',altitude='betty/altitude',warning='betty/warning',bingo='betty/bingo',caution='betty/caution',gear='gear-transit-internal',lock='gear-lock-internal',detent='Cockpit/throttle-detent',touch='touchdown').items(): d=ld(a); sv(n,d/np.abs(d).max()*.8)

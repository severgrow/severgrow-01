"""The wear on the PACT plates (docs/PACT.md section 13; owner, 2026-12-23: "more matt more worn off
slightly"). One small picture, the same every time: python3 scripts/build-plate-wear.py
The paper and the frame are the real card's own (assets/cards/back-frame.webp); this only handles it a little.
  plate-wear.webp  tiles in both directions: print rubbed off in patches, scratches, a few pale scuffs
"""
import numpy as np
from PIL import Image
rng=np.random.default_rng(20261223)
def noise(n,scale):   # tileable smooth noise, 0..1
    f=np.fft.fftfreq(n)*n; k=np.hypot(*np.meshgrid(f,f)); w=np.exp(-(k/(n/scale))**2)
    x=np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((n,n)))*w)); x-=x.min(); return x/x.max()
def norm(x): return (x-x.mean())/x.std()
noise(192,26),noise(192,4),noise(192,1.6)   # (an edge once drawn here: kept so the wear lies where it always has)
# the surface: print rubbed off in patches and scratches (in the plate's own dark), a few pale scuffs
n=208
big=norm(noise(n,40)); mid=norm(noise(n,9)); fine=norm(noise(n,2.2))
rub=np.clip((0.9*mid+0.8*fine+0.7*big-1.5)/0.9,0,1)
scr=np.zeros((n,n)); pale=np.zeros((n,n))
for i in range(20):
    x,y=rng.random(2)*n; th=rng.normal(-0.6,0.35); L=rng.integers(18,80); w=rng.uniform(.5,1.0); t=scr if i%3 else pale
    for s in np.linspace(0,1,L*2):
        px=(x+np.cos(th)*s*L+1.2*np.sin(s*5+i))%n; py=(y+np.sin(th)*s*L)%n
        t[int(py),int(px)]=max(t[int(py),int(px)],w*np.sin(np.pi*s)**.6)
dark=np.clip(rub*0.95+scr*.9,0,1); 
out=np.zeros((n,n,4))
A=np.where(dark*.5<.05,0,dark*.5); light=pale*.17*(dark<.2)
c=np.array([32,30,26.]); l=np.array([226,214,188.])
A2=np.maximum(A,light); m=(light>A)[...,None]
out[...,:3]=np.where(m,l,c); out[...,3]=255*A2
Image.fromarray(out.astype('uint8'),'RGBA').save('web/src/assets/pact/plate-wear.webp',quality=30,method=6,alpha_quality=35)

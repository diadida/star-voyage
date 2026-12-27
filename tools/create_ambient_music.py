"""Compose three original, seamless stereo ambient loops. No third-party audio."""
from pathlib import Path
import json
import wave
import numpy as np

ROOT=Path(__file__).resolve().parents[1]/'assets'/'audio'
RATE=22050
DURATION=64
N=RATE*DURATION
T=np.arange(N,dtype=np.float64)/RATE

def frequency(midi):
    f=440*2**((midi-69)/12)
    return round(f*DURATION)/DURATION  # phase-continuous at the loop boundary

def compose(name,chords,seed):
    rng=np.random.default_rng(seed);mix=np.zeros((N,2),np.float64)
    for k,chord in enumerate(chords):
        center=k*16+8
        delta=(T-center+DURATION/2)%DURATION-DURATION/2
        envelope=np.exp(-.5*(delta/8.8)**2)
        for j,note in enumerate(chord):
            f=frequency(note);phase=rng.uniform(0,2*np.pi)
            vibrato=.035*np.sin(2*np.pi*T/16+j)
            tone=(np.sin(2*np.pi*f*T+phase+vibrato)+.22*np.sin(4*np.pi*f*T+phase*.6)+.07*np.sin(6*np.pi*f*T))
            pan=.5+.28*np.sin(j*2.4+k)
            mix[:,0]+=tone*envelope*.045*np.sqrt(1-pan)
            mix[:,1]+=tone*envelope*.045*np.sqrt(pan)
    # A soft pedal and a sparse, original bell motif.
    mix+=np.sin(2*np.pi*frequency(chords[0][0]-12)*T)[:,None]*.027
    melody=[chords[(i//4)%4][1]+12+[0,7,0,12][i%4] for i in range(16)]
    for i,note in enumerate(melody):
        elapsed=(T-(i*4+.4))%DURATION
        envelope=(1-np.exp(-elapsed/1.1))*np.exp(-elapsed/3.2)
        f=frequency(note)
        bell=(np.sin(2*np.pi*f*elapsed)+.24*np.sin(2*np.pi*f*2*elapsed))*envelope*.028
        pan=.5+.4*np.sin(i*1.7)
        mix[:,0]+=bell*np.sqrt(1-pan);mix[:,1]+=bell*np.sqrt(pan)
    # Circular echoes make the tail continue naturally into the next loop.
    dry=mix.copy()
    for delay,gain in [(1.37,.25),(2.71,.19),(4.19,.12),(7.13,.07)]:
        mix+=np.roll(dry[:,::-1],int(delay*RATE),axis=0)*gain
    mix=np.tanh(mix*1.55)
    pcm=(np.clip(mix,-.92,.92)*32767).astype('<i2')
    path=ROOT/(name+'.wav')
    with wave.open(str(path),'wb') as w:
        w.setnchannels(2);w.setsampwidth(2);w.setframerate(RATE);w.writeframes(pcm.tobytes())
    print(f'{path.name}: {DURATION}s, peak={np.max(np.abs(mix)):.3f}, rms={np.sqrt(np.mean(mix**2)):.3f}')

def main():
    ROOT.mkdir(exist_ok=True)
    for args in [('stellar-drift',[[45,52,59,64],[41,48,57,64],[48,55,59,62],[43,50,57,62]],17),
                 ('lunar-tides',[[50,57,62,69],[46,53,60,65],[53,60,65,69],[48,55,62,67]],31),
                 ('rings-of-light',[[43,50,57,62],[39,46,55,62],[46,53,57,60],[41,48,55,60]],47)]:compose(*args)
    (ROOT/'sources.json').write_text(json.dumps({'credit':'Original procedural ambient compositions for 星河漫游','method':'Additive synthesis, original chord voicings and sparse bell motifs; circular stereo echoes.','generator':'tools/create_ambient_music.py','files':['stellar-drift.wav','lunar-tides.wav','rings-of-light.wav'],'durationSeconds':DURATION,'sampleRate':RATE},ensure_ascii=False,indent=2),encoding='utf-8')

if __name__=='__main__':main()

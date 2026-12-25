"""Runtime adapters for the two RK3588 Paraformer decoders and Whisper Turbo."""
import base64
import ctypes as ct
import json
from pathlib import Path
import re

import numpy as np


def speech_features(samples):
    # 16 kHz, 25 ms Hamming window, 10 ms hop, 80 log Mel bands.
    samples = np.asarray(samples, np.float32) * 32768
    frames = np.lib.stride_tricks.sliding_window_view(samples, 400)[::160].copy()
    frames -= frames.mean(1, keepdims=True)
    frames[:, 1:] -= .97 * frames[:, :-1].copy()
    frames[:, 0] *= .03
    spectrum = np.abs(np.fft.rfft(frames * np.hamming(400), n=512)) ** 2
    bands = np.linspace(np.log1p(20/700), np.log1p(8000/700), 82)
    freq = np.log1p(np.fft.rfftfreq(512, 1/16000)/700)
    filters = np.maximum(0, 1-np.abs(freq[None] - bands[1:-1,None])/(bands[1]-bands[0]))
    bank = np.log(np.maximum(spectrum @ filters.T, np.finfo(np.float32).eps))
    # Stack 7 frames at a stride of 6. The scale and offset are from am.mvn.
    indices = np.arange(0,len(bank),6)[:,None]+np.arange(-3,4)
    stack = bank[indices.clip(0,len(bank)-1)].reshape(-1,560)
    cmvn = Path(__file__).with_name("paraformer_cmvn.h").read_text()
    bias,scale = np.float32(re.findall(r"([-+]?[0-9]+\.[0-9]+)f",cmvn)).reshape(2,560)
    return np.float32((stack+bias)*scale)


def integrate(hidden, weights):
    # CIF predicts frame weights. Each unit interval in the cumulative sum
    # describes one output token, including fractional boundary frames.
    kernel = weights[:512*512*3].reshape(512,512,3)
    bias = weights[-1025:-513]
    context = np.lib.stride_tricks.sliding_window_view(np.pad(hidden,((1,1),(0,0))),3,axis=0)
    logits = np.maximum(0,context.reshape(len(hidden),-1) @ kernel.reshape(512,-1).T + bias)
    logits = logits @ weights[-513:-1] + weights[-1]
    alpha = 1/(1+np.exp(-np.clip(logits,-60,60)))
    ends = np.cumsum(alpha)
    steps = np.arange(min(56,int(ends[-1]+.45)),dtype=np.float32)[:,None]
    portions = np.maximum(0,np.minimum(ends,steps+1)-np.maximum(ends-alpha,steps))
    return portions @ hidden


def paraformer(gs, samples, assets):
    config = json.loads(Path(assets["config.json"]).read_text())
    if "decoder.rknn" in config["files"]:
        native = ct.CDLL(str(Path(__file__).parent / "native/libshape.so"))
        native.paraformer_decoder_shape.argtypes = [ct.c_uint64]
        if native.paraformer_decoder_shape(gs["decoder"].obj.ctx) != 0:
            raise ValueError("shape")
    weights = np.fromfile(assets["predictor_cif.bin"],np.float32)
    vocab = json.loads(Path(assets["tokens.json"]).read_text())
    if len(weights)!=787457 or len(vocab)!=8404:
        raise ValueError("vocabulary")
    features = speech_features(samples)[:334]
    speech = np.zeros((1,334,560),np.float32)
    speech[0,:len(features)]=features
    enc = gs["encoder"].run(speech)[0]
    embeds = integrate(enc[0,:len(features)],weights)
    inputs = np.zeros((1,56,512),np.float32)
    inputs[0,:len(embeds)]=embeds
    out = gs["decoder"].run(enc,inputs)[0][0,:len(embeds)]
    words = []
    for i in out.argmax(axis=-1):
        token = vocab[i]
        if token.startswith("<"):
            continue
        if words and re.search("[A-Za-z]$",words[-1]) and re.match("[A-Za-z]",token):
            words.append(" ")
        words.append(token)
    return "".join(words).replace("@@", "").strip()


def whisper_turbo(gs, samples, assets, zh):
    mel = np.loadtxt(assets['mel_128_filters.txt'],dtype=np.float32).reshape(128,201)
    vocab = {}
    with open(assets['vocab_zh.txt' if zh else 'vocab_en.txt'], encoding='utf-8') as src:
        for line in src:
            key, sep, word = line.rstrip('\r\n').partition(' ')
            if sep and key.isdigit():
                vocab[int(key)]=word
    segments=[]
    for start in range(0,len(samples),160000):
        part = samples[start:start+160000]
        if len(part)<400:
            break
        wave = np.pad(part,(0,160000-len(part)))
        frames = np.lib.stride_tricks.sliding_window_view(np.pad(wave,200,mode='reflect'),400)[::160][:-1]
        spec = np.abs(np.fft.rfft(frames*np.hanning(401)[:-1]))**2
        logs = np.log10(np.maximum(1e-10,mel @ spec.T))
        features = np.float32((np.maximum(logs,logs.max()-8)+4)/4)
        audio = gs['encoder'].run(features[None])[0]
        # Whisper large-v3 adds Cantonese, shifting the two control tokens.
        prompt = [50258,50260 if zh else 50259,50360,50364]
        sequence = prompt*3
        words=[]
        for step in range(80):
            logits = gs['decoder'].run(np.int64([sequence]),audio)[0]
            token = int(logits[0,-1].argmax())
            if token>=50257:
                break
            words.append(vocab.get(token,''))
            sequence.append(token)
            sequence.pop(max(4,11-step))
        text = (b''.join(base64.b64decode(w) for w in words).decode(errors='replace') if zh
                else ''.join(words).replace('Ġ',' ').replace('Ċ','\n'))
        segments.append(text.strip())
    return ('' if zh else ' ').join(segments).strip()

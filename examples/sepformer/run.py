"""Separate overlapping speech. Output order can change across recordings."""
import numpy as np


def run(audio, model):
    # The encoder consumes complete eight-sample strides.
    x = np.pad(audio, (0, (-len(audio)) % 8))
    tracks = model.run(None, {"mixture": x[None, :]})[0][0, :len(audio)]
    # SepFormer training is scale invariant. Normalize each voice independently.
    return tracks * (0.92 / np.maximum(np.abs(tracks).max(axis=0), 1e-5))

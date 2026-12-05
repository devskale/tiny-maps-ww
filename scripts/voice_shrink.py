#!/usr/bin/env python3
"""Make a Piper-format voice small enough to serve: Cloudflare takes at most 25 MiB per file, a medium voice is 63 MB.
The weights are stored as 8-bit integers with one scale per output channel and turned back into 32-bit floats when the
model loads (DequantizeLinear on constants, folded by ONNX Runtime once); the model then computes exactly as before,
only with the rounded weights. A quarter of the size; sound and word error rates are checked in docs/voices.md.

    uv run --with onnx==1.19.1 --with numpy python3 scripts/voice_shrink.py in.onnx site/tts/<voice>/voice.onnx [--fp16]
        [--noise=0.5] [--noise_w=0.333] [--length=1.0]

--fp16 keeps the weights as 16-bit floats instead (half the size). The voice's settings (in.onnx.json) go next to it
as voice.json, with only what tts/vits.mjs reads: sample rate, noise and speed (the other flags), the phoneme table.
"""
import json, os, sys
import numpy as np
import onnx
from onnx import helper, numpy_helper, TensorProto

src, dst = sys.argv[1], sys.argv[2]
fp16 = "--fp16" in sys.argv
m = onnx.load(src)
g = m.graph
users = {}
for n in g.node:
    for k, name in enumerate(n.input):
        users.setdefault(name, []).append((n, k))
new_inits, new_nodes, done = [], [], 0
for init in list(g.initializer):
    w = numpy_helper.to_array(init)
    if w.dtype != np.float32 or w.size < 4096:
        new_inits.append(init); continue
    done += w.size
    name = init.name
    if fp16:
        new_inits.append(numpy_helper.from_array(w.astype(np.float16), name + "_f16"))
        new_nodes.append(helper.make_node("Cast", [name + "_f16"], [name], to=TensorProto.FLOAT, name=name + "_cast"))
        continue
    # symmetric int8, one scale per slice along the first axis (the output channels of Conv, the rows of an embedding)
    flat = w.reshape(w.shape[0], -1)
    scale = np.abs(flat).max(axis=1) / 127.0
    scale[scale == 0] = 1e-8
    q = np.clip(np.round(flat / scale[:, None]), -127, 127).astype(np.int8).reshape(w.shape)
    new_inits += [numpy_helper.from_array(q, name + "_q"), numpy_helper.from_array(scale.astype(np.float32), name + "_s"),
                  numpy_helper.from_array(np.zeros(w.shape[0], np.int8), name + "_z")]
    new_nodes.append(helper.make_node("DequantizeLinear", [name + "_q", name + "_s", name + "_z"], [name], axis=0, name=name + "_dq"))
del g.initializer[:]
g.initializer.extend(new_inits)
nodes = new_nodes + list(g.node)
del g.node[:]
g.node.extend(nodes)
onnx.checker.check_model(m)
onnx.save(m, dst)
cfg = src + ".json"
if os.path.exists(cfg):
    c = json.load(open(cfg))
    keep = {"audio": {"sample_rate": c["audio"]["sample_rate"]}, "inference": c["inference"], "phoneme_id_map": c["phoneme_id_map"],
            "espeak": c.get("espeak"), "language": c.get("language", {}).get("code"), "dataset": c.get("dataset")}
    for k in sys.argv[3:]:
        if k.startswith("--noise="): keep["inference"]["noise_scale"] = float(k.split("=")[1])
        if k.startswith("--noise_w="): keep["inference"]["noise_w"] = float(k.split("=")[1])
        if k.startswith("--length="): keep["inference"]["length_scale"] = float(k.split("=")[1])
    with open(os.path.join(os.path.dirname(dst), "voice.json"), "w") as f:
        json.dump(keep, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
print(f"{done} weights {'fp16' if fp16 else 'int8'}; {dst}")

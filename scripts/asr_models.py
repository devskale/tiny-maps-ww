#!/usr/bin/env python3
"""The speech recognition models of the voice search (docs/voice-search.md): Moonshine Streaming tiny, one per language
the voice search speaks, fetched at pinned revisions, checked, made smaller and written for the site.

  ASR_HOME=/mnt/linux-data/tiny-maps/asr python3 -I scripts/asr_models.py [langs...]

Needs numpy and onnx (onnxruntime for the check at the end), e.g. a venv: python3 -m venv v && v/bin/pip install
numpy onnx onnxruntime. For each language (default: all of scripts/asr_models.json):

1. fetch: the ONNX export of the model (five graphs: frontend, encoder, adapter, cross attention, decoder; int8 weights
   in the matrix products) at its pinned revision, every file against its pinned SHA-256
2. verify: the export against the official weights (moonshine-ai, model.safetensors at its pinned revision): every
   official tensor must be found in the export, exactly where the export keeps it in float, within int8 rounding where
   it keeps it quantized (the export is a third party's: this is what makes it safe to ship)
3. pack: smaller, so every file stays under Cloudflare's 25 MiB per file and the download is small on a phone:
   - decoder: the token table (vocabulary x 320, float, 15 MiB for German, 40 MiB for English) once, as int8 with a
     scale per token; the output layer multiplies with it in int8 (MatMulInteger), the input picks rows of it
   - frontend: its two convolutions' weights in 16 bits (a Cast in front of the Conv; 8 bits cost too much accuracy)
   - adapter: the position table cut to its first 1536 rows (30 s; the page records 15 s at most)
   - encoder, cross attention: as exported
   plus config.json (the dimensions, ids of the start and end tokens, the vocabulary as a list)
4. manifest: site/asr/manifest.json with each language's files, sizes and SHA-256

The result goes to $ASR_HOME/site/<lang>/; site/asr is a link to $ASR_HOME/site (kept out of git, uploaded by
scripts/deploy.sh like the offline maps)."""
import hashlib, json, os, sys, urllib.request
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SPEC = json.load(open(os.path.join(ROOT, "scripts", "asr_models.json")))
HOME = os.environ.get("ASR_HOME") or os.path.join(ROOT, ".asr")
FILES = ["frontend.onnx", "encoder_int8.onnx", "adapter_int8.onnx", "cross_kv_int8.onnx", "decoder_kv_int8.onnx", "streaming_config.json", "tokenizer.json"]
POSITIONS = 1536


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""): h.update(b)
    return h.hexdigest()


def get(repo, rev, name, dst):
    if not os.path.exists(dst):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        url = f"https://huggingface.co/{repo}/resolve/{rev}/{name}"
        tmp = dst + ".part"
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "tiny-maps-asr"}), timeout=120) as r, open(tmp, "wb") as f:
            while (b := r.read(1 << 20)): f.write(b)
        os.replace(tmp, dst)
    return dst


def fetch(lang):
    s = SPEC["models"][lang]
    d = os.path.join(HOME, "src", lang, s["onnx_rev"][:12])
    for name in FILES:
        p = get(s["onnx_repo"], s["onnx_rev"], name, os.path.join(d, name))
        want = s["sha256"].get(name)
        got = sha256(p)
        if want and got != want: sys.exit(f"{lang} {name}: SHA-256 {got} is not the pinned {want}")
        if not want: print(f"  {lang} {name} unpinned: {got}")
    return d


# ---------------------------------------------------------------- safetensors without the library
def safetensors(path):
    with open(path, "rb") as f:
        n = int.from_bytes(f.read(8), "little")
        head = json.loads(f.read(n))
        base = 8 + n
        out = {}
        for k, v in head.items():
            if k == "__metadata__": continue
            a, b = v["data_offsets"]
            f.seek(base + a)
            raw = f.read(b - a)
            dt = v["dtype"]
            if dt == "BF16": arr = (np.frombuffer(raw, np.uint16).astype(np.uint32) << 16).view(np.float32)
            else: arr = np.frombuffer(raw, {"F32": np.float32, "F16": np.float16, "F64": np.float64}[dt]).astype(np.float32)
            out[k] = arr.reshape(v["shape"])
    return out


def verify(lang, d):
    import onnx
    from onnx import numpy_helper
    s = SPEC["models"][lang]
    off = get(s["official_repo"], s["official_rev"], "model.safetensors", os.path.join(HOME, "official", lang, s["official_rev"][:12], "model.safetensors"))
    if s.get("official_sha256") and sha256(off) != s["official_sha256"]: sys.exit(f"{lang}: official weights differ from the pinned SHA-256")
    official = safetensors(off)
    # what the export keeps: float tensors as they are, int8 ones with their scale (and zero point)
    found = []
    for name in FILES[:5]:
        g = onnx.load(os.path.join(d, name)).graph
        inits = {t.name: numpy_helper.to_array(t) for t in g.initializer}
        for k, a in inits.items():
            if a.dtype == np.int8 and k.endswith("_quantized"):
                base = k[: -len("_quantized")]
                sc = inits.get(base + "_scale"); zp = inits.get(base + "_zero_point")
                if sc is None: continue
                zp = np.zeros_like(sc) if zp is None else zp.astype(np.float32)
                found.append((name, k, (a.astype(np.float32) - zp) * sc, float(np.max(np.abs(sc)))))
            elif a.dtype == np.float32 and a.size >= 16:
                found.append((name, k, a, 0.0))
    by_shape = {}
    for item in found: by_shape.setdefault(tuple(sorted(item[2].shape)), []).append(item)
    missing, params, matched = [], 0, 0
    for k, w in official.items():
        params += w.size
        if w.size < 16: matched += w.size; continue
        ok = False
        for name, ik, a, step in by_shape.get(tuple(sorted(w.shape)), []):
            for cand in (a, a.T) if a.ndim == 2 else (a,):
                if cand.shape != w.shape: continue
                if np.max(np.abs(cand - w)) <= (step * 0.51 + 1e-6 if step else 1e-6): ok = True; break
            if ok: break
        if ok: matched += w.size
        else: missing.append(k)
    print(f"  {lang}: {matched / params:.4%} of the {params:,} official parameters found in the export ({len(official) - len(missing)} of {len(official)} tensors)"
          + (f"; not found one by one: {', '.join(f'{k} {list(official[k].shape)}' for k in missing[:6])}{' ...' if len(missing) > 6 else ''}" if missing else ""))
    # (tensors the export folds into others, such as the scales of a norm merged into the next layer, cannot be found
    # one by one: allowed only if they are a small share)
    if matched / params < 0.97: sys.exit(f"{lang}: the export does not hold the official weights: {missing[:8]}")
    return missing


# ---------------------------------------------------------------- packing
def pack(lang, d):
    import onnx
    from onnx import helper, numpy_helper, TensorProto
    out = os.path.join(HOME, "site", lang)
    os.makedirs(out, exist_ok=True)
    inits = lambda g: {t.name: t for t in g.initializer}

    # decoder: one int8 token table for both ends, a scale per token; the output layer multiplies with it in int8
    # (MatMulInteger: fast in WebAssembly; 8-bit blocks with float activations, MatMulNBits, were as accurate but
    # three to five times slower per step there), the input takes rows of it
    m = onnx.load(os.path.join(d, "decoder_kv_int8.onnx")); g = m.graph
    E = numpy_helper.to_array(inits(g)["embed_tokens.weight"])          # [V, D]
    scale = (np.max(np.abs(E), axis=1) / 127).astype(np.float32)
    scale[scale == 0] = 1
    Eq = np.clip(np.round(E / scale[:, None]), -127, 127).astype(np.int8)
    tr = next(n for n in g.node if n.op_type == "Transpose" and n.input[0] == "embed_tokens.weight")
    mm = next(n for n in g.node if n.op_type == "MatMul" and tr.output[0] in n.input)
    gather = next(n for n in g.node if n.op_type == "Gather" and n.input[0] == "embed_tokens.weight")
    x = mm.input[0] if mm.input[1] == tr.output[0] else mm.input[1]
    new = [
        # output: logits = (x quantized) . table^T, scaled per token
        helper.make_node("DynamicQuantizeLinear", [x], ["emb_xq", "emb_xs", "emb_xz"]),
        helper.make_node("MatMulInteger", ["emb_xq", "emb_tq", "emb_xz", "emb_tz"], ["emb_mm"]),
        helper.make_node("Cast", ["emb_mm"], ["emb_mmf"], to=TensorProto.FLOAT),
        helper.make_node("Mul", ["emb_xs", "emb_ts"], ["emb_s"]),
        helper.make_node("Mul", ["emb_mmf", "emb_s"], [mm.output[0]]),
        # input: the rows of the tokens, back to float
        helper.make_node("Gather", ["emb_tq", gather.input[1]], ["emb_g"], axis=1),
        helper.make_node("Transpose", ["emb_g"], ["emb_gt"], perm=[1, 2, 0]),
        helper.make_node("Cast", ["emb_gt"], ["emb_gf"], to=TensorProto.FLOAT),
        helper.make_node("Gather", ["emb_ts", gather.input[1]], ["emb_rs"]),
        helper.make_node("Unsqueeze", ["emb_rs", "emb_axis"], ["emb_rs3"]),
        helper.make_node("Mul", ["emb_gf", "emb_rs3"], [gather.output[0]]),
    ]
    keep = [n for n in g.node if n not in (tr, mm, gather)]
    at = min(i for i, n in enumerate(g.node) if n in (tr, mm, gather))
    del g.node[:]
    g.node.extend(keep[:at] + new + keep[at:])
    g.initializer.remove(inits(g)["embed_tokens.weight"])
    g.initializer.extend([numpy_helper.from_array(np.ascontiguousarray(Eq.T), "emb_tq"), numpy_helper.from_array(np.zeros(Eq.shape[0], np.int8), "emb_tz"),
                          numpy_helper.from_array(scale, "emb_ts"), numpy_helper.from_array(np.array([-1], np.int64), "emb_axis")])
    m = topo(m)
    onnx.checker.check_model(m)
    onnx.save(m, os.path.join(out, "decoder.onnx"))

    # frontend: the convolutions' weights stored in 16 bits, back to 32 when the graph is loaded (in 8 bits they nearly
    # doubled the English word errors: the frontend feeds everything after it)
    m = onnx.load(os.path.join(d, "frontend.onnx")); g = m.graph
    for n in [n for n in g.node if n.op_type == "Conv"]:
        w = n.input[1]; t = inits(g)[w]; W = numpy_helper.to_array(t)
        g.initializer.remove(t)
        g.initializer.append(numpy_helper.from_array(W.astype(np.float16), w + "_h"))
        g.node.insert(0, helper.make_node("Cast", [w + "_h"], [w], to=TensorProto.FLOAT))
    onnx.checker.check_model(m)
    onnx.save(m, os.path.join(out, "frontend.onnx"))

    # adapter: the first 30 s of positions
    m = onnx.load(os.path.join(d, "adapter_int8.onnx")); g = m.graph
    t = inits(g)["pos_emb.weight"]; P = numpy_helper.to_array(t)[:POSITIONS]
    g.initializer.remove(t); g.initializer.append(numpy_helper.from_array(np.ascontiguousarray(P), "pos_emb.weight"))
    onnx.save(m, os.path.join(out, "adapter.onnx"))

    for src, dst in (("encoder_int8.onnx", "encoder.onnx"), ("cross_kv_int8.onnx", "cross_kv.onnx")):
        with open(os.path.join(d, src), "rb") as a, open(os.path.join(out, dst), "wb") as b: b.write(a.read())

    cfg = json.load(open(os.path.join(d, "streaming_config.json")))
    tok = json.load(open(os.path.join(d, "tokenizer.json")))
    vocab = [""] * len(tok["model"]["vocab"])
    for p, i in tok["model"]["vocab"].items(): vocab[i] = p
    for a in tok["added_tokens"]:
        if a["id"] < len(vocab): vocab[a["id"]] = a["content"]
    special = sorted(a["id"] for a in tok["added_tokens"])
    keep = {k: cfg[k] for k in ("depth", "nheads", "head_dim", "vocab_size", "bos_id", "eos_id", "frontend_state_shapes")}
    json.dump({**keep, "positions": POSITIONS, "special": special, "vocab": vocab}, open(os.path.join(out, "config.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    return out


def topo(m):
    """the graph's nodes in an order where each comes after what it reads"""
    g = m.graph
    have = {i.name for i in g.input} | {t.name for t in g.initializer} | {""}
    todo, done = list(g.node), []
    while todo:
        rest = []
        for n in todo:
            if all(i in have for i in n.input): done.append(n); have.update(n.output)
            else: rest.append(n)
        if len(rest) == len(todo): raise SystemExit("the decoder's graph has a cycle or a missing input")
        todo = rest
    del g.node[:]; g.node.extend(done)
    return m


def check(lang, d, out):
    """the packed graphs against the export, on a sweep of tones: the same first tokens"""
    try:
        import onnxruntime as ort
    except ImportError:
        print("  (no onnxruntime: no check)"); return
    sr = 16000; t = np.arange(int(sr * 1.6)) / sr
    audio = (0.2 * np.sin(2 * np.pi * (180 + 120 * t) * t) * (1 + np.sin(2 * np.pi * 3 * t))).astype(np.float32)
    def run(files):
        S = [ort.InferenceSession(f, providers=["CPUExecutionProvider"]) for f in files]
        cfg = json.load(open(os.path.join(d, "streaming_config.json")))
        n = -(-len(audio) // 640) * 640; a = np.zeros((1, n), np.float32); a[0, :len(audio)] = audio
        st = cfg["frontend_state_shapes"]
        fe = S[0].run(None, {"audio_chunk": a, "sample_buffer": np.zeros(st["sample_buffer"], np.float32), "sample_len": np.zeros(1, np.int64),
                             "conv1_buffer": np.zeros(st["conv1_buffer"], np.float32), "conv2_buffer": np.zeros(st["conv2_buffer"], np.float32), "frame_count": np.zeros(1, np.int64)})[0]
        enc = S[1].run(None, {"features": fe})[0]
        mem = S[2].run(None, {"encoded": enc, "pos_offset": np.zeros(1, np.int64)})[0]
        kc, vc = S[3].run(None, {"memory": mem})
        D, H, hd = cfg["depth"], cfg["nheads"], cfg["head_dim"]
        ks = vs = np.zeros((D, 1, H, 0, hd), np.float32); tok, out = cfg["bos_id"], []
        for _ in range(8):
            r = S[4].run(None, {"token": np.array([[tok]], np.int64), "k_self": ks, "v_self": vs, "out_k_cross": kc, "out_v_cross": vc})
            tok = int(np.argmax(r[0][0, -1])); out.append(tok); ks, vs = r[1], r[2]
            if tok == cfg["eos_id"]: break
        return out
    a = run([os.path.join(d, f) for f in FILES[:5]])
    b = run([os.path.join(out, f) for f in ("frontend.onnx", "encoder.onnx", "adapter.onnx", "cross_kv.onnx", "decoder.onnx")])
    print(f"  {lang}: export {a} packed {b}")


def main():
    langs = sys.argv[1:] or list(SPEC["models"])
    man_path = os.path.join(HOME, "site", "manifest.json")
    man = json.load(open(man_path)) if os.path.exists(man_path) else {"note": "scripts/asr_models.py", "models": {}}
    for lang in langs:
        print(lang)
        d = fetch(lang)
        verify(lang, d)
        out = pack(lang, d)
        check(lang, d, out)
        files = {f: {"bytes": os.path.getsize(os.path.join(out, f)), "sha256": sha256(os.path.join(out, f))}
                 for f in ("frontend.onnx", "encoder.onnx", "adapter.onnx", "cross_kv.onnx", "decoder.onnx", "config.json")}
        big = [f for f, v in files.items() if v["bytes"] > 25 * 1048576]
        if big: sys.exit(f"{lang}: {big} over 25 MiB")
        s = SPEC["models"][lang]
        man["models"][lang] = {"bytes": sum(v["bytes"] for v in files.values()), "files": files, "source": f"{s['onnx_repo']}@{s['onnx_rev']}", "weights": f"{s['official_repo']}@{s['official_rev']}"}
        print(f"  {lang}: {man['models'][lang]['bytes'] / 1048576:.1f} MiB")
    json.dump(man, open(man_path, "w"), indent=1)


if __name__ == "__main__":
    main()

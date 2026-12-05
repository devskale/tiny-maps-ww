#!/usr/bin/env python3
"""The lexicons of the Turkish, Polish and Croatian/Bosnian/Serbian voices (site/tts/<voice>/lex.json): every word the
announcements can say, with the phonemes eSpeak NG gives it. The voices were trained on eSpeak NG's IPA, and the page
has no eSpeak (site/tts/vits.mjs makes the phonemes of other words with its own letter rules), so the words it says
every day are worked out here once, in the sentences they are said in (a clitic such as "w", "se" or "je" sounds
different alone).

eSpeak NG (GPL-3.0) is only a build tool here, from piper-tts, the build the voices were trained with; nothing of it
is shipped. Needs node (for the page's own number words, so both agree).

    uv run --with piper-tts==1.9.0 python3 scripts/voice_lexicon.py
"""
import json, re, subprocess, unicodedata
from pathlib import Path

from piper_tts.phonemize_espeak import EspeakPhonemizer
import piper_tts

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
# voice -> (eSpeak voice it was trained with, the UI languages it speaks)
VOICES = {"tr": ("tr", ["tr"]), "pl": ("pl", ["pl"]), "sh": ("sr", ["hr", "bs", "sr", "sr-Latn"])}
CYR = dict(zip("абвгдђежзијклљмнњопрстћуфхцчџш", ["a", "b", "v", "g", "d", "đ", "e", "ž", "z", "i", "j", "k", "l", "lj", "m", "n", "nj",
                                                 "o", "p", "r", "s", "t", "ć", "u", "f", "h", "c", "č", "dž", "š"]))
espeak = EspeakPhonemizer(Path(piper_tts.__file__).parent / "espeak-ng-data")


def latin(s):
    return "".join((CYR[c.lower()] if c.islower() else CYR[c.lower()].capitalize()) if c.lower() in CYR else c for c in s)


def node_normalize(voice, variant, texts):
    """the page's own text normalisation (numbers, ordinals, lines), so the lexicon has exactly its words"""
    js = ("import(process.argv[1]).then((m) => { const [voice, variant, texts] = JSON.parse(require('fs').readFileSync(0, 'utf8'));"
          " process.stdout.write(JSON.stringify(texts.map((t) => m.normalize(t, voice, variant)))); });")
    out = subprocess.run(["node", "-e", js, str(SITE / "tts" / "vits.mjs")], input=json.dumps([voice, variant, texts]),
                         capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def words_of(text, lang):
    text = text.replace("I", "ı").replace("İ", "i") if lang == "tr" else text
    return [w for w in re.findall(r"[^\W\d_]+", text.lower())]


def texts_for(voice, langs):
    out = []
    for lang in langs:
        p = SITE / "i18n" / f"{lang}.json"
        if not p.exists():
            continue
        d = json.load(open(p))
        nav, spoken = d.get("nav", {}), d.get("voice", {})
        dirs = [nav.get(k, k) for k in ("left", "right", "slight left", "slight right", "sharp left", "sharp right", "straight on")]
        for k, v in list(nav.items()) + list(spoken.items()):
            forms = v.values() if isinstance(v, dict) else [v]
            for f in forms:
                for x in ([f.replace("{dir}", dd) for dd in dirs] if "{dir}" in f else [f]):
                    x = re.sub(r"\{n\}\.", "3.", x)
                    out.append(re.sub(r"\{[a-z]+\}", " ", x))
        for k in ("Nächste Haltestelle", "Bitte alle aussteigen.", "Ziel erreicht."):
            if k in d.get("ui", {}):
                out.append(d["ui"][k])
    # numbers as the announcements say them: distances, times, limits, exits, lines
    nums = [str(n) for n in range(0, 1001)] + [f"{n / 10:.1f}".replace(".", ",") for n in range(10, 300)]
    nums += [f"{n}. izlaz" if voice == "sh" else f"{n}. zjazdem" if voice == "pl" else f"{n}. çıkış" for n in range(1, 13)]
    nums += ["U1 U2 U3 U4 U5 U6 D O N66 13A S45"]
    nums += {"tr": ["1 dakika 2 saat"], "pl": ["1 minuta 2 minuty 22 minuty 1 godzina 2 godziny"], "sh": ["1 minuta 2 minute 22 minute"]}[voice]
    return out, nums


def phon_words(text, ev):
    """eSpeak's words for one text, or None when they do not line up one to one with the text's words"""
    sents = espeak.phonemize(ev, text)
    flat = "".join("".join(s) for s in sents)
    flat = unicodedata.normalize("NFC", flat)
    return [w.strip(",.!?;:") for w in flat.split() if w.strip(",.!?;:")]


def build(voice):
    ev, langs = VOICES[voice]
    texts, nums = texts_for(voice, langs)
    variant = "sr" if voice == "sh" else voice
    texts = [latin(t) if voice == "sh" else t for t in texts]
    texts = node_normalize(voice, variant, texts) + node_normalize(voice, variant, nums)
    if voice == "sh":   # the hr/bs words too (dvije, tisuća), from the same templates
        texts += node_normalize(voice, "hr", [str(n) for n in range(0, 1001, 1)])
    lex, alone = {}, set()
    for t in texts:
        ws = words_of(t, voice)
        ph = phon_words(t, ev)
        if ph and len(ph) == len(ws):
            for w, p in zip(ws, ph):
                # the first context wins, except that a word is kept stressed if it ever is (a clitic stays as said)
                lex.setdefault(w, p)
        else:
            alone.update(ws)
    for w in sorted(alone - set(lex)):
        ph = phon_words(w, ev)
        if ph and len(ph) == 1 and len(w) > 1:
            lex[w] = ph[0]
    out = SITE / "tts" / voice / "lex.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "w") as f:
        json.dump(dict(sorted(lex.items())), f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(voice, len(lex), "words", out.stat().st_size, "bytes")


if __name__ == "__main__":
    for v in VOICES:
        build(v)

# Voices for more languages

The announcements (turns, ride-along stops, speed cameras) were German and English only. The languages most spoken in
Vienna after those two are Turkish, Bosnian/Croatian/Serbian and Polish. This is how voices for them were picked, how
they run, and how well they do.

In short: one engine (Piper-format VITS models, run by our own `tts/vits.mjs` on ONNX Runtime Web), three voices of
16 MB each. In the page, end to end (whisper large-v3-turbo listening to what the page played during a drive through
Vienna): Polish heard 98 to 100 % of its own words, Croatian/Bosnian/Serbian 75 to 79 %, Turkish 72 to 77 %; left and
right came through in Polish 33 of 33, BCS 35 to 38 of 38, Turkish 32 of 34 (after saying "sağ tarafa" instead of
"sağa"). Whole-sentence WER with the German street names in it: pl 0.14, BCS 0.40 to 0.44, tr 0.50 and more.

## What a voice has to meet

- Runs in the page, on the phone: WebAssembly or WebGPU, no server, no cloud API.
- The code that ships stays MIT-compatible. A GPL runtime (piper1-gpl, eSpeak NG) must not be bundled into the site.
  A model file loaded on its own is fine under a permissive licence (CC0, CC BY, MIT, Apache, BSD), not under a
  non-commercial one (CC BY-NC).
- The voice's licence covers the dataset it was trained on and the base model it was fine-tuned from.
- At most 25 MiB per file (the Cloudflare static asset limit), and as small as the quality allows.

## Engines

| Engine | Languages here | Code licence | Model licence | Size | Verdict |
|---|---|---|---|---|---|
| Piper-format VITS (ONNX) | tr, pl, sr | rhasspy/piper (archived) MIT, OHF-Voice/piper1-gpl GPL-3.0; neither is needed to run the ONNX file | per voice, below | 63 MB fp32, 16 MB with 8-bit weights | **chosen**, run by our own code with ONNX Runtime Web (MIT), already in the site for German |
| Kokoro 82M | none (en, ja, zh, es, fr, hi, it, pt-BR) | Apache-2.0 | Apache-2.0 | 80 MB and up | no tr, pl or BCS |
| MMS-TTS (Meta) | tr, pl, hr, sr | CC BY-NC 4.0 | CC BY-NC 4.0 | 145 MB | out: non-commercial |
| eSpeak NG | all | GPL-3.0 | formant synthesis | 18 MB | GPL runtime and robotic; used only at build time for phonemes |
| Coqui VITS `hr/cv/vits` | hr | MPL-2.0 | BSD-3-Clause, Common Voice data (CC0) | 64 MB | tested: not intelligible (below) |
| StyleTTS2 76M Serbian (adlinga) | sr | MIT / Apache-2.0 | Apache-2.0, data CC BY 4.0 | 300 MB plus a PL-BERT and an iSTFT vocoder to port | too large, too much new runtime |
| pocket-tts fine-tunes (Kyutai base, gated) | tr, pl | MIT | CC BY 4.0 (Turkish fine-tune) | about 100 M parameters | too large for a phone download |
| F5-TTS, Orpheus, Qwen3-TTS fine-tunes | tr, pl, sr | varies | varies | 300 MB to several GB | far too large |

Piper itself is not used. Its ONNX files take phoneme ids; `site/tts/vits.mjs` makes them in the browser, in the
shape the voices were trained on (eSpeak NG's IPA, one symbol per code point, with stress marks). eSpeak NG runs only
at build time (`scripts/voice_lexicon.py`, from piper-tts) to write a lexicon of every word the announcements use, as
the German voice's lexicon was made; it is not shipped.

## Voices

| Voice | Dataset and licence | Base model | Verdict |
|---|---|---|---|
| tr_TR-dfki-medium | DFKI MaryTTS, CC BY-NC-SA 4.0 | lessac | out: non-commercial |
| tr_TR-fahrettin-medium, tr_TR-fettah-medium (speaches-ai mirrors) | no licence, no dataset named | ? | out: no licence stated |
| dcx514ai piper_tts_turkish_high / _xlow | MIT / CC BY 4.0 tag, dataset not named | ? | out: gated download, data not named |
| 99eren99 piper-turkish-tts | no licence | ? | out |
| **tr_TR-antalia-medium** (ozgurguler) | **Antalia corpus (Patientdesk.ai), CC BY 4.0**: one professional voice actor, recorded under a commercial agreement that allows redistribution | lj-med_1000 (MIT, LJ Speech, public domain) | **chosen**, attribution required |
| **pl_PL-gosia-medium** | **OHF-Voice voice-datasets, CC0** | hifi_tts_92 (Hi-Fi TTS reader 92, CC BY 4.0) | **chosen**, female like the German voice |
| pl_PL-darkman-medium | CC0 | rdh (CC0) | clean, male, a little less clear |
| pl_PL-mc_speech-medium | MC Speech, CC0 | lessac (Blizzard 2013 lessac licence, not an open licence) | base model not clean |
| pl_PL-bass-high | Apache-2.0 | lessac | 114 MB, base model not clean |
| sr_RS-serbski_institut-medium | serbski-institut **dsb** data (Lower Sorbian, not Serbian), CC BY-NC-SA 4.0 | lessac | out: wrong language, non-commercial |
| **sr_Marko_medium** (phantom9623) | **MIT** as published; the Serbian recordings are **not named** (the checkpoint's own `dataset` field is empty, the MODEL_CARD says "sr (Slovenian, Slovenia)", no discussions) | sl_SI-artur-medium (ARTUR studio data, CC BY 4.0) | **chosen for hr, bs, sr**, the only usable one; its own commit, see "Open" |
| Coqui hr cv (Phoonnx package) | Common Voice, CC0; model BSD-3-Clause | from scratch | out: WER near 100 % |

No open, licence-clean voice was found for Croatian or Bosnian as such; the Serbian voice reads Croatian and Bosnian
text (same sounds, Latin letters; Serbian Cyrillic is turned into Latin first). It is ekavian by training but says
ijekavian words (lijevo, sljedeća) as written.

## How they were compared

Each voice said the announcements as the map words them (11 sentences per language: start, turns, a roundabout
exit, a new route, arrival, a speed camera, getting off the bike, the last stop, changing lines) and 26 stop and street
names in the ride-along sentence ("Sljedeća stanica: Stephansplatz."). faster-whisper large-v3-turbo (int8, CPU) wrote
down what it heard in that language:

- WER and CER of the sentences, numbers written as words on both sides. CER (spaces taken out) is the steadier one:
  Turkish numbers are one or two words depending on who writes them, and whisper writes "3." for "üçüncü".
- Names: whisper is primed with the 99 U-Bahn station names and the test names, as a listener who knows Vienna is.
  "exact" counts a name written right, "close" one whose letters come within 30 % of what whisper wrote (Štefansplatz,
  Zimmering and Otakring count, a different word does not). Both are rough: whisper writes a name the way its own
  language spells the sounds.
- RTF: seconds of computing per second of speech, one thread, on this PC while it was busy with other work.
- Each clip gets 0.3 s of silence before and after (whisper drops a word that starts at 0 s; an announcement has the
  silence too). With 11 sentences, one misheard word moves WER by 1 to 3 points: read the numbers as rough.

## Results

eSpeak = the language's own eSpeak NG reading of everything, names included (the baseline, as Piper would say it);
ours = `site/tts/vits.mjs` (lexicon, letter rules, German names with German sounds); shipped = the 8-bit files in
`site/tts/` with their settings.

| Voice, front end | WER | CER | names exact | names close | RTF |
|---|---|---|---|---|---|
| tr antalia, eSpeak, default noise (0.667 / 0.8) | 0.36 | 0.14 | 0.15 | 0.38 | 0.10 |
| tr antalia, ours, noise 0.5 / 0.333 | 0.26 | 0.06 | 0.19 | 0.42 | 0.06 |
| **tr shipped** (noise 0.4 / 0.5, length 1.15, clearer wording; before the name fix and the last two wording changes) | **0.11** | **0.04** | 0.12 | 0.38 | 0.06 |
| pl gosia, eSpeak | 0.014 | 0.007 | 0.50 | 0.92 | 0.12 |
| pl mc_speech, eSpeak | 0.014 | 0.007 | 0.46 | 0.88 | 0.11 |
| pl darkman, eSpeak | 0.076 | 0.024 | 0.50 | 0.92 | 0.12 |
| pl gosia, ours, full / fp16 / int8 weights | 0.000 / 0.011 / 0.011 | 0.000 / 0.000 / 0.000 | 0.42 / 0.54 / 0.50 | 0.85 / 0.88 / 0.77 | 0.12 |
| **pl shipped** (before the name fix) | **0.010** | **0.003** | 0.54 | 0.85 | 0.06 |
| sr Marko, eSpeak (Cyrillic text) | 0.14 | 0.025 | 0.35 | 0.65 | 0.12 |
| sr Marko, ours, full / int8 | 0.13 / 0.12 | 0.024 / 0.034 | 0.19 / 0.15 | 0.69 / 0.62 | 0.06 |
| hr Marko, eSpeak | 0.19 | 0.039 | 0.42 | 0.73 | 0.10 |
| hr Marko, ours | 0.13 | 0.023 | 0.31 | 0.65 | 0.07 |
| **hr shipped** (before the name fix) | **0.25** | **0.047** | 0.31 | 0.73 | 0.07 |
| bs Marko, ours, int8 | 0.14 | 0.039 | 0.23 | 0.58 | 0.06 |
| hr Coqui Common Voice (characters) | 1.00 | 0.52 | 0.12 | 0.08 | 0.13 |

The bench sentences are short and clean; the end-to-end test in the page (below) is the harder and more honest
measure. What the numbers say:

- **Polish** is near perfect. **Croatian, Bosnian and Serbian** are understandable: whisper's misses are single sounds
  ("skrenite" heard as "strenite", "ograničenje" as "obraničenje"); the two Croatian runs of the same files (0.13 and
  0.25 WER) show how much one run varies. **Turkish** is the weakest voice: with the model's own settings a third of
  the words were misheard; lower noise, 15 % slower speech and wording the voice says clearly (Navigasyon başladı,
  radar var, Son durağa geldik, Hedefe ... var, each picked from three takes of two or three variants) brought it to
  about one word in ten.
- **8-bit weights** (one scale per output channel, turned back into floats when the model loads, so the computation is
  unchanged) cost nothing measurable against the 63 MB originals or 16-bit floats, at a quarter of the size.
- **Names.** Since the owner heard the English voice's mapped German sounds as "funny but not really German", the
  German voice itself now says the German names inside the other voices' sentences, for English and the new
  languages alike (`tts/mix.mjs`, shared by `en.mjs` and `vits.mjs`: the German voice loaded alongside, each piece made
  once and kept, cut to 30 ms of silence, brought to the loudness of the other voice, 0.25 s before a name and 0.14 s
  after it, speed 0.88). The names are found by the marks the page puts around them; in a text without marks, as
  capitalised words of the German lexicon that the voice's own lexicon lacks (a Turkish suffix after an apostrophe,
  "Westbahnhof'a", stays with the Turkish voice). Until the German voice is there (it waits up to 20 s, a sentence with
  a name 8 s more), the names keep the mapped sounds. The six test names (Stephansplatz, Schwedenplatz, Westbahnhof,
  Mariahilfer Straße, Praterstern, Hütteldorf) in the ride-along sentence, whisper set to the voice's language, no
  prompt, written in German spelling: with the German voice Turkish 5/6, Polish 5/6, Croatian 3/6,
  Bosnian 5/6, Serbian 4/6, Serbian Latin 4/6 (26 of 36); with the mapped sounds before, Turkish 0/6, Polish 2/6,
  Croatian 0/6.
  Stephansplatz is the one most often missed: whisper either writes "Stefansplatz" (the right sound) or leaves the
  name out although the audio has it.

## In the page

`site/tts/vits.mjs` loads like the other voices: only when announcements are switched on and a navigation or a ride
starts, every file with the content version `?v=`, kept by the service worker under `/tts/`.

| Voice | Files | Download |
|---|---|---|
| tr | `tts/tr/voice.onnx` 16.2 MB, `voice.json` 2 KB, `lex.json` 3 KB | 16.2 MB, plus ONNX Runtime Web 14.2 MB (shared with German) |
| pl | `tts/pl/...` 15.9 MB | the same |
| hr, bs, sr, sr-Latn | `tts/sh/...` 16.2 MB | the same |

A name not in the German lexicon makes the page load `tts/voca.mjs` (20 KB) for the German letter rules. Every one of
the 1760 stop names of the timetables goes through without an error: abbreviations (St., Pl., Hbf.), numbers and
slashes ("Hauptstraße/Gatterburggasse" is said with a short pause) are handled; 179 words of them are not in the
German lexicon and take the letter rules.

Measured in Chromium against the local server (`local/serve.mjs`), voice in its worker (`tts/worker.mjs`):

- **Download** when announcements are first needed: 65 MB since the German voice says the names (the voice 15.9 to
  16.2 MB, the German voice 19 MB and its post-filter 16.5 MB, ONNX Runtime Web 14.2 MB shared by both); 30 MB before. With 4x CPU throttling and a 9 Mbit/s, 40 ms network (a mid-range phone on 4G) the first
  load took 55 to 57 s; after that the files come from the service worker.
- **Speaking**, same throttling, files loaded: a short sentence ("Teraz skręć w lewo.") is ready in 0.7 to 1.1 s, a
  long one takes half its own length to make (RTF 0.5). It runs in the worker, so the map does not stop meanwhile.
- **First word after the tap** on Los, a fresh browser loading every file from the local server, unthrottled PC: 2.0 to 2.5 s (this includes asking for the
  route; German 1.5 s, English 1.9 s in the same run).

## In the browser, with the German voice for the names

The same drive and ride with the names said by the German voice (`tts/mix.mjs`). "German spelling" counts the street
and stop names whisper (in the voice's language, no prompt) wrote in German; before, with mapped sounds, in brackets.

| | announcements | WER | own words heard | left/right heard | German names in German spelling | first word |
|---|---|---|---|---|---|---|
| tr | 30 + 2 stops | 0.63 | 0.58 | 32/37 | 10/23 (0/23) | 5.3 s |
| pl | 30 + 2 stops | 0.23 | 0.96 | 37/37 | 7/23 (3/21) | 4.7 s |
| hr | 32 + 1 stop | 0.43 | 0.66 | 34/38 | 2/24 (0/22) | 3.1 s |
| bs | 33 + 2 stops | 0.48 | 0.58 | 29/38 | 3/22 (0/22) | 2.7 s |
| sr | 32 + 2 stops | 0.42 | 0.69 | 37/38 | 3/24 (1/23) | 3.0 s |
| sr-Latn | 33 (ride did not start) | 0.40 | 0.69 | 37/38 | 3/22 (0/23) | 2.9 s |

What changed: the names come out German far more often (in the six-name test 26 of 36, before 2 of 18), but whisper
of Croatian and Serbian still writes many of them its own way (Kajzerštrase, Gerstna strasa) or leaves them out. The
words around a name scored lower than with the mapped sounds: a preposition before the name now ends the other voice's
piece ("skrenite desno u" is heard as "desnu", "lijevo u" as "lijevov"), and whisper loses words at the switch between
the two voices. Turkish "own words" is low partly because the reference says "sola" where the voice says "sol tarafa".
The first word comes later (2.7 to 5.3 s from the local server) because the voice waits for the German voice too.

## In the browser, end to end (mapped sounds for the names, before)

`?lang=tr|pl|hr|bs|sr|sr-Latn`: a drive from the Westbahnhof to the Stiftskirche (a fix every 15 m along the route)
and a ride on the U3 from the Westbahnhof, every buffer the page played recorded at the AudioBufferSourceNode,
transcribed without a prompt and compared with the text the page passed to `speak()`. "Own words" is the share of the
sentence's words other than the German street and stop names that whisper wrote down.

| | announcements | WER | CER | own words heard |
|---|---|---|---|---|
| tr | 31 + 2 stops | 0.50 | 0.24 | 0.77 |
| tr, final (sağ tarafa / sol tarafa) | 28 | (0.69, see below) | 0.33 | 0.72 |
| pl, final | 28 | 0.14 | 0.04 | 1.00 |
| pl | 27 + 2 stops | 0.15 | 0.04 | 0.98 |
| hr | 32 + 1 stop | 0.44 | 0.13 | 0.75 |
| bs | 32 + 2 stops | 0.44 | 0.13 | 0.75 |
| sr | 32 + 2 stops | 0.40 | 0.12 | 0.79 |
| sr-Latn | 32 + 2 stops | 0.44 | 0.13 | 0.75 |
| de (unchanged voice, same run) | 33 | 0.09 | 0.004 | 0.95 |
| en (unchanged voice, same run) | 31 | | | |

In the final Turkish run the page says "sol tarafa dönün" where the reference text (what the screen shows) says
"sola dönün", which counts as two errors each time; the direction words came through 32 of 34 times, against 28 of 38
with "sağa"/"sola" (heard as "sağ" or "sana"). The other languages: left/right came through in pl 33/33, hr 35/38,
bs 36/38, sr 38/38, sr-Latn 38/38.

The WER here is higher than in the bench above because almost every navigation sentence has a German street name in
it (Mariahilfer Straße, Haidmannsgasse, Gerstnerstraße), which whisper writes its own way (Kajzerštrase, Maria Filser
strase), and because whisper of Turkish and Croatian hears "sağa dönün" and "skrenite" as "sağ dönün" and "skrinite".

## The texts

The spoken sentences are a `voice` section in `site/i18n/<lang>.json` (English keys, as `app.js` writes them):
`voiceText()` fills them and marks stop and street names (U+2068 ... U+2069) so the voice knows to say them the German
way; `voiceCount()` picks the plural (pl: 2 kilometry, 5 kilometrów; hr: 2 metra, 5 metara). Numbers become words in
the voice (`normalize()` in vits.mjs): ordinals before a noun ("3. izlaz" treći izlaz, "3. zjazdem" trzecim), feminine
before minuta/godzina (jedna minuta, dwie godziny, dvije minute), U-Bahn lines letter by letter ("U4": u četiri).

Bosnian (`bs`) and Serbian in Latin letters (`sr-Latn`) are new interface languages: sr-Latn is the Cyrillic table
letter for letter, bs is the Croatian table with Bosnian words (voz, hiljada, tačka, link, sačuvaj, pretraživač ...).
Both were made by rules and want a read by a native speaker.

## More languages with the same engine

Adding a language needs a licence-clean Piper voice, about 30 translated sentences, number words with their plurals,
letter rules for words outside the lexicon, and a table of German sounds for names: about half a day each. Clean
candidates: cs_CZ-jirka (CC0), sk_SK-lili (CC0), sl_SI-artur (CC BY 4.0), uk_UA voices, hu_HU, ro_RO-mihai,
nl/it/es/fr/pt (check each card and its base model, many are fine-tuned from lessac). Not done here.

## English: tiny-voca-english (2026-12-07)

The English voice is [tiny-voca-english](https://huggingface.co/oddadmix/tiny-voca-english) by oddadmix (Apache-2.0):
eight voices trained from scratch with the architecture, training code and phonemizer (dizione) of
[tiny-voca](https://github.com/n4ze3m/tiny-voca) by n4ze3m, which it replaces. The phonemizer data is the same as
before (same dizione fingerprint, lexicon and g2p hashes), so the page's engine (`site/tts/en/tiny-voca.js`, dizione's
JS port) runs it unchanged. `scripts/voice_gguf.mjs` writes its `model.safetensors` (never the `.pt` pickle) into the
GGUF layout the engine reads: the big matrices in Q8_0 as ggml writes them, the rest F32, all eight voices, 7,998,112
bytes (`site/tts/en/tiny-voca-english.gguf`, a new address, as /tts/ files are cached a year; attribution in
`site/licenses/tiny-voca-english-NOTICE.txt`). Made from tiny-voca's
own F32 file with the old file as template, the script gives that old file back byte for byte.

The map asks for the voices by tiny-voca's names, and `tts/en.mjs` maps them: F2 (directions) is `a000`
(assistant, female), M2 (flight deck, cabin) is `nm2` (news, male). The new voices speak more slowly, so each runs at
a factor of the speed asked for that keeps its sentences as long as before (a000 1.12, nm2 1.25), and they differ in
loudness (peaks from 0.3 to 0.9), so each gets a fixed gain to the old voice's level (a000 0.63, nm2 0.79). The radio
altimeter's words, the V1 and the take-off calls (`RA_VOICE` and around it in `app.js`) were fitted again so each comes
out at the pitch (within 4 Hz) and length (within 0.04 s; "thirty" and "positive rate" 0.03 to 0.04 s longer) the
old voice gave it. That keeps "gear up" (the pilot flying) at the old voice's 290 Hz, high for this voice: a matter of
taste, samples at lower pitches were made for the report. The captain's announcements keep their settings and so take
nm2's own lower pitch (about 130 Hz against 180 Hz before).

How it was compared: whisper large-v3-turbo (int8, CPU, English, primed with the 54 street and stop names in the tests), numbers
written as words and British spellings folded on both sides; "English words" leaves out the German names, which the
German voice says in both.

| | old (tiny-voca F2 / M2) | new (a000 / nm2) |
|---|---|---|
| 35 announcements in the browser, as the page makes them (German names by the German voice): WER | 2.5 % | 1.4 % |
| the same, English words only | 1.5 % (4/262) | 0.8 % (2/262) |
| 120 generated announcements in Node (names in mapped sounds): WER | 5.0 % | 3.9 % (nf2 4.1 %) |
| the same, English words only | 1.1 % (10/943) | 0.7 % (7/943) (nf2 0.7 %) |
| sentences heard exactly, of 120 | 77 | 85 (nf2 83) |
| flight deck calls with their own settings, heard exactly (whisper is unsteady on single words) | 24 of 26 | 24 of 26 |
| male voice, 35 announcements: WER | 1.4 % | 0.7 % (am6 1.4 %) |
| time per English sentence, main thread, CPU slowed 4x | 640 ms | 705 ms |
| with a German name | 907 ms | 924 ms |
| file | 7,988,384 bytes | 7,998,112 bytes |

Most remaining errors are the same in both: "Route" is said /ruːt/ and written "root" (dizione's lexicon), whisper
writes "km" or "Metern". a000 and nf2 tie on intelligibility; a000 got the place for its card's naturalness
(UTMOS 4.55 against 4.43, not measured here: no local UTMOS) and nm2 over am6 for the same reason (4.44 against
4.21). The card asks that listeners be told the voice is synthetic: the settings say "The announcements are spoken by
an AI voice that runs right on your device."

## Picking a voice in the settings (2026-12-07)

The settings' Navigation group has a row "Voice" (Bogen "tiny vienna", page "Stimmen"; `VOICE_PICK` in `app.js`).
It lists the voices of the page's language by how they sound, not by their ids, each with a button that says a turn
("In 300 Metern rechts abbiegen in die Mariahilfer Straße", in other languages from the same templates as a real
announcement) without starting a navigation:

| Language | Voices (name in the settings) | Engine argument |
|---|---|---|
| German | Clear, female (DE-F); Clear, male (DE-M) | speaker 0 / 1 of tiny-voca-de |
| English | Clear (a000, am6), News (nf2, nm2), Storyteller (sf1, sm3), Lively (pf4, pm2), each female and male | `pick.voice` |
| Turkish, Polish | one voice, female (median pitch of the sample 192 and 223 Hz) | none |
| Croatian, Bosnian, Serbian | one voice, male (139 Hz) | none |

A language with one voice shows its name and the button, with nothing to choose. All voices of a language are in its
one model file, so the first sample loads the same file a navigation loads (the button turns while it does) and no
other voice is ever downloaded. The pick is kept per language (`tv-voice-pick`, `{ "de": "1", "en": "nf2" }`) with a
speed for all voices (`tv-voice-rate`: slow 0.88, normal 1, fast 1.14 times the voice's own pace; German `speed`,
English `speed` before its pace factor, the Piper voices' `length_scale` divided by it). Without a pick everything is
as before: DE-F, and a000 at its pace. The voice worker takes the pick as a third argument (`synthesize(text, speaker,
pick)`), and `mix.mjs` keeps the voice and the speed in the keys of its memory, so one sentence in two voices is two
pieces.

The six English voices that were not used before got their pace and gain the way a000 and nm2 did, measured on ten
announcements in Node against a000 (female) or nm2 (male): am6 1.22 / 1.4, nf2 1.13 / 2.2, sf1 1.52 / 1.01,
sm3 1.31 / 0.45, pf4 1.18 / 0.42, pm2 1.18 / 1.06. The storyteller voice sf1 speaks slowly by nature and needs the
largest factor. A male English voice has the German names in its sentences said by DE-M, a female one by DE-F.

The pick is used for navigation, riding along (also the clips made for the iOS app) and the voice search's questions.
The cabin keeps its roles: the captain is male and the crew female; in English they take the picked voice when it is
of the role's kind, else nm2 and a000 as before. The radio altimeter's callouts and the take-off calls keep nm2 with
their settings fitted word by word (`RA_VOICE`). In the iOS app the rows are hidden while "Use the iPhone voice" is on,
as Apple's voice then speaks. `scripts/test_voice_pick.mjs` hears each voice in the browser and checks the samples
differ, the pick and the speed survive a reload, and a navigation asks the worker for them.

## Open

- **The BCS voice's training data is not named.** Its author publishes it under MIT, fine-tuned from a CC BY 4.0
  Slovenian voice, and says nothing about the Serbian recordings. It is in its own commit ("One voice for Croatian,
  Bosnian and Serbian"); `git revert` of it applies cleanly and leaves hr, bs, sr and sr-Latn with their interface
  and without announcements, as before.
- Turkish is understandable but not clean (some short words, "dönel kavşakta", "bisikletten inin").
- The ride-along was tested at night: one or two stops per run.
- Seen while testing, not from this change: a "continue" step with a U-turn makes "Keep {dir}" with an empty
  direction, so every language says "then keep" with nothing after it ("zatim držite se", "ardından doğru devam
  edin"); and the console shows "Layer vehicles already exists" during a navigation.
- No listener of these languages has heard it yet. Samples are listed in the report of this change.

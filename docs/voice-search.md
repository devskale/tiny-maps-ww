# Voice search

A microphone in the search field: tap, say a place, an address, a stop or a flight, tap the right row of a short list.
The speech is recognised on the phone by a small model; no recording leaves the device. The same matching that makes
sense of what was heard also helps typed search: a misspelt name of the city still finds its place.

Design: Bogen, file "tiny vienna", page "Spracheingabe" (every state, and a written spec).

## What happens

1. The microphone shows in the search field only in the languages that have a speech model: German, English, Spanish,
   Japanese, Chinese (both scripts use the Mandarin model), Vietnamese, Arabic and Filipino (`scripts/asr_models.json`,
   `app_langs`). The other 44 languages of the map have no microphone.
2. The first tap asks before anything is downloaded and says how much: the model (about 30 MB, English 36 MB) and,
   when the voice has never been used, ONNX Runtime's WebAssembly (15 MB, shared with the voice). On mobile data (where
   the browser says so) the sheet says that it counts against the data plan. The download shows its progress; then the
   model is kept by the service worker (`sw.js`, cache `asr-<version>`) and works without a network.
3. A tap listens, at the device's own sample rate (44.1 or 48 kHz), made 16 kHz on the page: each output sample the
   mean of the input samples it covers. (Until 2026-12-07 the page asked the browser for a 16 kHz context and left the
   conversion of the microphone to it, which browsers do not do alike: the likely cause of whole sentences nobody said
   on iPhones, not reproduced here without Safari; Firefox refuses such a context. 50 German clips at 44.1 and 48 kHz
   through the page's own conversion give the same matched place as at 16 kHz in 48 of 50 at each rate; of the two,
   one is a full stop, one a different wrong guess for a name the model never gets.) An energy gate over 20 ms frames
   finds the speech: it starts after 80 ms above three times the room's
   floor and ends 0.8 s after the last loud frame (7 s without speech: "nothing heard"; 15 s at most). A second tap ends
   it at once; closing the search cancels it. The room's floor is the quietest frame of the last 1.5 s, so the gate
   follows a street that grows louder. A level meter shows that the phone hears you.
4. The recording, cut to the speech and 0.3 s around it, goes to a worker (`site/asr-worker.mjs`): Moonshine Streaming
   tiny on the whole utterance, beam search with four readings. The samples are dropped after that.
5. The four readings are matched against the names of the city on the device (`site/match.mjs`, below); the best
   reading that names something known wins. The list under the search field shows "Heard: ..." and up to five rows to
   tap. The map never jumps by itself. Without a match the words go to the normal search, as if typed (and from there,
   as typed text does, to the server's address search when the map does not know them). Words that name nothing and
   read like a sentence (four words or more in Latin letters, no number, no word of a street, not beginning with a
   kind of place such as "Restaurant", no "in der Nähe"; a wish to go there, "Navigiere zum ...", left out) are not
   put into the field: "Nicht verstanden. Tippe aufs Mikrofon und sag den Ort noch einmal." (`sentence()` in
   `site/voice-search.mjs`; a phrase the model wrote twice counts once). Over the bench's 229 stored readings that
   name no place it says so to 50: noise, other voices, phrases that are no place ("Wie spät ist es") and names
   misheard beyond use ("Eis an den Tüchen" for Eissalon Tichy); no place request the search could have found.
6. Silence and street noise give "nothing heard" and no text: the gate does not open, or the model's first reading is
   one of the phrases speech models write when nobody spoke (Moonshine makes "Herr Präsident, liebe Kolleginnen und
   Kollegen" of street noise, others "Vielen Dank." or "Thank you."), or the model barely believes its reading (below
   -1.25 mean log-probability per token: 1 % of speech in the bench). People talking nearby can still be taken for
   speech: their words then show in the field and go to the search like typed text, a place only if they name one.
   In the browser test 20 clips without speech (silence, street, babble of other voices, at -40 to -15 dBFS) are played
   through the page; see scripts/test_voice_search.mjs.

## In the route planner

Start and goal have a microphone each, at the right of the field (Bogen "Spracheingabe", "Routenplaner"): one per
field rather than one for the field with the focus, because a tap on it closes the keyboard and the button itself
says which end is meant. It is the same voice search: `setup()` in `site/voice-search.mjs` holds one recogniser (the
worker and its model, or the phone's own), the download question, the listening and the matching; each field is a
target added with `add()` (app.js `voiceSearch()`), with its own button, its list and its panel (the planner's two
fields share theirs, under the goal field). What was heard shows as the field's list, "Heard: ..." over the rows,
and a row tapped goes through the planner's own `choose()`: the start or the goal set as a typed suggestion would.
Words without a place go into the field as typed. Nothing heard, a sentence, an error, a blocked microphone or another
field's microphone tapped while one listens (it ends that one) leave the field as it was ("Mein Standort", the goal's
name). The code is loaded when the planner opens, so Safari starts the sound within the tap.

The spoken follow-up below stays in the search: in the planner the end and the mode are chosen already, the list is
enough there. `scripts/test_voice_search.mjs` plays recordings into the planner too (goal, start, silence, a second
microphone, a blocked one).

## Asking back (German and English)

Where the map has a voice for the language (German and English: `HAS_VOICE` in `site/i18n.js` and a speech model),
the voice is switched on (the settings' spoken directions) and it is already on the device (cached by a navigation
with spoken directions, or loaded in this visit), a short spoken dialog follows the first phrase where it helps. The
map never downloads its voice for this. Every other language, and a voice not on the device, keeps the list as above.
`site/voice-dialog.mjs` decides (pure functions, `node scripts/test_voice_dialog.mjs`), `site/voice-search.mjs` speaks
and listens, the words are in `site/voice-dialog-text.mjs`. Bogen: "Spracheingabe", section "Rückfrage im Gespräch".

1. **Heard right?** From the model's own confidence (mean log-probability per token), the match's score and how close
   the heard words are to the name (letters): a strong match heard as it is written needs no question; a weaker one is
   confirmed once, "Meinst du Plachutta?" ("ja": on to step 2, or to the place when it is the only one; "nein": "Sag es
   bitte nochmal", and the second try counts the first one's names and readings too, the one said no to left out).
   Real speech the model barely believes (-1.25 to -1.0 per token) that names a place: "Ich hab dich nicht verstanden.
   Sag es bitte nochmal.", then what was heard goes to the search as typed text. Words the map does not know go on as
   typed, and silence or noise stay silent, as before: the map does not talk back to people talking nearby.
2. **Which one?** Two to four places of the same name (a stop and the station of the same name within 400 m are one,
   bike stations are left out): one question with only what tells them apart, their kind ("Stephansplatz: die
   U-Bahn-Station oder der Platz?"), else their district or town ("Kirchengasse 5: im siebten oder im zehnten
   Bezirk?", from the address's postcode, the name's place or the districts of Wien), else their row. The list shows
   just these, numbered. Answers: the word that tells them apart ("U-Bahn", "Platz", "Neubau", "siebter Bezirk"), a
   number or an ordinal ("zwei", "der erste"), "ja" (the first), "nein" (the second of two), "egal" (the first) or
   "abbrechen" (the full list stays). Not understood: "Sag eins oder zwei." once, then the list without a word. More
   than four: the list as before, nothing read out.
   **Which spelling?** Two street names that sound alike stayed close (see "Names that sound alike" below): "Meinst
   du Hammerweg oder Humerweg?", for names of one sound with what tells them apart, their district or town, else the
   letter ("Meinst du Aignerstraße mit a oder Eignerstraße mit e?"). The two rows are numbered and are buttons too.
   Saying the name again decides nothing (the same recogniser mixed them up): the answer is a number or an ordinal,
   "ja" (the first), "nein" (the second), the place, "egal" or "abbrechen"; not understood: "Sag eins oder zwei." once.
3. **How?** A wish to go there ("navigiere zum ...", "bring mich zur ...", "wie komm ich zum ...", "take me to ...",
   "how do I get to ...") and one place: "Zu Fuß, mit den Öffis oder mit dem Auto?" (only the modes the planner offers
   there; "mit dem Rad" is understood too) and the route is planned with the answer, as from the planner. Without the
   wish the place shows as before.

At most two questions in a row; with none left the map acts on what it has (the list, or the route in the planner's
current mode). While the map speaks the microphone is closed (its tracks stopped: no hearing itself); then it listens
for one answer, ending 0.8 s after the last word, after 4 s without speech, or after 6 s. A tap on a row, the
microphone, the close button or typing ends the dialog at once; "Ja"/"Nein" and the modes are buttons too. `#find`
carries `data-vs-talk` (speaking, listening, thinking) while it runs and `data-vs-asked`, `data-vs-outcome` after.

Measured on the bench's stored readings with a user who answers truly (tuned on the "set" clips, reported on the
held-out names; `sim_dialog.mjs` in `/mnt/linux-data/tiny-maps-asr/bench`):

| held-out | wrong place today | after "heard right?" only | after both questions | asked "heard right?" | asked "which one?" | any question |
|---|---|---|---|---|---|---|
| clean | 8 % | 8 % | 2 % | 8 % | 30 % | 38 % |
| 20 dB SNR | 9 % | 9 % | 4 % | 8 % | 30 % | 38 % |
| 10 dB SNR | 13 % | 10 % | 7 % | 13 % | 14 % | 26 % |

Most of the gain comes from "which one?": the bench's wrong places are mostly the right name of another kind (the
U-Bahn station where the street was meant). The model's confidence did not tell right from wrong matches beyond the
noise gate (-0.8 to -1.25 per token give the same), so "heard right?" rests on the match's score (0.8) and on how close
the heard words are to the name (0.8 of their letters): "Weiringergasse" is close enough to the Weyringergasse to go
without a question; asking there too (0.95) would ask in 31 to 40 % of clean turns. "Say it again" for real speech the
model barely believes is rare (2 of 300 held-out clips). No question was asked for silence, noise or other voices (0 of
20), nor for names outside the index (0 of 90). The matching itself is unchanged on the 706 stored readings of both
sets. A street whose house number is not in the register, so that its row is gone, is always asked about. In the browser test the dialog's answers are
recordings of the site's own voices, in `/mnt/linux-data/tiny-maps-asr/audio/dialog` (`phrases-dialog.json`,
`cases-dialog.json`): which one by kind, by number, "egal", "abbrechen", silence twice, "ja" to a confirmation,
"nein" and a new try, the way there in German and English.

`?asrtest` in the address opens a measuring panel on the phone: each step's time (download, loading, the recording, the
end of speech, encoder and decoder), the four readings, the list, and the last recording as a WAV to save.

## The models

Moonshine Streaming tiny (moonshine-ai, MIT; 27 M parameters, English 44 M), one model per language. Its encoder
works on the audio's length, not on a fixed 30 s window as Whisper's does, so a 2 s phrase takes milliseconds.

- Source: the ONNX export by Masterx (MIT, made with the official `moonshine/scripts/export.py`), at pinned revisions,
  every file pinned by SHA-256 (`scripts/asr_models.json`).
- Checked against the official weights (`model.safetensors` at a pinned revision): 99.98 % of the parameters are found
  in the export, exactly where it keeps them in float and within int8 rounding where it keeps them quantized; what is
  not found one by one are the layer norms' scales (0.02 %), which the export folds into the next layer.
- Made smaller by `scripts/asr_models.py` so every file stays under Cloudflare's 25 MiB and the download is small:
  the decoder's token table once, as int8 with a scale per token, used by the output layer in int8 (MatMulInteger) and
  by the input as rows; the frontend's convolutions in 16 bits (in 8 bits they nearly doubled the English word errors:
  the frontend feeds everything after it); the position table cut to 30 s. Encoder and cross attention as exported.
  (8-bit blocks with float activations, MatMulNBits, were as accurate but three to five times slower per decoder step
  in WebAssembly.)
- Checked after packing: real phone recordings (MInDS-14, 30 per language) give the same word error rate as the export
  (German 19.4 % against 18.9 %, English 25.3 % against 26.2 %); teacher-forced on 12 real recordings, the packed
  graphs pick the export's next token at 99.0 % of the steps in German, 96.3 % in English, 99.1 % in Spanish and 99.2 %
  in Chinese (MInDS-14 es-ES and zh-CN), and at 95 to 98 % for Japanese, Vietnamese, Arabic and Filipino fed German
  speech (no recordings in those languages here: a check of the packing, not of accuracy).

| | download | largest file |
|---|---|---|
| German, Spanish, Japanese, Chinese, Vietnamese, Arabic, Filipino | 29.8 MiB each | 15.0 MiB |
| English (32,768 tokens) | 36.3 MiB | 21.3 MiB |

Built apart and kept out of git like the offline maps (about 250 MB for the eight):

    python3 -m venv v && v/bin/pip install numpy onnx onnxruntime
    ASR_HOME=/a/big/disk/asr v/bin/python -I scripts/asr_models.py
    ln -s /a/big/disk/asr/site site/asr

`scripts/deploy.sh` stops without `site/asr/manifest.json` (or `ASR=off`) and uploads the linked folder like the
offline packages. `scripts/stamp.py` names the models' version (`ASR_VERSION` in `sw.js`) after their manifest.

## Matching with the map's names

`scripts/names.py` writes `site/data/<city>/names.json` on every deploy (not in git): the city's places (its own set
and Austria's cells inside its bounds), Wien's stops and lines, and every street of the address register inside the
bounds. Wien: 31,277 names, 1.26 MB, 0.43 MB compressed; the other cities 0.02 to 0.09 MB.

`site/match.mjs` compares letters without spaces ("Schweden Platz") and the sounds of the words (Kölner Phonetik:
"Weiringergasse" is the Weyringergasse, "Stefans" is Stephans), turns number words into digits ("zwölf", "one two
three"), knows "Flug O S 123" and "flight OS 123" as a flight, "Linie 13A" as a line, "Billa in der Nähe", "nächste
U-Bahn" and "pharmacy near me" as the nearest of a chain or a kind, and a house number after a street. A weak match is
no match: the words then go on unchanged. A cheap sieve on the letters a word has keeps it at about 8 ms per phrase
for Wien's 31,000 names on a PC.

Typed search uses the same names: when the page has fewer than three names that begin with what was typed, the three
closest names of the city come below them, and a street of the same sound spelt otherwise comes along ("Aignerstraße"
lists the Eignerstraße too).

## Names that sound alike

A speech model writes the word it knows: a street whose name is a vowel away from a common word ("Hammerweg" and
"Humerweg") or spelt otherwise for the same sound ("Aignerstraße" and "Eignerstraße", "Neubauerweg" and
"Neupauerweg") comes out as the other one, a real street too, so the matching alone took it as
heard. `refine()` in `site/match.mjs` runs after the matching:

- Candidates: the list's names, each reading's own best name, and the streets or stops of the city that sound like
  the first one: the same Kölner Phonetik and the same vowel-tolerant key (`vkey`: ä and e, ü, ie and i, ai and ei,
  b/p, d/t, g/k, f/v/w, doubled letters, -straße as -str) or one or two letters apart in it. Another street of the
  same name in another district is not one ("which one?" asks about those). Far off (over 25 km and twice as far as
  the name heard): not a likely mix-up.
- Weighed against the recording (the page's own model): the worker keeps the last recording's encoder output and
  `score(texts)` makes the decoder write each candidate in the reading's place ("Bring mich zum Humerweg" against
  "Bring mich zum Hammerweg"), token by token, summing the log-probabilities: what the sound says for each spelling,
  about 35 ms per name on a PC (at most four names, and only where a candidate sounds like the name heard or the words
  name nothing as written).
- A name heard as it is written is never replaced silently: it stays first, and both go to the first two rows with
  the question above when the recording speaks for the other name (by 1.5 or more), when one that sounds like it is
  within 3 of it, or when the other has the same sound (the recording cannot tell those apart). Words that name
  nothing as written are ordered by the recording and the matching's score (40 per unit of score).
- The iPhone's own recogniser gives no such weights: there only names of one sound, or another reading (Apple's
  alternatives) naming the other one, are asked about. The app also tells it the 100 names nearest the map
  (contextual strings, docs/apps.md); Apple's SpeechTranscriber does not use them yet.

Measured (December 2026) on 774 recordings of 258 street names from Wien, Graz, Linz, Salzburg and Innsbruck, mined
from the cities' names: 72 names of one sound spelt otherwise, 108 a vowel or two apart, 48 of one root with
another ending (-gasse, -straße, -weg), 30 hard or foreign names given alone, each of a pair said; said by the site's
two German voices (tiny-voca-de: the woman's voice at the site's pace, the man's quicker), clean, and the woman's again
with street noise and other voices at 15 dB SNR, through the site's own recogniser in Node. "Top 1": the first row is
the street said; "top 2": it is in the first two; "wrong": the first row is another street and nothing is asked.

| | top 1 | top 2 | wrong | asked "A oder B?" (the street said among the two) |
|---|---|---|---|---|
| before, all | 72 % | 80 % | 18 % | - |
| after, all | 73 % | 83 % | 9 % | 25 % (24 %) |
| before / after, clean | 75 / 77 % | 84 / 87 % | 19 / 8 % | 27 % |
| before / after, noisy | 66 / 65 % | 71 / 74 % | 17 / 11 % | 21 % |
| one sound, spelt otherwise | 55 / 56 % | 75 / 79 % | 32 / 7 % | 76 % (75 %) |
| a vowel or two apart | 73 / 74 % | 79 / 82 % | 20 / 15 % | 7 % |
| another ending | 88 / 86 % | 88 / 88 % | 3 / 4 % | 2 % |
| hard and foreign names | 83 / 86 % | 83 / 86 % | 3 / 1 % | 0 % |
| iPhone path (not weighed), all | 72 % | 81 % | - | 24 % |

Names of one sound stay a coin toss for the first row (the recording cannot tell them apart); what changes is that
the map asks instead of guessing (spoken in German and English with the map's voice on the device, else the two
rows). The thresholds were set on these same recordings, with synthetic voices; the held-out names are the check that
nothing else got worse: on the bench's 300 held-out clips of random names (none chosen for sounding alike) the
question comes in 0 to 1 % of turns, the first row is right as often as before (86, 80 and 52 % against 86, 79
and 51 % clean, at 20 and at 10 dB SNR), and names outside the index and noise are never asked about. In 45 % of the
hard set the name said is in none of the four readings: there only the list and the question help. The evaluation
is kept in `/mnt/linux-data/tiny-maps-asr/pairs` (`mine.mjs`, `synth.mjs`, `run_asr.mjs`, `eval.mjs`).

## Measured (December 2026)

On this PC, the site's ONNX Runtime Web (wasm, one thread, as on a phone: the site is not cross-origin isolated), in
secure Chromium; "4x" is the CPU slowed four times, the stand-in for a mid-range phone. Clips of about 2.3 s.

| | per phrase | 4x |
|---|---|---|
| Moonshine tiny German, one reading | 68 ms | 262 ms |
| Moonshine tiny German, four readings (as shipped) | 160 to 250 ms | 0.5 to 1.2 s |
| Whisper tiny (for comparison) | 795 ms | 3.1 s |
| Whisper base (for comparison) | 1.66 s | 6.5 s |

(The four-reading rows: measured on the packed models with the machine under heavy load from other work, so the
upper ends are pessimistic.)

Accuracy, end to end (is the first row of the list the place that was meant?), on 50 names drawn at random from
Wien's names and said by the site's two German voices, never used to tune the matching:

| | clean | 20 dB SNR | 10 dB SNR (loud street) |
|---|---|---|---|
| right / a wrong place | 80 % / 8 % | 74 % / 9 % | 47 % / 14 % |
| today's search with the same words | 25 % | 20 % | 9 % |

The rest is passed on as heard. Phrases that are not in the index were never turned into a place (0 of 30); silence
and noise gave no place (0 of 20). These are synthetic voices: real recordings from phones are the next check
(`?asrtest` saves them). The evaluation is kept in `/mnt/linux-data/tiny-maps-asr` (bench/, work/).

## Privacy

The recording stays in the page's memory and in the worker, and is dropped once it has been recognised; it is never
sent and never stored. The model comes from this site and stays in the browser's cache. What was heard goes into the
search like typed text: matched with the names on the device, and only when the map does not know it, to the address
search on the server, as a typed search does. The spoken follow-up changes nothing here: the map's questions are
made by its voice on the device, the answers are recognised like the first phrase and dropped, and the microphone is
open only for each answer, never in between or while the map speaks. The microphone is asked for only when the microphone button is tapped
(`Permissions-Policy: microphone=(self)` in `site/_headers`; no other site may use it).

Text for the privacy pages (site/datenschutz.html, site/privacy.html):

> **Spracheingabe.** Wenn du in der Suche aufs Mikrofon tippst, fragt dein Browser nach dem Mikrofon. Die Aufnahme
> wird vollständig in deinem Browser erkannt (ein Sprachmodell, das beim ersten Mal von meinem Server geladen wird
> und im Zwischenspeicher deines Browsers bleibt) und danach verworfen. Sie wird nie gesendet oder gespeichert. Das
> erkannte Wort geht wie getippter Text in die Suche. Im Speicher deines Browsers (localStorage) merkt sich die Karte
> nur, für welche Sprache das Modell schon geladen wurde (tv-asr).

> **Voice search.** When you tap the microphone in the search, your browser asks for the microphone. The recording is
> recognised entirely in your browser (a speech model loaded from my server the first time, which stays in your
> browser's cache) and then discarded. It is never sent or stored. The recognised words go into the search like typed
> text. Your browser's storage (localStorage) keeps only which language's model has been loaded (tv-asr).

# "Hey Maps": the wake word

Said during a navigation, "Hey Maps" opens the microphone for one voice command (docs/voice-commands.md) without a
tap. It is an experiment: it works on the voices it was measured with, and it has not been measured with people yet
(see "What is not known").

## The rules it keeps

- **Off until switched on** in the settings: "Auf „Hey Maps“ hören (Experiment)", with a note that it may react to
  conversation. The map never offers it by itself (a question at the start of a navigation was built and taken out
  again: too early with the numbers below).
- **Only while a navigation runs** and the page is in front: the microphone opens when the navigation starts, closes
  when it ends, when the page goes to the background, and when the setting is switched off. The browser shows its
  microphone sign the whole time, a green dot sits on the navigation's microphone button.
- **On the device**: the samples go to a small model on the audio thread (`site/kws-worklet.js`) and nowhere else.
  Nothing is recorded, stored or sent; the page is told only "heard" with a score.
- **Not its own voice**: while the map speaks (and 0.6 s after), and while a command is being heard, nothing is
  scored (`voiceTalking()` in `site/app.js`); the microphone also asks the browser for echo cancellation.
- Heard: a short tone (the navigation's two bell notes), "Ich höre zu", one command. A false wake-up costs a tone and
  a panel that closes by itself after a few seconds; no command acts on silence, and ending a navigation is always
  asked back.

Design: Bogen, file "tiny vienna", page "Komfort".

## The model

Made here, with numpy alone (`scripts/kws_train.py`); nothing was taken from another wake word project.

- Features: 16 kHz, 25 ms Hann window, 20 ms hop, 512-point FFT, 32 mel bands from 80 to 7600 Hz, log; over a
  window of 64 frames (1.28 s) each band's mean is taken off, so loudness and the microphone's tilt matter little.
- Model: two convolutions over time (8 frames, then 5, stride 2, 32 channels), the maximum over four parts of the
  window, a dense layer of 32 and one output: 17,000 weights, 94 KB as `site/kws/hey-maps.json` (base64 Float32).
- Scored every third frame (16 times a second); awake when two scores in a row reach the threshold (0.9), then deaf
  for 2 s. `localStorage["tv-wake-thr"]` tries another threshold on a device.
- The wake word's speech is synthetic: "Hey Maps" in a few spellings said by the map's own voices
  (`scripts/kws_synth.mjs`: tiny-voca-de's two speakers at eight speeds and pitches each, tiny-voca English, the
  Turkish, Polish and Croatian voices; 128 clips), made faster and slower, with reverb, a phone's tilt and gain, and
  mixed with engine rumble, noise, babble, talk before the word and music-like sound. What must not wake it: 66 near
  misses per voice ("Hey Max", "Hey Mama", "Google Maps", "Maps", "Heimat", "Perhaps") and ordinary sentences in the
  same voices, half wake words ("Hey" alone, "Maps" alone), and other speech: the speech bench's recordings (MInDS-14
  phone-banking recordings in German, English and Spanish, by PolyAI, CC BY 4.0, and the bench's own place names).
  52,000 windows, 8 rounds.
- The same code on the page, in the audio thread and in node: `scripts/test_kws.mjs` checks that one held-out clip
  gives the training's own scores (largest difference 0.0000), also fed at 48 kHz.

## Measured (2026-12-07)

Held out, never trained on: the Croatian voice, one variant of each German speaker (18 wake words, 170 near misses
and sentences), and every third file of the other speech.

Clean, as synthesised: 18 of 18 held-out wake words wake it at 0.9; 8 of 170 held-out near misses and sentences do
("Hey Max", "Hey Mats", "Hey Mops", "Hey Mapsi", "Hey, pass auf!", "Hey, naps", "Perhaps", "Hey, laps").

With what a car adds (speed, reverb, a phone's tilt, low gain and noise at the given level; 108 trials each), and
false wake-ups per hour of sound that is not the word:

| threshold | heard at 30 dB | at 15 dB | at 5 dB | other speech, 7.5 min | noise, 5.7 min | music-like, 3.8 min | all, 18 min |
|---|---|---|---|---|---|---|---|
| 0.7 | 87 % | 89 % | 80 % | 72 / h | 10 / h | 0 | 39 / h |
| 0.8 | 78 % | 79 % | 72 % | 56 / h | 10 / h | 0 | 26 / h |
| 0.85 | 74 % | 76 % | 65 % | 24 / h | 0 | 0 | 10 / h |
| **0.9** | **69 %** | **72 %** | **57 %** | **8 / h** | **0** | **0** | **3 / h** |
| 0.95 | 51 % | 54 % | 41 % | 8 / h | 0 | 0 | 3 / h |
| 0.98 | 29 % | 32 % | 22 % | 0 | 0 | 0 | 0 |

"Other speech" is talk without a pause, held out from training: about 4.5 minutes of real phone recordings
(MInDS-14) and 3 minutes of the bench's synthetic clips, not told apart in the count; 8 an hour there is one false
wake-up in 7.5 minutes. The minutes are few, so the hourly figures are coarse: one event more or less moves them by 8.

Cost: a minute of sound at 48 kHz takes 0.42 s on this desktop, 0.7 % of one core, with no wake-ups of the page (the
audio thread posts a message only when it heard the word; the page checks every 120 ms whether to mute). Not
measured on a phone: expect a few per cent of one core. The open microphone itself (the audio hardware awake) is the
larger part of the battery cost and is there with any wake word.

## What is not known

- **People.** Every wake word it was trained and measured on is synthetic, from six voices. How many of ten real
  people it hears in a real car is not measured, and will be lower than the table: a spotter trained on a handful of
  voices does not carry over to all voices. Before this is more than an experiment it needs recordings: 50 to 100
  "Hey Maps" from a dozen people on phones (added to the training, and a held-out share to measure), and an hour of
  car radio and talk for the false wake-ups.
- **Music.** No recording of music is on the build computer; "music-like" is synthetic chords and drums. Radio with
  singing and talk is the real test.
- **Phones.** CPU, battery and echo cancellation on an iPhone and on Android are not measured.

What would make it better without recordings: checking a wake-up with the command recogniser (the last 1.6 s read by
the speech model, awake only if it reads like "hey maps"), which would allow a lower threshold (0.7: 87 % heard) and
remove most false wake-ups; not built, because how the speech model writes "Hey Maps" has to be measured first.

## In the iOS app

docs/apps.md, "Hey Maps in the app": what works today through the app's recording, and what the app needs for
listening in native code.

## Make it again

    node scripts/kws_synth.mjs <playwright-core index.mjs> <local server> <work>/synth     # the voices say it
    python3 -I scripts/kws_train.py <work> --speech <folder of wavs> [--speech ...]        # trains, measures
    cp <work>/hey-maps.json site/kws/hey-maps.json
    node scripts/test_kws.mjs <work>                                                       # page code = training code

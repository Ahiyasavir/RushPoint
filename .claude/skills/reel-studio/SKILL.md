---
name: reel-studio
description: Make and edit RushPoint short videos (Reels / TikTok / Shorts) end to end, physically: concept check, script, shot list, ingesting his phone footage and voice memos, cutting, Hebrew captions, music, phone screen mockups, QA, delivery to docs/marketing and the post caption. Use for ANY video task: "תערוך", "ריל", "סרטון", new footage or recordings arriving, a caption for a video, re-editing a draft, or judging whether an idea will work. Wraps the video-script skill (words) and the ~/.claude/toolkits/video-editing toolkit (talking head tools).
---

# Reel studio: from idea to a QA'd, delivered reel

Ahiya (17, RushPoint founder) films on his phone and judges every cut on his phone. He
answers in Hebrew, wants short Hebrew status updates, and gives blunt feedback. This skill is
everything learned from ~10 reels and two long edit sessions. **It does the work; it is not a
reading list.** But step 0 is not optional: every mistake in `references/lessons-2026-10-02.md`
happened because something already written was not read.

## Step 0 · Read before the first command (every time)

1. `references/founder-rules.md`: his standing rules (120). They outrank any brief.
2. `references/lessons-2026-11-02.md` (newest: seven notes on one reel and the check that now stops each, working to a deadline), `lessons-2026-10-17.md` ( v2 to v3 of five reels; look at every freeze, ship each reel as its chain finishes, the four notes that became rules 79 to 82, backspaces that blinded two checks, captions from the final cut, no faces in git), `lessons-2026-10-16.md` (street interviews, WhatsApp audio decoded in float, the measured field chain, an exact countdown, parallel work; worked example `engine/examples/street-200/`), `lessons-2026-10-13.md` (white background, the voice chain that keeps his timbre, three pass ingest; section 8 is reel 17: six script rounds, a screen insert hook, his real room cleaned, a retouch, and two 20 minute batches thrown away), `lessons-2026-10-05.md` and `lessons-2026-10-02.md`: what went wrong and the fix.
3. `references/pre-delivery-checklist.md`: the zero notes checklist. **Every cut passes it before it is sent.**
4. `references/kill-criteria.md`: the seven question test (the seventh: what does the VIEWER get?).
5. `references/gotchas.md` + `~/.claude/toolkits/video-editing/README.md` (the long list).
6. For words (script, hook, caption): the `video-script` skill, `.claude/skills/video-script/`.
7. **The footage library**: `docs/marketing/footage/library/README.md` (94 trimmed clips on 2026-10-13:
   him doing things, people at the booth and in games, app screens, maps, stock). Know what is on
   the shelves before writing a shot list, so you ask him to film only what is missing.

## Step 1 · Concept gate (before ANY editing)

Run the seven questions in `kill-criteria.md` on the idea or script. Under 5 of 7: do not
start a timeline. Tell him in Hebrew, three options (drop / reshoot with a shot list / one
specific fix), recommend one. A brief relayed by another session (אודי) gets the same test.

**When he sends an inspiration video, name its mechanism in one line and keep it** (the outline you
pause on, the confession that turns out harmless, the list he edits). His own structure beats any
structure you invent: on reel 17 he described it himself ("I hesitate, press, the phones burst onto
the map, then we start") after five of mine were rejected. **After two rejected versions, stop and
ask what exactly bothers him** (the questions? the hook? not him?), then build that. A third guess
costs him more than the question.

## Step 2 · Research, then script and shot list

**Research first** (founder rule 49): a few web searches for hot topics he can tie to the app, and
what is working in reels right now; then propose one short (~15 to 25 s) and one long (~60 s) idea.
Hooks proven for him: "אל תדלגו על זה" and a stake with a live timer. Describe the app plainly
(rule 50), no dates (36), neutral facts first (37), spoken Hebrew (42). A dialogue leaves the other
person a beat every two or three lines. When he asks for a shoot plan, deliver a PDF: sections by
LOCATION, every shot a separate take with its frame (A half body, B close, C angle, D phone to lens,
V voice over a screen), and a "what I need from you" list.

**Before a shot list asks him to film anything, and before any stock search, open the library.**
A line that needs a picture (him typing, climbing stairs, the booth, a player doing a mission, a
phone showing the app) probably has one already; name the library file in the script's ROLL. He has
little time to film (rule 51), and a real clip of his beats stock.

**A promo reel (rules 83 to 86)**: the viewer gets something (what the app is, what they can do with
it, that it is free), says nothing about the app failing, shows no mission content and no quiz, and
assumes the viewer never heard of RushPoint. Humanity comes from who it was built for, not from fear.

Use the `video-script` skill (structure by name, hook last, beats with timecodes, ROLL,
CAPTION, RISK). Write the shot list as what he can film on a phone in one afternoon. Ask him
for his OWN photos and clips of real things (he has rappelling, robotics, FIRST, park
workouts); stock only with his OK; never icons for real things.

## Step 3 · Ingest what he sends, READ the transcript, then cut

**What he films is often not what the shot list asked for** (reel 17: a profile shot of a hand held
phone, not the phone flat on a table from above). Plan the tool around what arrived, measure it
(where the finger lands, how the phone moves) and say in one line what changed. Do not ask him to
reshoot what a tool can solve.

**He restarts a phrase when the first try was bad** ("אבל כל אחד פה ... אבל כל אחד פה"). A whole take
transcription merges the two; look for a repeated opening inside every cut line and keep the second.

Field clips carry side talk (mic setup, English, chatter after the take), walk ins and head turns at
both ends. The transcript is the cut list: keep from the first scripted word to the last scripted
word, nothing else (rules 34, 48).

**He improvises and repeats shots inside one long take, and a whole file transcription drops entire
retakes.** For any take longer than ~15 s, or when he says he repeated or improvised, run the three
passes of `engine/examples/race-opening/` (`par_ingest.py`, `phrases.py`, `gaps.py`), write the cut
list explicitly (`CUTS`), and **transcribe every cut line back** (`assemble.py --check`) before any
picture work. Captions are what he said. Copy only the files he named, never `*.mp4` from his folder.

```bash
cd .claude/skills/reel-studio
PYTHONUTF8=1 PYTHONIOENCODING=utf-8 python scripts/ingest.py "<folder>" --out "<scratch>/ingest"
```
It probes every file (VFR flag), writes a 12 frame timestamped contact sheet per video,
finds speech by energy and transcribes with word times aligned to the real onset.
**Look at every sheet** (Read the jpg), tag each file to its shot, then COPY (never move,
never rename the originals) into `RushPoint-reels-work/<reel>/clips/` under the timeline's
names. For a precise moment (a landing, a door opening) extract single frames with
`ffmpeg -ss t` and look again. Talking head with separate recorder audio: the toolkit's
`reel-pipeline/sync.py` and `headpose.py` (pick takes by head tilt, he asked).

**Every ingest ends with a library pass (he asked, 2026-10-13: "כל פעם כשאני מצלם, תראה אם חלק מהחומר
רלוונטי להוסיף").** While the contact sheets are open, mark every stretch that is NOT him talking to
the camera and could serve another video: him doing something (walking in, stairs, typing, holding
the phone, a sport, a place), other people (a game, a booth, friends), a screen recording, a view.
Also the usable edges of a talking take: the walk in before the first word, a look at the phone.
For each one add a row to `CLIPS` in `docs/marketing/footage/library/build-library.py`:
shelf, an English kebab name that says what is seen, the source, **start and end of the main moment
only (3 to 12 seconds, never the whole raw file)**, what you see, what line it would serve, and a
note. Then run the script (it cuts only what changed and rebuilds the catalogue and the sheets) and
look at the shelf's `sheet.jpg`. Rules of the shelf:
- A clip with another person says in its note whether there is consent; a minor is never published
  without it, and a face blurred "already" is checked frame by frame, not assumed.
- Nothing he says to the camera goes in. A clip where he happens to talk is marked "use without sound".
- Screens that show mission text say so (rule 38: instruction videos blur it).
- Tell him in one line what was added ("הוספתי לספרייה 4 קטעים מהצילום: ...").
- **The GitHub repo is PUBLIC.** Only the catalogue text and the build script are committed. The clips,
  the contact sheets and any photo of a person are gitignored (`docs/marketing/.gitignore`) and stay
  on this computer. Before committing anything under `docs/marketing`, look at `git diff --cached
  --stat` for a `.jpg`/`.png` that shows a real person other than him in a published video.

## Step 4 · Voice

```python
from lib.audio import prep_voice   # run from engine/
prep_voice(raw, dst, segments=[(a,b), ...], noise=(silence_a, silence_b), tempo=1.12)
```
Segments come from `ingest.json` speech regions (pad 0.04 before, 0.07 after; never clip a
final stop consonant). One file per narration line, so each line can sit on its own shot.
If he flubbed a line and redid it, use the retake. Captions = what he SAID.

**His clean lav takes need almost nothing.** The measured chain is high pass 80, one 1.6:1
compressor, a -2 dB shelf at 5.5 kHz, a limiter (`RP_VOICE_CHAIN` in
`examples/race-opening/assemble.py`): under 1 dB of timbre drift, where the heavier chains moved his
voice by up to 11 dB ("does not sound like me"). Enhancers only for noisy field audio. Check a new
chain with `bench13b.py` before using it. You cannot hear the result: say so when you send.

## Step 5 · Build the timeline in code

Start from a worked example, never from nothing: `engine/examples/reel14-monologue/` (his takes +
headline cards over stock + app screens + a loop), `engine/examples/reel15-dialogue/` (13 field
clips → one take, joins covered by framing changes AT the join and app inserts, one continuous voice
file, a live timer) or `engine/examples/race-opening/` (a long instruction film: 31 lines from 13
takes, **pure white background** behind him, every shot cut on his eyes with the voice finishing
under the next one, lower third titles, app recordings on white, a RushPoint outro).

**Where a talking shot ends is decided by his EYES, not by the sound** (rule 56, the note he gave on
every shot of reel 16 v1). Run `tails.py`, mute the talking clips, lay each line's voice as its own
file, never make a shot longer than its clip, cut hard.

**Behind him: his real room, tidied, by default** (rule 87). `lib/whitebg.clean_room_rvm(src, dst, a=, b=,
retouch=True)` keeps the footage as shot and rebuilds only where something sits on the wall (sockets,
a cupboard, cables, clutter at the frame edge). A pure white cut out (`whiten_rvm`) and a designed
colour background (`whiten_rvm(bg=)`) were BOTH rejected on reel 17 ("לא נראה טוב, אני רוצה שזה יראה
טבעי"); use them only when he asks. **`retouch=True` always** (rule 91): a light frequency separation
skin retouch, invisible as such.

**Any look decision he has not already approved gets ONE proof frame sent to him before the batch.**
Matting the lines of a 40 s reel takes about 20 minutes on this laptop; on reel 17 a white batch and
a colour batch were each thrown away because the look was chosen for him. A side by side jpg costs a
minute. Also: look at a frame of every take, run ONE shot to the final file and measure it, then
start the batch. Shared 9:16 helpers are `engine/lib/portrait.py`: `GRADE` (apply it to flat
takes and stock, rule 46), `phone_shot()` (big centred phone), `placeholder()`, `png()` (cached).

**A hook that happens on a phone screen** (`examples/reel17-button/hook/`): film the phone BLACK, then
`track.py` (the phone's edges, frame by frame), `tip.py` (where the finger lands, in screen
coordinates: put the button there), `ui.py` (the screen as HTML) and `comp.py` (corner pin, real
fingers in front, the glass's own reflections kept, a time remapped hesitation, a push in, and a dive
INTO the screen). **Phones bursting onto the real map** of a route: `examples/reel17-button/map/`.
**A payoff word needs a beat after it**: `HOLD_AFTER` in that `make_timeline.py`, with the clip cut
longer by `l8_tail.py`, so a stamp is on screen long enough to read.

`python setup_workspace.py <reel>` (from `engine/`), then write `timeline.json` from a
small Python script that computes every time from measured values (landings, speech
regions, durations), never by hand. Schema: `references/engine.md`. Decide up front:
- **music style**, not used by any other reel in the work folder (QA fails a repeat);
- **where text sits**: inside y 250..1420, left of x 960 below y 850;
- **voice drives timing**: each shot is at least its line + 0.25 s. (Not for his own talking shots:
  those end on his eyes, see above.)
- **energy**: a video watched on a phone gets hard cuts, no air between lines and an upbeat bed, also
  when it explains rules (rule 57). Dissolves and a calm bed are for a classroom projector.

**A screen he must read or an incoming call** (`examples/day0-challenge/`): declare it in the timeline. `"card": {"items": n}` on a shot
people must read, `"screen": true` on any other full screen graphic. QA then checks it is centred on the frame (not pushed left of the
platform buttons), holds 1 s + 0.5 s per item (at least 3 s), carries no caption, and has sound under it all the way. Items land one by
one. **The one thing the viewer must do ("החוקים בתיאור") is the largest thing on the card from its first frame and returns on the last
shot**, never only in a caption.

**Level his voice before touching the music** (rule 120). Mastering is linear, so louder music means a quieter him. Each line gets its own
gain; QA reports the median and any line 4 dB under it.

## Step 6 · Iterate on opening A only

```bash
cd engine && PYTHONUTF8=1 PYTHONIOENCODING=utf-8 python build.py <reel> --opening A && python qa.py <reel> --opening A
```
Then LOOK, the way a viewer does, before he does:
```bash
T=~/.claude/toolkits/video-editing/tools
python $T/phone_preview.py build/<reel>_A.mp4 <scratch>/preview.jpg 8   # frames with the IG/TikTok UI drawn on
python $T/muted_watch.py   build/<reel>_A.mp4                          # stretches with nothing new, sound OFF
```
Read the preview jpg. Nothing readable may touch a zone, and **the hero object** (the phone, the
button, the stamp) sits clear of the zones too: on reel 17 v1 the phone being pressed was half under
the like/comment column. `muted_watch.py` does not count a framing change on the same person as
"new"; read its DEAD list against the shot list, not as a verdict. QA now also fails a title or label
over a face (`faces`, mediapipe on the shot's own clip) and a mix far from -14 LUFS (`loudness`). Then extract 6 to 10 frames at the
moments that matter (`ffmpeg -ss t -frames:v 1`), read them, and measure what QA cannot see.
Tile the LAST frame of every talking shot into one sheet and look at it: this is where v1 of reel 16
failed, and no number caught all of it.
**Every reaction freeze, too:** `python examples/street-200/hit_sheet.py <reel>` tiles one frame of each hit
from the BUILT video with the face it aimed at. The detector picks the largest face near `hint_x`, so in a
group it freezes on whoever stands in front (two of eleven were wrong in the street reels' v2; QA passed both).
**And read the reel as a stranger who hears it once:** whose face is on screen while who speaks (label it
when the camera shows someone else, rule 82), what the last line sounds like (sarcasm is not an ending, 81),
any word that reads as pressure even as a joke (79), any insert that shows a different event (80).
**A cut with any ✖ in QA is never sent** (rule 55), least of all when he is pressing: `phone_copy.py` refuses it, and refuses a file
with no matching QA report (`--unchecked` only for a rough cut he asked for). Walk `pre-delivery-checklist.md`. Only then send it to him
(`SendUserFile`, display render) with a short Hebrew note: what changed, what is open.
Every piece of feedback that is a RULE (not a one off) goes into `founder-rules.md` and
the `feedback-reel-edit-rules` memory in the same turn. A bug class that reached him gets a
`qa.py` check in the same turn.

## Step 7 · Finish

```bash
python variants.py <reel> --final     # the declared openings, covers, master quality, only passing files delivered
```
**Under a deadline** ("חייב להיות מוכן"): every open note in one build, never a partial round. A choice he must compare gets two builds, one
after the other. A request for audio with an unclear licence: say so at once and offer an alternative or his own recording.

**Several reels, or a round of notes: one chain per reel, in parallel, each shipped as it finishes**
(he asked to save time; three reels took ~10 minutes instead of ~30): `cuts.py` -> `make_timeline.py` ->
`variants.py --final` (strict QA included, so a small change needs no preview build) -> deliver -> send.
One waiter per chain, each ending on its own marker. Pattern and traps: `lessons-2026-10-17.md` §2.
Then `references/deliverables.md`: folder `docs/marketing/videos/drafts/<NN>-<slug>/`,
`-v1`, `-v1-small`, `-v1-open-b/c`, `-v1-cover.png`, README with the five headings and
`## כיתוב לפוסט`, index table, `npx tsx scripts/test-marketing-structure.ts` green.
Caption: `video-script` skill, one for all platforms, 5 hashtags incl. `#RushPoint` and
`#רשפוינט` (never #הנוערשלישראל: that partnership ended). Write it from the FINAL cut, quoting only lines
that survive in it; a batch gets one shared captions file copied into each README. **Committing:** text and
tools only. Covers and clips are faces (most of them minors) and the repo is PUBLIC: before a commit
`git diff --cached --name-only | grep -Ei '\.(png|jpg|mp4|webm)$'` prints nothing. Nothing is sent or posted without his
explicit OK. Files go to him in the chat; text for WhatsApp goes to the אודי session, which posts in
the group "תוכן" (it cannot open files on this machine).

**"Send it to my phone"**: SendUserFile reaches his phone only under 30 MiB, and a master is ~80 MB. Send
a phone copy made to fit (`python engine/phone_copy.py <master> <scratch>/<name>-phone.mp4`, about 26 MB,
same picture to the eye), keep the master on the laptop, and say which is which. The build masters the
mix to -14 LUFS itself (`build.master_loudness`); do not add gain at export.

## Step 8 · Close the loop

Before saying "done": add any new gotcha to `references/gotchas.md`, any new rule to
`founder-rules.md`, any shelved idea's post mortem to `kill-criteria.md`, and update the
`reels-edit-pipeline-2026-10-01` memory. The next session should not relearn anything.

## What the engine can do (so you reach for it instead of rebuilding)

Hebrew word by word captions (RTL correct, boxed or outlined, amber active word) ·
a footage library of trimmed, described clips (`docs/marketing/footage/library/`, `build-library.py`) · a person cut out on a pure white background (`lib/whitebg.py`) · shots cut on the eyes with an L cut
(`examples/race-opening/tails.py`) · a RushPoint end animation (`outro()` there) ·
phone screens in his style (WhatsApp dark, Calendar, Docs, lock screen) with blurred names ·
quiz screens with a live countdown, progress dots, answer reveal · title cards with a follow
pill or a comment arrow · receipt slips with a slamming stamp · text written behind a
person (occlusion against an empty plate) · moving circular face blur · crop, freeze, rewind,
slow push, zoom in, dissolves, progress bar · voice prep (profiled denoise, pause trim,
1.12x, two pass loudness) · his real room tidied behind him (`whitebg.clean_room_rvm`) and an invisible
skin retouch (`whitebg.retouch_skin`) · a screen insert on a black phone with a dive into it and
phones bursting onto a real map (`examples/reel17-button`) · nine synthesised music styles with
sidechain ducking (`kickoff` upbeat, `heartdrop` a heartbeat into a warm drop) · SFX
(land, ding, whoosh, pop, hit, riser, tick, register, close, type, buzz, print) · QA:
format, length, pace, safe zone, platform UI zone, dashes, loop, TODOs, music presence and
uniqueness, voice continuity, lip sync, frozen last frames, eyes at the cut, measured white, titles
over a face, loudness.

## Installed tools (verify before installing anything)
ffmpeg 9 full (libass, fribidi, harfbuzz, xfade, sidechaincompress) · Python 3.11 with
numpy, scipy, Pillow, soundfile, python-bidi, fonttools, faster-whisper (models cached:
`ivrit-ai/whisper-large-v3-turbo-ct2`), opencv-contrib-python (ONLY this OpenCV),
mediapipe 1.0 (Tasks API only; `face_landmarker.task` in the toolkit; chdir to an ASCII
folder first) · Edge headless for HTML → PNG · the toolkit's binaries (Real-ESRGAN, RIFE) and
DeepFilterNet in its own venv. **Pin versions; after any pip install run
`python -c "import numpy, cv2"`.**

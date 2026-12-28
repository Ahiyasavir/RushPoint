# Ahiya's standing rules for every reel

Collected from his own feedback (2026-09-28 reels 06/07/08, 2026-10-01/02 reels 09/10/11, 2026-10-04
classroom video, 2026-10-05 reels 14/15 + carousel). Before sending ANY cut, run
`pre-delivery-checklist.md`: it is these rules turned into checks.
These outrank any brief, including briefs relayed by another session. When a brief
contradicts one, follow the rule and tell him in one line.

## Sound
1. **Every reel has music, and each reel a clearly different STYLE**, not a new key on the
   same instruments ("needs a twist"; "the same music in all three"). `qa.py` fails a style
   another reel in the work folder already uses. Music ducks ~11 LU under his voice.
2. **ONE uniform speed for his voice: 1.12x for his monologue, about 1.03x for a two person
   conversation** (2026-10-05: 1.12 "קצת מהיר מידי" in dialogue), via atempo, never per line.
   Trim dead air inside a take (pauses to ~0.15 s), never stretch words.
3. **Never clip a word.** Final stops (ת of אחת) have a silent closure: require ~160 ms of
   quiet before calling a word over, pad +0.14 s, assert the clip's last 60 ms < −50 dB.
4. **Clean, not processed:** denoise only from a learned profile of his own room tone,
   capped (nr ~10). A blind denoiser made him "creak". His mic is usually clean.
5. **His narration over the text** is better than text to read ("not pleasant to read everything").
6. **Lip sync is exact.** A talking shot keeps its own audio, ≤ 60 ms off (`qa.py` measures).

## Picture
7. **No punch zooms, no screen jumps** on graphics ("disturbs the eye"). Smooth, continuous
   motion; a slow push only on a still photo or when he asks.
8. **No dead time and no choppy pieces.** Cut the waiting, but one continuous take beats a
   string of jump cuts ("too many pieces and booms, confusing").
9. **Real images, never icons, for real things** (violin, robotics): his own photos and
   clips first (ask him, he has them), licensed stock second with his OK to download.
10. **Screen recordings / phone screens:** full screen, or a full phone shown whole; built in
    HIS phone's style (dark WhatsApp "מערכת", Google Calendar dark, his lock screen).
11. **Blur strangers' FACES in circles** that follow them, not boxes over the people.
    Names of other people in screenshots are blurred; his name is fine.
12. ~~Logo = the compass icon only~~ **Superseded by 43: no logo at all.**
13. **Pick takes by measured head tilt/gaze** and by him looking into the lens.
14. **Text inside the platform safe zone: y 250..1420**, and left of x 960 below y 850
    (Instagram's description, name and buttons). `qa.py --final` fails it.

## Structure
15. **The hook shows the result or the stake in the first second**, and must be understood
    at once; a hook that needs decoding (result first + rewind on the stairs) confused him.
16. **Numbers and labels live inside the line they belong to**, big; a corner number is invisible.
17. **Quizzes show the answers** except the last, which goes to the comments; time per item
    grows with difficulty.
18. **End on him or on the payoff**, no chapter cards; the last frame loops into the first.
19. **Retention devices that worked:** live seconds countdown, progress dots, "+1", a
    "השאלה האחרונה בעוד 3 2 1" window, a thin progress bar, an arrow to the comment button.

## Words
20. **No hyphens or dashes anywhere**, the maqaf included (`ב 1%`, not `ב־1%`).
21. **Captions follow what he actually SAID**, not the script.
22. **Never invent numbers or events.** A display number he chose is his call, but never
    caption it as measured. Unknown = TODO, and ask.

## Delivery
23. **ONE post caption for every platform**, in his voice (`video-script` skill + its
    checker), ending in **exactly 5 hashtags, two of them always `#RushPoint` and `#רשפוינט`**.
24. **Nothing is sent, posted or uploaded without his explicit OK**; captions go to him
    through the "אודי" session only when he asks.
25. **Once he has published a video, never touch it.**
26. **Drafts and published videos live in `docs/marketing/videos/`** by the folder rules
    (see `deliverables.md`), including shelved ones ("don't delete, keep it as a draft").
27. **He wants my opinion and takes pushback.** Recommend, including "drop it".

## Captive audience videos (classroom, in app), from the המירוץ לציון classroom video, 2026-10-04
28. **Never narrate the withholding.** Lines like "I won't tell you", "that's a secret", "you'll
    find out there" are what make a video cringe ("זה בדיוק מה שהופך סרטון לקרינג׳"). Suspense
    comes from the content itself: the stakes, the place, the hidden leaderboard, the prize.
29. **Teens hate anything that feels silly.** Tone is professional, calm and informative, like a
    serious production's trailer. No slogans, no jokes that wait for a laugh, no declarations
    ("אתם עולי רגל!"). Facts said plainly.
30. **A captive audience (shown in class, played while waiting) needs no crazy hook**: it must be
    interesting AND matter of fact. Keep the picture changing every 5 to 7 s instead.
31. **Places the audience does not know get a real animated map**, not a name said aloud.
32. **Voice not loud or harsh** (2026-10-04, "חזק מידי וצורם"): voice at about -19 LUFS, not -16,
    with presence tamed (-3.5 dB at 3.2 kHz, -3 dB at 6.5 kHz), a de-esser and gentle
    compression (ratio 1.8, makeup 1). Set via RP_VOICE_LUFS / RP_VOICE_CHAIN.
33. **Music from the very first second.** An opening without music "brings it down".
34. **Cut every false start and every breath before a line**, not only the stutter he points at.
35. **Transitions smooth and natural**: a dissolve of about 0.45 s between talking shots, never
    a hard jump between two takes of him.

## From 2026-10-05 (reels 14/15, the missions carousel, the race opening) · details in lessons-2026-10-05.md
36. **No dates in reels.** "אמרתי לך כבר, אל תכניס שום תאריך". Not spoken, not on screen.
37. **Open on neutral FACTS, not on "this is bad"**: a negative first line makes people skip.
38. **In-app instruction videos do not detail missions.** "You'll get two missions on the way",
    "a mission at the lookout", "some missions give bonus points". Logistics yes, content no.
39. **Show, don't tell, in instruction videos**: every practical line gets its screen recording
    (how to add a friend's phone, what a sealed mission looks like, where SOS is).
40. **Friendly, not nerdy**: "תעשו טובה לעצמכם ותשתו מים", not a checklist (no sunscreen line).
41. **Carousels for madrichim are titled for פעולות**, and close on: create a game for your next
    activity (free), save it for a day with no plan, share with a friend who'd love it.
42. **No sentence opens with ו ("ובניתי", "ועכשיו", "ותחשוב") and no filler "כבר"**: both sound
    written, not spoken. Spoken numbers colloquial: "בעשר שקל", not "בעשרה שקל".
43. **No logo at all any more** (2026-10-05, replaces rule 12): not the compass, not the wordmark,
    in reels and in carousels.
44. **Captions 84 px** (`config.json` default; `qa.py` fails under 78), on a dark plate over a phone,
    centred y 1300 so the plate ends above 1420. Phone mockups big and centred (`lib/portrait.py`).
45. **Carousel mission text must be clear to someone who never played**: what you do, what you
    need, how you win. No incidental mechanics ("כל פעם מישהו אחר מדבר").
46. **Grade flat phone footage** (2026-10-05: "הפילטר שהכנסת הוא מעולה, תזכור להכניס את זה"): when a
    take looks dull, apply `GRADE` from `engine/lib/portrait.py` (contrast 1.08, saturation
    1.25, gamma 0.97, a touch warm, light unsharp) to his takes and to stock.
47. **A countdown must be impossible to miss**: a big red pill, a tick on every second, louder in the
    last 10; its 60 "seconds" are spread over the real span so 0 lands exactly on the payoff line.
48. **Jump cut cover = change framing AT the join** (wide → close exactly on the cut), never a close
    crop that contains the join. And end a reel on the last scripted line, before any after talk.
49. **Research before ideas.** Hot topics he can tie to the app, proven hook styles ("אל תדלגו על זה",
    a stake with a timer), one short and one long reel. Ideas without research were "boring".
50. **Describe the app plainly, never with a slogan**: "אפליקציה שיוצרת לכם משחקים בסגנון המירוץ למיליון,
    מסמנים נקודות על מפה ובכל נקודה מחכה משימה". "מירוץ משימות אמיתי" means nothing to anyone.
51. **Prefer stock footage to a reshoot** when a line needs a picture he does not have (Mixkit, free
    license, recorded in `stock/LICENSES.txt`). He has little time to film.
52. **The hook hits**: a hit and whoosh on frame 0, music starting with an accent at 0, a `zoom_in` on
    the hook shot, the hook text big above his head, and the hook line said fast with no pause.
53. **Music around -11**, louder than the old -13..-18 (asked twice).
54. **Dialogue audio** (field): DeepFilterNet ≤ 12 dB, dynaudnorm, EQ cuts at 3.3/6.5 kHz, de-esser,
    gentle compressor; one continuous voice file under every picture.
55. **Never send a cut that has not passed `qa.py`** (2026-10-05: captions 8 px into IG's zone went out).

## From 2026-10-13 (the race opening video) · details in lessons-2026-10-13.md
56. **Every shot of him ends BEFORE his eyes leave the lens** ("נחתך מאוחר מידי, רואים אותי מסתכל לצד או מפסיק
    לזוז"). He looks to the laptop on, or just before, the last word. Measure it per shot (`tails.py`: head
    pose, iris, blink), cut the PICTURE about 5 frames before the drift, never hold a frozen last frame, never
    dissolve out of it; the voice finishes under the next shot (L cut, the next clip's first frame held).
57. **Instruction videos are energetic too**: hard cuts, no air between lines, an upbeat bed (~-11), a pop on
    titles, a whoosh on chapters. The calm 0.45 s dissolves of rule 35 read as slow.
58. **He may ask for a RushPoint end animation on a specific video** (asked 2026-10-13 for the race opening:
    icon springs in, wordmark, orange underline, on white). Rule 43 (no logo) still holds for reels unless he asks.
59. **A white background behind him means measured white** in the final file, every shot (see lessons-2026-10-13).

## From 2026-10-13 evening (reel 17 "the button", the morning of the race) · details in lessons-2026-10-13.md section 8 (renumbered 83 to 93: 56 to 60 were taken by the afternoon session)
83. **The viewer must GET something.** A video that only asks them to care about him was "אין שם כלום, למה שיתנו לי
    לייק". Say what the app is and what they can do with it (build a game for a class, a פעולה, friends, free).
84. **No mission content and no quiz questions in a promo reel**: "זה לא מעניין אנשים". (Riddles as their own format are fine.)
85. **Show that the app is good, never that it might break.** No "if it falls", no bugs, no "what I could not test".
    Humanity comes from who it was built for (his grandmother), not from fear.
86. **Assume the viewer never heard of RushPoint**: one plain sentence of what it is, then how it works, shown on screen.
87. **Clean the room, keep it NATURAL**: sockets, cupboards, cables and clutter behind him are removed, but the wall stays
    his real wall with its own light (`lib/whitebg.clean_room_rvm`). A white cut out and a designed colour background were
    both rejected the same night ("הרקע מאחורי לא נראה טוב, אני רוצה שזה יראה טבעי"). White is only for when he asks for white.
88. **Something changes in the frame at least every 3 seconds** (a framing jump, an insert, a graphic), and he wants
    visible jumps between framings, not one long locked shot.
89. **The hook is designed frame by frame** and has to look real: a screen insert must track, keep his fingers in
    front, and be impossible to tell from a lit phone.
90. **Two rejected versions of an idea = stop and ask what bothers him**, then follow HIS structure; do not guess a third.
91. **A light, invisible skin retouch on every take of him** ("יותר חתיך, אבל אני לגמרי, שלא ישימו לב"):
    `whitebg.retouch_skin` (middle frequency band only, skin only). Never a beauty filter look.
92. **Music present and pleasant**: around -8.5, warm chords, soft hats; a hard trap bed at -11 was "not prominent, not pleasant".
93. **He restarts a phrase when the first try was bad**: listen for a repeated opening ("אבל כל אחד פה ... אבל כל אחד פה")
    inside one cut and keep only the second.
60. **The footage library is fed after every shoot and read before every script** (2026-10-13):
    `docs/marketing/footage/library/`. Every clip there is a short cut of the main thing (not a raw
    file) with an organised description: what is seen, what it is good for, source and seconds, and
    a consent note for anyone who is not him. Nothing where he talks to the camera.

## From 2026-10-16 (street-200: five reels from street interviews) · details in lessons-2026-10-16.md
67. **A spoken countdown lands EXACTLY** ("שיפול בול על 60 שניות"): it starts on the word that announces it and hits
    0 on the end of the payoff line, both measured on the edited sound. Speed the TIMER up or down to fit; never slow
    his speech, and cut the boring stretches instead.
68. **Field audio must be really good AND still sound like us**: measure every chain on DNSMOS and timbre drift per
    source type (`examples/street-200/audio_bench2.py`); remove noise professionally, never move the voice band.
69. **Save time: run things in parallel** (asked twice). Transcribe in workers, bench beside renders, render finals in
    lanes, deliver each reel as it lands. He also allows downloading a tool when it helps.
70. **A frame change every ~3 seconds, in every video** ("חוק: כל 3 שניות מומלץ להחליף פריים"): framing changes,
    faces, library inserts on lines that describe something. A long locked shot of a street group is "boring and does not move".
71. **Reactions are emphasised, and strongly**: freeze on the reactor's face, a fast punch in, a beat of black and white,
    a flash and a boom (`examples/street-200/hits.py`). A plain cut past a reaction wastes the best moment.
72. **Titles and timers never sit on faces.** In street footage they go at chest height (y ~1000), not at the top.
73. **Each person is asked the WHOLE question on screen** ("200 שקל או משימה מסתורית?"); starting at its tail cuts too late.
74. **A "we lost" summary is sad on purpose**: black and white, a sad violin bed, a freeze on the worst number.
75. **No failed takes in a video that must look real**, and **end on energy** (the pick, a cheer, a shout), never on a calm
    or off topic line ("תעקבו ואולי תנצחו" mixes following with the race).
76. **His own introduction stays in** ("לי קוראים אחיה"); a mis heard word in the transcript is not a reason to cut a line.
    Cut only the ums.
77. **At the end of a "stranger" story, show the stranger's face**, not the person he was talking to.
78. **Sound effects carry the edit** (asked 2026-10-16): a boom under every freeze with the music cut out, a swell into it,
    a register on money, a record scratch into a mood change, ticks on a timer, a whoosh on every jump to an insert, a pop on
    every title. The picture change you also HEAR is what reads as fast (`examples/street-200/tl_common.py` hit_fx, motion_fx).

79. **Words that sound like pressure or crime are cut, even said as a joke** (2026-10-16: "אם סחטנו אתכם לצפות" in 18). Cut the clause and let what he says next carry the line; never put a word in his mouth that he did not say. Read every kept line for how a stranger hears it, not how it was meant.
80. **An insert must not show a different event** (2026-10-16): the Race to Zion route map ("מוצא") came out of 19 and 21; a city wide race gets a map of the city (`maps/map-jerusalem-zoom.mp4`), not another race's route.
81. **The end is excitement, not a polite reaction** (2026-10-17, reel 20: a sarcastic "יאיי"). Never end on a line whose tone you cannot vouch for; end on the loudest real moment (their pick shouted), and make the picture and the sound celebrate it: a riser into it, a colour freeze with a hard shake and flash, a big headline (`T.big`), a register. `s200-mystery-girls` v3.
82. **When the camera shows someone other than the speaker, label it** (2026-10-17, reel 22 "מבולגן, לא ברור"): a viewer reads the face on screen as the voice. Switch the pill when the camera turns ("משכנע עובר אורח"), keep one idea per beat, and drop every voice that is not the story's. Fewer, clearer beats beat more material: 22 went from 31 s to 18.6 s.

## From 2026-10-22 (reel 24, for counselors, sent in WhatsApp)
94. **A video that is SENT, not scrolled, needs no scroll stopper; it needs a thumbnail that makes them open it** ("זה לא יהיה
    סרטון שגוללים, זה סרטון ששולחים בווצאפ... מי שפותח יראה כנראה עד הסוף, פשוט צריך לפתוח"). WhatsApp shows frame 0: put
    who it is for, what it is and "free" on it, over his face, and drop lines like "אל תדלגו על זה". Ask where a video will
    be shared before choosing the hook. Example: `drafts/24-madrichim`.

## From 2026-10-22 (reel 23 "מהמיטה": v1 rejected, v2 approved the same evening)
94. **Never send him a preview build.** `build.py --opening A` encodes at crf 26 for iteration; v1 went out that way
    and his first note was "האיכות נראית על הפנים". Anything that reaches him is `--final` (or `variants.py --final`).
    A wide take cropped into a close up also shows noise: denoise the clip (`hqdn3d`) and crop no tighter than ~900 px of a 2.7K source.
95. **Cold open on the strongest VISUAL moment of the reel, wherever it happens in the story.** v1 opened on him in bed on the
    phone and buried the notification explosion at second 17 ("ההוק לא נראלי מספיק חזק, סרטון אדיש"). v2 opens on the
    explosion with a huge word and a hit, then cuts to the call that caused it.
96. **No beat where he only looks** (at a phone, a laptop) without speaking or an event on screen: "מיותר לחלוטין".
97. **He may ask for a dramatised element** (reel 23: dozens of fake "לאאאא / איזה באסה" notifications). Build it the way he
    asks, with invented names except people he names, and record in the README that it is dramatised.
98. **When a script for the reel already exists, build THAT script** (26.10, reel 25: v1 invented a new notebook story while
    the 13.10 playbook already had "היעדים", and he rejected it: "זה לא מה שרצינו וכתבנו אליו סקריפט"). Before any idea
    work, grep `docs/marketing/playbooks/` and `docs/marketing/videos/` for the reel's subject, and ask him if nothing is found.
99. **Little camera movement on a single object** (26.10: "יותר מידי תזוזות" on the notebook). Hold one framing; let the
    action (a hand, a stamp) be the only movement. Save the big move for ONE transition he can feel (reel 25: a dive into
    the zero of 350, which he asked for: "טרנזישן מטורף בקטע של האירוע").
100. **No shots of people running a race; show a cool MISSION instead** (26.10: "אל תעשה תמונה שרצים במרוץ, אני לא אוהב
    את זה, תעשה איזו משימה מגניבה, מישהו שאוכל פלאפל על טיימר"). The reusable piece is
    `RushPoint-reels-work/_shared/mission_shot.py`: vertical stock under the app's mission card with a live countdown.
101. **People on screen should look like his Israeli audience** (26.10). First choice is real footage from his events
    (the Google Photos album of המרוץ לציון), then stock that reads local. Not the tank top shots of him from the library.
102. **Stock is welcome, and good stock beats his weak footage** (26.10: "תשיג סרטונים מגוגל"). Pexels portrait search
    works through curl (`_stock-hunt/px.py`, up to 1440x2732, free license); Mixkit is landscape and lower resolution.
    Ask him for a specific clip of his only when it is urgent.
103. **Real music, not synthesised beds** (26.10: "המוזיקה לא מספיק טובה בסרטונים"). Use a real free track (Mixkit
    `assets.mixkit.co/music/<id>/<id>.mp3`, free for commercial use) through `music: {file, offset, gain}` in the timeline,
    with `offset` chosen so the track's measured drop lands on the reel's turn (`_music/`, librosa). The synthesised styles
    in `lib/music*.py` are a fallback only.
104. **Video over stills of a real event** (26.10: "למה אתה לא שם סרטונים? זה הרבה יותר יצא טוב"). When his album has
    clips of the moment, use the clip (cropped to 9:16) and not the photo, even if the photo is sharper.
105. **The writing hand must move like a person** (26.10: "היד שכותבת נראית סופר רובוטית", and with no hand "זה נראה מוזר"). A matted still hand pinned to a pen tip reads
    as a robot when it glides during pauses and bounces at a fixed rate. Park it near the last stroke, travel only in the last 0.4 s on a minimum jerk arc (`goals.py hand_pose`), and use REAL pen recordings (`_sfx/`, Mixkit), never generated noise.
106. **Every on screen message gets time to be read** (26.10, reel 26: seven notifications in two seconds, "אני לא מספיק
    לקרוא"). About one second per short message, at most five, then a hold. And stock people must look real: an over
    acted studio face "looks AI" (the screaming man in blue); prefer a natural scene (a man yelling into his phone in a kitchen).
107. **No shot reused across reels** (28.10: "יש כבר כמה מהפריימים האלה בסרטון קודם וזה לא טוב שזה חוזר על עצמו"). Before
    cutting a source, grep every reel's `make_timeline*.py` in the work folder for that source id and in point; a moment
    already used elsewhere is out, even in another reel of the same batch.
108. **Say "no material" instead of shipping a weak shot** (28.10: "אם אין לך חומרים לסרטון מסוים אז תגיד, זה עדיף על
    להכין סרטון גרוע"). Cut the beat, or tell him exactly what is missing; never fill it with the nearest bad clip.
109. **No app screen recordings until he says the builder is ready** (28.10: the builder screenshots read "מסובך ומסורבל";
    he will ship a builder update first). Drawn app graphics with one big readable fact are fine.
110. **A character for a story reel is chosen for gut appeal, not cleverness** (28.10: "אף אחד לא מכיר מה זה דוכיפת ...
    תחשוב על משהו שפסיכולוגית יעבוד טוב על אנשים"). Puppies, babies, the underdog; never a symbol people must decode.
111. **A trend that lives on its sound gets that sound, not a lookalike** (28.10, reel 29: "המוזיקה פשוט לא קשורה בעליל").
    "Saxophones are getting louder" IS the saxophone audio; a generic dramatic track reads as unrelated. Deliver such a reel
    without music and say which trending sound to add in the Instagram editor (licensed there, not in our file).
112. **Every frame must SHOW the line on it** (28.10: "יש הרבה פריימים שלא כל כך קשורים"). A story beat ("he leads, they
    follow, they are lost") needs footage of exactly that; crowd B roll under a caption is not that beat. If the library
    has no such shot, write the shot list or shelve (rule 108).
113. **The hook clip gets time to be watched** (28.10, reel 33: "תתן יותר זמן לראות את הקולה עפה באוויר ותעשה את זה יותר
    מואר"). A borrowed impact clip of ~2 s is too short to enjoy: slow the flight (minterpolate, half speed) to ~4 s and
    lift a dark clip with a curve before the cut.
114. **Say how RushPoint is used in his words: "נכנסים לאתר, אומרים למחולל המשחקים איזה מירוץ אתם רוצים, משחקים עם
    החברים"** (28.10). Not "שמים משימות על טיימר": the creator does not hand place missions in the pitch, the game generator
    builds the race. Any reel that explains the process uses these three steps.
115. **"Like in the video I sent" means EXACTLY that clip, untouched** (28.10, reel 33, after v2 and v3 slowed, brightened and
    reversed it: "אל תערוך אותו, שהוא יראה בול אותו דבר"). Crop out the platform UI and nothing else: same speed, same colour,
    same start. If a note can be read two ways ("more time", "brighter"), ask which part before re-editing a borrowed clip.
116. **Footage from "המירוץ לציון" is FORBIDDEN from now on** (29.10, Ahiya: "אסור להשתמש בחומרים מהמרוץ לציון מעכשיו").
    Nothing from `_race-album` (the Google Photos album: videos, photos), the race opening film's participants, or any library
    clip shot at that race, in any new cut or re-edit. Drafts 25, 27 and 28 contain it and must not be posted; rebuild them
    from stock if they are wanted.

117. **A card people must read stays on screen and animates** (2.11, day 0 reel: "הפוסטר עומד קצת מידי זמן"). A static poster for 2 s is unread. The items land one by one, big, no captions over them, and the call to action ("החוקים בתיאור") is the largest thing on the card from its first frame and repeats on the last shot ("זה חייב להיות סופר סופר ברור").
118. **Centred screens are centred on the frame** (2.11: "קצת מוטה לצד ימין, זה לא נראה טוב"). Keeping off the right column in the safe zone must not shift a full screen graphic; he reads the shift at once.
119. **No silence under a card** (2.11: "יש שתיקה מוזרה"). If his voice ends before the card does, fill it with sound: a tick per item and a crowd roar (he chose the roar). When a request needs a recording with no clear licence, say so at once and offer him to record it.
120. **Say which music you changed, and level his voice first** (2.11: "גם לא שינית את המוזיקה וגם הקול שלי מדבר הוא חלש מידי"). Voice takes about -15 LUFS relative to music near -29; on this reel the voice files got +5 dB (the quiet opening line +11) and the music -19.

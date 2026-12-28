# video-must-have-sound (race 10.12 debrief #18)

## Why
Video missions reached the organizers with no sound and had to be redone.

## What
- Recording in the app: a live level meter (AnalyserNode on the recording stream) and the stream's audio track count. No track, or a peak that never left silence (about -54 dBFS), is "silent".
- A clip picked from the phone's camera: decode and measure. A decode that fails is "unknown" and never warns.
- When silent, the review screen shows an amber "this video has no sound" note above the clip. Sending stays allowed; a silent clip sent anyway is logged as `client.video_sound`.

## Research
WebKit bug 229799 (iPhone .mov audio does not decode in WebAudio although it plays with sound), Mozilla bug 480376 (a file can carry an empty audio track, so measure the level).

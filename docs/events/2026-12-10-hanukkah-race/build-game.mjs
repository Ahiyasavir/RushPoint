#!/usr/bin/env node
// The 10.12.2026 Hanukkah race (19:00, Jerusalem city centre). Version 9 of PLAN.md, as approved.
// Every team plays 5 missions: one hidden place from a photo (1 of 5), the contact, the signal
// (1 of 2 sites), and 2 of 6 city missions. The stand count (20:05) and the rock paper scissors
// tournament (20:10) are live events outside the app; their points go in through the console.
//
//   node docs/events/2026-12-10-hanukkah-race/build-game.mjs  → game.json
import { writeFileSync } from 'node:fs';

const DASH = /[-‐‑‒–—―־]/;
const problems = [];

const MALL = { lat: 31.78154, lng: 35.21793 };        // מדרחוב בן יהודה, אמצע
const PLACE = {
  lion:  { lat: 31.78036, lng: 35.22178 },            // בניין ג'נרלי, יפו פינת שלומציון
  harp:  { lat: 31.78066, lng: 35.21946 },            // כיכר המוזיקה, נחלת שבעה
  door:  { lat: 31.78351, lng: 35.21977 },            // בית טיכו, הרב קוק 9
  gate:  { lat: 31.78041, lng: 35.22046 },            // חצר פיינגולד, יפו 31
  domes: { lat: 31.78155, lng: 35.22286 },            // השילוש הקדוש, כיכר מוסקבה
  sigA:  { lat: 31.78155, lng: 35.22286 },            // מגרש הרוסים (the plant hides 40 to 80 m away)
  sigB:  { lat: 31.78010, lng: 35.22380 },            // כיכר ספרא
};

const TASK_BASE = { difficulty: 3, expectedDurationMinutes: 4 };
const photoSmart = { enabled: true, verificationType: 'photo_upload', autoApprove: true };
const videoSmart = (sec) => ({ ...photoSmart, captureKind: 'video', videoMaxSeconds: sec });

// spot: { at, r } located (opens on arrival) | { ll: true } locationless
const task = (id, title, description, type, smart, spot, o) => {
  const t = { ...TASK_BASE, id, title, description, type, smart, pointValue: o.pts ?? 200,
    maxConcurrentTeams: o.cap, timeLimitMinutes: o.limit, estimatedMinutes: o.limit - 2 };
  if (spot.ll) { t.locationless = true; t.triggerMode = 'instant'; t.coordinates = { ...MALL }; }
  else { t.coordinates = { ...spot.at }; t.triggerMode = 'radius'; t.geofenceRadiusMeters = spot.r; }
  if (o.hide) { t.hideLocation = true; t.locationClue = o.clue; }
  if (o.hint) { t.hint = o.hint; t.hintPenalty = 50; }
  if (o.unlock) t.unlockAfterTaskIds = o.unlock;
  smart.adminNotes = o.note;
  return t;
};

const WHERE_CLUE = 'תמצאו את המקום שבתמונה. הוא במרחק הליכה מכם.';
const ATBASH_HINT = 'הכלל: האות הראשונה באלפבית מתחלפת באחרונה, השנייה בלפני אחרונה, וכן הלאה. א הופך ל ת, ב הופך ל ש.';

// ── Stage 1 · where is this? (1 of 5) ────────────────────────────────────────
const where = [
  task('lion', 'איפה האריה?', 'תצלמו את כל הקבוצה בתנוחה של האריה שעל הגג: כנפיים פרושות וכף אחת על הספר.',
    'photo', { ...photoSmart }, { at: PLACE.lion, r: 60 },
    { cap: 2, limit: 10, hide: true, clue: WHERE_CLUE, hint: 'גג של בניין ביפו, ליד שלומציון.',
      note: 'בניין ג\'נרלי. האריה המכונף על הגג. מצלמים מלמטה, לא מטפסים ולא עולים לגג.' }),
  task('harp', 'איפה הנבל?', 'תצלמו סרטון של 10 שניות: כל הקבוצה מנגנת על הנבל בלי לגעת בו, ואחד מכם מנצח על התזמורת.',
    'photo', videoSmart(20), { at: PLACE.harp, r: 60 },
    { cap: 2, limit: 10, hide: true, clue: WHERE_CLUE, hint: 'כיכר קטנה בנחלת שבעה, עם מסעדות.',
      note: 'כיכר המוזיקה, פסל הנבל עם המזרקה. אסור לגעת או לטפס על הפסל.' }),
  task('door', 'איפה הדלת?', 'תצלמו את הקבוצה על המדרגות כמו תמונה משפחתית מלפני מאה שנה, בלי חיוך.',
    'photo', { ...photoSmart }, { at: PLACE.door, r: 60 },
    { cap: 2, limit: 10, hide: true, clue: WHERE_CLUE, hint: 'בית אבן ברחוב הרב קוק.',
      note: 'בית טיכו, הכניסה עם הקשת. מצלמים על המדרגות החיצוניות בלבד, לא נכנסים לבית.' }),
  task('gate', 'איפה השער?', 'תצלמו את הקבוצה מתחת לשער כמו עטיפה של אלבום ראשון של להקה.',
    'photo', { ...photoSmart }, { at: PLACE.gate, r: 60 },
    { cap: 2, limit: 10, hide: true, clue: WHERE_CLUE, hint: 'חצר נסתרת שנכנסים אליה מרחוב יפו.',
      note: 'חצר פיינגולד, השער המעוטר. מצלמים מהמעבר, לא נכנסים לעסק.' }),
  task('domes', 'איפה הכיפות?', 'תצלמו את הקבוצה כך שכל אחד נראה כאילו הוא מחזיק כיפה אחת על כף היד.',
    'photo', { ...photoSmart }, { at: PLACE.domes, r: 80 },
    { cap: 2, limit: 10, hide: true, clue: WHERE_CLUE, hint: 'כיכר מוסקבה, במגרש הרוסים.',
      note: 'הכנסייה הרוסית (השילוש הקדוש). הטריק: פרספקטיבה, מרחיקים את הכיפות מהמצלמה. מצלמים מהמדרכה.' }),
];

// ── Stage 2 · the underground: the contact, then the signal (1 of 2 sites) ───
const underground = [
  task('contact', 'איש הקשר',
    'איש הקשר שלנו עומד באמצע מדרחוב בן יהודה: כובע צמר כתום, צעיף ירוק ומשקפי שמש. תשאלו אותו "יש לך שמן מהפך הקטן?", והוא ילחש לכם פעם אחת את האות שלכם ואת הקוד. אסור לכתוב ואסור לצלם.',
    'smart_station', { enabled: true, verificationType: 'code_verification', secretCode: '4721', codeInputLabel: 'הקוד של איש הקשר' },
    { at: MALL, r: 120 },
    { cap: 2, limit: 6, pts: 150,
      note: 'שתול 1. כובע צמר כתום, צעיף ירוק, משקפי שמש, עומד באמצע המדרחוב. למי ששואל "יש לך שמן מהפך הקטן?" הוא לוחש פעם אחת, ולא חוזר: האות "קצר, ארוך, קצר קצר" והקוד 4721. מי שלא שאל את המשפט הנכון לא מקבל כלום. אסור שיכתבו או יצלמו.' }),
  task('signalA', 'האות', 'תכוונו את הפנס אל החושך ותאותתו את האות שאיש הקשר לחש לכם. השתול שלנו מסתתר כאן, ואם יראה אתכם יענה בהבהובים: ארוך זה התחלה, ואחריו שלוש ספרות.',
    'smart_station', { enabled: true, verificationType: 'code_verification', secretCode: '231', attemptLimit: 1, codeInputLabel: 'שלוש הספרות' },
    { at: PLACE.sigA, r: 90 },
    { cap: 1, limit: 8, pts: 300, hide: true, unlock: ['contact'],
      clue: 'המקום: ירגב צגפחמי. מפענחים כמו ירמיהו, שכתב ששך וכיוון לבבל.', hint: ATBASH_HINT,
      note: 'שתול 2, מגרש הרוסים (ירגב צגפחמי באתב"ש). מוסתר במרחק 40 עד 80 מטר מהכנסייה, עם פנס. עונה רק לאות "קצר, ארוך, קצר קצר". התשובה: הבהוב ארוך, הפסקה, שני הבהובים קצרים, הפסקה, שלושה, הפסקה, אחד, הפסקה, שוב ארוך, ומההתחלה. הקוד 231. לא עונה לאות אחר.' }),
  task('signalB', 'האות', 'תכוונו את הפנס אל החושך ותאותתו את האות שאיש הקשר לחש לכם. השתול שלנו מסתתר כאן, ואם יראה אתכם יענה בהבהובים: ארוך זה התחלה, ואחריו שלוש ספרות.',
    'smart_station', { enabled: true, verificationType: 'code_verification', secretCode: '412', attemptLimit: 1, codeInputLabel: 'שלוש הספרות' },
    { at: PLACE.sigB, r: 90 },
    { cap: 1, limit: 8, pts: 300, hide: true, unlock: ['contact'],
      clue: 'המקום: למלג חוגת. מפענחים כמו ירמיהו, שכתב ששך וכיוון לבבל.', hint: ATBASH_HINT,
      note: 'שתול 3, כיכר ספרא (למלג חוגת באתב"ש). מוסתר במרחק 40 עד 80 מטר מהרחבה, עם פנס. עונה רק לאות "קצר, ארוך, קצר קצר". התשובה: הבהוב ארוך, הפסקה, ארבעה הבהובים, הפסקה, אחד, הפסקה, שניים, הפסקה, שוב ארוך, ומההתחלה. הקוד 412.' }),
];

// ── Stage 3 · the city (2 of 6, anywhere) ────────────────────────────────────
const city = [
  task('song', 'השיר של העיר', 'תמצאו 5 זרים, וכל אחד שר שורה אחת מ"באנו חושך לגרש", ברצף, בסרטון אחד. השיר לא נעצר עד הסוף.',
    'photo', videoSmart(60), { ll: true }, { cap: 3, limit: 10, note: 'מבקשים יפה. מי שלא רוצה, מחפשים מישהו אחר. כל חמשת הזרים שרים שורה אחת, ברצף.' }),
  task('nick', 'הכינוי', 'תבקשו מ 3 זרים לתת לקבוצה שלכם כינוי ולהסביר למה. סרטון של שלושתם, ובסוף כל הקבוצה אומרת את הכינוי שהכי הצחיק אתכם.',
    'photo', videoSmart(60), { ll: true }, { cap: 3, limit: 10, note: 'שלושה זרים שונים, כל אחד נותן כינוי ונימוק.' }),
  task('teacher', 'המורה מהרחוב', 'תמצאו מישהו שמדבר שפה שאף אחד מכם לא מדבר, ותבקשו ממנו ללמד אתכם להגיד "נס גדול היה פה". כל אחד מכם אומר את זה בסרטון, ובסוף המורה אומר אם זה היה נכון.',
    'photo', videoSmart(60), { ll: true }, { cap: 3, limit: 10, note: 'שפה שאף אחד בקבוצה לא מדבר. כל חברי הקבוצה אומרים את המשפט.' }),
  task('news', 'המבזק', 'מבזק חדשות של 40 שניות מהמדרחוב: "נס קטן קרה היום בירושלים". הכתב מראיין זר אמיתי על נס קטן שקרה לו השבוע, באמת.',
    'photo', videoSmart(40), { ll: true }, { cap: 3, limit: 10, note: 'הזר מספר נס קטן אמיתי, לא משחק תפקיד.' }),
  task('petition', 'העצומה', 'תצלמו סרטון של דקה: 8 זרים, אחד אחרי השני, אומרים למצלמה את השם שלהם ו"אני חותם!" על העצומה: "מפסיקים את השערורייה: חותמים עכשיו לחייב את יוני ירושלים להוציא רישיון טיסה!"',
    'photo', videoSmart(60), { ll: true }, { cap: 3, limit: 12, note: 'שמונה זרים שונים. אומרים שם ו"אני חותם!". מבקשים בנימוס.' }),
  task('para', 'הצנחנים בכותל', 'תשחזרו את התמונה המפורסמת של הצנחנים בכותל, עם קיר אבן מאחוריכם. את הקסדות תמציאו ממה שיש לכם.',
    'photo', { ...photoSmart }, { ll: true }, { cap: 3, limit: 8, note: 'הצילום של דוד רובינגר, 1967. קיר אבן כלשהו, קסדות מאולתרות. לא מטפסים על הקיר.' }),
];

for (const t of [...where, ...underground, ...city]) {
  if (DASH.test(t.description) || DASH.test(t.title) || DASH.test(t.locationClue ?? '')) problems.push(`${t.id}: dash`);
}

const SAFETY = [
  'נשארים ביחד כל הזמן. אף אחד לא הולך לבד, אף פעם.',
  'חוצים רק במעבר חצייה, גם את מסילת הרכבת ביפו. לא רצים על הכביש.',
  'מכבדים אנשים: מבקשים בנימוס, ומי שלא רוצה, אומרים תודה וממשיכים. לא נכנסים לעסקים ולא קונים כלום.',
  'לא מטפסים ולא נוגעים בפסלים.',
  'במצב מצוקה לוחצים SOS, והצוות מגיע.',
  'ב 20:05 בכיכר ספרא: הקבוצה שמביאה הכי הרבה בני נוער מקבלת נקודות, ואחר כך יש טורניר. פותחים קבוצת ווצאפ ומוסיפים רק בני נוער בגילכם.',
  'ב 20:20 כולם בכיכר ספרא.',
].join('\n');

const game = {
  title: 'מרוץ חנוכה 10.12',
  description: 'מרוץ חנוכה בלב ירושלים. 5 משימות לקבוצה, ובסוף קרב היציעים בכיכר ספרא.',
  mode: 'team', scoringPreset: 'fixed_points_speed',
  autoStartLateJoiners: true,
  // Centre of Ticho House, Safra Square, Russian Compound and Ben Yehuda; the farthest spot is ~340 m from it.
  safeZone: { center: { lat: 31.7820, lng: 35.2210 }, radiusMeters: 550 },
  instructions: { title: 'לפני שיוצאים', bodyHe: SAFETY },
  stages: [
    { id: 'h-where', order: 0, title: 'איפה זה?', isFinal: false, requiredTaskCount: 1,
      narrative: { intro: { title: 'איפה זה?', bodyHe: 'תמונה של מקום בעיר. תמצאו אותו, ותעשו שם משהו.' } },
      tasks: where },
    { id: 'h-underground', order: 1, title: 'המחתרת', isFinal: false, requiredTaskCount: 2,
      exclusiveGroups: [{ id: 'signal-site', taskIds: ['signalA', 'signalB'] }],
      narrative: { intro: { title: 'המחתרת', bodyHe: 'המכבים היו מחתרת. הערב איש הקשר שלנו מחכה במדרחוב.' } },
      tasks: underground },
    { id: 'h-city', order: 2, title: 'העיר', isFinal: true, requiredTaskCount: 2,
      narrative: { intro: { title: 'העיר', bodyHe: 'שתי משימות עם אנשים, ואז לכיכר ספרא.' },
        outro: { title: 'סיימתם', bodyHe: 'לכיכר ספרא. ב 20:05 קרב היציעים: כל מי שהבאתם נספר.' } },
      tasks: city },
  ],
};

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
writeFileSync(new URL('game.json', import.meta.url),
  JSON.stringify({ format: 'rushpoint.game', schemaVersion: 1, exportedAt: new Date().toISOString(), game }, null, 2));
console.log(`game.json written: ${game.stages.reduce((n, s) => n + s.tasks.length, 0)} missions`);

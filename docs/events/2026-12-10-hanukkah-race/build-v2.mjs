#!/usr/bin/env node
// The 10.12.2026 race, version 10: no people at stations, the slogan "להתנתק כדי להתחבר" as the thread.
// Starts from the game AS HE EDITED IT (cur.json = getGame), keeps his opening stage, and rebuilds the rest.
//   node ops.mjs getGame '{"gameId":"PIAH25BedTHSYuefIKAe"}' > cur.json ; node build-v2.mjs  → upd.json
import { readFileSync, writeFileSync } from 'node:fs';

const G = 'PIAH25BedTHSYuefIKAe';
const B = `https://api.rush-point.com/uploads/gameMedia/wTYDwnEZP6MhGyaGINbumaYqKem1/games/${G}/`;
const cur = JSON.parse(readFileSync(new URL('./cur.json', import.meta.url), 'utf8')).game;
const old = (stageId, taskId) => cur.stages.find((s) => s.id === stageId).tasks.find((t) => t.id === taskId);
const DASH = /[-‐‑‒–—―־]/;
const problems = [];

const ZION = { lat: 31.78197, lng: 35.21957 };
const NOWHERE = { lat: 0, lng: 0 };
const photoSmart = { enabled: true, verificationType: 'photo_upload', autoApprove: true };
const videoSmart = (sec) => ({ ...photoSmart, captureKind: 'video', videoMaxSeconds: sec });

// city missions: anywhere, no pin
const ll = (id, title, description, smart, o = {}) => ({
  id, title, description, type: 'photo', smart: { ...smart, adminNotes: o.note },
  coordinates: { ...NOWHERE }, locationless: true, triggerMode: 'instant',
  difficulty: 3, estimatedMinutes: (o.limit ?? 10) - 2, expectedDurationMinutes: 4,
  pointValue: o.pts ?? 200, maxConcurrentTeams: o.cap ?? 4, timeLimitMinutes: o.limit ?? 10,
  ...(o.media ? { media: [{ id: id + '-img', kind: 'image', url: B + o.media[0], caption: o.media[1] }] } : {}),
});

// ── Stage 0 · preparation (his stage; chained so the order is fixed) ─────────
const survey = { ...old('e60c8f37-38fb-4117-b7fb-bcb36a3b3e7d', 'e1057b8f-93c3-48b8-8a12-805c9565e6fd') };
const start = {
  ...old('e60c8f37-38fb-4117-b7fb-bcb36a3b3e7d', 'ee5cf986-3f45-439c-9532-cb142de74e8c'),
  description: 'כולם בפריים, פנים למצלמה. זאת התמונה שמוכיחה שהגעתם לזינוק.',
  coordinates: { ...ZION }, unlockAfterTaskIds: [survey.id],
};
const howItWorks = {
  id: '26ac8ced-3ccd-4e03-aa17-e99a48f248ab', title: 'ככה זה עובד', type: 'self_report',
  description: 'המרוץ הזה כולו בטלפון הזה, אז תשמרו עליו ועל הסוללה. כמה משימות, כמה סודות, וסוף אחד שלא תצפו לו. משהו תקוע או לא ברור? תכתבו לנו בצ\'אט באפליקציה ואנחנו עליכם.',
  coordinates: { ...NOWHERE }, locationless: true, triggerMode: 'locationless',
  difficulty: 1, estimatedMinutes: 2, pointValue: 0, maxConcurrentTeams: 20, tags: [],
  unlockAfterTaskIds: [start.id],
};
const crowd = {
  id: 'crowd', title: 'הכי הרבה חברה', type: 'self_report',
  description: 'תוסיפו לקבוצת הווצאפ של המרוץ כמה שיותר בני נוער: חברים שלכם, וגם כאלה שתפגשו בדרך. [קישור לקבוצה] ב [20:15] כולם מגיעים לכיכר ציון, והקבוצה שהביאה הכי הרבה מקבלת נקודות.',
  coordinates: { ...NOWHERE }, locationless: true, triggerMode: 'locationless',
  difficulty: 2, estimatedMinutes: 2, pointValue: 100, maxConcurrentTeams: 20, tags: [],
  smart: { adminNotes: 'הקישור לקבוצה והשעה הם בסוגריים מרובעים בטקסט: למלא בבילדר. הנקודות על ההבאה נכנסות ידנית אחרי הספירה בכיכר ציון.' },
  unlockAfterTaskIds: [howItWorks.id],
};

// ── Stage 1 · where is this (1 of 5), his lion sentence fixed, the rest in his voice ──
const where = cur.stages.find((s) => s.id === 'h-where').tasks.map((t) => ({ ...t }));
const say = {
  lion: 'בואו נראה אתכם מוצאים את המקום שבתמונה. כל הקבוצה מצטלמת בתנוחה של האריה שעל הגג: כנפיים פרושות וכף אחת על הספר.',
  harp: 'הנבל שבתמונה מחכה לכם. סרטון של 10 שניות: כל הקבוצה מנגנת עליו בלי לגעת בו, ואחד מכם מנצח על התזמורת כאילו זה הקונצרט של החיים שלו.',
  door: 'הדלת הזאת היא הכניסה לבית של ציירת מפורסמת. תצטלמו על המדרגות כמו תמונה משפחתית מלפני מאה שנה: רציניים, ואחד מכם נראה כועס על הצלם.',
  gate: 'מתחת לשער הזה מרגישים כוכבי רוק. תצלמו את הקבוצה כמו עטיפה של אלבום ראשון של להקה: כל אחד עם הפוזה שלו, ואחד מחזיק גיטרה דמיונית.',
  domes: 'תצלמו את הקבוצה כך שכל אחד נראה כאילו הוא מחזיק כיפה ירוקה אחת על כף היד. פרספקטיבה היא החברה הכי טובה שלכם.',
};
for (const t of where) t.description = say[t.id] ?? t.description;

// ── Stage 2 · the city (2 of 15), every one is a short scene the team will tell about ──
const city = [
  ll('song', 'השיר של העיר', 'תמצאו 5 זרים, וכל אחד שר שורה אחת מ"באנו חושך לגרש", ברצף, בסרטון אחד. השיר לא נעצר עד הסוף.',
    videoSmart(60), { note: 'מבקשים יפה. מי שלא רוצה, אומרים תודה ומחפשים מישהו אחר. כל חמשת הזרים שרים שורה אחת, ברצף.' }),
  ll('nick', 'הכינוי', 'תבקשו מ 3 זרים לתת לקבוצה שלכם כינוי ולהסביר למה. סרטון של שלושתם, ובסוף כל הקבוצה אומרת את הכינוי שהכי הצחיק אתכם.',
    videoSmart(60), { note: 'שלושה זרים שונים, כל אחד נותן כינוי ונימוק.' }),
  ll('teacher', 'המורה מהרחוב', 'תמצאו מישהו שמדבר שפה שאף אחד מכם לא מדבר, ותבקשו ממנו ללמד אתכם להגיד "נס גדול היה פה". כל אחד אומר את זה בסרטון, ובסוף המורה אומר אם זה היה נכון.',
    videoSmart(60), { note: 'שפה שאף אחד בקבוצה לא מדבר. כל חברי הקבוצה אומרים את המשפט.' }),
  ll('news', 'המבזק', 'מבזק חדשות של 40 שניות מהמדרחוב: "נס קטן קרה היום בירושלים". הכתב מראיין זר אמיתי על נס קטן שקרה לו השבוע, באמת.',
    videoSmart(40), { note: 'הזר מספר נס קטן אמיתי, לא משחק תפקיד.' }),
  ll('petition', 'העצומה', 'פעם זה היה חוק רציני: אסור לרכב על חמור בלי רישיון. תמצאו 8 זרים שחותמים על הצעה לבטל אותו: כל אחד אומר למצלמה את השם שלו ו"אני חותם!". סרטון של דקה.',
    videoSmart(60), { limit: 12, media: ['law-1796893523770.jpg', 'החוק שאנחנו רוצים לבטל (אילוסטרציה שלנו)'],
      note: 'החוק בתמונה מומצא, כמו העצומה. שמונה זרים שונים. מבקשים בנימוס.' }),
  ll('para', 'הצנחנים בכותל', 'תשחזרו את התמונה המפורסמת של הצנחנים בכותל: קיר אבן מאחוריכם, מבט למעלה, ואחד מחזיק קסדה שהמצאתם ממה שיש לכם.',
    photoSmart, { limit: 8, media: ['para-1796893520932.jpg', 'צנחנים בכותל המערבי, 1967'],
      note: 'הצילום של דוד רובינגר. קיר אבן כלשהו, קסדות מאולתרות. לא מטפסים על הקיר.' }),
  ll('beatles', 'אבי רואד', 'תשחזרו את העטיפה המפורסמת של הביטלס: ארבעה מכם בשורה אחת על מדרכה או מדרגות, כל אחד באמצע צעד. השאר הם האוטו, העץ והצלם. לא על כביש.',
    photoSmart, { limit: 8, media: ['beatles-1796893518180.jpg', 'The Beatles, Abbey Road, 1969'],
      note: 'ארבעה בשורה, צעד אחד. אסור לעמוד או ללכת על הכביש, רק מדרכה, מדרגות או מדרחוב.' }),
  ll('pushups', 'דו קרב שכיבות שמיכה', 'תבחרו זר שנראה בטוח בעצמו ותאתגרו אותו: 10 שכיבות שמיכה על המדרכה, מי שגומר ראשון מנצח. כולם סופרים בקול, ומי שמפסיד מוחא כפיים. סרטון אחד.',
    videoSmart(60), { limit: 10, note: 'מבקשים בנימוס ומאתגרים רק מי שרוצה. על מדרכה בלבד, לא על כביש.' }),
  ll('chabad', 'רוקדים עם חב"ד', 'תמצאו חסידי חב"ד, או כל מי שרוקד ברחוב, ותבקשו ממנו לרקוד איתכם. סרטון: כל הקבוצה רוקדת איתו במעגל לפחות 10 שניות.',
    videoSmart(30), { note: 'אם אין חב"ד בסביבה, כל זר שמוכן לרקוד איתם. לא נכנסים לבית כנסת או לעסק.' }),
  ll('tower', 'מגדל הטלפונים', 'תבקשו מזר לצלם אתכם, ותנו לו את הטלפון הזה. כולם מתחבקים בחיבוק אחד, ושאר הטלפונים שלכם בערימה אחת על ספסל או מדרגה. בלי מסכים בפריים.',
    photoSmart, { limit: 8, note: 'הזר מצלם עם הטלפון של הקבוצה. שאר הטלפונים בערימה, שלא יישארו לבד: מישהו שומר מהצד.' }),
  ll('words', 'חנוכה בשלוש מילים', 'תשאלו 3 זרים: "מה זה חנוכה, בשלוש מילים?" ותצלמו את התשובות כמו חדשות. מי שעונה בשתי מילים, מבקשים עוד אחת.',
    videoSmart(60), { note: 'שלושה זרים שונים, כל אחד שלוש מילים בדיוק.' }),
  ll('sync', 'הסנכרון', 'תגרמו ל 10 זרים למחוא כפיים באותו רגע, על פקודה שלכם. סרטון אחד, ומי שלא מסתנכרן מנסה שוב.',
    videoSmart(60), { note: 'מבקשים יפה, בלי לחסום מדרכה. עשרה אנשים שונים.' }),
  ll('count', 'הספירה לאחור', 'אחד מכם עולה על ספסל במדרחוב וצועק: 10, 9, 8... וכל הקבוצה מצטרפת לספירה. ב 0 הוא פשוט יורד וכולם הולכים כאילו כלום. סרטון.',
    videoSmart(30), { limit: 8, note: 'ספסל יציב, לא מטפסים על שום דבר אחר.' }),
  ll('swap', 'ההחלפה', 'תחליפו עם זר פריט אחד קטן, כובע או צעיף, ובסוף כל אחד מחזיר. תמונה שלכם עם הפריט של הזר, והזר מחייך.',
    photoSmart, { limit: 10, note: 'פריט אחד, והכל מוחזר מיד אחרי הצילום. לא צמידים, שעונים או תכשיטים.' }),
  ll('ad', 'פרסומת לסבלנות', '30 שניות בטייק אחד: פרסומת למוצר חדש בשם "סבלנות", כאילו זה סיכוי אחרון. חייבת להיות עדות של לקוח אמיתי מהרחוב.',
    videoSmart(40), { limit: 10, note: 'לקוח מרוצה אמיתי, זר שמסכים לצחוק איתם.' }),
];

// ── Stage 3 · the finale: three shops, the slogan, and the slogan out loud ────
const SLOGAN = 'להתנתק כדי להתחבר';
const shops = {
  id: 'shops', title: 'שלוש מילים', type: 'smart_station',
  description: 'שלוש חנויות בעיר מחזיקות שלוש מילים: [חנות א], [חנות ב], [חנות ג]. תגידו לכל אחת "RushPoint", והיא תיתן לכם מילה. שלוש המילים ביחד הן המשפט של הערב. תקלידו אותו.',
  coordinates: { ...NOWHERE }, locationless: true, triggerMode: 'instant',
  difficulty: 3, estimatedMinutes: 18, expectedDurationMinutes: 12, pointValue: 300, maxConcurrentTeams: 10,
  timeLimitMinutes: 25, wrongAnswerPenalty: 'off', tags: [],
  hint: 'המשפט מתחיל בפועל, ואחריו שתי מילים. סדר החנויות הוא לא סדר המילים.', hintPenalty: 50,
  smart: { enabled: true, verificationType: 'code_verification', secretCode: SLOGAN, codeInputLabel: 'המשפט של הערב',
    adminNotes: 'שלוש חנויות שאתה מסדר. הטקסט בסוגריים מרובעים: למלא בבילדר. כל חנות נותנת מילה למי שאומר לה RushPoint: להתנתק, כדי, להתחבר. המשפט המלא הוא התשובה.' },
};
const slogan = {
  id: 'slogan', title: 'להתנתק כדי להתחבר', type: 'photo',
  description: 'עכשיו אתם יודעים את הסוד. תצלמו כמה שיותר אנשים אומרים "RushPoint, להתנתק כדי להתחבר", וכל אחד בצורה אחרת: בלחש, בשירה, כמו קריין חדשות, כמו סבתא. סרטון אחד.',
  coordinates: { ...NOWHERE }, locationless: true, triggerMode: 'instant',
  difficulty: 2, estimatedMinutes: 8, expectedDurationMinutes: 4, pointValue: 250, maxConcurrentTeams: 10,
  timeLimitMinutes: 10, tags: [], unlockAfterTaskIds: ['shops'],
  smart: { ...videoSmart(60), adminNotes: 'כל אחד אומר את המשפט בצורה שונה. זרים ומי שלא רוצה לא נכפים.' },
};

const stages = [
  { id: 'e60c8f37-38fb-4117-b7fb-bcb36a3b3e7d', order: 0, title: 'פתיחה', isFinal: false, requiredTaskCount: 4,
    narrative: { intro: { title: 'מתחילים', bodyHe: 'המרוץ הזה בנוי סביב משפט אחד, ואתם עוד לא יודעים אותו.' } },
    tasks: [survey, start, howItWorks, crowd] },
  { id: 'h-where', order: 1, title: 'איפה זה?', isFinal: false, requiredTaskCount: 1,
    narrative: { intro: { title: 'איפה זה?', bodyHe: 'תמונה של מקום בעיר. תמצאו אותו, ותעשו שם סצנה.' } },
    tasks: where },
  { id: 'h-city', order: 2, title: 'העיר', isFinal: false, requiredTaskCount: 2,
    narrative: { intro: { title: 'העיר', bodyHe: 'שתי משימות עם אנשים. שימו לב מה כל הערב מנסה להגיד לכם על הטלפון שביד.' } },
    tasks: city },
  { id: 'h-finale', order: 3, title: 'המשפט', isFinal: true, requiredTaskCount: 2,
    narrative: { intro: { title: 'המשפט', bodyHe: 'שלוש חנויות, שלוש מילים. מי שמרכיב אותן, מבין את כל הערב.' },
      outro: { title: 'סיימתם', bodyHe: 'ב [20:15] כולם בכיכר ציון.' } },
    tasks: [shops, slogan] },
];

for (const s of stages) for (const t of s.tasks) {
  if (DASH.test(t.description ?? '') || DASH.test(t.title ?? '')) problems.push(`${t.id}: dash`);
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
writeFileSync(new URL('./upd.json', import.meta.url), JSON.stringify({
  gameId: G, stages,
  description: 'מרוץ חנוכה בלב ירושלים. משימות, סצנות ומשפט אחד שמחכה בסוף. ב 20:15 כולם בכיכר ציון.',
}));
console.log('stages', stages.map((s) => s.id + ':' + s.tasks.length).join(' '));

#!/usr/bin/env node
// Version 12 (10.12, his notes on the second list): Chabad dance starts with the team, two missions replaced,
// six more, and exclusive groups by STYLE so one team never gets two similar missions.
//   node ops.mjs getGame '{"gameId":"PIAH25BedTHSYuefIKAe"}' > cur.json ; node build-v4.mjs → upd.json
import { readFileSync, writeFileSync } from 'node:fs';

const G = 'PIAH25BedTHSYuefIKAe';
const g = JSON.parse(readFileSync(new URL('./cur.json', import.meta.url), 'utf8')).game;
const DASH = /[-‐‑‒–—―־]/;
const city = g.stages.find((s) => s.id === 'h-city');
const byId = (id) => city.tasks.find((t) => t.id === id) ?? (() => { throw new Error('no ' + id); })();
const video = (sec) => ({ enabled: true, verificationType: 'photo_upload', autoApprove: true, captureKind: 'video', videoMaxSeconds: sec });
const photo = { enabled: true, verificationType: 'photo_upload', autoApprove: true };

const edit = (id, title, description, note, smart) => {
  const t = byId(id);
  Object.assign(t, { title, description });
  t.smart = { ...(smart ?? t.smart), adminNotes: note };
};
const add = (id, title, description, note, smart, pts = 200) => {
  const t = JSON.parse(JSON.stringify(byId('sync')));
  Object.assign(t, { id, title, description, pointValue: pts, maxConcurrentTeams: 5, timeLimitMinutes: 10, estimatedMinutes: 8 });
  t.smart = { ...smart, adminNotes: note };
  city.tasks.push(t);
};

edit('chabad', 'רוקדים עם חב"ד',
  'תמצאו איש חב"ד ותתחילו לרקוד איתו. כל הקבוצה, סרטון, לפחות 10 שניות.',
  'מתחילים לרקוד סביבו בחיוך, בלי לדחוף. מי שאומר שלא, עוזבים מיד. אם אין חב"ד, כל מי שרוקד ברחוב. לא נכנסים לבית כנסת או לעסק.');
edit('words', 'מלחמת הסופגניות',
  'חצי מהקבוצה בעד סופגניית ריבה, והחצי השני בעד שוקולד. כל חצי משכנע זרים להצביע לצד שלו, והמפסיד צועק למצלמה "הם צדקו". סרטון.',
  'חצי מול חצי, כל צד סופר הצבעות של זרים. המפסיד אומר "הם צדקו" למצלמה.', video(60));
edit('ad', 'הנאום',
  'אחד מכם עולה על מדרגה או ספסל ונואם 30 שניות כמו מועמד לנשיאות: "למה חייבים לבטל שיעורי בית". השאר מריעים, ולפחות שלושה זרים עוצרים ומוחאים כפיים. סרטון.',
  'ספסל או מדרגה יציבים בלבד, לא חוסמים מדרכה. הזרים מוחאים כפיים מרצונם.', video(45));

add('high5', 'עשרים כיפים',
  'תנו כיף ל 20 זרים תוך דקה, ולכל אחד תגידו "חג שמח". סרטון אחד, כולם סופרים בקול.',
  'מי שלא רוצה, לא נספר. עשרים אנשים שונים.', video(60));
add('statues', 'הפסלים',
  'כולם קופאים בתנוחה הכי מוזרה שאתם מוצאים, בצד המדרכה, ל 30 שניות. מי שזז או צוחק נפסל. סרטון.',
  'בצד המדרכה, לא חוסמים מעבר. לא על כביש.', video(40));
add('dreidel', 'הדרייד האנושי',
  'אחד מכם הוא דרייד: ידיים פרושות, מסתובב במקום. כשהוא נעצר, כולם מתמוטטים בדרמה כאילו קרה אסון. סרטון.',
  'על רצפה פנויה בלבד, לא ליד כביש. שיעצרו לפני שהסחרחורת תגיע.', video(30));
add('letter', 'מכתב אהבה',
  'תכתבו בטלפון מכתב אהבה קצר לסופגנייה, כל אחד שורה. תקריאו אותו לזר, והזר חייב להגיד שהוא התרגש. סרטון.',
  'כל חבר כותב שורה אחת. הזר אומר שהוא התרגש, גם אם בצחוק.', video(60));
add('staring', 'תחרות מבטים',
  'אחד מכם ניגש לזר ומאתגר אותו בתחרות מבטים: מי שמצמץ או צוחק ראשון מפסיד. כל השאר מעודדים בלחש. סרטון.',
  'מאתגרים רק מי שרוצה. בלי מגע.', video(45));
add('selfie', 'הסלפי הגדול',
  'סלפי אחד עם כמה שיותר זרים: כל אחד מתקרב לפריים וצוחק. הכי הרבה פנים מנצח. תמונה אחת.',
  'מבקשים בנימוס. מספר הפנים בתמונה הוא הניקוד ביניכם.', photo);

// styles: a team gets at most one mission from each family
city.exclusiveGroups = [
  { id: 'recreate', taskIds: ['para', 'beatles'] },
  { id: 'ask-strangers', taskIds: ['nick', 'news', 'teacher', 'letter'] },
  { id: 'duel', taskIds: ['pushups', 'staring', 'words'] },
  { id: 'crowd', taskIds: ['petition', 'song', 'sync', 'high5', 'selfie'] },
  { id: 'perform', taskIds: ['chabad', 'ad', 'count', 'swap', 'dreidel', 'statues'] },
];
const grouped = city.exclusiveGroups.flatMap((x) => x.taskIds);
const missing = city.tasks.filter((t) => !grouped.includes(t.id)).map((t) => t.id);
if (missing.length) throw new Error('not in a group: ' + missing);

for (const t of city.tasks) if (DASH.test(t.description ?? '') || DASH.test(t.title ?? '')) throw new Error('dash in ' + t.id);
writeFileSync(new URL('./upd.json', import.meta.url), JSON.stringify({ gameId: G, stages: g.stages }));
console.log('city tasks', city.tasks.length, 'groups', city.exclusiveGroups.length);

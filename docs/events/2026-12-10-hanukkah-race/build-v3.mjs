#!/usr/bin/env node
// Version 11 (10.12, his notes on the list): shorter, flowing, funnier texts; more missions per team;
// the slogan missions moved behind the shops so the secret stays secret.
//   node ops.mjs getGame '{"gameId":"PIAH25BedTHSYuefIKAe"}' > cur.json ; node build-v3.mjs → upd.json
import { readFileSync, writeFileSync } from 'node:fs';

const G = 'PIAH25BedTHSYuefIKAe';
const g = JSON.parse(readFileSync(new URL('./cur.json', import.meta.url), 'utf8')).game;
const DASH = /[-‐‑‒–—―־]/;
const all = () => g.stages.flatMap((s) => s.tasks);
const find = (id) => all().find((t) => t.id === id) ?? (() => { throw new Error('no task ' + id); })();
const stage = (id) => g.stages.find((s) => s.id === id);
const set = (id, patch, note) => {
  const t = find(id);
  Object.assign(t, patch);
  if (note) t.smart = { ...(t.smart ?? {}), adminNotes: note };
};

const startId = all().find((t) => t.title === 'תאשרו שאתם בנקודת הזינוק').id;

set(startId, { description: 'בלי תמונה אין אמונה. כולם בפריים!' });
set('crowd', {
  title: 'הכי הרבה חברה',
  description: 'בלי קהל אין מרוץ! תזמינו כמה שיותר חברים בני נוער לקבוצת הווצאפ של המרוץ: [קישור לקבוצה]. ב [20:15] כולם מגיעים לכיכר ציון, והקבוצה שהביאה הכי הרבה חברים מקבלת נקודות.',
});
set('lion', { description: 'בואו נראה אתכם מוצאים את המקום שבתמונה. ואז תצטלמו בדיוק כמו האריה: ידיים פרושות כמו כנפיים, ויד אחת על ספר דמיוני.' });
set('gate', { description: 'מתחת לשער הזה מרגישים כוכבי רוק. תצלמו את הקבוצה כמו תמונה של להקה לקראת האלבום הראשון: כל אחד עם הפוזה שלו, ואחד מחזיק גיטרה דמיונית.' });

// ── city ──
set('song', { title: 'התור של השירה',
  description: 'תתחילו ללכת בתור ולשיר "באנו חושך לגרש", ותסחפו בדרך כמה שיותר אנשים שיצטרפו לתור וישירו איתכם. סרטון של התור הכי ארוך שאתם מצליחים.' },
  'כל מי שמצטרף עושה את זה בעצמו. מבקשים או פשוט שרים, לא תופסים אף אחד בכוח. לא חוסמים מדרכה.');
set('nick', { description: 'תבקשו מ 3 זרים לתת לקבוצה שלכם כינוי ולהסביר למה. סרטון של שלושתם.' });
set('teacher', { description: 'תמצאו מישהו שמדבר שפה שאף אחד מכם לא מדבר, ותבקשו ממנו ללמד אתכם להגיד "להתחבר כדי להתנתק". כל אחד אומר את זה בסרטון, ובסוף המורה נותן ציון.' },
  'המשפט נכתב בדיוק כפי שביקש אחיה: "להתחבר כדי להתנתק" (הפוך מהסלוגן). שפה שאף אחד בקבוצה לא מדבר, כל חברי הקבוצה אומרים.');
set('news', { title: 'המבזק',
  description: 'מבזק חדשות דחוף, 40 שניות: "גנבו את הסופגנייה האחרונה בעיר!" תראיינו זר כאילו הוא עד ראייה, והוא חייב לתאר את הגנב בפרטים.' },
  'הזר מצטרף למשחק ומתאר גנב סופגניות דמיוני. אם הוא לא רוצה, מחפשים אחר.');
set('petition', { title: 'העצומה',
  description: 'חילקנו לכם דף: עצומה לביטול חוק רישיונות החמורים. תיקחו עט אחד ותסתובבו בעיר לאסוף חתימות מזרים. תצלמו את הדף עם כמה שיותר חתימות.' },
  'הדף מודפס ומחולק בהזנקה, עט אחד לקבוצה (petition-sheet.pdf). נקודות לפי מספר החתימות, ידני.');
set('para', { description: 'תשחזרו את התמונה המפורסמת של הצנחנים בכותל: קיר אבן מאחוריכם, מבט למעלה, ואחד מחזיק קסדה שהמצאתם ממה שיש לכם.' });
set('beatles', { title: 'אבי רואד',
  description: 'תשחזרו את התמונה המפורסמת של הביטלס: כולם בצעד, אחד אחרי השני, כמו בתמונה. תצלמו מהצד. על מדרכה או מדרגות, לא על כביש.' });
set('pushups', { title: 'דו קרב',
  description: 'אחד מכם ניגש לזר ומאתגר אותו לתחרות שכיבות שמיכה: מי שעושה הכי הרבה מנצח. כל השאר מעודדים בקול. תצלמו קטע מהתחרות.' },
  'מבקשים בנימוס ומאתגרים רק מי שרוצה. על מדרכה בלבד, לא על כביש.');
set('chabad', { description: 'תמצאו חסידי חב"ד, או כל מי שרוקד ברחוב, ופשוט תצטרפו לריקוד. סרטון: כל הקבוצה רוקדת איתם לפחות 10 שניות.' },
  'לא מבקשים, מצטרפים בחיוך. מי שמסמן שלא נעים לו, עוזבים מיד. לא נכנסים לבית כנסת או לעסק.');
set('words', { title: 'החייזרים',
  description: 'אתם חייזרים שנחתו הרגע בירושלים. תבקשו מ 3 זרים להסביר לכם מה זה חנוכה, ומה הסיפור עם הנרות והסופגניות. תצלמו את התשובות.' },
  'שלושה זרים שונים. הקבוצה משחקת חייזרים, הזרים מסבירים.');
set('swap', { title: 'בן משפחה חדש',
  description: 'תמצאו זר ותהפכו אותו לבן משפחה: מחליפים עם הזר כובע או צעיף, והוא נכנס לתמונה משפחתית מלאה. כולם מחבקים אותו כאילו הוא חזר מהצבא.' },
  'פריט אחד, מוחזר מיד אחרי הצילום. הזר מחליט אם נעים לו.');
set('ad', { title: 'ערוץ הקניות',
  description: 'ערוץ הקניות, 40 שניות בטייק אחד: תמכרו לזר את שמן החנוכה שמחזיק 8 ימים. "אבל רגע, זה לא הכל!" והזר חייב להגיד בסוף "אני לוקח".' },
  'הזר משחק את הלקוח ואומר "אני לוקח". אין שמן אמיתי, הכל בדמיון.');
for (const id of ['song', 'nick', 'teacher', 'news', 'petition', 'para', 'beatles', 'pushups', 'chabad', 'words', 'swap', 'ad']) find(id).maxConcurrentTeams = 5;

// ── finale: shops, then the two slogan missions (they would give the secret away earlier) ──
const fin = stage('h-finale');
const tower = stage('h-city').tasks.find((t) => t.id === 'tower');
stage('h-city').tasks = stage('h-city').tasks.filter((t) => t.id !== 'tower');
Object.assign(tower, {
  title: 'להתנתק כדי להתחבר',
  description: 'תבקשו מזר לצלם אתכם בטלפון הזה, ותשימו את שאר הטלפונים בערימה אחת על ספסל. כולם מתחבקים, בלי מסכים בפריים. וזה בדיוק הרעיון.',
  unlockAfterTaskIds: ['shops'],
});
tower.smart = { ...(tower.smart ?? {}), adminNotes: 'הזר מצלם עם הטלפון של הקבוצה. שאר הטלפונים בערימה ואחד שומר עליהם מהצד.' };
fin.tasks.push(tower);
set('slogan', { title: 'כולם אומרים RushPoint' });
fin.requiredTaskCount = 3;

// ── more per team ──
stage('h-city').requiredTaskCount = 4;
stage('h-city').narrative = { intro: { title: 'העיר', bodyHe: 'ארבע משימות עם אנשים. שימו לב מה כל הערב מנסה להגיד לכם על הטלפון שביד.' } };

for (const t of all()) if (DASH.test(t.description ?? '') || DASH.test(t.title ?? '')) throw new Error('dash in ' + t.id);
writeFileSync(new URL('./upd.json', import.meta.url), JSON.stringify({ gameId: G, stages: g.stages }));
console.log(g.stages.map((s) => `${s.id}: ${s.tasks.length} tasks, required ${s.requiredTaskCount}`).join('\n'));

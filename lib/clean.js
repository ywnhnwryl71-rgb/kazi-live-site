// מסנן קללות. מחזיר true אם יש קללה בטקסט.
// להוספת מילה: מוסיפים אותה לרשימה המתאימה.
const WORDS = `
זונה זונות זונא זין זיין זיון זיונים מזיין מזיינת מזיינים לזיין אזיין נזיין תזיין זיינתי הזדיין להזדיין תזדיין תזדייני תזדיינו מזדיין מזדיינת מזדיינים
שרמוטה שרמוטות שרמוטא שרמוטה בנזונה בןזונה בנזונות מניאק מנייק מניאקים מניאקית מניאקיות קוקסינל קוקסינלים
כוסאמק כוסעמק כוסאומו כוסאמא כוסאמאשלך כוסאוחתק כוסאחותך כוסית כוסיות קוסאמק קוסאומו כוסומו כוסאמו
חרא חארות חארה חרות תמצוץ תמצצי תמצצו שפיך פוסטמה פוסטמות כושי כושים כושית
מפגר מפגרת מפגרים מפגרות מטומטם מטומטמת מטומטמים מטומטמות אידיוט אידיוטית אידיוטים דביל דבילית דבילים ממזר ממזרים מזדיינים
dick dicks cock cocks pussy cunt cunts ass asshole assholes arse whore whores slut sluts faggot fag faggots retard retarded bastard bastards porn wtf stfu
kus kos kusemek kosemek kusomo kosomo kusomak kosomak sharmuta zona benzona zain zayin manyak maniak hara
كس شرموطة شرموط منيوك قحبة сука блять бля хуй пизда
`.trim().split(/\s+/);
const STARTS = ['fuck', 'fuk', 'fck', 'motherf', 'shit', 'bitch', 'biatch', 'nigg', 'sharmut', 'koksinel', 'שרמוט', 'קוקסינל', 'בנזונ', 'כוסאמק', 'כוסעמק'];
const PAIRS = ['כוס אמק', 'כוס עמק', 'כוס אומו', 'כוס אמא', 'כוס אמו', 'כוס אוחתק', 'כוס אחותך', 'כוס אימא', 'קוס אמק', 'חתיכת זבל', 'kus emek', 'kos emek', 'kus omo', 'kos omo'];

const FINAL = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
const heb = w => w.replace(/[ךםןףץ]/g, c => FINAL[c]);
const squash = w => w.replace(/(.)\1+/gu, '$1');

const words = new Set(WORDS.map(heb));
const starts = STARTS.map(heb);
const pairs = new Set(PAIRS.map(heb));
const NO_PREFIX = new Set(['זינ', 'חרות'].map(heb)); // "מזין" ו"החרות" הן מילים רגילות
words.delete('חרות');

function badWord(token) {
  const latin = /[a-z]/.test(token);
  let w = latin ? token.replace(/[013457@$!]/g, c => LEET[c]) : token;
  w = heb(w.replace(/[^\p{L}]/gu, ''));
  if (!w || /^shi+tt?ake/.test(w)) return false;
  const forms = new Set([w, w.replace(/(.)\1{2,}/gu, '$1$1'), w.replace(/(.)\1{2,}/gu, '$1')]);
  if (latin) forms.add(squash(w));
  for (const f of forms) {
    if (words.has(f)) return true;
    // ו, ה, ב, כ, ל, מ, ש לפני המילה
    for (let i = 1; i <= 2 && /^[והבכלמש]+$/.test(f.slice(0, i)); i++) {
      const rest = f.slice(i);
      if (words.has(rest) && !NO_PREFIX.has(rest)) return true;
      if (starts.some(s => rest.startsWith(s))) return true;
    }
    if (starts.some(s => f.startsWith(s))) return true;
  }
  return false;
}

function hasCurse(text) {
  const s = String(text).normalize('NFKC').toLowerCase().replace(/[\u0591-\u05C7\u064B-\u065F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '');
  const tokens = s.split(/\s+/).filter(Boolean);
  if (tokens.some(badWord)) return true;
  // מילים שמופרדות בסימנים, כמו טוב/רע
  const parts = s.split(/[^\p{L}\p{N}@$]+/u).filter(Boolean);
  if (parts.some(badWord)) return true;
  for (let i = 0; i + 1 < parts.length; i++) if (pairs.has(heb(parts[i] + ' ' + parts[i + 1]))) return true;
  // אותיות עם רווחים ביניהן: ק ל ל ה
  let run = '';
  for (const p of [...parts, '--']) {
    if ([...p].length === 1) { run += p; continue; }
    if (run.length > 2 && badWord(run)) return true;
    run = '';
  }
  return false;
}

if (typeof module !== 'undefined') module.exports = { hasCurse };

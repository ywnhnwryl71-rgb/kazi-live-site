// כניסת Owner: קוד סודי ב-OWNER_CODE, ואחריו עוגייה חתומה שנשמרת רק בדפדפן הזה
const crypto = require('node:crypto');
const DAY = 86_400_000, WINDOW = 15 * 60_000;
const fail = (status, message) => Object.assign(new Error(message), { status });
const hash = s => crypto.createHash('sha256').update(String(s)).digest();

function createOwner(code) {
  const on = !!code && code.length >= 10;
  if (!on) console.log('כניסת Owner כבויה: צריך OWNER_CODE עם 10 תווים לפחות');
  // החלפת הקוד מנתקת את כל מי שמחובר
  const sign = exp => crypto.createHmac('sha256', hash(`kazi-owner:${code}`)).update(String(exp)).digest('base64url');
  let tries = [];

  return {
    check(req) {
      if (!on) return false;
      const m = /(?:^|;\s*)owner=(\d+)\.([\w-]+)/.exec(req.headers.cookie || '');
      return !!m && Number(m[1]) > Date.now() && crypto.timingSafeEqual(hash(sign(m[1])), hash(m[2]));
    },
    login(given, ip) {
      if (!on) throw fail(503, 'הכניסה לא מוגדרת. מוסיפים OWNER_CODE ב-Render, לפחות 10 תווים.');
      const now = Date.now();
      tries = tries.filter(t => now - t.at < WINDOW);
      if (tries.filter(t => t.ip === ip).length >= 5 || tries.length >= 40) throw fail(429, 'יותר מדי ניסיונות. נסו שוב בעוד רבע שעה.');
      if (typeof given !== 'string' || !crypto.timingSafeEqual(hash(given.trim()), hash(code))) {
        tries.push({ ip, at: now });
        throw fail(401, 'הקוד לא נכון.');
      }
      const exp = now + 30 * DAY;
      return `owner=${exp}.${sign(exp)}; Max-Age=${30 * 86400}`;
    },
  };
}

function checkLive(b) {
  const tidy = s => String(s ?? '').replace(/\p{Cc}+/gu, ' ').trim();
  const name = tidy(b?.name), about = tidy(b?.about), at = b?.at == null ? NaN : Number(b.at), hours = Number(b?.hours);
  if (!name) throw fail(400, 'כתבו שם ללייב.');
  if (name.length > 100) throw fail(400, 'השם ארוך מדי. אפשר עד 100 תווים.');
  if (about.length > 300) throw fail(400, 'התיאור ארוך מדי. אפשר עד 300 תווים.');
  if (!Number.isFinite(at)) throw fail(400, 'בחרו תאריך ושעה.');
  if (at < Date.now() + 60_000) throw fail(400, 'התאריך כבר עבר. בחרו זמן עתידי.');
  if (at > Date.now() + 365 * DAY) throw fail(400, 'אפשר לקבוע לייב עד שנה מראש.');
  if (!(hours >= 1 && hours <= 12)) throw fail(400, 'בחרו כמה זמן הלייב נמשך.');
  return { name, about, at, hours };
}
module.exports = { createOwner, checkLive };

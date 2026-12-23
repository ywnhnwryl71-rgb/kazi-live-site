// הצעות ללייבים: נשלחות לערוץ בדיסקורד דרך הבוט, והאתר קורא אותן משם.
// מוחקים הודעה בערוץ, וההצעה נעלמת גם מהאתר.
const { hasCurse } = require('./clean');
const API = 'https://discord.com/api/v10';
const MARK = 'נשלח מהאתר';
const F_IDEA = 'ההצעה', F_NICK = 'כינוי';
const MAX_TEXT = 300, MAX_NICK = 24;
const TTL = 15_000, MIN = 60_000;

const tidy = s => String(s ?? '').replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim();
const fail = (status, message) => Object.assign(new Error(message), { status });

function check(body) {
  const text = tidy(body?.text), nick = tidy(body?.nick);
  if ([...text].length < 3) throw fail(400, 'כתבו מה ההצעה, לפחות 3 תווים.');
  if ([...text].length > MAX_TEXT) throw fail(400, `ההצעה ארוכה מדי. אפשר עד ${MAX_TEXT} תווים.`);
  if ([...nick].length < 2) throw fail(400, 'כתבו כינוי, לפחות 2 תווים.');
  if ([...nick].length > MAX_NICK) throw fail(400, `הכינוי ארוך מדי. אפשר עד ${MAX_NICK} תווים.`);
  if (hasCurse(text)) throw fail(422, 'יש קללה בהצעה, אז היא לא נשלחה. מחקו אותה ונסו שוב.');
  if (hasCurse(nick)) throw fail(422, 'יש קללה בכינוי, אז ההצעה לא נשלחה. בחרו כינוי אחר.');
  if (/https?:|www\.|discord\.gg|\b[a-z0-9-]+\.(com|gg|net|io|me|co|ru|xyz|link)\b/i.test(`${text} ${nick}`)) throw fail(422, 'אי אפשר לשלוח קישורים בהצעה.');
  return { text, nick };
}

function parse(m) {
  const e = m.embeds?.[0];
  if (!m.author?.bot || e?.footer?.text !== MARK) return null;
  const get = n => e.fields?.find(f => f.name === n)?.value;
  const text = get(F_IDEA), nick = get(F_NICK);
  return text && nick ? { id: m.id, text, nick, at: Date.parse(m.timestamp) } : null;
}

function createIdeas({ token, channelId }) {
  const open = !!(token && /^\d{15,22}$/.test(channelId || ''));
  if (!open) console.log('הצעות מהאתר כבויות: צריך IDEAS_CHANNEL_ID ו-DISCORD_TOKEN');
  let list = [], at = 0, pending = null;
  const hits = new Map();
  let all = [];

  async function call(method, body) {
    const r = await fetch(`${API}/channels/${channelId}/messages${method === 'GET' ? '?limit=100' : ''}`, {
      method, body: body && JSON.stringify(body),
      headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`Discord ${r.status}${r.status === 403 ? ' (לבוט אין הרשאה בערוץ ההצעות)' : r.status === 404 ? ' (ערוץ ההצעות לא נמצא)' : ''}`);
    return r.json();
  }
  async function refresh() {
    try { list = (await call('GET')).map(parse).filter(Boolean); }
    catch (e) { console.error('קריאת ההצעות נכשלה:', e.message); }
    at = Date.now();
  }
  function limit(ip) {
    const now = Date.now();
    all = all.filter(t => now - t < 10 * MIN);
    for (const [k, v] of hits) if (now - v.at(-1) > 60 * MIN) hits.delete(k);
    const mine = (hits.get(ip) || []).filter(t => now - t < 60 * MIN);
    if (mine.length && now - mine.at(-1) < MIN) throw fail(429, 'אפשר לשלוח הצעה אחת בדקה. נסו שוב עוד רגע.');
    if (mine.length >= 6 || all.length >= 30) throw fail(429, 'נשלחו הרבה הצעות. נסו שוב מאוחר יותר.');
    hits.set(ip, [...mine, now]); all.push(now);
  }

  return {
    async get() {
      if (open && Date.now() - at > TTL) await (pending ??= refresh().finally(() => { pending = null; }));
      return { open, ideas: list.slice(0, 50) };
    },
    async add(body, ip) {
      if (!open) throw fail(503, 'שליחת הצעות מהאתר עוד לא פתוחה. אפשר להציע בשרת הדיסקורד.');
      const idea = check(body);
      if (list.some(i => i.text === idea.text)) throw fail(409, 'ההצעה הזו כבר נשלחה.');
      limit(ip);
      let m;
      try {
        m = await call('POST', {
          embeds: [{ title: 'הצעה חדשה ללייב', color: 0xf5f5f7, fields: [{ name: F_IDEA, value: idea.text }, { name: F_NICK, value: idea.nick }], footer: { text: MARK }, timestamp: new Date().toISOString() }],
          allowed_mentions: { parse: [] },
        });
      } catch (e) {
        hits.get(ip)?.pop(); if (!hits.get(ip)?.length) hits.delete(ip);
        console.error('שליחת ההצעה נכשלה:', e.message);
        throw fail(502, 'ההצעה לא הגיעה לדיסקורד. נסו שוב עוד כמה דקות.');
      }
      list.unshift({ id: m.id, ...idea, at: Date.now() });
      return this.get();
    },
  };
}
module.exports = { createIdeas, check };

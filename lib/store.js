// שומר את התרומות של כל לייב בקובץ אחד, ומחשב את הטבלאות
const fs = require('node:fs');
const path = require('node:path');

const MAX_SESSIONS = 100;

function createStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'lives.json');
  let sessions = [];
  try {
    sessions = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') {
      console.error('lives.json לא נקרא, שומר עותק בצד:', e.message);
      try { fs.renameSync(file, `${file}.broken-${Date.now()}`); } catch {}
    }
  }

  let status = 'unknown'; // live | offline | unknown
  let reason = null;
  let current = null;
  let dirty = false;
  const seen = new Set();

  function save() {
    if (!dirty) return;
    try {
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(sessions));
      fs.renameSync(`${file}.tmp`, file);
      dirty = false;
    } catch (e) { console.error('שמירה נכשלה:', e.message); }
  }
  setInterval(save, 10_000).unref();

  function begin(roomId) {
    // בלי מזהה חדר: ממשיכים לייב שלא נסגר, או פותחים חדש
    const id = String(roomId ?? sessions.find(s => !s.endedAt)?.id ?? `live-${Date.now()}`);
    // אם השרת נפל באמצע לייב, ממשיכים את אותה טבלה
    current = sessions.find(s => s.id === id);
    if (!current) {
      current = { id, startedAt: Date.now(), endedAt: null, viewers: 0, peak: 0, likes: 0, donors: {}, last: null };
      sessions.unshift(current);
      sessions.length = Math.min(sessions.length, MAX_SESSIONS);
      seen.clear();
    }
    for (const s of sessions) if (s !== current && !s.endedAt) s.endedAt = Date.now();
    current.endedAt = null;
    status = 'live';
    reason = null;
    dirty = true;
  }

  function end() {
    // גם לייבים שנשארו פתוחים כי השרת נפל
    for (const s of sessions) if (!s.endedAt) { s.endedAt = Date.now(); dirty = true; }
    current = null;
    status = 'offline';
    reason = null;
    save();
  }

  function gift({ msgId, userId, name, avatar, gift: giftName, count, coins }) {
    if (!current) return;
    if (msgId) {
      if (seen.has(msgId)) return;
      seen.add(msgId);
    }
    const d = current.donors[`u:${userId}`] ??= { name, avatar, coins: 0, gifts: {} };
    d.name = name;
    if (avatar) d.avatar = avatar;
    d.coins += coins * count;
    const key = `g:${giftName}`;
    d.gifts[key] = (d.gifts[key] || 0) + count;
    current.last = { name, gift: giftName, count, at: Date.now() };
    dirty = true;
  }

  function viewers(n) {
    if (!current || !Number.isFinite(n)) return;
    current.viewers = n;
    current.peak = Math.max(current.peak, n);
    dirty = true;
  }

  function likes(n) {
    if (!current || !Number.isFinite(n)) return;
    current.likes = Math.max(current.likes, n);
    dirty = true;
  }

  function render(s) {
    const donors = Object.values(s.donors)
      .map(d => ({
        name: d.name, avatar: d.avatar || null, coins: d.coins,
        gifts: Object.entries(d.gifts).map(([g, count]) => ({ name: g.slice(2), count })).sort((a, b) => b.count - a.count),
      }))
      .sort((a, b) => b.coins - a.coins);
    return {
      id: s.id, startedAt: s.startedAt, endedAt: s.endedAt, viewers: s.viewers, peak: s.peak, likes: s.likes,
      last: s.last, coins: donors.reduce((n, d) => n + d.coins, 0), donorCount: donors.length,
      donors: donors.slice(0, 100),
    };
  }

  return {
    save, begin, end, gift, viewers, likes,
    unknown(why) { status = 'unknown'; reason = why; },
    isLive: () => status === 'live',
    liveView: () => ({ status, reason, session: status === 'live' && current ? render(current) : null }),
    list: () => sessions.map(s => ({ id: s.id, startedAt: s.startedAt, live: s === current })),
    view(id) { const s = sessions.find(x => x.id === id); return s ? render(s) : null; },
  };
}

module.exports = { createStore };

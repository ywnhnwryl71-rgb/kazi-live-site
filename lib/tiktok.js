// מתחבר ללייב דרך Euler Stream (eulerstream.com), כי טיקטוק חוסמים שרתי ענן כמו Render.
// צריך מפתח חינמי במשתנה EULER_API_KEY.
const URL_BASE = 'wss://ws.eulerstream.com';
const SEC = 1000;
// כמה לחכות לפני ניסיון חוזר, לפי קוד הסגירה
const RETRY = { 4404: 90 * SEC, 4005: 90 * SEC, 4401: 600 * SEC, 4403: 600 * SEC, 4400: 600 * SEC, 4429: 180 * SEC, 4555: 2 * SEC };

const num = v => (v == null || v === '' ? NaN : Number(v));
const first = (...vals) => vals.find(v => v != null && v !== '');

function pictureOf(user) {
  for (const p of [user.profilePicture, user.profilePictureMedium, user.profilePictureLarge, user.avatarThumb, user.profilePictureUrl]) {
    const list = typeof p === 'string' ? p : p?.url ?? p?.urls ?? p?.urlList;
    const url = Array.isArray(list) ? list[0] : list;
    if (typeof url === 'string' && url.startsWith('https://')) return url;
  }
  return null;
}

// מחזיר מתנה מוכנה לרישום, או null כשהיא באמצע רצף ועדיין נספרת
function parseGift(data) {
  const g = data.giftDetails ?? data.gift ?? {};
  const type = num(first(g.giftType, g.type, data.giftType));
  if (type === 1 && !Number(data.repeatEnd)) return null;
  const user = data.user ?? {};
  const id = first(user.uniqueId, user.displayId, user.username, user.userId, user.id);
  if (!id) return null;
  return {
    msgId: String(first(data.common?.msgId, data.msgId, '')),
    userId: String(id),
    name: first(user.nickname, String(id)),
    avatar: pictureOf(user),
    gift: first(g.giftName, g.name, `מתנה ${first(data.giftId, '')}`),
    count: num(data.repeatCount) || 1,
    coins: num(first(g.diamondCount, data.diamondCount)) || 0,
  };
}

const roomIdOf = d => first(d?.common?.roomId, d?.roomId, d?.room_id, d?.roomInfo?.roomId, d?.roomInfo?.id, d?.room?.id, d?.data?.id, d?.id);

function startTikTok({ username, apiKey, store, WS = globalThis.WebSocket }) {
  if (!apiKey) {
    store.unknown('no-key');
    console.error('חסר EULER_API_KEY, אז אין נתוני לייב. ההסבר ב-README.');
    return;
  }
  const logged = new Set(); // פעם אחת לכל סוג הודעה, כדי שאפשר יהיה לאבחן מהלוג

  function handle(msg) {
    const type = String(msg?.type ?? '');
    const d = msg?.data ?? {};
    if (!logged.has(type)) {
      logged.add(type);
      if (/room|gift|like|control/i.test(type)) console.log('הודעה ראשונה מסוג', type, Object.keys(d).join(','));
    }
    const isRoom = /^roomInfo$/i.test(type);
    if (!isRoom && !type.startsWith('Webcast')) return; // workerInfo וכדומה: עוד לא אומר שיש לייב
    if (!store.isLive()) {
      store.begin(roomIdOf(d));
      console.log('מחובר ללייב');
    }
    if (isRoom) store.viewers(num(first(d.viewerCount, d.currentViewers, d.roomInfo?.currentViewers, d.roomInfo?.viewerCount, d.user_count)));
    else if (type === 'WebcastGiftMessage') { const g = parseGift(d); if (g) store.gift(g); }
    else if (type === 'WebcastRoomUserSeqMessage') store.viewers(num(first(d.viewerCount, d.total)));
    else if (type === 'WebcastLikeMessage') store.likes(num(first(d.totalLikeCount, d.total)));
  }

  function connect() {
    const q = new URLSearchParams({ uniqueId: username, apiKey, 'features.bundleEvents': 'true', 'features.schemaVersion': 'v2' });
    const ws = new WS(`${URL_BASE}?${q}`);
    ws.binaryType = 'arraybuffer';
    ws.onmessage = ev => {
      let body;
      try {
        body = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      } catch {
        if (!logged.has('bad')) { logged.add('bad'); console.error('התקבלה הודעה בפורמט לא מוכר'); }
        return;
      }
      for (const m of Array.isArray(body?.messages) ? body.messages : [body]) {
        try { handle(m); } catch (e) { console.error('הודעה לא טופלה:', e.message); }
      }
    };
    ws.onerror = () => {}; // אחרי שגיאה תמיד מגיע close
    ws.onclose = ({ code, reason }) => {
      if (code === 4404 || code === 4005) store.end();
      else store.unknown(code === 4401 ? 'bad-key' : `code-${code}`);
      if (code !== 4404) console.log('החיבור ללייב נסגר:', code, String(reason ?? ''));
      setTimeout(connect, RETRY[code] ?? 30 * SEC).unref();
    };
  }
  connect();
}

module.exports = { startTikTok, parseGift };

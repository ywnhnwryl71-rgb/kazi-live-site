// בודק כל דקה אם יש לייב, ומתחבר אליו כדי לקבל צופים, לייקים ומתנות.
// הספרייה לא רשמית. אם טיקטוק משנים משהו, מעדכנים אותה: npm i tiktok-live-connector@latest
const CHECK_MS = 60_000;

const num = v => Number(v?.toString?.() ?? v);

function pictureOf(user) {
  const p = user?.profilePicture ?? user?.avatarThumb;
  const list = p?.url ?? p?.urls ?? p?.urlList ?? p?.mUrls;
  const url = Array.isArray(list) ? list[0] : list ?? user?.profilePictureUrl;
  return typeof url === 'string' && url.startsWith('https://') ? url : null;
}

// מחזיר מתנה מוכנה לרישום, או null כשהיא באמצע רצף ועדיין נספרת
function parseGift(data) {
  const details = data.giftDetails ?? {};
  const extra = data.extendedGiftInfo ?? {};
  const type = num(details.giftType ?? data.giftType);
  if (type === 1 && !data.repeatEnd) return null;
  const user = data.user ?? data;
  const id = user.uniqueId || user.userId;
  if (!id) return null;
  return {
    msgId: String(data.common?.msgId ?? data.msgId ?? ''),
    userId: String(id),
    name: user.nickname || String(id),
    avatar: pictureOf(user),
    gift: details.giftName || extra.name || `מתנה ${data.giftId}`,
    count: num(data.repeatCount) || 1,
    coins: num(details.diamondCount ?? data.diamondCount ?? extra.diamond_count) || 0,
  };
}

async function startTikTok({ username, signApiKey, store, lib }) {
  try {
    lib ??= await import('tiktok-live-connector');
  } catch (e) {
    console.error('tiktok-live-connector לא מותקן. מריצים npm install.', e.message);
    return;
  }
  const Connection = lib.TikTokLiveConnection ?? lib.default?.TikTokLiveConnection;
  let connected = false;

  async function connect() {
    const c = new Connection(username, {
      enableExtendedGiftInfo: true,
      processInitialData: false,
      ...(signApiKey ? { signApiKey } : {}),
    });
    let ended = false;
    c.on('gift', d => { const g = parseGift(d); if (g) store.gift(g); });
    c.on('roomUser', d => store.viewers(num(d.viewerCount)));
    c.on('like', d => store.likes(num(d.totalLikeCount)));
    c.on('streamEnd', () => { ended = true; store.end(); console.log('הלייב נגמר'); });
    // ניתוק לא אומר שהלייב נגמר: הבדיקה הבאה תחליט
    c.on('disconnected', () => { connected = false; if (!ended) console.log('נותק מהלייב, מנסה שוב בקרוב'); });
    c.on('error', e => console.error('שגיאת טיקטוק:', e?.info ?? e?.message ?? e));
    const state = await c.connect();
    connected = true;
    store.begin(state.roomId);
    console.log('מחובר ללייב', state.roomId);
  }

  async function check() {
    if (!connected) {
      try {
        const live = await new Connection(username, {}).fetchIsLive();
        if (live) await connect();
        else store.end();
      } catch (e) {
        connected = false;
        if (e?.name === 'UserOfflineError') store.end();
        else {
          store.unknown();
          console.error('בדיקת הלייב נכשלה:', e?.message ?? e);
        }
      }
    }
    setTimeout(check, CHECK_MS).unref();
  }
  await check();
}

module.exports = { startTikTok, parseGift };

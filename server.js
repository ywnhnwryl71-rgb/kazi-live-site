// שרת האתר: מגיש את הדף ואת הנתונים החיים (/api/state)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createStore } = require('./lib/store');
const { createDiscord } = require('./lib/discord');
const { startTikTok } = require('./lib/tiktok');
const { createIdeas } = require('./lib/ideas');
const { createOwner, checkLive } = require('./lib/owner');

const env = process.env;
const PORT = Number(env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');

const store = createStore(env.DATA_DIR || path.join(__dirname, 'data'));
const discord = createDiscord({
  invite: env.DISCORD_INVITE || 'N8FF58YEH',
  token: env.DISCORD_TOKEN,
  guildId: env.GUILD_ID,
  ownerRole: env.OWNER_ROLE_ID?.trim(),
  staffRoles: (env.STAFF_ROLE_IDS || '').split(',').map(s => s.trim()).filter(Boolean),
});
const ideas = createIdeas({ token: env.DISCORD_TOKEN, channelId: env.IDEAS_CHANNEL_ID?.trim() });
const TIKTOK = env.TIKTOK_USERNAME || 'yonatan.co.il';
const owner = createOwner(env.OWNER_CODE?.trim());
startTikTok({
  username: TIKTOK,
  apiKey: env.EULER_API_KEY?.trim(),
  store,
});

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let size = 0;
  const parts = [];
  for await (const c of req) {
    if ((size += c.length) > 4096) throw Object.assign(new Error('הטקסט ארוך מדי.'), { status: 413 });
    parts.push(c);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

function sendFile(req, res, file) {
  let stat;
  try { stat = fs.statSync(file); } catch { stat = null; }
  if (!stat || !stat.isFile()) return json(res, 404, { error: 'not found' });
  const headers = {
    'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  };
  // Range: בלי זה סרטונים לא מתנגנים באייפון
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0, end = stat.size - 1, code = 200;
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(Number(m[2]), end); }
    else start = Math.max(0, stat.size - Number(m[2]));
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      return res.end();
    }
    code = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
  }
  headers['Content-Length'] = stat.size ? end - start + 1 : 0;
  res.writeHead(code, headers);
  if (req.method === 'HEAD' || !stat.size) return res.end();
  fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'POST') {
      // JSON בלבד, כדי שאתר אחר לא יוכל לשלוח בשמכם
      if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'צריך JSON' });
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
      const cookie = v => res.setHeader('Set-Cookie', `${v}; Path=/api; HttpOnly; SameSite=Strict${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
      try {
        const body = await readBody(req);
        if (req.url === '/api/ideas') return json(res, 200, await ideas.add(body, ip));
        if (req.url === '/api/owner/login') { cookie(owner.login(body?.code, ip)); return json(res, 200, { owner: true }); }
        if (req.url === '/api/owner/logout') { cookie('owner=; Max-Age=0'); return json(res, 200, { owner: false }); }
        if (req.url === '/api/owner/live' || req.url === '/api/owner/cancel') {
          if (!owner.check(req)) return json(res, 401, { error: 'צריך להיכנס שוב עם הקוד.', login: true });
          return json(res, 200, { events: req.url.endsWith('live')
            ? await discord.createLive(checkLive(body), `https://www.tiktok.com/@${TIKTOK}/live`)
            : await discord.cancelLive(String(body?.id)) });
        }
        return json(res, 404, { error: 'not found' });
      } catch (e) {
        return json(res, e.status || 400, { error: e.status ? e.message : 'הבקשה לא התקבלה. נסו שוב.' });
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method not allowed' });
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/state') {
      return json(res, 200, {
        live: store.liveView(),
        sessions: store.list(),
        server: await discord.get(),
        hasVideo: fs.existsSync(path.join(PUBLIC, 'video.mp4')),
      });
    }
    if (url.pathname === '/api/owner') return json(res, 200, { owner: owner.check(req) });
    if (url.pathname === '/api/ideas') return json(res, 200, await ideas.get());
    if (url.pathname === '/api/session') {
      const s = store.view(url.searchParams.get('id'));
      return s ? json(res, 200, s) : json(res, 404, { error: 'not found' });
    }
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname);
    const file = path.normalize(path.join(PUBLIC, rel));
    if (!file.startsWith(PUBLIC + path.sep)) return json(res, 404, { error: 'not found' });
    sendFile(req, res, file);
  } catch (e) {
    console.error('request failed:', e.message);
    if (!res.headersSent) json(res, 400, { error: 'bad request' });
  }
});

server.listen(PORT, () => console.log(`האתר עובד על פורט ${PORT}`));

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { store.save(); process.exit(0); });

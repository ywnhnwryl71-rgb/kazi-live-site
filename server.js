// שרת האתר: מגיש את הדף ואת הנתונים החיים (/api/state)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createStore } = require('./lib/store');
const { createDiscord } = require('./lib/discord');
const { startTikTok } = require('./lib/tiktok');

const env = process.env;
const PORT = Number(env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');

const store = createStore(env.DATA_DIR || path.join(__dirname, 'data'));
const discord = createDiscord({
  invite: env.DISCORD_INVITE || 'N8FF58YEH',
  token: env.DISCORD_TOKEN,
  guildId: env.GUILD_ID,
  staffRoles: (env.STAFF_ROLE_IDS || '').split(',').map(s => s.trim()).filter(Boolean),
});
startTikTok({
  username: env.TIKTOK_USERNAME || 'yonatan.co.il',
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

// נתוני השרת. מספר החברים מגיע מההזמנה (בלי טוקן), הצוות מגיע דרך הבוט.
// הבוט רק קורא דרך ה-API, אז אין צורך לשנות כלום בקוד שלו והוא לא מתנתק.
const API = 'https://discord.com/api/v10';
const TTL = 60_000;

const P = { KICK: 1n << 1n, BAN: 1n << 2n, ADMIN: 1n << 3n, MANAGE_GUILD: 1n << 5n, MANAGE_MESSAGES: 1n << 13n, MODERATE: 1n << 40n };
const STAFF_BITS = Object.values(P).reduce((a, b) => a | b, 0n);

function buildStaff(roles, members, ids, guildId) {
  const staffRoles = roles
    .filter(r => ids.length
      ? ids.includes(r.id)
      : r.id !== guildId && !r.managed && (BigInt(r.permissions) & STAFF_BITS) !== 0n)
    .sort((a, b) => b.position - a.position);
  const taken = new Set();
  // כל אחד מופיע פעם אחת, תחת הרול הכי גבוה שלו
  return staffRoles.map(role => ({
    role: role.name,
    color: role.color ? `#${role.color.toString(16).padStart(6, '0')}` : null,
    members: members
      .filter(m => !m.user.bot && m.roles.includes(role.id) && !taken.has(m.user.id))
      .map(m => {
        taken.add(m.user.id);
        return {
          name: m.nick || m.user.global_name || m.user.username,
          avatar: m.user.avatar ? `https://cdn.discordapp.com/avatars/${m.user.id}/${m.user.avatar}.png?size=64` : null,
        };
      }),
  })).filter(g => g.members.length);
}

// לוח הלייבים הוא האירועים של השרת בדיסקורד, אז הוא לא נמחק כשהאתר מתעדכן
// רק אירוע שיצר מישהו עם רול Owner (או בעל השרת) מופיע באתר
function findOwners(roles, members, ownerRole) {
  // "『🎮』Owner" מתאים, "Co Owner" לא
  const ids = roles.filter(r => ownerRole ? r.id === ownerRole : r.name.replace(/[^\p{L}]/gu, '').toLowerCase() === 'owner').map(r => r.id);
  return new Set(members.filter(m => !m.user.bot && m.roles.some(id => ids.includes(id))).map(m => m.user.id));
}

function buildEvents(events, guildId, owners, now = Date.now()) {
  return events
    .filter(e => owners.has(e.creator_id))
    .filter(e => e.status === 2 || (e.status === 1 && Date.parse(e.scheduled_start_time) > now - 3 * 3600_000))
    .map(e => ({
      id: e.id, name: e.name, about: e.description || null, at: Date.parse(e.scheduled_start_time),
      active: e.status === 2, going: e.user_count ?? 0, url: `https://discord.com/events/${guildId}/${e.id}`,
    }))
    .sort((a, b) => a.at - b.at)
    .slice(0, 8);
}

function createDiscord({ invite, token, guildId, staffRoles, ownerRole }) {
  let cache = { name: null, members: null, online: null, staff: null, staffError: null, events: null };
  let at = 0, pending = null;

  let guild = guildId, me = null;

  async function call(url, auth, method = 'GET', body) {
    const r = await fetch(API + url, {
      method, body: body && JSON.stringify(body),
      headers: { ...(auth ? { Authorization: `Bot ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw Object.assign(new Error(`Discord ${r.status} ${url.split('?')[0]}`), { status: r.status });
    return r.status === 204 ? null : r.json();
  }

  async function allMembers(id) {
    const out = [];
    let after = '0';
    for (;;) {
      const page = await call(`/guilds/${id}/members?limit=1000&after=${after}`, true);
      out.push(...page);
      if (page.length < 1000) return out;
      after = page.at(-1).user.id;
    }
  }

  async function refresh() {
    const next = { ...cache };
    let id = guildId;
    try {
      const inv = await call(`/invites/${encodeURIComponent(invite)}?with_counts=true`);
      id ||= inv.guild?.id;
      next.name = inv.guild?.name ?? next.name;
      next.members = inv.approximate_member_count ?? next.members;
      next.online = inv.approximate_presence_count ?? next.online;
    } catch (e) { console.error('הזמנת דיסקורד:', e.message); }

    guild = id || guild;
    if (!token) next.staffError = 'no-token';
    else if (id) {
      let owners = null;
      try {
        const [roles, members] = await Promise.all([call(`/guilds/${id}/roles`, true), allMembers(id)]);
        next.staff = buildStaff(roles, members, staffRoles, id);
        next.staffError = null;
        owners = findOwners(roles, members, ownerRole);
      } catch (e) {
        console.error('רשימת הצוות:', e.message, e.status === 403 ? '(להפעיל Server Members Intent בפורטל המפתחים)' : '');
        next.staffError = 'failed';
      }
      // בלי לדעת מי Owner לא מעדכנים את הלוח
      if (owners) try {
        const [info, events] = await Promise.all([call(`/guilds/${id}`, true), call(`/guilds/${id}/scheduled-events?with_user_count=true`, true)]);
        if (info.owner_id) owners.add(info.owner_id);
        me ??= (await call('/users/@me', true)).id;
        owners.add(me); // לייבים שנקבעו מהכפתור באתר
        next.events = buildEvents(events, id, owners);
      } catch (e) { console.error('לוח הלייבים:', e.message); }
    }
    cache = next;
    at = Date.now();
  }

  async function act(fn) {
    if (!token || !guild) throw Object.assign(new Error('החיבור לדיסקורד עוד לא מוכן. נסו שוב עוד דקה.'), { status: 503 });
    try { await fn(); } catch (e) {
      console.error('לוח הלייבים:', e.message);
      throw Object.assign(new Error(e.status === 403 ? 'לבוט אין הרשאה. תנו לו בדיסקורד Create Events ו-Manage Events.' : 'דיסקורד לא קיבל את השינוי. נסו שוב.'), { status: 502 });
    }
    if (pending) await pending; // עדכון ישן שכבר רץ
    await refresh();
    return cache.events;
  }

  return {
    createLive: ({ name, about, at, hours }, location) => act(() => call(`/guilds/${guild}/scheduled-events`, true, 'POST', {
      name, description: about || undefined, privacy_level: 2, entity_type: 3, entity_metadata: { location },
      scheduled_start_time: new Date(at).toISOString(), scheduled_end_time: new Date(at + hours * 3600_000).toISOString(),
    })),
    cancelLive(eventId) {
      if (!cache.events?.some(e => e.id === eventId)) throw Object.assign(new Error('הלייב הזה כבר לא בלוח.'), { status: 404 });
      return act(() => call(`/guilds/${guild}/scheduled-events/${eventId}`, true, 'DELETE'));
    },
    async get() {
      if (Date.now() - at > TTL) {
        pending ??= refresh().finally(() => { pending = null; });
        if (!at) await pending; // רק בפעם הראשונה מחכים, אחר כך מתעדכן ברקע
      }
      return cache;
    },
  };
}

module.exports = { createDiscord, buildStaff, buildEvents, findOwners };

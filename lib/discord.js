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

function createDiscord({ invite, token, guildId, staffRoles }) {
  let cache = { name: null, members: null, online: null, staff: null, staffError: null };
  let at = 0, pending = null;

  async function call(url, auth) {
    const r = await fetch(API + url, {
      headers: auth ? { Authorization: `Bot ${token}` } : {},
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw Object.assign(new Error(`Discord ${r.status} ${url.split('?')[0]}`), { status: r.status });
    return r.json();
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

    if (!token) next.staffError = 'no-token';
    else if (id) {
      try {
        const [roles, members] = await Promise.all([call(`/guilds/${id}/roles`, true), allMembers(id)]);
        next.staff = buildStaff(roles, members, staffRoles, id);
        next.staffError = null;
      } catch (e) {
        console.error('רשימת הצוות:', e.message, e.status === 403 ? '(להפעיל Server Members Intent בפורטל המפתחים)' : '');
        next.staffError = 'failed';
      }
    }
    cache = next;
    at = Date.now();
  }

  return {
    async get() {
      if (Date.now() - at > TTL) {
        pending ??= refresh().finally(() => { pending = null; });
        if (!at) await pending; // רק בפעם הראשונה מחכים, אחר כך מתעדכן ברקע
      }
      return cache;
    },
  };
}

module.exports = { createDiscord, buildStaff };

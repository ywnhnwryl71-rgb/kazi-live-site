{
  const $ = id => document.getElementById(id);
  const fmt = n => Number(n || 0).toLocaleString('he-IL');
  const POLL = 5000;
  let picked = null;      // לייב שנבחר ידנית מהרשימה
  let lastSession = null; // כדי לא לצייר מחדש כשאין שינוי
  let pickKey = '', staffKey = '';

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const letter = name => el('span', 'pic', [...String(name).trim()][0] || '?');
  function pic(name, url) {
    if (!url) return letter(name);
    const i = el('img', 'pic');
    i.alt = ''; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer';
    i.onerror = () => i.replaceWith(letter(name));
    i.src = url;
    return i;
  }

  async function getJSON(url) {
    if (window.DEMO) return window.DEMO(url);
    const r = await fetch(url);
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }

  function drawLive({ status, session }) {
    const on = status === 'live' && !!session;
    $('hero').classList.toggle('on', on);
    const text = on ? 'בלייב עכשיו' : status === 'offline' ? 'אין לייב כרגע' : 'לא ידוע';
    if ($('signText').textContent !== text) $('signText').textContent = text;
    $('signSub').textContent = on
      ? session.last ? `המתנה האחרונה: ${session.last.name} שלח ${session.last.gift} ×${fmt(session.last.count)}` : 'עוד לא נשלחה מתנה. מי יהיה הראשון בטבלה?'
      : status === 'offline' ? 'השלט נדלק לבד כשהלייב מתחיל. עקבו בטיקטוק כדי לקבל התראה.'
      : 'אין כרגע תשובה מטיקטוק. בודקים שוב כל דקה.';
    $('nums').hidden = !on;
    if (on) {
      $('nViewers').textContent = fmt(session.viewers);
      $('nLikes').textContent = fmt(session.likes);
      $('nCoins').textContent = fmt(session.coins);
    }
    $('tiktok').textContent = on ? 'לצפייה בלייב' : 'לערוץ הטיקטוק';
    $('tiktok').href = 'https://www.tiktok.com/@yonatan.co.il' + (on ? '/live' : '');
  }

  function drawPicker(sessions, shownId) {
    $('pickBox').hidden = sessions.length < 2;
    const key = JSON.stringify([sessions, shownId]);
    if (key === pickKey) return;
    pickKey = key;
    $('pick').replaceChildren(...sessions.map(s => {
      const d = new Date(s.startedAt).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' });
      const o = el('option', '', s.live ? 'הלייב הנוכחי' : `לייב מ־${d}`);
      o.value = s.id;
      o.selected = s.id === shownId;
      return o;
    }));
  }

  function drawTable(s) {
    const key = JSON.stringify(s && [s.id, s.donors, s.endedAt]);
    if (key === lastSession) return;
    lastSession = key;
    const has = !!s && s.donors.length > 0;
    $('table').hidden = !has;
    $('sum').hidden = !has;
    $('empty').hidden = has;
    if (!has) {
      $('empty').textContent = s ? (s.endedAt ? 'לא נשלחו מתנות בלייב הזה.' : 'עוד לא נשלחו מתנות בלייב הזה.') : 'הטבלה הראשונה תופיע כאן בלייב הבא.';
      return;
    }
    $('rows').replaceChildren(...s.donors.map((d, i) => {
      const tr = el('tr');
      const who = el('td');
      const box = el('div', 'who');
      box.append(pic(d.name, d.avatar), el('bdi', '', d.name));
      who.append(box);
      const what = el('td', 'what');
      d.gifts.forEach((g, j) => {
        if (j) what.append(', ');
        what.append(el('bdi', '', g.name), ` ×${fmt(g.count)}`);
      });
      tr.append(el('td', 'rank', i + 1), who, what, el('td', 'coins', fmt(d.coins)));
      return tr;
    }));
    const shown = s.donorCount > s.donors.length ? ` מוצגים ${s.donors.length} הראשונים.` : '';
    $('sum').textContent = `סך הכול ${fmt(s.coins)} מטבעות מ־${fmt(s.donorCount)} תורמים.${shown}`;
  }

  function drawServer(sv) {
    const key = JSON.stringify(sv);
    if (key === staffKey) return;
    staffKey = key;
    if (sv.name) { $('brand').textContent = sv.name; document.title = `${sv.name} בלייב`; }
    const staff = sv.staff || [];
    const total = staff.reduce((n, g) => n + g.members.length, 0);
    $('cM').hidden = sv.members == null; $('nMembers').textContent = fmt(sv.members);
    $('cO').hidden = sv.online == null; $('nOnline').textContent = fmt(sv.online);
    $('cS').hidden = !total; $('nStaff').textContent = fmt(total);
    $('counts').hidden = sv.members == null && sv.online == null && !total;
    $('groups').replaceChildren(...staff.map(g => {
      const box = el('div', 'group'), h = el('h3'), dot = el('span', 'dot'), ul = el('ul');
      if (g.color) dot.style.background = g.color;
      h.append(dot, el('bdi', '', g.role));
      ul.append(...g.members.map(m => {
        const li = el('li');
        li.append(pic(m.name, m.avatar), el('bdi', '', m.name));
        return li;
      }));
      box.append(h, ul);
      return box;
    }));
    $('staffNote').hidden = total > 0;
    $('staffNote').textContent = sv.staff ? 'עוד אין אנשי צוות להצגה.' : 'רשימת הצוות לא זמינה כרגע.';
  }

  async function tick() {
    try {
      const st = await getJSON('/api/state');
      drawLive(st.live);
      drawServer(st.server);
      if (st.hasVideo && $('video').hidden) {
        $('video').poster = 'poster.jpg';
        $('video').src = 'video.mp4';
        $('video').hidden = false;
        $('ideas').classList.add('vid');
      }
      if (picked && !st.sessions.some(s => s.id === picked)) picked = null;
      const id = picked || st.live.session?.id || st.sessions[0]?.id;
      drawPicker(st.sessions, id);
      drawTable(!id ? null : id === st.live.session?.id ? st.live.session : await getJSON('/api/session?id=' + encodeURIComponent(id)));
    } catch (e) {
      drawLive({ status: 'unknown' });
      $('signSub').textContent = 'אין חיבור לאתר. מנסים שוב אוטומטית.';
    }
  }

  $('pick').addEventListener('change', e => {
    // בחירה בלייב הנוכחי חוזרת למעקב אוטומטי
    picked = e.target.selectedIndex === 0 ? null : e.target.value;
    tick();
  });
  (async function loop() {
    if (!document.hidden) await tick();
    setTimeout(loop, POLL);
  })();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
}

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

  // ---------- הצעות ללייבים ----------
  let ideaKey = '', showAll = false, lastIdeas = null;
  const FEW = 5;
  function drawIdeas(d) {
    lastIdeas = d;
    const key = JSON.stringify([d, showAll]);
    if (key === ideaKey) return;
    ideaKey = key;
    $('ideaList').replaceChildren(...(showAll ? d.ideas : d.ideas.slice(0, FEW)).map(i => {
      const li = el('li'), by = el('div');
      const when = new Date(i.at).toLocaleString('he-IL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
      by.append('הציע: ', el('bdi', '', i.nick), `, ${when}`);
      const p = el('p', '', i.text);
      p.dir = 'auto';
      li.append(p, by);
      return li;
    }));
    $('noIdeas').hidden = d.ideas.length > 0;
    $('noIdeas').textContent = 'עוד אין הצעות. הראשונה יכולה להיות שלכם.';
    $('more').hidden = showAll || d.ideas.length <= FEW;
    $('ideaSend').disabled = !d.open;
    if (!d.open) say('שליחת הצעות מהאתר עוד לא פתוחה. אפשר להציע בשרת הדיסקורד.');
  }
  function say(text, err) { $('ideaMsg').textContent = text; $('ideaMsg').className = err ? 'err' : ''; }
  async function loadIdeas() {
    try { drawIdeas(await getJSON('/api/ideas')); }
    catch { if (!lastIdeas) $('noIdeas').textContent = 'ההצעות לא זמינות כרגע.'; }
  }
  $('more').addEventListener('click', () => { showAll = true; drawIdeas(lastIdeas); });
  $('ideaText').addEventListener('input', e => {
    const left = 300 - e.target.value.length;
    $('ideaLeft').textContent = left < 60 ? `נשארו ${left} תווים` : 'עד 300 תווים, בלי קללות ובלי קישורים';
  });
  $('ideaForm').addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('ideaSend');
    b.disabled = true;
    say('שולח את ההצעה');
    try {
      const d = await postJSON('/api/ideas', { text: $('ideaText').value, nick: $('ideaNick').value });
      drawIdeas(d);
      $('ideaText').value = '';
      $('ideaText').dispatchEvent(new Event('input'));
      say('ההצעה נשלחה לדיסקורד ומופיעה למעלה ברשימה.');
    } catch (err) {
      say(err.shown || 'אין חיבור לאתר, אז ההצעה לא נשלחה. נסו שוב.', true);
    }
    b.disabled = false;
  });
  async function postJSON(url, body) {
    if (window.DEMO) return window.DEMO(url, body);
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(r.status), { shown: d.error || 'זה לא נשלח. נסו שוב.', login: d.login });
    return d;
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
    const key = JSON.stringify({ ...sv, events: 0 });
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
      const box = el('div', 'group'), h = el('h3'), ul = el('ul');
      h.append(el('bdi', '', g.role));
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

  // ---------- לוח הלייבים ----------
  let nextAt = null, lifeKey = '';
  const when = t => new Date(t).toLocaleString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  function drawSchedule(events) {
    const key = JSON.stringify(events);
    if (key === lifeKey) return;
    lifeKey = key;
    const [n, ...rest] = events || [];
    $('next').hidden = !n;
    $('noLives').hidden = !!n;
    $('noLives').textContent = events ? 'עוד לא נקבע הלייב הבא. כשייקבע, הוא יופיע כאן עם ספירה לאחור.' : 'לוח הלייבים לא זמין כרגע.';
    nextAt = n && !n.active ? n.at : null;
    if (n) {
      $('nextName').textContent = n.name;
      $('nextWhen').textContent = n.active ? 'מתקיים עכשיו' : when(n.at);
      $('nextAbout').textContent = n.about || '';
      $('nextAbout').hidden = !n.about;
      $('nextGoing').textContent = n.going === 1 ? 'אחד כבר סימן שהוא מגיע' : `${fmt(n.going)} כבר סימנו שהם מגיעים`;
      $('nextGoing').hidden = !n.going;
      $('nextLink').href = n.url;
    }
    $('later').replaceChildren(...rest.map(e => {
      const li = el('li'), a = el('a', '', e.name);
      a.href = e.url; a.target = '_blank'; a.rel = 'noopener'; a.dir = 'auto';
      li.append(a, el('span', '', when(e.at)));
      return li;
    }));
    countdown();
  }

  // ---------- כפתור ה-Owner: נכנסים פעם אחת דרך הכתובת עם ‎#owner ----------
  const box = $('ownerBox');
  function setOwner(v) {
    $('ownerOpen').hidden = !v;
    $('loginForm').hidden = v;
    $('ownerPanel').hidden = !v;
  }
  function openOwner() {
    drawMine();
    if (!$('liveAt').value) {
      const d = new Date(Date.now() + 864e5); d.setHours(20, 0, 0, 0);
      $('liveAt').value = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    }
    if (!box.open) box.showModal();
  }
  function drawMine() {
    $('mine').replaceChildren(...(JSON.parse(lifeKey || '[]') || []).map(e => {
      const li = el('li'), t = el('div'), b = el('button', '', 'לבטל לייב');
      t.append(el('bdi', '', e.name), el('small', '', when(e.at)));
      b.type = 'button';
      b.onclick = async () => {
        if (!b.classList.contains('sure')) { b.className = 'sure'; b.textContent = 'בטוח? לבטל'; return; }
        b.disabled = true;
        await ownerDo('/api/owner/cancel', { id: e.id }, 'הלייב בוטל ונמחק מהלוח.');
      };
      li.append(t, b);
      return li;
    }));
  }
  async function ownerDo(url, body, done) {
    $('liveMsg').textContent = 'שולח לדיסקורד';
    try {
      const d = await postJSON(url, body);
      drawSchedule(d.events);
      drawMine();
      $('liveMsg').textContent = done;
      return true;
    } catch (e) {
      drawMine();
      $('liveMsg').textContent = e.shown || 'אין חיבור לאתר. נסו שוב.';
      if (e.login) { setOwner(false); $('loginMsg').textContent = e.shown; }
      return false;
    }
  }
  $('ownerOpen').onclick = openOwner;
  for (const b of box.querySelectorAll('[data-close]')) b.onclick = () => box.close();
  box.addEventListener('close', () => { if (location.hash === '#owner') history.replaceState(null, '', location.pathname); });
  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('loginMsg').textContent = 'בודק';
    try {
      await postJSON('/api/owner/login', { code: $('ownerCode').value });
      $('loginMsg').textContent = '';
      setOwner(true); openOwner();
    } catch (err) { $('loginMsg').textContent = err.shown || 'אין חיבור לאתר. נסו שוב.'; }
    $('ownerCode').value = '';
  });
  $('liveForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('liveSend').disabled = true;
    const at = new Date($('liveAt').value).getTime();
    const ok = await ownerDo('/api/owner/live', { name: $('liveName').value, about: $('liveAbout').value, at: Number.isNaN(at) ? null : at, hours: Number($('liveHours').value) }, 'הלייב נקבע ומופיע בלוח ובדיסקורד.');
    if (ok) $('liveName').value = $('liveAbout').value = '';
    $('liveSend').disabled = false;
  });
  $('ownerOut').onclick = async () => { try { await postJSON('/api/owner/logout', {}); setOwner(false); box.close(); } catch { $('liveMsg').textContent = 'היציאה לא הצליחה. נסו שוב.'; } };
  const byHash = () => { if (location.hash === '#owner') openOwner(); };
  addEventListener('hashchange', byHash);
  getJSON('/api/owner').then(d => setOwner(d.owner), () => setOwner(false)).then(byHash);

  function countdown() {
    $('count').hidden = nextAt == null;
    if (nextAt == null) return;
    const s = Math.max(0, Math.floor((nextAt - Date.now()) / 1000)), two = x => String(x).padStart(2, '0');
    $('cd').textContent = Math.floor(s / 86400);
    $('ch').textContent = two(Math.floor(s / 3600) % 24);
    $('cm').textContent = two(Math.floor(s / 60) % 60);
    $('cs').textContent = two(s % 60);
    if (!s) $('nextWhen').textContent = 'מתחיל ממש עכשיו';
  }
  setInterval(countdown, 1000);

  async function tick() {
    try {
      const st = await getJSON('/api/state');
      drawLive(st.live);
      drawServer(st.server);
      drawSchedule(st.server.events);
      if (st.hasVideo && $('film').hidden) {
        $('video').poster = 'poster.jpg';
        $('video').src = 'video.mp4';
        $('film').hidden = $('filmLink').hidden = false;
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
  (async function ideasLoop() {
    if (!document.hidden) await loadIdeas();
    setTimeout(ideasLoop, 20_000);
  })();
  (async function loop() {
    if (!document.hidden) await tick();
    setTimeout(loop, POLL);
  })();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
}

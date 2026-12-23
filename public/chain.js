// מצב כהה/בהיר, ושרשרת הפלדה התלת־ממדית שהלוחות תלויים עליה (WebGL2, בלי ספריות)
{
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let wake = () => {};

  // ---------- כהה / בהיר ----------
  const buttons = [...document.querySelectorAll('[data-mode]')];
  function setMode(m) {
    root.dataset.theme = m;
    for (const b of buttons) b.setAttribute('aria-pressed', b.dataset.mode === m);
    try { localStorage.setItem('theme', m); } catch {}
    wake();
  }
  for (const b of buttons) b.addEventListener('click', () => setMode(b.dataset.mode));
  setMode(root.dataset.theme === 'light' ? 'light' : 'dark');

  // ---------- חוליה ----------
  const R = 12, L = 10.5, r = 4.9;            // רדיוס הקשת, חצי הצלע הישרה, עובי הברזל
  const PITCH = 2 * (L + R) - 2 * r - .5;     // המרחק בין חוליה לחוליה
  const DIST = 1300;                          // מרחק המצלמה
  function linkMesh() {
    const N = 72, M = 18, v = [], idx = [], P = 4 * L + 2 * Math.PI * R;
    for (let i = 0; i <= N; i++) {
      let t = i / N * P, x, y, nx, ny;
      if (t < 2 * L) [x, y, nx, ny] = [-L + t, R, 0, 1];
      else if ((t -= 2 * L) < Math.PI * R) { const a = Math.PI / 2 - t / R; [nx, ny] = [Math.cos(a), Math.sin(a)]; x = L + R * nx; y = R * ny; }
      else if ((t -= Math.PI * R) < 2 * L) [x, y, nx, ny] = [L - t, -R, 0, -1];
      else { t -= 2 * L; const a = -Math.PI / 2 - t / R; [nx, ny] = [Math.cos(a), Math.sin(a)]; x = -L + R * nx; y = R * ny; }
      const weld = y < -R + .01 ? 1 + .13 * Math.exp(-(x * x) / 3) : 1; // תפר ריתוך, כמו בשרשרת אמיתית
      for (let j = 0; j <= M; j++) {
        const a = j / M * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
        v.push(x + nx * c * r * weld, y + ny * c * r * weld, s * r * weld, nx * c, ny * c, s);
        if (i < N && j < M) { const k = i * (M + 1) + j; idx.push(k, k + M + 1, k + 1, k + 1, k + M + 1, k + M + 2); }
      }
    }
    return { v: new Float32Array(v), idx: new Uint16Array(idx) };
  }

  const VS = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec3 n;
  layout(location=2) in vec3 iC; layout(location=3) in vec3 iT; layout(location=4) in vec3 iN; layout(location=5) in float iS;
  uniform vec2 uRes; uniform vec2 uMid; uniform float uK;
  out vec3 vW, vN, vL; out float vS;
  void main(){
    vec3 B=cross(iT,iN);
    vW=iC+(iT*p.x+iN*p.y+B*p.z)*uK; vN=iT*n.x+iN*n.y+B*n.z; vL=p; vS=iS;
    float w=1.-vW.z/${DIST}.;
    vec2 q=(vW.xy-uMid)*2./uRes;
    gl_Position=vec4(q.x,-q.y,-vW.z/600.*w,w);
  }`;
  const FS = `#version 300 es
  precision highp float;
  in vec3 vW, vN, vL; in float vS; out vec4 o;
  uniform vec2 uMid, uLight; uniform float uSide, uDay;
  float h(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
  float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
    return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
  // תאורת סטודיו: קופסאות אור שמשתקפות בפלדה
  float box(vec3 d,vec3 c,vec2 s,float b){
    vec3 f=normalize(c),u=normalize(cross(vec3(0,1,.01),f)),v=cross(f,u);float t=dot(d,f);if(t<=0.)return 0.;
    vec2 q=abs(vec2(dot(d,u),dot(d,v))/t);
    return smoothstep(s.x+b,s.x-b,q.x)*smoothstep(s.y+b,s.y-b,q.y);}
  float env(vec3 d,float b){
    vec3 l=vec3(uLight*.55,0.);float up=-d.y;
    float e=mix(.035,.15,smoothstep(-.3,1.,up))+.05*smoothstep(.12+b,0.,abs(up+.05));
    e+=uDay*(.16+.42*smoothstep(-.7,.8,up));
    e+=4.6*box(d,vec3(-.25,-1.,.55)+l,vec2(.85,.24),.05+b);
    e+=2.3*box(d,vec3(-1.,-.1,.42)+l,vec2(.17,.95),.04+b);
    e+=1.5*box(d,vec3(1.,.2,.16)+l,vec2(.1,.8),.04+b);
    e+=.55*box(d,vec3(.2,1.,.35),vec2(.9,.16),.1+b);
    return e;}
  void main(){
    if(vW.z*uSide<0.)discard;
    vec3 q=vL+vS*7.3;
    float wear=ns(q*.55)*.6+ns(q*1.7)*.4, fine=ns(q*vec3(3.,9.,9.));
    vec3 N=normalize(normalize(vN)+(vec3(ns(q*1.1),ns(q*1.1+9.),ns(q*1.1+21.))-.5)*.07+(fine-.5)*.035);
    vec3 V=normalize(vec3(uMid-vW.xy,${DIST}.-vW.z));
    float nv=max(dot(N,V),0.);
    vec3 d=reflect(-V,N);
    float b=.05+.2*wear*wear;
    float c=env(d,b)*.8+env(normalize(d+N*.5),.55)*.2;
    c*=mix(.62,1.,pow(1.-nv,5.))*(.84+.2*wear);
    // הצללה היכן שהחוליה השכנה נוגעת
    float a=1.;
    for(float s=-1.;s<2.;s+=2.) a*=mix(.1,1.,smoothstep(${(r * .8).toFixed(2)},${(r * 2.7).toFixed(2)},distance(vL,vec3(s*${(L + R - 2 * r).toFixed(2)},0.,0.))));
    a*=mix(1.,.72,smoothstep(.62,.85,ns(q*.8+40.)));  // כתמי שימוש
    c*=a;
    c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
    c=pow(clamp(c,0.,1.),1./2.2);
    o=vec4(vec3(c)*vec3(.985,.99,1.),1.);
  }`;
  // צל רך שהשרשרת מטילה על הלוח
  const SV = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec2 e; uniform vec2 uRes,uMid; out vec2 vE;
  void main(){vE=e;vec2 q=(p.xy-uMid)*2./uRes;gl_Position=vec4(q.x,-q.y,.9,1.);}`;
  const SF = `#version 300 es
  precision highp float; in vec2 vE; out vec4 o; uniform float uDay;
  void main(){float a=exp(-vE.x*vE.x*4.5)*vE.y*mix(.75,.34,uDay);o=vec4(0,0,0,a*smoothstep(1.,.8,abs(vE.x)));}`;

  const mesh = linkMesh();
  function layer(host, side) {
    const cv = host.querySelector('canvas');
    const gl = cv.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) return null;
    const prog = (v, f) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
        const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      }
      gl.linkProgram(p);
      return { p, u: n => gl.getUniformLocation(p, n) };
    };
    const metal = prog(VS, FS), shade = prog(SV, SF);
    const attr = (loc, n, stride, off, div) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(loc, div); };
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, mesh.v, gl.STATIC_DRAW);
    attr(0, 3, 6, 0, 0); attr(1, 3, 6, 3, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    const inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    attr(2, 3, 10, 0, 1); attr(3, 3, 10, 3, 1); attr(4, 3, 10, 6, 1); attr(5, 1, 10, 9, 1);
    const svao = gl.createVertexArray(); gl.bindVertexArray(svao);
    const sbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sbuf); attr(0, 3, 5, 0, 0); attr(1, 2, 5, 3, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let shadowN = 0;
    return {
      cv,
      size(w, h, dpr) { cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + 'px'; gl.viewport(0, 0, cv.width, cv.height); },
      shadow(data) { shadowN = data.length / 5; gl.bindBuffer(gl.ARRAY_BUFFER, sbuf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); },
      draw(f, data, count) {
        cv.style.transform = `translateY(${f.top}px)`;
        gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (side > 0 && shadowN) {
          gl.disable(gl.DEPTH_TEST); gl.useProgram(shade.p); gl.bindVertexArray(svao);
          gl.uniform2f(shade.u('uRes'), f.w, f.h); gl.uniform2f(shade.u('uMid'), f.w / 2, f.mid); gl.uniform1f(shade.u('uDay'), f.day);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, shadowN);
        }
        gl.enable(gl.DEPTH_TEST); gl.useProgram(metal.p); gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 10), gl.DYNAMIC_DRAW);
        gl.uniform2f(metal.u('uRes'), f.w, f.h); gl.uniform2f(metal.u('uMid'), f.w / 2, f.mid);
        gl.uniform2f(metal.u('uLight'), f.lx, f.ly); gl.uniform1f(metal.u('uSide'), side);
        gl.uniform1f(metal.u('uDay'), f.day); gl.uniform1f(metal.u('uK'), f.k);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.idx.length, gl.UNSIGNED_SHORT, 0, count);
      },
    };
  }

  let layers = null;
  try {
    const a = layer(document.getElementById('back'), -1), b = a && layer(document.getElementById('front'), 1);
    if (b) layers = [a, b];
  } catch (e) { console.warn('השרשרת לא נטענה:', e.message); }

  const slabs = [...document.querySelectorAll('.slab')];
  if (layers) {
    root.classList.add('gl');
    for (const s of slabs) for (const k of ['in', 'out']) {
      const e = document.createElement('span');
      e.className = `eye ${k} ${s.dataset[k]}`;
      s.append(e);
    }

    // ---------- המסלול: יורד לפני הלוח, נכנס בטבעת, עובר מאחור ויוצא למטה ----------
    let K = 1.25, path = [], total = 0, W = 0, H = 0, PAD = 260;
    const STEP = 7;
    function build() {
      W = root.clientWidth;
      const small = W <= 720, sy = scrollY;
      const grow = parseFloat(getComputedStyle(root).fontSize) / 16; // השרשרת גדלה עם המסך
      K = small ? .86 : 1.25 * grow;
      const inset = parseFloat(getComputedStyle(slabs[0].querySelector('.eye.in')).top);
      const lift = (R + r) * K + 5, box = slabs.filter(s => !s.hidden).map(s => {
        const q = s.getBoundingClientRect(), x = side => side === 'r' ? q.right - inset : q.left + inset;
        return { t: q.top + sy, b: q.bottom + sy, ix: x(s.dataset.in), ox: x(s.dataset.out) };
      });
      const pts = [[box[0].ix - W * .22, -190, 120], [box[0].ix - 30, -40, 80]];
      box.forEach((p, i) => {
        const dir = Math.sign(p.ox - p.ix) || 1, a = p.t + inset, z = p.b - inset;
        pts.push([p.ix, p.t - 14, lift + 4], [p.ix, a - 17, lift], [p.ix, a, 0], [p.ix + dir * 3, a + 6, -lift], [p.ix + dir * 34, a + 50, -lift * 2]);
        pts.push([(p.ix + p.ox) / 2 - dir * W * .1, (a + z) / 2 - 30, -95], [(p.ix + p.ox) / 2 + dir * W * .1, (a + z) / 2 + 40, -95]);
        pts.push([p.ox - dir * 34, z - 50, -lift * 2], [p.ox - dir * 3, z - 6, -lift], [p.ox, z, 0], [p.ox, z + 17, lift], [p.ox, p.b + 16, lift + 4]);
        const n = box[i + 1];
        if (n) {
          const g = n.t - p.b, far = Math.abs(n.ix - p.ox) > 100;
          if (far) pts.push([p.ox + (n.ix - p.ox) * .3, p.b + g * .56, 62], [p.ox + (n.ix - p.ox) * .7, p.b + g * .6, 62]); // צניחה טבעית
        } else { const e = p.ox < W / 2 ? 1 : -1; pts.push([p.ox + e * 60, p.b + 130, 70], [p.ox + e * W * .3, p.b + 420, 90]); }
      });
      // Catmull-Rom צנטריפטלי, ואז דגימה במרחקים שווים
      const raw = [], mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
      const d = (a, b) => Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])) || 1e-3;
      for (let i = 0; i < pts.length - 1; i++) {
        const p1 = pts[i], p2 = pts[i + 1], p0 = pts[i - 1] || mix(p1, p2, -1), p3 = pts[i + 2] || mix(p2, p1, -1);
        const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), n = Math.ceil(d(p1, p2) ** 2 / 3);
        for (let j = 0; j < n; j++) {
          const t = t1 + (t2 - t1) * j / n;
          const A = mix(p0, p1, t / t1), B = mix(p1, p2, (t - t1) / (t2 - t1)), C = mix(p2, p3, (t - t2) / (t3 - t2));
          raw.push(mix(mix(A, B, t / t2), mix(B, C, (t - t1) / (t3 - t1)), (t - t1) / (t2 - t1)));
        }
      }
      path = [raw[0]]; let need = STEP;
      for (let i = 1; i < raw.length; i++) {
        let a = raw[i - 1]; const b = raw[i];
        let len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        while (len >= need) { a = mix(a, b, need / len); path.push(a); len -= need; need = STEP; }
        need -= len;
      }
      total = (path.length - 1) * STEP;
      // מסגרת שנעה לאורך המסלול בלי להסתובב סביב עצמה
      let N = [.55, 0, .84];
      const sh = [];
      path.forEach((p, i) => {
        const q = path[Math.min(i + 1, path.length - 1)], o = path[Math.max(i - 1, 0)];
        const T = norm([q[0] - o[0], q[1] - o[1], q[2] - o[2]]), k = dot(N, T);
        N = norm(N.map((v, j) => v - T[j] * k)); p.N = N;
        const m = Math.hypot(T[0], T[1]) || 1, w = 34 * K, x = p[0] + p[2] * .3, y = p[1] + 6 + p[2] * .55;
        const al = p[2] > 0 ? Math.min(1, p[2] / 14) * Math.max(.25, 1 - p[2] / 110) : 0;
        for (const s of [-1, 1]) sh.push(x - T[1] / m * w * s, y + T[0] / m * w * s, 0, s, al);
      });
      layers[1].shadow(new Float32Array(sh));
      H = innerHeight + PAD * 2;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      for (const l of layers) l.size(W, H, dpr);
      data = new Float32Array((Math.ceil(total / (PITCH * K)) + 4) * 10);
      wake();
    }
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
    let data = new Float32Array(0);

    // ---------- תנועה: השרשרת נמשכת דרך הטבעות עם הגלילה, ונחה כשלא זזים ----------
    let slide = calm ? 0 : -420, vel = 0, lx = 0, ly = 0, tx = 0, ty = 0, day = root.dataset.theme === 'light' ? 1 : 0, raf = 0;
    const at = (s, out, t) => {
      const f = Math.max(0, Math.min(total - .01, s)) / STEP, i = f | 0, g = f - i, a = path[i], b = path[Math.min(i + 1, path.length - 1)];
      const sw = calm ? 0 : Math.min(1, Math.abs(a[2]) / 45) * Math.max(-14, Math.min(14, vel * 1.1)) * Math.sin(s * .012 + t * .004);
      out[0] = a[0] + (b[0] - a[0]) * g + sw; out[1] = a[1] + (b[1] - a[1]) * g + sw * .3; out[2] = a[2] + (b[2] - a[2]) * g;
      return a.N;
    };
    const A = [0, 0, 0], B = [0, 0, 0], M = [0, 0, 0];
    function frame(t) {
      raf = 0;
      const goal = calm ? 0 : scrollY * .38, dayTo = root.dataset.theme === 'light' ? 1 : 0;
      const step = (goal - slide) * .085;
      slide += step; vel += (step - vel) * .12;
      lx += (tx - lx) * .1; ly += (ty - ly) * .1; day += calm ? dayTo - day : (dayTo - day) * .12;
      const top = scrollY - PAD, mid = scrollY + innerHeight / 2, p = PITCH * K, off = ((slide % (2 * p)) + 2 * p) % (2 * p);
      let n = 0;
      for (let i = -2; (i + 1) * p + off < total; i++) {
        const s = i * p + off;
        if (s < 0) continue;
        const Nn = at(s + p / 2, M, t);
        if (M[1] < top - 120 || M[1] > top + H + 120) continue;
        at(s, A, t); at(s + p, B, t);
        const T = norm([B[0] - A[0], B[1] - A[1], B[2] - A[2]]), k = dot(Nn, T);
        let U = norm([Nn[0] - T[0] * k, Nn[1] - T[1] * k, Nn[2] - T[2] * k]);
        if (i & 1) U = [T[1] * U[2] - T[2] * U[1], T[2] * U[0] - T[0] * U[2], T[0] * U[1] - T[1] * U[0]]; // כל חוליה שנייה ב־90 מעלות
        data.set([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2, ...T, ...U, (i & 7) + 1], n++ * 10);
      }
      const f = { w: W, h: H, top, mid, k: K, lx, ly, day };
      for (const l of layers) l.draw(f, data, n);
      if (Math.abs(goal - slide) > .15 || Math.abs(vel) > .02 || Math.abs(tx - lx) + Math.abs(ty - ly) > .004 || Math.abs(dayTo - day) > .004) wake();
    }
    wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
    addEventListener('scroll', wake, { passive: true });
    addEventListener('pointermove', e => { if (calm) return; tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; wake(); }, { passive: true });
    for (const l of layers) {
      l.cv.addEventListener('webglcontextlost', () => { root.classList.remove('gl'); wake = () => {}; for (const m of layers) m.cv.hidden = true; });
    }
    const ro = new ResizeObserver(build);
    ro.observe(document.body);
    addEventListener('resize', build);
    build();
  }

  // ---------- אור על הזכוכית והטיה תלת־ממדית של השלט ----------
  if (!calm && matchMedia('(hover:hover)').matches) {
    const sign = document.querySelector('.sign');
    addEventListener('pointermove', e => {
      for (const s of slabs) {
        const q = s.getBoundingClientRect();
        if (q.bottom < 0 || q.top > innerHeight) continue;
        s.style.setProperty('--mx', e.clientX - q.left + 'px');
        s.style.setProperty('--my', e.clientY - q.top + 'px');
      }
      sign.style.setProperty('--ry', (e.clientX / innerWidth - .5) * 16 + 'deg');
      sign.style.setProperty('--rx', (.5 - e.clientY / innerHeight) * 12 + 'deg');
    }, { passive: true });
  }
}

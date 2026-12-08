// Visor 3D próprio (WebGL2, sem bibliotecas). Dados: window.MODEL (mm). Rodar, zoom, deslocar, cortar, escolher peça.
(() => {
  const EMPTY = { surfaces: [], elements: [] };
  const M = window.MODEL || window.CONTEXT, C = window.MODEL && window.CONTEXT || EMPTY, cv = document.querySelector('#palco canvas'), ficha = document.querySelector('#ficha');
  const gl = cv.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
  if (!gl) { ficha.textContent = 'Este navegador não suporta WebGL2.'; return; }
  const vs = `#version 300 es
  in vec3 p; uniform mat4 m; uniform float bias; out vec3 w;
  void main(){ w=p; gl_Position=m*vec4(p,1.); gl_Position.z-=bias*gl_Position.w; gl_PointSize=7.; }`;
  const fs = `#version 300 es
  precision highp float; in vec3 w; uniform vec4 cor; uniform vec3 corte; uniform int luz; out vec4 o;
  void main(){
    if(w.x>corte.x||w.y>corte.y||w.z>corte.z) discard;
    vec3 c=cor.rgb;
    if(luz==1){ vec3 n=normalize(cross(dFdx(w),dFdy(w))); c*=.55+.45*abs(dot(n,normalize(vec3(-.55,-.35,.75)))); }
    o=vec4(c*cor.a,cor.a); }`;
  const prog = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
  gl.linkProgram(prog); gl.useProgram(prog);
  const U = n => gl.getUniformLocation(prog, n), um = U('m'), uc = U('cor'), ucut = U('corte'), ul = U('luz'), ub = U('bias');
  gl.enableVertexAttribArray(0);
  const buf = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };

  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const e of [...M.elements, ...C.elements].filter(e => !/SITE/.test(e.l))) for (let i = 0; i < e.v.length; i++) { const k = i % 3, v = e.v[i] / 1000; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }
  const mid = lo.map((v, k) => (v + hi[k]) / 2), size = Math.hypot(...hi.map((v, k) => v - lo[k]));
  const make = (D, ghost) => D.elements.map(e => {
    const pos = new Float32Array(e.v.length); for (let i = 0; i < e.v.length; i++) pos[i] = e.v[i] / 1000 - mid[i % 3];
    return { e, pos, ghost, vb: buf(gl.ARRAY_BUFFER, pos),
      faces: Object.entries(e.f).map(([s, ix]) => ({ s: D.surfaces[s], n: ix.length, ix, b: buf(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix)) })),
      lines: { n: e.e.length, b: buf(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(e.e)) } };
  });
  const items = make(M, false), ghosts = make(C, true), off = new Set(); let casa = true;

  // marcas nas peças pequenas das especialidades, visíveis através das paredes
  const small = ghosts.length ? items.map(it => { const c = [0, 1, 2].map(k => it.pos.filter((_, i) => i % 3 === k)), d = c.map(a => Math.max(...a) - Math.min(...a));
    return Math.hypot(...d) < .6 ? { it, p: buf(gl.ARRAY_BUFFER, new Float32Array(c.map((a, k) => Math.min(...a) + d[k] / 2))) } : null; }).filter(Boolean) : [];
  let hip = 'B', az, el, dist, tgt, cut = [1, 1, 1], sel = null, mvp, eye, basis, queued = false;
  const VIEWS = { iso: [-2.35, +(cv.dataset.el || .35)], frente: [Math.PI, 0], lado: [-Math.PI / 2, 0], cima: [Math.PI, 1.55] };
  const view = n => { [az, el] = VIEWS[n]; tgt = [0, 0, 0]; dist = size * 1.75; draw(); };
  const shown = it => (it.e.g === 'C' || it.e.g === hip) && !off.has(it.e.l);
  const limit = () => cut.map((f, k) => f >= 1 ? 1e6 : lo[k] + (hi[k] - lo[k]) * f - mid[k]);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
  const F = 1 / Math.tan(.5 * 35 * Math.PI / 180);

  function camera() {
    const d = [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)];
    eye = tgt.map((v, k) => v + d[k] * dist);
    const f = d.map(v => -v), r = norm(cross(f, [0, 0, 1])), u = cross(r, f), asp = cv.width / cv.height;
    basis = { f, r, u, asp };
    const n = Math.max(.02, dist / 20), far = dist + size * 3, A = (far + n) / (n - far), B = 2 * far * n / (n - far);
    const V = [[...r, -dot(r, eye)], [...u, -dot(u, eye)], [...d, -dot(d, eye)], [0, 0, 0, 1]];
    const P = [[F / asp, 0, 0, 0], [0, F, 0, 0], [0, 0, A, B], [0, 0, -1, 0]];
    mvp = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) mvp[j * 4 + i] = P[i].reduce((s, v, k) => s + v * V[k][j], 0);
  }
  function draw() { if (!queued) { queued = true; requestAnimationFrame(render); } }
  function render() {
    queued = false;
    const dpr = Math.min(devicePixelRatio, 2), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    camera(); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.uniformMatrix4fv(um, false, mvp); gl.uniform3fv(ucut, limit());
    const bind = it => { gl.bindBuffer(gl.ARRAY_BUFFER, it.vb); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); };
    if (casa && ghosts.length) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.uniform1i(ul, 1); gl.uniform1f(ub, 0);
      gl.uniform4f(uc, .55, .55, .58, .025);
      for (const it of ghosts) { bind(it); for (const f of it.faces) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, f.b); gl.drawElements(gl.TRIANGLES, f.n, gl.UNSIGNED_INT, 0); } }
      gl.uniform1i(ul, 0); gl.uniform4f(uc, .4, .4, .43, .07);
      for (const it of ghosts) { bind(it); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, it.lines.b); gl.drawElements(gl.LINES, it.lines.n, gl.UNSIGNED_INT, 0); }
      gl.depthMask(true); gl.disable(gl.BLEND); }
    for (const glass of [false, true]) {
      if (glass) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
      gl.uniform1i(ul, 1); gl.uniform1f(ub, 0);
      for (const it of items.filter(shown)) { bind(it);
        for (const f of it.faces) { if ((f.s[3] > 0) !== glass) continue;
          const pale = ghosts.length && Math.min(...f.s.slice(0, 3)) > .6;
          const c = it === sel ? [.95, .55, .15] : pale ? [.12, .38, .75] : f.s.slice(0, 3);
          gl.uniform4f(uc, c[0], c[1], c[2], glass ? .35 : 1);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, f.b); gl.drawElements(gl.TRIANGLES, f.n, gl.UNSIGNED_INT, 0); } }
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
    gl.uniform1i(ul, 0); gl.uniform1f(ub, .00004); gl.uniform4f(uc, .22, .2, .19, 1);
    for (const it of items.filter(shown)) { bind(it); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, it.lines.b); gl.drawElements(gl.LINES, it.lines.n, gl.UNSIGNED_INT, 0); }
    gl.disable(gl.DEPTH_TEST); gl.uniform4f(uc, .85, .3, .1, 1);
    for (const m of small) if (shown(m.it)) { gl.bindBuffer(gl.ARRAY_BUFFER, m.p); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.POINTS, 0, 1); }
  }

  function pick(px, py) {
    const b = cv.getBoundingClientRect(), x = ((px - b.left) / b.width * 2 - 1) * basis.asp / F, y = (1 - (py - b.top) / b.height * 2) / F;
    const d = norm(basis.f.map((v, k) => v + basis.r[k] * x + basis.u[k] * y)), lim = limit();
    let best = 1e9; sel = null;
    for (const it of items.filter(shown)) for (const f of it.faces) for (let i = 0; i < f.n; i += 3) {
      const [a, bb, c] = [0, 1, 2].map(j => it.pos.subarray(f.ix[i + j] * 3, f.ix[i + j] * 3 + 3));
      const e1 = sub(bb, a), e2 = sub(c, a), p = cross(d, e2), det = dot(e1, p); if (Math.abs(det) < 1e-10) continue;
      const s = sub(eye, a), u = dot(s, p) / det, q = cross(s, e1), v = dot(d, q) / det, t = dot(e2, q) / det;
      if (u < 0 || v < 0 || u + v > 1 || t < 0 || t >= best) continue;
      if (eye.some((o, k) => o + d[k] * t > lim[k])) continue;
      best = t; sel = it;
    }
    if (sel) {
      const v = sel.e.v, ext = [0, 1, 2].map(k => { const c = v.filter((_, i) => i % 3 === k); return (Math.max(...c) - Math.min(...c)) / 1000; });
      const mats = [...new Set(sel.faces.map(f => f.s[4]).filter(Boolean))].join(', ');
      ficha.textContent = `${sel.e.id || sel.e.t} · ${mats || 'sem material'} · envolvente ${ext.map(n => n.toFixed(2).replace('.', ',')).join(' × ')} m · camada ${sel.e.l}`;
    } else ficha.textContent = 'Tocar numa peça para ver o que é.';
    draw();
  }

  const zoom = f => { dist = Math.min(size * 5, Math.max(size / 40, dist * f)); draw(); };
  const pan = (dx, dy) => { const k = 2 * dist / F / cv.clientHeight; tgt = tgt.map((v, i) => v - basis.r[i] * dx * k + basis.u[i] * dy * k); draw(); };
  const zoomAt = (f, px, py) => { const b = cv.getBoundingClientRect(), ox = px - b.left - b.width / 2, oy = py - b.top - b.height / 2; pan(-ox * (1 - f), -oy * (1 - f)); zoom(f); };
  const P = new Map(); let moved = 0;
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); moved = P.size > 1 ? 99 : 0; });
  cv.addEventListener('pointermove', e => {
    const o = P.get(e.pointerId); if (!o) return; const n = [e.clientX, e.clientY], dx = n[0] - o[0], dy = n[1] - o[1]; moved += Math.abs(dx) + Math.abs(dy);
    if (P.size === 1) { if (e.buttons & 6 || e.shiftKey) pan(dx, dy); else { az += dx * .008; el = Math.max(-1.5, Math.min(1.55, el + dy * .008)); draw(); } }
    else { const q = [...P].find(([k]) => k !== e.pointerId)[1]; zoomAt((Math.hypot(o[0] - q[0], o[1] - q[1]) || 1) / (Math.hypot(n[0] - q[0], n[1] - q[1]) || 1), (n[0] + q[0]) / 2, (n[1] + q[1]) / 2); pan(dx / 2, dy / 2); }
    P.set(e.pointerId, n);
  });
  cv.addEventListener('pointerup', e => { if (moved < 5 && e.button === 0) pick(e.clientX, e.clientY); P.delete(e.pointerId); });
  cv.addEventListener('pointercancel', e => P.delete(e.pointerId));
  cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(e.deltaY * .0012), e.clientX, e.clientY); }, { passive: false });

  const press = (attr, val) => document.querySelectorAll(`[data-${attr}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset[attr] === val));
  document.querySelectorAll('[data-hip]').forEach(b => b.onclick = () => { hip = b.dataset.hip; sel = null; press('hip', hip); draw(); });
  document.querySelectorAll('[data-vista]').forEach(b => b.onclick = () => view(b.dataset.vista));
  document.querySelectorAll('[data-zoom]').forEach(b => b.onclick = () => zoom(b.dataset.zoom === 'in' ? 1 / 1.35 : 1.35));
  document.querySelectorAll('[data-corte]').forEach(r => r.oninput = () => { cut[+r.dataset.corte] = r.value / 100; draw(); });
  document.querySelector('[data-repor]').onclick = () => { cut = [1, 1, 1]; document.querySelectorAll('[data-corte]').forEach(r => r.value = 100); sel = null; view('iso'); };
  new ResizeObserver(draw).observe(cv);
  const cam = document.querySelector('#camadas');
  if (cam) for (const l of [...new Set(items.map(it => it.e.l))].sort()) {
    const lab = document.createElement('label'), box = document.createElement('input'); box.type = 'checkbox'; box.checked = true;
    box.onchange = () => { box.checked ? off.delete(l) : off.add(l); sel = null; draw(); };
    lab.append(box, ' ' + l.replace(/\.MODEL$/, '')); cam.append(lab);
  }
  const cb = document.querySelector('[data-casa]'); if (cb) cb.onchange = () => { casa = cb.checked; draw(); };
  press('hip', hip); view('iso');
  window.visor = { items, set: o => { if (o.hip) hip = o.hip; if (o.cut) cut = o.cut; if (o.view) view(o.view); draw(); } };
})();

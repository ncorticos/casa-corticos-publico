// Folhas com zoom e arrastamento: tocar numa imagem com data-folha.
(() => {
  const luz = document.createElement('div'); luz.id = 'luz'; luz.hidden = true;
  luz.innerHTML = '<div class="barra"><button data-z="in">+</button><button data-z="out">−</button><button data-z="fit">Ajustar</button><button data-z="x">Fechar</button></div><img alt="">';
  document.body.append(luz);
  const img = luz.querySelector('img'), P = new Map(); let s = 1, x = 0, y = 0, min = .05;
  const put = () => img.style.transform = `translate(${x}px,${y}px) scale(${s})`;
  const fit = () => { s = Math.min(innerWidth / img.naturalWidth, innerHeight / img.naturalHeight); min = s / 2; x = (innerWidth - img.naturalWidth * s) / 2; y = (innerHeight - img.naturalHeight * s) / 2; put(); };
  const zoom = (f, cx = innerWidth / 2, cy = innerHeight / 2) => { const n = Math.min(8, Math.max(min, s * f)); x = cx - (cx - x) * n / s; y = cy - (cy - y) * n / s; s = n; put(); };
  document.addEventListener('click', e => { const a = e.target.closest('[data-folha]'); if (!a) return; e.preventDefault(); luz.hidden = false; img.onload = fit; img.src = a.dataset.folha; if (img.complete) fit(); });
  luz.querySelector('.barra').onclick = e => { const z = e.target.dataset.z; if (z === 'x') luz.hidden = true; else if (z === 'fit') fit(); else if (z) zoom(z === 'in' ? 1.4 : 1 / 1.4); };
  luz.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false });
  luz.addEventListener('pointerdown', e => { if (e.target.closest('.barra')) return; luz.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); });
  luz.addEventListener('pointermove', e => {
    const o = P.get(e.pointerId); if (!o) return; const n = [e.clientX, e.clientY];
    if (P.size === 1) { x += n[0] - o[0]; y += n[1] - o[1]; put(); }
    else { const q = [...P].find(([k]) => k !== e.pointerId)[1]; zoom(Math.hypot(n[0] - q[0], n[1] - q[1]) / (Math.hypot(o[0] - q[0], o[1] - q[1]) || 1), (n[0] + q[0]) / 2, (n[1] + q[1]) / 2); }
    P.set(e.pointerId, n);
  });
  for (const t of ['pointerup', 'pointercancel']) luz.addEventListener(t, e => P.delete(e.pointerId));
  addEventListener('keydown', e => { if (e.key === 'Escape') luz.hidden = true; });
})();

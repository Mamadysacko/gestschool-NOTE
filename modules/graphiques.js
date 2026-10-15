/* ═══════════════════════════════════════════════════════════
   GRAPHIQUES SVG (rapports imprimables) — aucune bibliothèque : le SVG s'imprime, s'exporte en PDF et reste net à toute taille.
   Palette lisible à l'impression (y compris en niveaux de gris) ; chaque graphique a un titre et des valeurs affichées.
═══════════════════════════════════════════════════════════ */

const Graph = (() => {

  const PAL = ['#2563eb', '#f59e0b', '#16a34a', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#64748b'];
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const fmt = v => (v === null || v === undefined || isNaN(v)) ? '' : (Math.round(v * 100) / 100).toString().replace('.', ',');
  const nice = max => { if (!(max > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(max))), n = max / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };

  const cadre = (titre, svg, legende = '') => `<figure class="gr"><figcaption>${esc(titre)}</figcaption>${svg}${legende}</figure>`;
  const legende = items => `<div class="gr-leg">${items.map(i => `<span><i style="background:${i.couleur}"></i>${esc(i.nom)}</span>`).join('')}</div>`;
  const vide = titre => cadre(titre, '<div class="gr-vide">Pas assez de données</div>');

  /** Barres verticales groupées. series : [{ nom, valeurs[], couleur? }] */
  function barres({ titre, labels, series, max, suffixe = '', hauteur = 230 }) {
    if (!labels?.length || !series?.length || series.every(s => s.valeurs.every(v => v === null || v === undefined))) return vide(titre);
    const W = 640, H = hauteur, ml = 46, mr = 10, mt = 18, mb = 56, w = W - ml - mr, h = H - mt - mb;
    const top = max || nice(Math.max(...series.flatMap(s => s.valeurs.map(v => v || 0))));
    const gw = w / labels.length, bw = Math.min(34, (gw * .72) / series.length);
    const col = (s, i) => s.couleur || PAL[i % PAL.length];
    let g = '';
    for (let k = 0; k <= 4; k++) { const y = mt + h - h * k / 4; g += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" stroke="#d1d5db" stroke-width="1"/><text x="${ml - 5}" y="${y + 3}" font-size="12" text-anchor="end" fill="#374151">${fmt(top * k / 4)}</text>`; }
    labels.forEach((l, i) => {
      const x0 = ml + gw * i + (gw - bw * series.length) / 2;
      series.forEach((s, j) => {
        const v = s.valeurs[i]; if (v === null || v === undefined) return;
        const bh = Math.max(0, Math.min(h, h * v / top)), x = x0 + bw * j, y = mt + h - bh;
        g += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${bh.toFixed(1)}" fill="${col(s, j)}" rx="2"/>`;
        g += `<text x="${(x + (bw - 2) / 2).toFixed(1)}" y="${(y - 3).toFixed(1)}" font-size="12" font-weight="700" text-anchor="middle" fill="#111">${fmt(v)}${suffixe}</text>`;
      });
      g += `<text x="${(ml + gw * i + gw / 2).toFixed(1)}" y="${H - mb + 14}" font-size="12.5" text-anchor="middle" fill="#111">${esc(cut(l, labels.length > 8 ? 9 : 16))}</text>`;
    });
    g += `<line x1="${ml}" x2="${W - mr}" y1="${mt + h}" y2="${mt + h}" stroke="#111"/>`;
    return cadre(titre, `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titre)}">${g}</svg>`, series.length > 1 ? legende(series.map((s, i) => ({ nom: s.nom, couleur: col(s, i) }))) : '');
  }

  /** Barres horizontales : items [{ label, valeur, couleur? }] */
  function barresH({ titre, items, max, suffixe = '' }) {
    items = (items || []).filter(i => i.valeur !== null && i.valeur !== undefined);
    if (!items.length) return vide(titre);
    const W = 640, rh = 28, ml = 170, mr = 56, mt = 8, H = mt * 2 + rh * items.length, top = max || nice(Math.max(...items.map(i => i.valeur)));
    let g = '';
    items.forEach((it, i) => {
      const y = mt + i * rh, bw = Math.max(1, (W - ml - mr) * it.valeur / top);
      g += `<text x="${ml - 6}" y="${y + 18}" font-size="12.5" text-anchor="end" fill="#111">${esc(cut(it.label, 24))}</text>
        <rect x="${ml}" y="${y + 3}" width="${bw.toFixed(1)}" height="${rh - 7}" fill="${it.couleur || PAL[0]}" rx="2"/>
        <text x="${(ml + bw + 5).toFixed(1)}" y="${y + 18}" font-size="12.5" font-weight="700" fill="#111">${fmt(it.valeur)}${suffixe}</text>`;
    });
    return cadre(titre, `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titre)}">${g}</svg>`);
  }

  /** Anneau : parts [{ label, valeur, couleur? }] */
  function donut({ titre, parts }) {
    parts = (parts || []).filter(p => p.valeur > 0);
    const tot = parts.reduce((s, p) => s + p.valeur, 0);
    if (!tot) return vide(titre);
    const W = 640, H = 210, cx = 150, cy = 105, R = 80, r = 48;
    let a0 = -Math.PI / 2, g = '';
    if (parts.length === 1) g += `<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="${parts[0].couleur || PAL[0]}" stroke-width="${R - r}"/>`;
    else parts.forEach((p, i) => {
      const a1 = a0 + p.valeur / tot * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0, c = p.couleur || PAL[i % PAL.length];
      const pt = (rad, a) => `${(cx + rad * Math.cos(a)).toFixed(2)} ${(cy + rad * Math.sin(a)).toFixed(2)}`;
      g += `<path d="M ${pt(R, a0)} A ${R} ${R} 0 ${big} 1 ${pt(R, a1)} L ${pt(r, a1)} A ${r} ${r} 0 ${big} 0 ${pt(r, a0)} Z" fill="${c}" stroke="#fff" stroke-width="1.5"/>`;
      a0 = a1;
    });
    g += `<text x="${cx}" y="${cy - 2}" font-size="28" font-weight="800" text-anchor="middle" fill="#111">${tot}</text><text x="${cx}" y="${cy + 16}" font-size="12" text-anchor="middle" fill="#374151">au total</text>`;
    parts.forEach((p, i) => {
      const y = 40 + i * 28, c = p.couleur || PAL[i % PAL.length];
      g += `<rect x="290" y="${y - 10}" width="13" height="13" fill="${c}" rx="2"/><text x="310" y="${y + 1}" font-size="13" fill="#111">${esc(cut(p.label, 30))} — <tspan font-weight="800">${p.valeur}</tspan> (${Math.round(p.valeur / tot * 100)} %)</text>`;
    });
    return cadre(titre, `<svg viewBox="0 0 ${W} ${Math.max(H, 40 + parts.length * 28 + 12)}" role="img" aria-label="${esc(titre)}">${g}</svg>`);
  }

  /** Courbes : labels[], series [{ nom, valeurs[], couleur? }] */
  function ligne({ titre, labels, series, max, suffixe = '' }) {
    if (!labels?.length || !series?.length || series.every(s => s.valeurs.every(v => v === null || v === undefined))) return vide(titre);
    const W = 640, H = 230, ml = 46, mr = 24, mt = 20, mb = 46, w = W - ml - mr, h = H - mt - mb;
    const top = max || nice(Math.max(...series.flatMap(s => s.valeurs.map(v => v || 0))));
    const X = i => ml + (labels.length === 1 ? w / 2 : w * i / (labels.length - 1)), Y = v => mt + h - h * v / top;
    let g = '';
    for (let k = 0; k <= 4; k++) { const y = mt + h - h * k / 4; g += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" stroke="#d1d5db"/><text x="${ml - 5}" y="${y + 3}" font-size="12" text-anchor="end" fill="#374151">${fmt(top * k / 4)}</text>`; }
    labels.forEach((l, i) => { g += `<text x="${X(i)}" y="${H - mb + 15}" font-size="12.5" text-anchor="middle" fill="#111">${esc(cut(l, 16))}</text>`; });
    series.forEach((s, j) => {
      const c = s.couleur || PAL[j % PAL.length], pts = s.valeurs.map((v, i) => v === null || v === undefined ? null : [X(i), Y(v), v]);
      const path = pts.filter(Boolean).map((p, i) => `${i ? 'L' : 'M'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
      g += `<path d="${path}" fill="none" stroke="${c}" stroke-width="2.2"/>`;
      pts.filter(Boolean).forEach(p => { g += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.4" fill="${c}"/><text x="${p[0].toFixed(1)}" y="${(p[1] - 7).toFixed(1)}" font-size="12" font-weight="700" text-anchor="middle" fill="#111">${fmt(p[2])}${suffixe}</text>`; });
    });
    return cadre(titre, `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titre)}">${g}</svg>`, series.length > 1 ? legende(series.map((s, i) => ({ nom: s.nom, couleur: s.couleur || PAL[i % PAL.length] }))) : '');
  }

  /** Histogramme de moyennes : valeurs[] sur un barème → tranches égales */
  function histogramme({ titre, valeurs, bareme, tranches = 10, seuil }) {
    const v = (valeurs || []).filter(x => x !== null && x !== undefined);
    if (!v.length) return vide(titre);
    const pas = bareme / tranches, cnt = new Array(tranches).fill(0);
    v.forEach(x => { cnt[Math.min(tranches - 1, Math.floor(x / pas + 1e-9))]++; });
    const labels = cnt.map((_, i) => `${fmt(i * pas)}–${fmt((i + 1) * pas)}`);
    return barres({ titre, labels, series: [{ nom: 'Élèves', valeurs: cnt, couleur: '#2563eb' }], hauteur: 220 });
  }

  const CSS = `
    .rep .gr-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; margin: 10px 0 6px; }
    .rep .gr-grid.un { grid-template-columns: 1fr; }
    .rep figure.gr { margin: 0; border: 1px solid #9ca3af; border-radius: 4px; padding: 6px 8px 4px; break-inside: avoid; page-break-inside: avoid; background: #fff; }
    .rep figure.gr figcaption { font: 700 12.5px Arial, sans-serif; text-align: center; margin-bottom: 2px; color: #111; }
    .rep figure.gr svg { width: 100%; height: auto; display: block; }
    .rep .gr-leg { display: flex; flex-wrap: wrap; gap: 4px 14px; justify-content: center; font: 10.5px Arial, sans-serif; margin-top: 2px; }
    .rep .gr-leg i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
    .rep .gr-vide { font: italic 11px Arial, sans-serif; color: #6b7280; text-align: center; padding: 26px 0; }
    .rep h2.gr-t { font-size: 12.5px; text-align: center; margin: 12px 0 2px; text-transform: uppercase; break-after: avoid; }`;

  return { barres, barresH, donut, ligne, histogramme, CSS, PAL };
})();

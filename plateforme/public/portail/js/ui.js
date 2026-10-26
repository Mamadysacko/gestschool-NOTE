// Outils d'interface : échappement, formats, tableaux paginés et triables, fenêtres, notifications, graphiques SVG,
// exports CSV (protégés contre l'injection de formules).

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const enDate = (v) => (v == null ? null : typeof v.toDate === 'function' ? v.toDate() : v instanceof Date ? v : new Date(v));
export const ms = (v) => enDate(v)?.getTime() ?? 0;
export const jour = (v) => { const d = enDate(v); return d ? d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'; };
export const dateHeure = (v) => { const d = enDate(v); return d ? d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'; };
export const iso = (d) => new Date(d).toISOString().slice(0, 10);
export const nombre = (n) => new Intl.NumberFormat('fr-FR').format(n || 0);
export const montant = (n, devise = 'GNF') => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: devise === 'GNF' || devise === 'XOF' ? 0 : 2 }).format(n || 0)} ${devise}`;
export function depuis(v) {
  const t = ms(v);
  if (!t) return 'jamais';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'à l’instant';
  if (m < 60) return `il y a ${m} min`;
  if (m < 1440) return `il y a ${Math.round(m / 60)} h`;
  return `il y a ${Math.round(m / 1440)} j`;
}
export const pastille = (texte, ton = 'neutre') => `<span class="pastille p-${ton}">${esc(texte)}</span>`;
export function comparerVersions(a, b) {
  const pa = String(a || '0').split('.').map(Number), pb = String(b || '0').split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
}

/* ── Notifications ── */
export function notifier(texte, ton = 'info') {
  const n = document.createElement('div');
  n.className = `notification ${ton}`;
  n.textContent = texte;
  $('#notifications').appendChild(n);
  setTimeout(() => n.remove(), ton === 'ko' ? 9000 : 5000);
}

/* ── Fenêtre modale ── */
let fermeture = null;
export function fenetre(titre, html, { surFermeture } = {}) {
  $('#fenetre-titre').textContent = titre;
  $('#fenetre-corps').innerHTML = html;
  $('#fenetre').hidden = false;
  fermeture = surFermeture || null;
  setTimeout(() => $('#fenetre-corps input, #fenetre-corps select, #fenetre-corps textarea, #fenetre-corps button')?.focus(), 30);
  return $('#fenetre-corps');
}
export function fermerFenetre() {
  $('#fenetre').hidden = true;
  $('#fenetre-corps').innerHTML = '';
  const f = fermeture; fermeture = null; f?.();
}
$('#fenetre-fermer').addEventListener('click', fermerFenetre);
$('#fenetre').addEventListener('click', (e) => { if (e.target.id === 'fenetre') fermerFenetre(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#fenetre').hidden) fermerFenetre(); });

// Formulaire dans une fenêtre. Sans « envoyer » : résout avec les valeurs saisies (null si fermée).
// Avec « envoyer(valeurs) » : la fenêtre reste ouverte et affiche l'erreur tant que l'envoi échoue ; résout avec le
// résultat de l'envoi réussi (null si l'utilisateur ferme).
export function formulaire(titre, champs, { valider = 'Enregistrer', avertissement = '', envoyer } = {}) {
  return new Promise((resolve) => {
    const html = `${avertissement ? `<p class="avertissement">${avertissement}</p>` : ''}<form class="formulaire" id="form-fenetre" novalidate>
      ${champs.map((c) => {
        const attr = `name="${c.nom}" ${c.requis ? 'required' : ''} ${c.min !== undefined ? `min="${c.min}"` : ''} ${c.max !== undefined ? `max="${c.max}"` : ''}`;
        if (c.type === 'select') return `<label class="${c.plein ? 'plein' : ''}">${esc(c.libelle)}<select ${attr}>${c.options.map(([v, l]) => `<option value="${esc(v)}" ${String(c.valeur ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
        if (c.type === 'textarea') return `<label class="plein">${esc(c.libelle)}<textarea ${attr} rows="${c.lignes || 3}">${esc(c.valeur ?? '')}</textarea></label>`;
        if (c.type === 'case') return `<label class="case ${c.plein ? 'plein' : ''}"><input type="checkbox" name="${c.nom}" ${c.valeur ? 'checked' : ''}> ${esc(c.libelle)}</label>`;
        return `<label class="${c.plein ? 'plein' : ''}">${esc(c.libelle)}<input type="${c.type || 'text'}" ${attr} value="${esc(c.valeur ?? '')}" ${c.placeholder ? `placeholder="${esc(c.placeholder)}"` : ''} ${c.pas ? `step="${c.pas}"` : ''}></label>`;
      }).join('')}
      <p class="message plein" id="form-message" role="alert"></p>
      <div class="actions plein"><button class="btn primaire" type="submit">${esc(valider)}</button><button class="btn" type="button" id="form-annuler">Annuler</button></div>
    </form>`;
    let fini = false;
    const corps = fenetre(titre, html, { surFermeture: () => { if (!fini) { fini = true; resolve(null); } } });
    const form = $('#form-fenetre', corps);
    $('#form-annuler', corps).onclick = fermerFenetre;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const v = {};
      champs.forEach((c) => {
        const el = form.elements[c.nom];
        v[c.nom] = c.type === 'case' ? el.checked : c.type === 'number' ? (el.value === '' ? undefined : Number(el.value)) : el.value.trim() || undefined;
      });
      if (!envoyer) { fini = true; fermerFenetre(); resolve(v); return; }
      const bouton = form.querySelector('[type=submit]');
      bouton.disabled = true;
      try {
        const r = await envoyer(v);
        fini = true;
        if (!$('#fenetre').hidden) fermerFenetre();
        resolve(r ?? true);
      } catch (err) {
        bouton.disabled = false;
        if (document.body.contains(form)) $('#form-message', corps).textContent = err.message;
        else { notifier(err.message, 'ko'); fini = true; resolve(null); }
      }
    };
  });
}

// Confirmation (avec motif facultatif) ; « envoyer » reçoit { motif }
export function confirmer(titre, texte, { valider = 'Confirmer', motif = false, envoyer } = {}) {
  return formulaire(titre, motif ? [{ nom: 'motif', libelle: 'Motif (obligatoire, journalisé)', type: 'textarea', requis: true }] : [], { valider, avertissement: texte, envoyer });
}

/* ── Tableau : recherche, filtres, tri, pagination, export ── */
// L'état (recherche, tri, page, filtres) est conservé par « cle » : les mises à jour temps réel ne l'effacent pas.
const ETATS_TABLEAUX = new Map();
export function tableau(conteneur, { cle, colonnes, lignes, parPage = 15, recherche = true, filtres = [], surClic, exporter, vide = 'Aucun élément.' }) {
  const id = cle || colonnes.map((c) => c.titre).join('|');
  const etat = ETATS_TABLEAUX.get(id) || { q: '', tri: null, sens: 1, page: 0, filtres: {} };
  ETATS_TABLEAUX.set(id, etat);
  const avaitFocus = document.activeElement?.dataset?.tableau === id;
  conteneur.innerHTML = `<div class="outils">
      ${recherche ? `<input type="search" placeholder="Filtrer…" aria-label="Filtrer le tableau" data-q data-tableau="${esc(id)}" value="${esc(etat.q)}">` : ''}
      ${filtres.map((f, i) => `<select data-f="${i}" aria-label="${esc(f.libelle)}"><option value="">${esc(f.libelle)} : tous</option>${f.options.map(([v, l]) => `<option value="${esc(v)}" ${etat.filtres[i] === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`).join('')}
      ${exporter ? '<button class="btn petit" data-export type="button">Exporter (CSV)</button>' : ''}
      <span class="note" data-compte></span></div>
    <div class="table-defile"><table><thead><tr>${colonnes.map((c, i) => `<th data-c="${i}" scope="col">${esc(c.titre)}</th>`).join('')}</tr></thead><tbody></tbody></table></div>
    <div class="pagination"><button class="btn petit" data-prec type="button">‹ Précédent</button><span data-pages></span><button class="btn petit" data-suiv type="button">Suivant ›</button></div>`;
  const filtrees = () => {
    let l = lignes();
    filtres.forEach((f, i) => { const v = etat.filtres[i]; if (v) l = l.filter((x) => f.test(x, v)); });
    if (etat.q) {
      const q = etat.q.toLowerCase();
      l = l.filter((x) => colonnes.some((c) => String(c.texte ? c.texte(x) : c.valeur?.(x) ?? '').toLowerCase().includes(q)));
    }
    if (etat.tri !== null) {
      const c = colonnes[etat.tri];
      const cle = c.tri || c.valeur || c.texte;
      l = [...l].sort((a, b) => { const x = cle(a), y = cle(b); return (x > y ? 1 : x < y ? -1 : 0) * etat.sens; });
    }
    return l;
  };
  const rendre = () => {
    const l = filtrees();
    const pages = Math.max(1, Math.ceil(l.length / parPage));
    etat.page = Math.min(etat.page, pages - 1);
    const vue = l.slice(etat.page * parPage, etat.page * parPage + parPage);
    $('tbody', conteneur).innerHTML = vue.length ? vue.map((x, i) => `<tr data-i="${etat.page * parPage + i}" ${surClic ? 'class="cliquable" tabindex="0"' : ''}>${colonnes.map((c) => `<td>${c.html ? c.html(x) : esc(c.texte ? c.texte(x) : c.valeur(x))}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${colonnes.length}" class="vide">${esc(vide)}</td></tr>`;
    $('[data-pages]', conteneur).textContent = `Page ${etat.page + 1} / ${pages}`;
    $('[data-compte]', conteneur).textContent = `${l.length} élément(s)`;
    $('[data-prec]', conteneur).disabled = etat.page === 0;
    $('[data-suiv]', conteneur).disabled = etat.page >= pages - 1;
    $$('th', conteneur).forEach((th, i) => th.setAttribute('aria-sort', etat.tri === i ? (etat.sens > 0 ? 'ascending' : 'descending') : 'none'));
    if (surClic) $$('tbody tr[data-i]', conteneur).forEach((tr) => {
      const x = l[Number(tr.dataset.i)];
      tr.onclick = () => surClic(x);
      tr.onkeydown = (e) => { if (e.key === 'Enter') surClic(x); };
    });
  };
  $('[data-q]', conteneur)?.addEventListener('input', (e) => { etat.q = e.target.value; etat.page = 0; rendre(); });
  $$('[data-f]', conteneur).forEach((s) => s.addEventListener('change', () => { etat.filtres[s.dataset.f] = s.value; etat.page = 0; rendre(); }));
  $$('th', conteneur).forEach((th) => th.addEventListener('click', () => { const i = Number(th.dataset.c); etat.sens = etat.tri === i ? -etat.sens : 1; etat.tri = i; rendre(); }));
  $('[data-prec]', conteneur).onclick = () => { etat.page -= 1; rendre(); };
  $('[data-suiv]', conteneur).onclick = () => { etat.page += 1; rendre(); };
  $('[data-export]', conteneur)?.addEventListener('click', () => exporterCsv(exporter, colonnes, filtrees()));
  rendre();
  if (avaitFocus) { const q = $('[data-q]', conteneur); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  return { rendre };
}

// CSV : séparateur « ; », BOM UTF-8, cellules commençant par = + - @ neutralisées
export function exporterCsv(nom, colonnes, lignes) {
  const cellule = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [colonnes.map((c) => cellule(c.titre)).join(';'), ...lignes.map((x) => colonnes.map((c) => cellule(c.texte ? c.texte(x) : c.valeur?.(x))).join(';'))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${nom}-${iso(Date.now())}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ── Graphiques SVG (infobulles, clic) ── */
const bulle = $('#infobulle');
function brancherInfobulles(svg, surClic) {
  $$('[data-info]', svg).forEach((el) => {
    el.addEventListener('mousemove', (e) => { bulle.textContent = el.dataset.info; bulle.hidden = false; bulle.style.left = `${e.clientX + 12}px`; bulle.style.top = `${e.clientY - 28}px`; });
    el.addEventListener('mouseleave', () => { bulle.hidden = true; });
    if (surClic) { el.style.cursor = 'pointer'; el.addEventListener('click', () => surClic(el.dataset.cle)); }
  });
}
const COULEURS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)'];

export function barres(conteneur, donnees, { format = nombre, surClic, hauteur = 220, couleur = 'var(--s1)' } = {}) {
  if (!donnees.length || donnees.every((d) => !d.valeur)) { conteneur.innerHTML = '<p class="vide">Aucune donnée sur la période.</p>'; return; }
  const L = Math.max(320, donnees.length * 46), H = hauteur, m = { h: 10, b: 38, g: 8, d: 8 };
  const max = Math.max(...donnees.map((d) => d.valeur)) || 1;
  const larg = (L - m.g - m.d) / donnees.length;
  const svg = `<svg viewBox="0 0 ${L} ${H}" role="img" aria-label="Graphique en barres">
    <line class="axe" x1="${m.g}" x2="${L - m.d}" y1="${H - m.b}" y2="${H - m.b}"/>
    ${donnees.map((d, i) => {
      const h = (d.valeur / max) * (H - m.h - m.b);
      const x = m.g + i * larg + larg * 0.15;
      return `<g><rect class="barre-g" x="${x}" y="${H - m.b - h}" width="${larg * 0.7}" height="${Math.max(h, d.valeur ? 2 : 0)}" rx="4" fill="${d.couleur || couleur}" data-info="${esc(`${d.libelle} : ${format(d.valeur)}`)}" data-cle="${esc(d.cle ?? d.libelle)}"/>
        <text x="${x + larg * 0.35}" y="${H - m.b + 15}" text-anchor="middle">${esc(d.court || d.libelle)}</text></g>`;
    }).join('')}</svg>`;
  conteneur.innerHTML = `<div class="graphique table-defile">${svg}</div>`;
  brancherInfobulles(conteneur.querySelector('svg'), surClic);
}

export function anneau(conteneur, donnees, { surClic, format = nombre } = {}) {
  const total = donnees.reduce((s, d) => s + d.valeur, 0);
  if (!total) { conteneur.innerHTML = '<p class="vide">Aucune donnée.</p>'; return; }
  let angle = -Math.PI / 2;
  const R = 80, r = 50, cx = 100, cy = 100;
  const arcs = donnees.filter((d) => d.valeur).map((d, i) => {
    const a = (d.valeur / total) * Math.PI * 2;
    const grand = a > Math.PI ? 1 : 0;
    const p = (rad, ang) => [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)];
    const fin = angle + Math.min(a, Math.PI * 2 - 1e-4);
    const [x1, y1] = p(R, angle), [x2, y2] = p(R, fin), [x3, y3] = p(r, fin), [x4, y4] = p(r, angle);
    const chemin = `M${x1},${y1} A${R},${R} 0 ${grand} 1 ${x2},${y2} L${x3},${y3} A${r},${r} 0 ${grand} 0 ${x4},${y4} Z`;
    angle += a;
    return `<path d="${chemin}" fill="${d.couleur || COULEURS[i % COULEURS.length]}" data-info="${esc(`${d.libelle} : ${format(d.valeur)} (${Math.round((d.valeur / total) * 100)} %)`)}" data-cle="${esc(d.cle ?? d.libelle)}"/>`;
  });
  conteneur.innerHTML = `<div class="graphique" style="max-width:260px;margin:auto"><svg viewBox="0 0 200 200" role="img" aria-label="Répartition">${arcs.join('')}
    <text x="100" y="98" text-anchor="middle" style="font-size:26px;font-weight:800;fill:var(--texte)">${esc(format(total))}</text><text x="100" y="118" text-anchor="middle">total</text></svg></div>
    <div class="legende">${donnees.filter((d) => d.valeur).map((d, i) => `<span><i style="background:${d.couleur || COULEURS[i % COULEURS.length]}"></i>${esc(d.libelle)} (${format(d.valeur)})</span>`).join('')}</div>`;
  brancherInfobulles(conteneur.querySelector('svg'), surClic);
}

export function courbe(conteneur, series, { format = nombre } = {}) {
  const points = series[0]?.points || [];
  if (!points.length || series.every((s) => s.points.every((p) => !p.valeur))) { conteneur.innerHTML = '<p class="vide">Aucune donnée sur la période.</p>'; return; }
  const L = 640, H = 220, m = { h: 12, b: 30, g: 8, d: 8 };
  const max = Math.max(1, ...series.flatMap((s) => s.points.map((p) => p.valeur)));
  const x = (i) => m.g + (i / Math.max(1, points.length - 1)) * (L - m.g - m.d);
  const y = (v) => H - m.b - (v / max) * (H - m.h - m.b);
  const pas = Math.ceil(points.length / 8);
  conteneur.innerHTML = `<div class="graphique"><svg viewBox="0 0 ${L} ${H}" role="img" aria-label="Évolution">
    <line class="axe" x1="${m.g}" x2="${L - m.d}" y1="${H - m.b}" y2="${H - m.b}"/>
    ${points.map((p, i) => (i % pas === 0 ? `<text x="${x(i)}" y="${H - 10}" text-anchor="middle">${esc(p.court)}</text>` : '')).join('')}
    ${series.map((s, k) => `<polyline fill="none" stroke="${s.couleur || COULEURS[k]}" stroke-width="2.5" points="${s.points.map((p, i) => `${x(i)},${y(p.valeur)}`).join(' ')}"/>
      ${s.points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.valeur)}" r="4" fill="${s.couleur || COULEURS[k]}" data-info="${esc(`${s.nom} — ${p.libelle} : ${format(p.valeur)}`)}"/>`).join('')}`).join('')}
  </svg></div><div class="legende">${series.map((s, k) => `<span><i style="background:${s.couleur || COULEURS[k]}"></i>${esc(s.nom)}</span>`).join('')}</div>`;
  brancherInfobulles(conteneur.querySelector('svg'));
}

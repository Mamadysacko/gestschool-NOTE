/* ═══════════════════════════════════════════════════════════
   AFFECTATION DES MATIÈRES (Paramétrage → Matières et affectations)

   Associe les matières aux classes et fixe le coefficient PAR CLASSE.
   • une matière peut être affectée à plusieurs classes à la fois, avec un coefficient différent
   • aucun doublon (matière, classe) · suppression refusée si des notes existent
   • types de notes prévus par affectation (cours / composition) — ex. pas de composition en chant
   • historique des coefficients ; les périodes déjà validées (évaluations verrouillées) gardent leurs anciens coefficients
   Les affectations alimentent automatiquement la saisie des notes, les calculs, les bulletins et les rapports.
═══════════════════════════════════════════════════════════ */

const Affectations = (() => {

  const esc = App.esc;
  const _f = { annee: null, categorie: '', classe: '', q: '' };

  const anneeId = () => { if (!_f.annee || _f._vue !== DB.getAnneeVue()?.id) { _f._vue = DB.getAnneeVue()?.id; _f.annee = _f._vue || DB.getAnnees()[0]?.id || null; } return +_f.annee; };
  const libelle = c => c.nom;   // affectation au niveau de la classe : valable pour toutes ses salles
  const par = () => { const u = App.user; return u ? { id: u.id, nom: [u.prenom, u.nom].filter(Boolean).join(' ') || u.utilisateur } : null; };
  const nbNotes = cm => DB.getNotes({ id_classe_matiere: cm.id }).length;
  const oui = v => v === false ? '<span class="badge badge-gray">non</span>' : '<span class="badge badge-green"><i class="fas fa-check"></i></span>';

  function render() {
    const host = document.getElementById('ped-content');
    const classes = DB.getClasses(anneeId());
    if (_f.classe && !classes.some(c => c.id === +_f.classe)) _f.classe = '';
    const cats = DB.getCategories(anneeId());
    if (_f.categorie && !cats.some(c => c.id === +_f.categorie)) _f.categorie = '';
    const classesFiltrees = classes.filter(c => (!_f.categorie || c.id_categorie === +_f.categorie) && (!_f.classe || c.id === +_f.classe));
    const ids = new Set(classesFiltrees.map(c => c.id));
    const q = _f.q.trim().toLowerCase();
    const rows = DB.getClasseMatieres().filter(cm => ids.has(cm.id_classe))
      .map(cm => ({ cm, classe: DB.getClasseById(cm.id_classe), matiere: DB.getMatiereById(cm.id_matiere) }))
      .filter(r => r.matiere && (!q || r.matiere.nom.toLowerCase().includes(q)))
      .sort((a, b) => a.classe.id_categorie - b.classe.id_categorie || a.classe.nom.localeCompare(b.classe.nom, 'fr', { numeric: true }) || a.cm.id - b.cm.id);

    host.innerHTML = `
      <div class="filter-bar">
        <label><i class="fas fa-calendar"></i> Année
          <select class="filter-select" onchange="Affectations.set('annee', this.value)">
            ${DB.getAnnees().map(a => `<option value="${a.id}" ${a.id === anneeId() ? 'selected' : ''}>${a.annee}${a.statut === 'ouverte' ? ' (active)' : ''}</option>`).join('')}</select></label>
        <label><i class="fas fa-layer-group"></i> Catégorie
          <select class="filter-select" onchange="Affectations.set('categorie', this.value)">
            <option value="">Toutes</option>${cats.map(c => `<option value="${c.id}" ${+_f.categorie === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select></label>
        <label><i class="fas fa-chalkboard"></i> Classe
          <select class="filter-select" onchange="Affectations.set('classe', this.value)">
            <option value="">Toutes</option>${classes.filter(c => !_f.categorie || c.id_categorie === +_f.categorie).map(c => `<option value="${c.id}" ${+_f.classe === c.id ? 'selected' : ''}>${esc(libelle(c))}</option>`).join('')}</select></label>
        <div class="search-box"><i class="fas fa-search"></i><input type="text" placeholder="Chercher une matière…" value="${esc(_f.q)}" oninput="Affectations.recherche(this.value)"></div>
      </div>
      <div class="table-container">
        <div class="table-toolbar">
          <span style="font-size:.82rem;color:var(--text-muted)">${rows.length} affectation(s) · ${classesFiltrees.length} classe(s). Les périodes validées conservent leurs anciens coefficients.</span>
          <button class="btn btn-primary btn-sm" onclick="Affectations.ouvrirForm()"><i class="fas fa-plus"></i> Nouvelle affectation</button>
        </div>
        ${App.buildTable([
          { label: 'Classe', render: r => `<strong>${esc(libelle(r.classe))}</strong>` },
          { label: 'Catégorie', render: r => `<span class="badge badge-blue">${esc(DB.getCategorieById(r.classe.id_categorie)?.nom || '?')}</span>` },
          { label: 'Matière', render: r => `<i class="fas fa-atom" style="color:var(--accent);margin-right:.4rem"></i>${esc(r.matiere.nom)}` },
          { label: 'Coefficient', render: r => `<span class="badge badge-purple">×${r.cm.coefficient}</span>` },
          { label: 'Note de cours', render: r => oui(r.cm.types_prevus?.cours) },
          { label: 'Composition', render: r => oui(r.cm.types_prevus?.compo) },
          { label: 'Notes', render: r => { const n = nbNotes(r.cm); return n ? `<span class="badge badge-orange">${n} saisie(s)</span>` : '<span class="badge badge-gray">aucune</span>'; } },
          { label: 'Actions', render: r => `<div class="table-actions">
              <button class="btn btn-sm btn-ghost" title="Modifier" onclick="Affectations.modifier(${r.cm.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-ghost" title="Historique des coefficients" onclick="Affectations.historique(${r.cm.id})"><i class="fas fa-history"></i></button>
              <button class="btn btn-sm btn-ghost" style="color:var(--danger)" title="Supprimer" onclick="Affectations.supprimer(${r.cm.id})"><i class="fas fa-trash"></i></button></div>` }
        ], rows, 'Aucune affectation pour ces filtres')}
      </div>`;
  }

  function set(k, v) {
    if (k === 'annee') { _f.classe = ''; _f.categorie = ''; App.changerAnneeVue(+v); return; }      // l'année du filtre est l'année sélectionnée de l'application
    _f[k] = v;
    if (k === 'categorie') _f.classe = '';
    render();
  }
  function recherche(v) { _f.q = v; render(); const i = document.querySelector('#ped-content .search-box input'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } }

  /* ── Création (une matière → plusieurs classes) ── */
  function ouvrirForm(id_matiere) {
    const matieres = DB.getMatieres(anneeId()).slice().sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    if (!matieres.length) { App.toast('warning', 'Aucune matière', 'Créez d\'abord une matière pour cette année dans l\'onglet Matières.'); return; }
    const mid = id_matiere || matieres[0].id;
    App.openModal('Nouvelle affectation', `
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Matière <span class="required">*</span></label>
          <select class="form-control" id="af-mat" onchange="Affectations.majClasses()">${matieres.map(m => `<option value="${m.id}" ${m.id === +mid ? 'selected' : ''}>${esc(m.nom)}</option>`).join('')}</select></div>
        <div class="form-group"><label>Coefficient par défaut <span class="required">*</span></label>
          <input type="number" class="form-control" id="af-coef" min="0.5" max="20" step="0.5" value="1" onchange="Affectations.appliquerCoef()">
          <span class="form-hint">Modifiable pour chaque classe ci-dessous.</span></div>
        <div class="form-group form-full"><label>Notes prévues</label>
          <div style="display:flex;gap:1.5rem"><label style="display:flex;gap:.4rem;align-items:center"><input type="checkbox" id="af-cours" checked> Note de cours</label>
            <label style="display:flex;gap:.4rem;align-items:center"><input type="checkbox" id="af-compo" checked> Note de composition</label></div></div>
      </div>
      <div class="form-section-title">Classes (${DB.getAnnees().find(a => a.id === anneeId())?.annee || ''})</div>
      <div id="af-classes" style="max-height:300px;overflow-y:auto"></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-primary" onclick="Affectations.enregistrer()"><i class="fas fa-save"></i> Affecter</button>`, 'lg');
    majClasses();
  }

  function majClasses() {
    const mid = +document.getElementById('af-mat').value;
    const coefDef = document.getElementById('af-coef').value;
    const deja = new Set(DB.getClasseMatieres().filter(cm => cm.id_matiere === mid).map(cm => cm.id_classe));
    const classes = DB.getClasses(anneeId());
    document.getElementById('af-classes').innerHTML = DB.getCategories(anneeId()).map(cat => {
      const l = classes.filter(c => c.id_categorie === cat.id);
      if (!l.length) return '';
      return `<div style="margin-bottom:.75rem"><div style="display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:.85rem;margin-bottom:.3rem">
          <span>${esc(cat.nom)}</span><a href="#" style="font-size:.75rem" onclick="Affectations.toutCocher(${cat.id});return false">Tout cocher</a></div>
        ${l.map(c => `<div style="display:flex;align-items:center;gap:.75rem;padding:.35rem .6rem;background:var(--bg);border-radius:6px;margin-bottom:.25rem">
          <input type="checkbox" class="af-cl" data-cat="${cat.id}" value="${c.id}" ${deja.has(c.id) ? 'disabled' : ''}>
          <span style="flex:1">${esc(libelle(c))} ${deja.has(c.id) ? '<span class="badge badge-gray">déjà affectée</span>' : ''}</span>
          <label style="font-size:.78rem;color:var(--text-muted)">Coef</label>
          <input type="number" class="form-control af-cf" data-cl="${c.id}" style="width:80px;padding:.25rem .4rem" min="0.5" max="20" step="0.5" value="${coefDef}" ${deja.has(c.id) ? 'disabled' : ''}></div>`).join('')}</div>`;
    }).join('') || '<p style="color:var(--text-muted)">Aucune classe pour cette année.</p>';
  }
  const toutCocher = cat => document.querySelectorAll(`.af-cl[data-cat="${cat}"]:not(:disabled)`).forEach(x => { x.checked = true; });
  const appliquerCoef = () => { const v = document.getElementById('af-coef').value; document.querySelectorAll('.af-cf:not(:disabled)').forEach(x => { x.value = v; }); };

  function enregistrer() {
    const items = [...document.querySelectorAll('.af-cl:checked')].map(cb => ({
      id_classe: +cb.value, coefficient: document.querySelector(`.af-cf[data-cl="${cb.value}"]`).value,
      types_prevus: { cours: document.getElementById('af-cours').checked, compo: document.getElementById('af-compo').checked } }));
    if (!items.length) { App.toast('error', 'Aucune classe', 'Cochez au moins une classe.'); return; }
    if (!items[0].types_prevus.cours && !items[0].types_prevus.compo) { App.toast('error', 'Notes prévues', 'Cochez au moins un type de note.'); return; }
    try {
      const mid = +document.getElementById('af-mat').value;
      const n = DB.affecterMatiere(mid, items, par());
      App.logAction('CREATE', 'AFFECTATION', `Matière « ${DB.getMatiereById(mid)?.nom} » affectée à ${n} classe(s)`);
      App.closeModal(); App.toast('success', 'Affectation enregistrée', `${n} classe(s) — disponible immédiatement pour la saisie des notes.`); render();
    } catch (err) { App.toast('error', 'Affectation refusée', err.message); }
  }

  /* ── Modification ── */
  function modifier(id) {
    const cm = DB.getClasseMatiereById(id), cl = DB.getClasseById(cm.id_classe), m = DB.getMatiereById(cm.id_matiere);
    const n = nbNotes(cm);
    App.openModal(`${esc(m.nom)} — ${esc(libelle(cl))}`, `
      ${n ? `<div class="alert alert-info"><i class="fas fa-info-circle"></i><div>${n} note(s) déjà saisie(s). Les périodes dont les évaluations sont <strong>verrouillées</strong> gardent leur ancien coefficient ; les autres utilisent le nouveau.</div></div>` : ''}
      <div class="form-group"><label>Coefficient <span class="required">*</span></label>
        <input type="number" class="form-control" id="am-coef" min="0.5" max="20" step="0.5" value="${cm.coefficient}"></div>
      <div class="form-group"><label>Motif du changement</label><input class="form-control" id="am-motif" placeholder="Ex : décision du conseil pédagogique"></div>
      <div class="form-group"><label>Notes prévues</label>
        <div style="display:flex;gap:1.5rem"><label style="display:flex;gap:.4rem;align-items:center"><input type="checkbox" id="am-cours" ${cm.types_prevus?.cours !== false ? 'checked' : ''}> Note de cours</label>
          <label style="display:flex;gap:.4rem;align-items:center"><input type="checkbox" id="am-compo" ${cm.types_prevus?.compo !== false ? 'checked' : ''}> Note de composition</label></div>
        <span class="form-hint">Une note déjà saisie empêche de retirer son type.</span></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-primary" onclick="Affectations.sauver(${id})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }
  function sauver(id) {
    try {
      DB.updateClasseMatiere(id, {
        coefficient: document.getElementById('am-coef').value, motif: document.getElementById('am-motif').value.trim() || undefined,
        types_prevus: { cours: document.getElementById('am-cours').checked, compo: document.getElementById('am-compo').checked } }, par());
      App.logAction('UPDATE', 'AFFECTATION', `Affectation #${id} modifiée`);
      App.closeModal(); App.toast('success', 'Affectation mise à jour', 'Les moyennes sont recalculées.'); render();
    } catch (err) { App.toast('error', 'Modification refusée', err.message); }
  }

  /* ── Historique ── */
  function historique(id) {
    const cm = DB.getClasseMatiereById(id), cl = DB.getClasseById(cm.id_classe), m = DB.getMatiereById(cm.id_matiere);
    const h = DB.getHistoriqueCoefficients(id);
    App.openModal(`Historique — ${esc(m.nom)} · ${esc(libelle(cl))}`,
      `<table style="width:100%"><thead><tr><th style="text-align:left">Date</th><th>Coefficient</th><th style="text-align:left">Motif</th><th style="text-align:left">Par</th></tr></thead><tbody>
        ${h.map(x => `<tr><td>${App.formatDate(x.date)}</td><td style="text-align:center"><span class="badge badge-purple">×${x.coefficient}</span></td><td>${esc(x.motif || '—')}</td><td>${esc(x.par?.nom || '—')}</td></tr>`).join('')}
      </tbody></table>`, `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>`);
  }

  /* ── Suppression contrôlée ── */
  function supprimer(id) {
    const cm = DB.getClasseMatiereById(id), cl = DB.getClasseById(cm.id_classe), m = DB.getMatiereById(cm.id_matiere);
    App.confirmModal('Retirer la matière de la classe', `Retirer <strong>${esc(m.nom)}</strong> de <strong>${esc(libelle(cl))}</strong> ? (refusé si des notes existent)`, () => {
      try { DB.deleteClasseMatiere(id); App.logAction('DELETE', 'AFFECTATION', `${m.nom} retirée de ${cl.nom}`); App.toast('success', 'Affectation supprimée'); render(); }
      catch (err) { App.toast('error', 'Suppression impossible', err.message); }
    }, true);
  }

  return { render, set, recherche, ouvrirForm, majClasses, toutCocher, appliquerCoef, enregistrer, modifier, sauver, historique, supprimer };
})();

/* ═══════════════════════════════════════════════════════════
   PASSAGES EN CLASSE SUPÉRIEURE (Scolarité → Passages)

   1. « Préparer » : calcule la moyenne annuelle (moteur DB) et crée une PROPOSITION par élève
      (décision selon les seuils de la catégorie, classe suivante déterminée automatiquement).
   2. Un utilisateur autorisé (circuit d'approbation de l'établissement) valide ou refuse.
   3. La validation crée l'inscription de destination, clôt l'inscription d'origine et trace : ancienne / nouvelle classe,
      années, moyenne, décision, utilisateur. Un élève ne peut pas être passé deux fois. Rien n'est jamais supprimé.
═══════════════════════════════════════════════════════════ */

const Passages = (() => {

  const esc = App.esc;
  const _f = { annee: null, classe: '', dest: null, statut: 'en_attente', page: 1 };
  let _sel = new Set();
  const fm = v => v === null || v === undefined ? '—' : Number(v).toFixed(2).replace('.', ',');
  const lib = c => c ? c.nom + (c.salle ? ' — ' + c.salle : '') : '—';
  const DEC = () => DB.DECISIONS;
  const couleur = { passage: 'green', passage_revision: 'orange', redoublement: 'red', sortie: 'blue', transfert: 'purple', changement_classe: 'blue' };
  const badgeStatut = { en_attente: ['orange', 'En attente'], valide: ['green', 'Validé'], refuse: ['red', 'Refusé'] };
  const peut = () => DB.peutValiderPassage(App.user);

  function anneeOrigine() { if (!_f.annee) _f.annee = DB.getAnneeActive()?.id || DB.getAnnees()[0]?.id || null; return +_f.annee; }
  function anneeDest() {
    if (!_f.dest || +_f.dest === anneeOrigine()) _f.dest = DB.getAnneeSuivante(anneeOrigine())?.id || '';
    return _f.dest ? +_f.dest : null;
  }

  function render(host) {
    host = host || document.getElementById('scolarite-content');
    const annees = DB.getAnnees();
    const classes = DB.getClasses(anneeOrigine());
    if (_f.classe && !classes.some(c => c.id === +_f.classe)) _f.classe = '';
    const dest = anneeDest();
    const all = DB.getPassages().filter(p => p.id_annee_origine === anneeOrigine());
    const cnt = s => all.filter(p => p.statut === s).length;
    let rows = all.filter(p => !_f.statut || p.statut === _f.statut)
      .filter(p => !_f.classe || p.id_classe_origine === +_f.classe)
      .sort((a, b) => b.id - a.id);
    const pg = App.paginate(rows, _f.page, 15);
    const valideurs = DB.getEcole().passage_valideurs || ['superadmin', 'directeur'];

    host.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1rem;flex-wrap:wrap;gap:.75rem;">
        <h3 style="font-size:1rem;font-weight:700;"><i class="fas fa-exchange-alt" style="color:var(--accent)"></i> Passages de classe</h3>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" onclick="Passages.demandeManuelle()"><i class="fas fa-random"></i> Transfert / changement de classe</button>
          <button class="btn btn-primary btn-sm" onclick="Passages.preparer()"><i class="fas fa-magic"></i> Préparer les passages${_f.classe ? '' : ' (toutes les classes)'}</button>
        </div>
      </div>
      <div class="filter-bar">
        <label><i class="fas fa-calendar"></i> Année d'origine
          <select class="filter-select" onchange="Passages.set('annee', this.value)">${annees.map(a => `<option value="${a.id}" ${a.id === anneeOrigine() ? 'selected' : ''}>${a.annee}</option>`).join('')}</select></label>
        <label><i class="fas fa-arrow-right"></i> Année de destination
          <select class="filter-select" onchange="Passages.set('dest', this.value)">
            <option value="">— choisir —</option>
            ${annees.filter(a => a.id !== anneeOrigine()).map(a => `<option value="${a.id}" ${a.id === dest ? 'selected' : ''}>${a.annee}${a.statut === 'cloturee' ? ' (clôturée)' : ''}</option>`).join('')}</select></label>
        <label><i class="fas fa-chalkboard"></i> Classe
          <select class="filter-select" onchange="Passages.set('classe', this.value)"><option value="">Toutes</option>
            ${classes.map(c => `<option value="${c.id}" ${+_f.classe === c.id ? 'selected' : ''}>${esc(lib(c))}</option>`).join('')}</select></label>
        ${App.isSuperAdmin() ? `<label><i class="fas fa-user-check"></i> Approbation par
          <select class="filter-select" onchange="Passages.setValideurs(this.value)">
            <option value="dir" ${valideurs.includes('directeur') ? 'selected' : ''}>Directeur et super administrateur</option>
            <option value="sa" ${!valideurs.includes('directeur') ? 'selected' : ''}>Super administrateur seul</option></select></label>` : ''}
      </div>
      ${!dest ? '<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Aucune année de destination : créez l\'année suivante dans Paramétrage → Années scolaires (et ses classes) pour préparer les passages.</div></div>' : ''}
      <div class="tabs-nav" style="margin-bottom:1rem">
        ${[['en_attente', 'En attente'], ['valide', 'Validés'], ['refuse', 'Refusés'], ['', 'Tous']].map(([k, l]) =>
          `<button class="tab-btn ${_f.statut === k ? 'active' : ''}" onclick="Passages.set('statut','${k}')">${l}${k ? ` <span class="tab-badge">${cnt(k)}</span>` : ` <span class="tab-badge">${all.length}</span>`}</button>`).join('')}
      </div>
      ${_f.statut === 'en_attente' && peut() && rows.length ? `<div style="display:flex;gap:.5rem;margin-bottom:.75rem;align-items:center">
        <button class="btn btn-sm btn-success" onclick="Passages.validerSelection()"><i class="fas fa-check"></i> Valider la sélection (${_sel.size})</button>
        <button class="btn btn-sm btn-secondary" onclick="Passages.toutSelectionner()">Tout sélectionner</button>
        <span style="font-size:.78rem;color:var(--text-muted)">Les propositions dont la classe de destination est vide doivent d'abord être complétées.</span></div>` : ''}
      ${!peut() && _f.statut === 'en_attente' ? '<div class="alert alert-info"><i class="fas fa-info-circle"></i><div>Vous pouvez préparer et ajuster les propositions ; la validation est réservée aux utilisateurs autorisés.</div></div>' : ''}
      <div class="table-container">
        <table>
          <thead><tr>${_f.statut === 'en_attente' && peut() ? '<th></th>' : ''}<th>Élève</th><th>Origine</th><th>Moyenne annuelle</th><th>Décision</th><th>Classe de destination</th><th>Statut</th><th>Actions</th></tr></thead>
          <tbody>${pg.items.map(p => ligne(p)).join('') || `<tr><td colspan="8" class="table-empty">Aucun passage ${_f.statut ? 'dans cet état' : ''}</td></tr>`}</tbody>
        </table>
        <div class="table-footer"><span>${pg.total} passage(s)</span>${App.buildPagination(pg.page, pg.pages, 'Passages.page')}</div>
      </div>`;
  }

  function ligne(p) {
    const e = DB.getEleveById(p.id_eleve), o = DB.getClasseById(p.id_classe_origine), d = DB.getClasseById(p.id_classe_destination);
    const attente = p.statut === 'en_attente';
    const [bc, bl] = badgeStatut[p.statut] || ['gray', p.statut];
    const decisions = p.type === 'manuel' ? ['transfert', 'changement_classe'] : ['passage', 'passage_revision', 'redoublement', 'sortie'];
    const needDest = ['passage', 'passage_revision', 'redoublement', 'changement_classe'].includes(p.decision);
    const classesDest = DB.getClasses(p.id_annee_destination);
    return `<tr>
      ${_f.statut === 'en_attente' && peut() ? `<td><input type="checkbox" ${_sel.has(p.id) ? 'checked' : ''} onchange="Passages.cocher(${p.id}, this.checked)"></td>` : ''}
      <td><strong>${esc(e?.prenom || '')} ${esc(e?.nom || '')}</strong><br><small style="color:var(--text-muted)">${esc(e?.matricule || '')}</small></td>
      <td>${esc(lib(o))}<br><small style="color:var(--text-muted)">${esc(DB.getAnneeById(p.id_annee_origine)?.annee || '')}</small></td>
      <td>${p.moyenne_annuelle === null ? '—' : `<strong>${fm(p.moyenne_annuelle)}</strong>${p.rang_annuel ? `<br><small>rang ${DB.rangLabel(p.rang_annuel)}</small>` : ''}`}</td>
      <td>${attente
        ? `<select class="form-control" style="min-width:210px" onchange="Passages.modifier(${p.id}, 'decision', this.value)">${decisions.map(k => `<option value="${k}" ${p.decision === k ? 'selected' : ''}>${DEC()[k]}</option>`).join('')}</select>
           ${p.decision_calculee && p.decision !== p.decision_calculee ? `<small style="color:var(--warning)">Calculée : ${DEC()[p.decision_calculee]}</small>` : ''}`
        : `<span class="badge badge-${couleur[p.decision] || 'gray'}">${DEC()[p.decision] || esc(p.decision)}</span>`}</td>
      <td>${needDest ? (attente
        ? `<select class="form-control" style="min-width:170px" onchange="Passages.modifier(${p.id}, 'id_classe_destination', this.value)"><option value="">— choisir —</option>
            ${classesDest.map(c => `<option value="${c.id}" ${p.id_classe_destination === c.id ? 'selected' : ''}>${esc(lib(c))}</option>`).join('')}</select>`
        : esc(lib(d)) + `<br><small style="color:var(--text-muted)">${esc(DB.getAnneeById(p.id_annee_destination)?.annee || '')}</small>`) : '—'}</td>
      <td><span class="badge badge-${bc}">${bl}</span>${p.valide_par ? `<br><small style="color:var(--text-muted)">${esc(p.valide_par.nom)} · ${App.formatDate(p.date_decision)}</small>` : ''}
        ${p.motif_refus ? `<br><small>${esc(p.motif_refus)}</small>` : ''}</td>
      <td>${attente && peut() ? `<div class="table-actions">
          <button class="btn btn-sm btn-ghost" style="color:var(--success)" title="Valider" onclick="Passages.valider(${p.id})"><i class="fas fa-check"></i></button>
          <button class="btn btn-sm btn-ghost" style="color:var(--danger)" title="Refuser" onclick="Passages.refuser(${p.id})"><i class="fas fa-times"></i></button></div>` : ''}</td></tr>`;
  }

  /* ── actions ── */
  function set(k, v) {
    _f[k] = v; _f.page = 1; _sel = new Set();
    if (k === 'annee') { _f.classe = ''; _f.dest = null; }
    render();
  }
  const page = p => { _f.page = p; render(); };
  const cocher = (id, on) => { on ? _sel.add(id) : _sel.delete(id); render(); };
  function toutSelectionner() {
    DB.getPassages({ statut: 'en_attente', id_annee_origine: anneeOrigine() }).filter(p => !_f.classe || p.id_classe_origine === +_f.classe).forEach(p => _sel.add(p.id));
    render();
  }

  function preparer() {
    const dest = anneeDest();
    if (!dest) { App.toast('error', 'Année de destination', 'Choisissez l\'année de destination.'); return; }
    const classes = _f.classe ? [DB.getClasseById(_f.classe)] : DB.getClasses(anneeOrigine());
    let crees = 0; const ignores = [], erreurs = [];
    classes.forEach(cl => {
      try { const r = DB.preparerPassages(cl.id, dest, App.user); crees += r.crees; r.ignores.forEach(i => ignores.push({ ...i, classe: lib(cl) })); }
      catch (err) { erreurs.push(`${lib(cl)} : ${err.message}`); }
    });
    App.logAction('CREATE', 'PASSAGE', `Préparation des passages : ${crees} proposition(s)`);
    _f.statut = 'en_attente'; _f.page = 1; render();
    if (erreurs.length && !crees) { App.toast('error', 'Préparation impossible', erreurs[0], 7000); return; }
    App.toast(crees ? 'success' : 'info', `${crees} proposition(s) créée(s)`, ignores.length ? `${ignores.length} élève(s) ignoré(s) — voir le détail.` : 'Prêtes pour approbation.', 5000);
    const nonDest = DB.getPassages({ statut: 'en_attente' }).filter(p => !p.id_classe_destination && ['passage', 'passage_revision', 'redoublement'].includes(p.decision)).length;
    if (ignores.length || erreurs.length || nonDest) {
      App.openModal('Détail de la préparation', `
        ${nonDest ? `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>${nonDest} proposition(s) n'ont pas de classe de destination (classe suivante introuvable dans l'année de destination) : choisissez-la manuellement.</div></div>` : ''}
        ${erreurs.length ? `<div class="alert alert-danger"><div>${erreurs.map(esc).join('<br>')}</div></div>` : ''}
        ${ignores.length ? `<table style="width:100%"><thead><tr><th style="text-align:left">Élève</th><th style="text-align:left">Classe</th><th style="text-align:left">Raison</th></tr></thead><tbody>
          ${ignores.map(i => `<tr><td>${esc(i.eleve)}</td><td>${esc(i.classe)}</td><td>${esc(i.raison)}</td></tr>`).join('')}</tbody></table>` : ''}`,
        '<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>', 'lg');
    }
  }

  function modifier(id, champ, valeur) {
    try { DB.modifierPassage(id, { [champ]: valeur }); render(); }
    catch (err) { App.toast('error', 'Modification refusée', err.message); render(); }
  }

  function valider(id, silencieux) {
    try {
      const p = DB.validerPassage(id, App.user);
      const e = DB.getEleveById(p.id_eleve);
      App.logAction('UPDATE', 'PASSAGE', `Passage validé : ${e?.prenom} ${e?.nom} — ${DEC()[p.decision]}`);
      if (!silencieux) { App.toast('success', 'Passage validé', `${e?.prenom} ${e?.nom} : ${DEC()[p.decision]}`); render(); }
      return true;
    } catch (err) { if (!silencieux) App.toast('error', 'Validation refusée', err.message, 6000); return err.message; }
  }
  function validerSelection() {
    if (!_sel.size) { App.toast('warning', 'Aucune sélection', 'Cochez les propositions à valider.'); return; }
    App.confirmModal('Valider la sélection', `Valider ${_sel.size} passage(s) ? Les inscriptions de destination seront créées.`, () => {
      let ok = 0; const ko = [];
      [..._sel].forEach(id => { const r = valider(id, true); if (r === true) ok++; else { const e = DB.getEleveById(DB.getPassageById(id)?.id_eleve); ko.push(`${e?.prenom || ''} ${e?.nom || ''} : ${r}`); } });
      _sel = new Set(); render();
      App.toast(ko.length ? 'warning' : 'success', `${ok} passage(s) validé(s)`, ko.length ? `${ko.length} refusé(s) : ${ko[0]}` : '', 7000);
    });
  }

  function refuser(id) {
    App.openModal('Refuser la proposition', `<div class="form-group"><label>Motif</label><input class="form-control" id="pr-motif" placeholder="Ex : résultats à revoir"></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button><button class="btn btn-danger" onclick="Passages.confirmerRefus(${id})">Refuser</button>`);
  }
  function confirmerRefus(id) {
    try { DB.refuserPassage(id, document.getElementById('pr-motif').value.trim(), App.user); App.logAction('UPDATE', 'PASSAGE', `Proposition #${id} refusée`); App.closeModal(); App.toast('success', 'Proposition refusée'); render(); }
    catch (err) { App.toast('error', 'Refus impossible', err.message); }
  }

  /* ── demande manuelle : transfert / changement de classe ── */
  function demandeManuelle() {
    const insc = DB.getInscriptions({ id_annee: anneeOrigine() }).filter(i => i.statut === 'inscrit');
    const opts = insc.map(i => { const e = DB.getEleveById(i.id_eleve); return { i, label: `${e?.matricule || ''} — ${e?.prenom || ''} ${e?.nom || ''}` }; });
    App.openModal('Transfert / changement de classe', `
      <div class="form-group"><label>Élève (matricule ou nom) <span class="required">*</span></label>
        <input class="form-control" id="pm-eleve" list="pm-list" placeholder="Tapez pour chercher…" autocomplete="off">
        <datalist id="pm-list">${opts.map(o => `<option value="${esc(o.label)}"></option>`).join('')}</datalist></div>
      <div class="form-group"><label>Demande <span class="required">*</span></label>
        <select class="form-control" id="pm-type" onchange="document.getElementById('pm-cl-box').style.display = this.value === 'changement_classe' ? '' : 'none'">
          <option value="changement_classe">Changement de classe (même année)</option><option value="transfert">Transfert vers un autre établissement</option></select></div>
      <div class="form-group" id="pm-cl-box"><label>Nouvelle classe</label>
        <select class="form-control" id="pm-classe">${DB.getClasses(anneeOrigine()).map(c => `<option value="${c.id}">${esc(lib(c))}</option>`).join('')}</select>
        <span class="form-hint">Refusé à la validation si l'élève a déjà des notes dans sa classe.</span></div>
      <div class="form-group"><label>Commentaire</label><input class="form-control" id="pm-com"></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button><button class="btn btn-primary" onclick="Passages.enregistrerDemande()">Soumettre à approbation</button>`);
    window._pmOpts = opts;
  }
  function enregistrerDemande() {
    const o = (window._pmOpts || []).find(x => x.label === document.getElementById('pm-eleve').value);
    if (!o) { App.toast('error', 'Élève', 'Choisissez un élève dans la liste.'); return; }
    try {
      DB.creerPassageManuel({ id_inscription: o.i.id, decision: document.getElementById('pm-type').value,
        id_classe_destination: document.getElementById('pm-classe').value, commentaire: document.getElementById('pm-com').value.trim() }, App.user);
      App.closeModal(); _f.statut = 'en_attente'; App.toast('success', 'Demande enregistrée', 'En attente d\'approbation.'); render();
    } catch (err) { App.toast('error', 'Demande refusée', err.message); }
  }

  function setValideurs(v) {
    DB.updateEcole({ passage_valideurs: v === 'sa' ? ['superadmin'] : ['superadmin', 'directeur'] });
    App.toast('success', 'Circuit d\'approbation mis à jour'); render();
  }

  return { render, set, page, cocher, toutSelectionner, preparer, modifier, valider, validerSelection, refuser, confirmerRefus, demandeManuelle, enregistrerDemande, setValideurs };
})();

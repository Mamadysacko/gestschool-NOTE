/* ═══════════════════════════════════════════════════════════
   MODULE RÉSULTATS — Bulletins, Rapports, Statistiques, Palmarès
   Aucun calcul ici : tout vient de DB.calculerPeriode / calculerClasse /
   getSituationEleve / statistiquesClasse (moteur unique, testé).
═══════════════════════════════════════════════════════════ */

const Resultats = (() => {

  const esc = App.esc;
  const fm = Docs.fmt;
  const pc = Docs.pct;

  /* Filtres communs (conservés d'un onglet à l'autre) */
  const _f = { approbateur: '', annee: null, periode: 1, classe: '', salle: '', categorie: '', date: new Date().toISOString().slice(0, 10), rapport: 'liste' };

  function anneeId() {
    if (!_f.annee || _f._vue !== DB.getAnneeVue()?.id) { _f._vue = DB.getAnneeVue()?.id; _f.annee = _f._vue || DB.getAnnees()[0]?.id || null; }
    return +_f.annee;
  }
  /** Filtre « Salle » : uniquement les salles de la classe choisie ; les lignes de résultats portent id_salle */
  const dansSalle = r => !_f.salle || (_f.salle === 'aucune' ? !r.id_salle : r.id_salle === +_f.salle);
  const salleSel = () => _f.salle && _f.salle !== 'aucune' ? DB.getSalleById(+_f.salle) : null;
  const libSalle = () => salleSel() ? ' — ' + salleSel().nom : _f.salle === 'aucune' ? ' (sans salle)' : '';
  /** Résultats d'une période restreints à la salle filtrée (effectif, moyenne, extrêmes recalculés sur la salle) */
  function perSalle(per) {
    if (!_f.salle || !per) return per;
    const el = per.eleves.filter(dansSalle), v = el.map(e => e.moyenne_generale).filter(x => x !== null);
    return { ...per, eleves: el, effectif: el.length, avec_resultat: v.length, admis: el.filter(e => e.moyenne_generale !== null && DB.round(e.moyenne_generale, 6) >= per.seuil).length,
      moyenne_classe: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, max: v.length ? Math.max(...v) : null, min: v.length ? Math.min(...v) : null };
  }
  function classesFiltrees() {
    return DB.getClasses(anneeId()).filter(c => !_f.categorie || c.id_categorie === +_f.categorie);
  }

  /** Barre de filtres : année · niveau · classe · période (+ date d'édition pour les bulletins) */
  function barreFiltres({ classe = true, salle = true, periode = true, annuel = false, date = false, onchange }) {
    const cats = DB.getCategories(anneeId());
    if (_f.categorie && !cats.some(c => c.id === +_f.categorie)) { _f.categorie = ''; _f.classe = ''; }
    const classes = classesFiltrees();
    if (_f.classe && !classes.some(c => c.id === +_f.classe)) _f.classe = '';
    const salles = _f.classe ? DB.getSalles({ id_classe: +_f.classe }) : [];
    if (!salle || (_f.salle && _f.salle !== 'aucune' && !salles.some(x => x.id === +_f.salle))) _f.salle = '';
    return `<div class="filter-bar">
      <label><i class="fas fa-calendar"></i> Année
        <select class="filter-select" onchange="Resultats.setFiltre('annee', this.value, ${onchange})">
          ${DB.getAnnees().map(a => `<option value="${a.id}" ${a.id === anneeId() ? 'selected' : ''}>${a.annee}${a.statut === 'ouverte' ? ' (active)' : ''}</option>`).join('')}
        </select></label>
      <label><i class="fas fa-layer-group"></i> Niveau
        <select class="filter-select" onchange="Resultats.setFiltre('categorie', this.value, ${onchange})">
          <option value="">Tous</option>
          ${cats.map(c => `<option value="${c.id}" ${+_f.categorie === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}
        </select></label>
      ${classe ? `<label><i class="fas fa-chalkboard"></i> Classe
        <select class="filter-select" onchange="Resultats.setFiltre('classe', this.value, ${onchange})">
          <option value="">${'Toutes les classes'}</option>
          ${classes.map(c => `<option value="${c.id}" ${+_f.classe === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}
        </select></label>` : ''}
      ${classe && salle && salles.length ? `<label><i class="fas fa-door-open"></i> Salle
        <select class="filter-select" onchange="Resultats.setFiltre('salle', this.value, ${onchange})">${App.optionsSalles(anneeId(), +_f.classe, _f.salle)}</select></label>` : ''}
      ${periode ? `<label><i class="fas fa-calendar-check"></i> Période
        <select class="filter-select" onchange="Resultats.setFiltre('periode', this.value, ${onchange})">
          ${DB.getPeriodesParNumero(periodeCat(), anneeId()).map(p => `<option value="${p.id}" ${p.numero === numeroCourant() ? 'selected' : ''}>${p.nom}</option>`).join('')}
          ${annuel ? `<option value="0" ${+_f.periode === 0 ? 'selected' : ''}>Annuel</option>` : ''}
        </select></label>` : ''}
      ${date ? `<label><i class="fas fa-calendar-day"></i> Date d'édition
        <input type="date" class="form-control" style="padding:.35rem .5rem" value="${_f.date}" onchange="Resultats.setDate(this.value)"></label>
      <label><i class="fas fa-signature"></i> Approbation
        <select class="filter-select" onchange="Resultats.setApprobateur(this.value)">${Docs.optionsApprobation(_f.approbateur)}</select></label>` : ''}
    </div>`;
  }

  /** Catégorie qui détermine les périodes proposées : celle de la classe choisie, sinon du filtre « Niveau » */
  function periodeCat() { const cl = _f.classe ? DB.getClasseById(_f.classe) : null; return cl ? cl.id_categorie : (_f.categorie ? +_f.categorie : null); }
  const numeroCourant = () => DB.getPeriodeById(_f.periode)?.numero;
  /** Libellé de la période courante (période propre à la catégorie de la classe, ou « 1er Trimestre / 1er Semestre » en vue mixte) */
  function perInfo() {
    if (+_f.periode === 0) return { nom: 'Année scolaire', court: 'annuel' };
    const cl = _f.classe ? DB.getClasseById(_f.classe) : null;
    if (cl) { const p = DB.periodeDeClasse(cl.id, _f.periode); return { nom: p?.nom || '—', court: p?.court || '' }; }
    const gs = DB.getPeriodesParNumero(_f.categorie ? +_f.categorie : null, anneeId());
    const g = gs.find(x => x.numero === numeroCourant()) || gs[0];
    return g ? { nom: g.nom, court: g.court } : { nom: '—', court: '' };
  }

  /** Périmètre « résultats provisoires / définitifs » : classes affichées × période courante */
  function perimetre(classes) {
    const items = classes.map(c => ({ id_classe: c.id, id_periode: +_f.periode === 0 ? 0 : DB.periodeDeClasse(c.id, _f.periode)?.id })).filter(i => i.id_periode !== undefined);
    return { id_annee: anneeId(), titre: (classes.length === 1 ? classes[0].nom : classes.length + ' classes') + ' — ' + perInfo().nom, items };
  }
  /** Bandeau de statut + invite d'ouverture (une fois par session et par périmètre) */
  function statutBloc(classes) {
    const p = perimetre(classes);
    setTimeout(() => Statuts.demander(p), 150);
    return Statuts.barre(p);
  }

  let _refresh = () => {};
  function setFiltre(k, v, fn) {
    if (k === 'annee') { _f.classe = ''; _f.salle = ''; _f.categorie = ''; App.changerAnneeVue(+v); return; }     // l'année du filtre est l'année sélectionnée de l'application
    _f[k] = (k === 'periode') ? +v : v;
    if (k === 'categorie') { _f.classe = ''; _f.salle = ''; }
    if (k === 'classe') _f.salle = '';
    fn && fn();
  }
  function setApprobateur(v) { _f.approbateur = v || ''; }
  function setDate(v) { _f.date = v || new Date().toISOString().slice(0, 10); }

  /* ════════════════════════════════
     ROUTAGE
  ════════════════════════════════ */
  function render(tab, subtab) {
    const t = tab || 'bulletins';
    const tabs = [
      { id:'bulletins',    icon:'fas fa-file-alt',  label:'Bulletins' },
      { id:'rapports',     icon:'fas fa-print',     label:'Rapports' },
      { id:'statistiques', icon:'fas fa-chart-pie', label:'Statistiques' },
      { id:'palmares',     icon:'fas fa-trophy',    label:'Palmarès' },
      { id:'retours',      icon:'fas fa-undo',      label:'Retours' }
    ];
    document.getElementById('page-content').innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1><i class="fas fa-chart-bar" style="color:var(--accent)"></i> Résultats</h1>
          <p>Bulletins, rapports, statistiques et palmarès — calculés automatiquement à partir des notes</p>
        </div>
      </div>
      ${App.buildTabs(tabs, t, 'Resultats.switchTab')}
      <div id="res-content"></div>`;
    switchTab(t, subtab);
  }

  let _ongletPrec = null;
  function switchTab(tab) {
    document.querySelectorAll('#page-content > .tabs-nav .tab-btn').forEach(b => {
      const bTab = b.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
      b.classList.toggle('active', bTab === tab);
    });
    if (+_f.periode === 0 && tab !== 'rapports' && tab !== 'palmares') _f.periode = 1;
    const _dernierOnglet = _ongletPrec; _ongletPrec = tab;
    switch (tab) {
      case 'bulletins':    renderBulletins();    break;
      case 'rapports':     if (Rapports._f.type === 'retours' && _dernierOnglet === 'retours') Rapports._f.type = 'classement'; Rapports.render(); break;
      case 'retours':      Rapports._f.type = 'retours'; Rapports.render(); break;
      case 'statistiques': renderStatistiques(); break;
      case 'palmares':     renderPalmares();     break;
    }
  }

  /* ════════════════════════════════
     BULLETINS
  ════════════════════════════════ */
  let _bulSearch = '';

  function renderBulletins() {
    _refresh = renderBulletins;
    const host = document.getElementById('res-content');
    const classes = classesFiltrees();
    const cl = _f.classe ? DB.getClasseById(_f.classe) : null;
    let body = '';

    if (!cl) {
      body = `<div class="card"><div class="card-header"><div class="card-title"><i class="fas fa-chalkboard"></i> Choisissez une classe</div></div>
        ${classes.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:1rem;">
          ${classes.map(c => {
            const per = DB.calculerPeriode(c.id, anneeId(), _f.periode);
            return `<div class="quick-action-btn" onclick="Resultats.setFiltre('classe', ${c.id}, Resultats.renderBulletins)">
              <i class="fas fa-chalkboard" style="font-size:1.4rem;color:var(--accent)"></i>
              <span style="font-weight:700">${esc(c.nom)}</span>
              <span style="font-size:.74rem;color:var(--text-muted)">${esc(per.categorie.nom)} · ${per.effectif} élève(s) · saisie ${per.saisie.pct}%</span></div>`; }).join('')}
        </div>` : '<p style="color:var(--text-muted)">Aucune classe pour ces filtres.</p>'}</div>`;
    } else {
      const per = perSalle(DB.calculerPeriode(cl.id, anneeId(), _f.periode));
      let rows = per.eleves.slice().sort((a, b) => (a.rang || 999) - (b.rang || 999) || a.eleve.nom.localeCompare(b.eleve.nom, 'fr'));
      if (_bulSearch) { const q = _bulSearch.toLowerCase(); rows = rows.filter(r => (r.eleve.prenom + ' ' + r.eleve.nom + ' ' + r.eleve.matricule).toLowerCase().includes(q)); }
      body = `<div class="card">
        <div class="card-header" style="flex-wrap:wrap;gap:.75rem;">
          <div><div class="card-title">${esc(cl.nom + libSalle())} — ${perInfo().nom}</div>
            <div class="card-subtitle">${per.effectif} élève(s) · ${per.avec_resultat} avec résultats · moyenne de classe <strong>${fm(per.moyenne_classe)}</strong>/${per.bareme}
              · <span style="color:var(--success);font-weight:600">${per.admis} ≥ ${per.seuil}</span></div></div>
          <div style="display:flex;gap:.6rem;flex-wrap:wrap;">
            <div class="search-box"><i class="fas fa-search"></i><input type="text" placeholder="Chercher un élève…" value="${esc(_bulSearch)}" oninput="Resultats.rechercheBulletin(this.value)"></div>
            ${DB.peut('notes.creer') && !DB.consultationSeule() ? `<button class="btn btn-sm btn-secondary" onclick="Resultats.saisirAbsences(${cl.id})"><i class="fas fa-user-clock"></i> Absences</button>` : ''}
            ${DB.peut('bulletins.exporter') ? `<button class="btn btn-sm btn-secondary" onclick="Resultats.exportBulletinsCSV(${cl.id})"><i class="fas fa-file-csv"></i> CSV</button>` : ''}
            ${DB.peut('bulletins.imprimer') ? `<button class="btn btn-sm btn-primary" onclick="Resultats.imprimerClasse(${cl.id})"><i class="fas fa-print"></i> Imprimer tous</button>` : ''}
            ${DB.peut('bulletins.exporter') ? `<button class="btn btn-sm btn-danger" onclick="Resultats.pdfClasse(${cl.id})"><i class="fas fa-file-pdf"></i> PDF ${_f.salle ? 'de la salle' : 'de la classe'}</button>` : ''}
          </div>
        </div>
        ${per.saisie.pct < 100 ? `<div class="alert alert-warning" style="margin-bottom:1rem"><i class="fas fa-exclamation-triangle"></i>
          <div>Saisie incomplète (${per.saisie.pct} %) : les moyennes et rangs ne tiennent compte que des notes enregistrées.</div></div>` : ''}
        ${App.buildTable([
          { label:'Rang', render: r => `<strong style="color:var(--accent)">${DB.rangLabel(r.rang)}</strong>` },
          { label:'Élève', render: r => `<div style="display:flex;align-items:center;gap:.6rem;">${App.avatar(r.eleve, 36)}<div>
              <div style="font-weight:600">${esc(r.eleve.prenom)} ${esc(r.eleve.nom)}</div>
              <div style="font-size:.74rem;color:var(--text-muted)">${esc(r.eleve.matricule)}${r.id_salle ? ' · ' + esc(DB.getSalleById(r.id_salle)?.nom || '') : ''}</div></div></div>` },
          { label:'Moyenne', render: r => r.moyenne_generale === null ? '<span class="badge badge-gray">—</span>'
              : `<span class="badge ${App.getMentionClass(r.moyenne_generale, per.bareme)}" style="font-size:.9rem">${fm(r.moyenne_generale)}/${per.bareme}</span>` },
          { label:'Appréciation', render: r => `<span style="font-weight:600;color:var(--text-secondary)">${r.appreciation}</span>` },
          { label:'Décision', render: r => r.moyenne_generale === null ? '—'
              : (DB.round(r.moyenne_generale, 6) >= per.seuil ? '<span class="badge badge-green"><i class="fas fa-check"></i> Moyenne atteinte</span>' : '<span class="badge badge-red"><i class="fas fa-times"></i> Sous la moyenne</span>') },
          { label:'Bulletin', render: r => `<div class="table-actions">
              <button class="btn btn-sm btn-primary" onclick="Resultats.voirBulletin(${r.id_inscription})"><i class="fas fa-eye"></i> Voir</button>
              ${DB.peut('bulletins.imprimer') ? `<button class="btn btn-sm btn-ghost" title="Imprimer" onclick="Resultats.imprimerEleve(${r.id_inscription})"><i class="fas fa-print"></i></button>` : ''}
              ${DB.peut('bulletins.exporter') ? `<button class="btn btn-sm btn-ghost" title="Télécharger en PDF" style="color:var(--danger)" onclick="Resultats.pdfEleve(${r.id_inscription})"><i class="fas fa-file-pdf"></i></button>` : ''}</div>` }
        ], rows, 'Aucun élève')}
      </div>`;
    }
    host.innerHTML = barreFiltres({ date: true, onchange: 'Resultats.renderBulletins' }) + (cl ? statutBloc([cl]) : '') + body;
  }
  function rechercheBulletin(v) {
    _bulSearch = v; renderBulletins();
    const b = document.querySelector('#res-content .search-box input'); if (b) { b.focus(); b.setSelectionRange(v.length, v.length); }
  }

  /* Le bulletin (modèle, styles, calculs d'affichage) est défini dans modules/bulletin.js */
  const BUL_CSS = Bulletin.CSS;
  const bulletinHTML = (id, periode, dateIso) => Bulletin.html(id, periode, dateIso, { approbateur: _f.approbateur });
  const trimestresNotes = t => t.filter(x => x.moyenne !== null).length;

  function voirBulletin(id_inscription) {
    const insc = DB.getInscriptionById(id_inscription);
    const eleve = DB.getEleveById(insc.id_eleve);
    App.openModal(`Bulletin — ${esc(eleve.prenom)} ${esc(eleve.nom)} — ${perInfo().nom}`,
      `<style>${BUL_CSS}</style><div id="bulletin-print-area" style="overflow:auto;background:#fff;padding:6px">${bulletinHTML(id_inscription, _f.periode, _f.date)}</div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()"><i class="fas fa-times"></i> Fermer</button>
       ${DB.peut('bulletins.exporter') ? `<button class="btn btn-danger" onclick="Resultats.pdfEleve(${id_inscription})"><i class="fas fa-file-pdf"></i> PDF</button>` : ''}
       ${DB.peut('bulletins.imprimer') ? `<button class="btn btn-success" onclick="Resultats.imprimerEleve(${id_inscription})"><i class="fas fa-print"></i> Imprimer</button>` : ''}`, 'xl');
  }

  function _pages(ids) {
    return ids.map(id => `<div class="page"><div style="font-size:0"></div>${bulletinHTML(id, _f.periode, _f.date)}</div>`).join('');
  }
  function imprimerEleve(id_inscription) {
    if (!App.autoriser('bulletins.imprimer')) return;
    const insc = DB.getInscriptionById(id_inscription), eleve = DB.getEleveById(insc.id_eleve);
    Docs.imprimer(`Bulletin ${eleve.prenom} ${eleve.nom}`, _pages([id_inscription]), BUL_CSS);
  }
  function imprimerClasse(id_classe) {
    if (!App.autoriser('bulletins.imprimer')) return;
    const per = perSalle(DB.calculerPeriode(id_classe, anneeId(), _f.periode));
    if (!per.eleves.length) { App.toast('warning', 'Classe vide', 'Aucun élève inscrit.'); return; }
    Docs.imprimer(`Bulletins ${per.classe.nom}${libSalle()} — ${perInfo().nom}`, _pages(per.eleves.map(r => r.id_inscription)), BUL_CSS);
    App.toast('success', 'Bulletins prêts', `${per.eleves.length} bulletin(s) — un par page.`);
  }
  function _pdfBulletins(nom, ids) {
    const body = ids.map((id, k) => `<div class="page" ${k ? 'style="page-break-before:always"' : ''}>${bulletinHTML(id, _f.periode, _f.date)}</div>`).join('');
    return Docs.exporterPDF(nom, body, BUL_CSS + '.bul{width:100%}');
  }
  function pdfEleve(id_inscription) {
    if (!App.autoriser('bulletins.exporter')) return;
    const insc = DB.getInscriptionById(id_inscription), e = DB.getEleveById(insc.id_eleve);
    return _pdfBulletins(`bulletin_${e.nom}_${e.prenom}_${perInfo().court}`.replace(/[^\w\-.]+/g, '_'), [id_inscription]);
  }
  function pdfClasse(id_classe) {
    if (!App.autoriser('bulletins.exporter')) return;
    const per = perSalle(DB.calculerPeriode(id_classe, anneeId(), _f.periode));
    if (!per.eleves.length) { App.toast('warning', 'Classe vide', 'Aucun élève inscrit.'); return; }
    return _pdfBulletins(`bulletins_${per.classe.nom}${libSalle()}_${perInfo().court}`.replace(/[^\w\-.]+/g, '_'), per.eleves.map(r => r.id_inscription));
  }
  /** Absences (heures) de la période : affichées sur le bulletin si l'option est activée (Paramétrage → Configuration des bulletins) */
  function saisirAbsences(id_classe) {
    const cl = DB.getClasseById(id_classe), p = DB.periodeDeClasse(id_classe, _f.periode), eff = DB.getEffectif(id_classe, cl.id_annee, _f.salle || undefined);
    if (!eff.length) { App.toast('warning', 'Classe vide', 'Aucun élève inscrit.'); return; }
    const cfg = DB.getConfigBulletin(id_classe);
    App.openModal('Absences — ' + esc(cl.nom + libSalle()) + ' — ' + esc(p.nom), (cfg.absences ? '' : '<div class="alert alert-warning"><i class="fas fa-eye-slash"></i><div>La colonne « Absences » est actuellement masquée sur les bulletins de cette classe (Paramétrage → Configuration des bulletins). Les heures saisies sont conservées.</div></div>') +
      '<div class="table-container"><table><thead><tr><th>Élève</th><th>Heures justifiées</th><th>Heures non justifiées</th></tr></thead><tbody>' +
      eff.map(({ inscription, eleve }) => { const a = DB.getAbsences(inscription.id, p.id) || {}; return '<tr><td>' + esc(eleve.prenom) + ' ' + esc(eleve.nom) + '</td>' +
        '<td><input class="form-control abs-j" data-i="' + inscription.id + '" inputmode="decimal" style="max-width:110px" value="' + (a.justifiees ?? '') + '"></td>' +
        '<td><input class="form-control abs-n" data-i="' + inscription.id + '" inputmode="decimal" style="max-width:110px" value="' + (a.non_justifiees ?? '') + '"></td></tr>'; }).join('') + '</tbody></table></div>',
      '<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button><button class="btn btn-primary" onclick="Resultats.enregistrerAbsences(' + id_classe + ')"><i class="fas fa-save"></i> Enregistrer</button>', 'lg');
  }
  function enregistrerAbsences(id_classe) {
    const lignes = [...document.querySelectorAll('.abs-j')].map(x => ({ id_inscription: +x.dataset.i, justifiees: x.value.trim(), non_justifiees: document.querySelector('.abs-n[data-i="' + x.dataset.i + '"]').value.trim() }));
    try { const n = DB.setAbsences(id_classe, _f.periode, lignes); App.closeModal(); App.toast('success', 'Absences enregistrées', n + ' élève(s).'); }
    catch (err) { App.toast('error', 'Enregistrement refusé', err.message); }
  }
  function exportBulletinsCSV(id_classe) {
    if (!App.autoriser('bulletins.exporter')) return;
    const per = perSalle(DB.calculerPeriode(id_classe, anneeId(), _f.periode));
    const data = per.eleves.map(r => {
      const o = { rang: r.rang || '', matricule: r.eleve.matricule, nom: r.eleve.nom, prenom: r.eleve.prenom, sexe: r.eleve.sexe, classe: per.classe.nom, salle: r.id_salle ? DB.getSalleById(r.id_salle)?.nom || '' : '' };
      per.matieres.forEach(cm => { o[cm.nom] = r.matieres[cm.id].moyenne === null ? '' : fm(r.matieres[cm.id].moyenne); });
      o.moyenne_generale = fm(r.moyenne_generale); o.appreciation = r.appreciation;
      return o;
    });
    DB.exportCSV(data, `resultats_${per.classe.nom}${libSalle()}_${perInfo().court}`);
    App.toast('success', 'Export CSV', `${data.length} élève(s).`);
  }

  /* ════════════════════════════════
     STATISTIQUES (analyse visuelle)
  ════════════════════════════════ */
  function renderStatistiques() {
    _refresh = renderStatistiques;
    const host = document.getElementById('res-content');
    const rows = lignesStats();
    const g = rows.reduce((a, r) => { a.eff += r.per.effectif; a.res += r.per.avec_resultat; a.adm += r.per.admis; return a; }, { eff: 0, res: 0, adm: 0 });
    const colorOf = p => p >= 50 ? 'var(--success)' : 'var(--danger)';
    const detail = _f.classe && rows[0] ? rows[0].stats : null;

    host.innerHTML = barreFiltres({ onchange: 'Resultats.renderStatistiques' }) + (rows.length ? statutBloc(rows.map(r => r.classe)) : '') + `
      <div class="stats-grid" style="margin-bottom:1.25rem">
        <div class="stat-card"><div class="stat-icon blue"><i class="fas fa-user-graduate"></i></div><div class="stat-info"><div class="stat-value">${g.eff}</div><div class="stat-label">Effectif</div></div></div>
        <div class="stat-card"><div class="stat-icon green"><i class="fas fa-check-circle"></i></div><div class="stat-info"><div class="stat-value">${g.adm}</div><div class="stat-label">Ont la moyenne</div>
          <div class="stat-change up">${g.res ? Math.round(g.adm / g.res * 100) : 0} % des élèves notés</div></div></div>
        <div class="stat-card"><div class="stat-icon red"><i class="fas fa-times-circle"></i></div><div class="stat-info"><div class="stat-value">${g.res - g.adm}</div><div class="stat-label">Sous la moyenne</div></div></div>
        <div class="stat-card"><div class="stat-icon purple"><i class="fas fa-chalkboard"></i></div><div class="stat-info"><div class="stat-value">${rows.length}</div><div class="stat-label">Classes</div></div></div>
      </div>
      <div class="card" style="margin-bottom:1.25rem">
        <div class="card-header"><div class="card-title"><i class="fas fa-chart-bar"></i> Taux de réussite par classe</div></div>
        ${rows.map(r => { const p = r.per.avec_resultat ? r.per.admis / r.per.avec_resultat * 100 : null;
          return `<div class="hbar"><div class="hbar-label">${esc(r.classe.nom)}</div><div class="hbar-track"><div class="hbar-fill" style="width:${p || 0}%;background:${colorOf(p || 0)}"></div></div>
            <div class="hbar-value">${p === null ? '—' : p.toFixed(0) + ' %'} <small style="color:var(--text-muted);font-weight:400">${r.per.admis}/${r.per.avec_resultat}</small></div></div>`; }).join('') || '<p style="color:var(--text-muted)">Aucune classe</p>'}
      </div>
      <div class="card" style="margin-bottom:1.25rem">
        <div class="card-header"><div class="card-title"><i class="fas fa-table"></i> Récapitulatif</div>
          <button class="btn btn-sm btn-secondary" onclick="Resultats.exporterRecap()"><i class="fas fa-file-csv"></i> CSV</button></div>
        ${App.buildTable([
          { label: 'Classe', render: r => `<strong>${esc(r.classe.nom + libSalle())}</strong> <span class="badge badge-blue">${esc(r.categorie.nom)}</span>` },
          { label: 'Effectif (G / F)', render: r => `${r.stats.global.effectif.T} (${r.stats.global.effectif.T - r.stats.global.effectif.F} / ${r.stats.global.effectif.F})` },
          { label: 'Ont composé', render: r => r.stats.global.ont_compose.T },
          { label: 'Ont la moyenne', render: r => `${r.stats.global.ont_moyenne.T} <small>(F : ${r.stats.global.ont_moyenne.F})</small>` },
          { label: '% Réussite', render: r => `<strong style="color:${colorOf((r.stats.global.taux.T || 0) * 100)}">${pc(r.stats.global.taux.T)}</strong>` },
          { label: 'Moyenne classe', render: r => r.per.moyenne_classe === null ? '—' : `<strong>${fm(r.per.moyenne_classe)}</strong>/${r.per.bareme}` },
          { label: 'Max / Min', render: r => `${fm(r.per.max)} / ${fm(r.per.min)}` }
        ], rows, 'Aucune classe')}
      </div>
      ${detail ? `<div class="card"><div class="card-header"><div class="card-title"><i class="fas fa-book"></i> Réussite par matière (compositions) — ${esc(detail.classe.nom + libSalle())}</div></div>
        ${detail.matieres.map(m => hb(m.nom, (m.taux.T || 0) * 100, `${pc(m.taux.T)} (${m.ont_moyenne.T}/${detail.global.effectif.T})`)).join('')}</div>`
        : '<p style="color:var(--text-muted);font-size:.85rem">Sélectionnez une classe pour voir le détail par matière.</p>'}`;
  }
  /** Lignes des statistiques : par classe ; restreintes à la salle si le filtre « Salle » est choisi */
  function lignesStats() {
    const rows = DB.resumeAnnee(anneeId(), _f.periode, _f.categorie || null).filter(r => !_f.classe || r.classe.id === +_f.classe);
    return _f.salle ? rows.map(r => ({ ...r, per: perSalle(r.per), stats: DB.statistiquesClasse(r.classe.id, anneeId(), _f.periode, _f.salle) })) : rows;
  }
  const hb = (l, v, t) => `<div class="hbar"><div class="hbar-label">${esc(l)}</div><div class="hbar-track"><div class="hbar-fill" style="width:${Math.min(100, v)}%;background:${v >= 50 ? 'var(--accent)' : 'var(--danger)'}"></div></div><div class="hbar-value">${t}</div></div>`;

  function exporterRecap() {
    if (!App.autoriser('statistiques.exporter')) return;
    const rows = lignesStats();
    DB.exportCSV(rows.map(r => ({ classe: r.classe.nom, salle: salleSel()?.nom || (_f.salle === 'aucune' ? 'sans salle' : ''), niveau: r.categorie.nom, effectif: r.stats.global.effectif.T, filles: r.stats.global.effectif.F, ont_compose: r.stats.global.ont_compose.T,
      ont_moyenne: r.stats.global.ont_moyenne.T, taux_reussite: pc(r.stats.global.taux.T), moyenne_classe: fm(r.per.moyenne_classe) })), 'statistiques_' + perInfo().court);
  }

  /* ════════════════════════════════
     PALMARÈS — les trois premiers de chaque classe (jamais de mélange entre classes)
     • calculé automatiquement pour la période choisie (trimestre / semestre) ou pour l'année ; se met à jour à chaque nouvelle note
     • rang « compétition » : les ex æquo partagent le rang (1, 1, 3) et sont tous affichés ; ordre entre ex æquo : moyenne des compositions, puis alphabétique
  ════════════════════════════════ */
  function palmaresData() {
    const annuel = +_f.periode === 0;
    return classesFiltrees().filter(c => !_f.classe || c.id === +_f.classe).flatMap(c => {
      const pid = annuel ? 0 : DB.periodeDeClasse(c.id, _f.periode)?.id;
      if (pid === undefined || pid === null) return [];
      return DB.classementTop({ id_annee: anneeId(), id_periode: pid, id_classe: c.id, n: 3 });
    });
  }
  const rangTexte = p => DB.rangLabel(p.rang) + (p.ex_aequo ? ' ex æquo' : '');

  function renderPalmares() {
    _refresh = renderPalmares;
    const host = document.getElementById('res-content');
    const data = palmaresData(), med = { 1: '🥇', 2: '🥈', 3: '🥉' };
    const classes = classesFiltrees().filter(c => !_f.classe || c.id === +_f.classe);
    host.innerHTML = barreFiltres({ annuel: true, salle: false, onchange: 'Resultats.renderPalmares' }) + (classes.length ? statutBloc(classes) : '') + `
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.6rem;margin-bottom:1rem">
        <div><div class="card-title"><i class="fas fa-trophy" style="color:var(--warning)"></i> Trois premiers de chaque classe — ${esc(perInfo().nom)}</div>
          <div class="card-subtitle">Classement établi classe par classe ; les ex æquo sont tous affichés.</div></div>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap">
          <button class="btn btn-sm btn-secondary" onclick="Resultats.exporterPalmares()"><i class="fas fa-file-csv"></i> CSV</button>
          <button class="btn btn-sm btn-primary" onclick="Resultats.imprimerPalmares()"><i class="fas fa-print"></i> Imprimer</button></div></div>
      ${data.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:1rem">${data.map(c => `
        <div class="card">
          <div class="card-header"><div><div class="card-title"><i class="fas fa-chalkboard"></i> ${esc(c.classe.nom)}</div>
            <div class="card-subtitle">${esc(c.categorie.nom)} · ${c.notes}/${c.effectif} élève(s) notés</div></div>
            <span class="badge ${c.statut === 'definitif' ? 'badge-green' : 'badge-orange'}">${c.statut === 'definitif' ? 'Définitifs' : 'Provisoires'}</span></div>
          ${c.premiers.length ? c.premiers.map(p => `
            <div style="display:flex;align-items:center;gap:.65rem;padding:.5rem 0;border-bottom:1px solid var(--border)">
              <strong style="width:5.2rem;font-size:.92rem">${med[p.rang] || ''} ${esc(rangTexte(p))}</strong>
              ${App.avatar(p.eleve, 34)}
              <div style="flex:1;min-width:0"><div style="font-weight:700">${esc(p.eleve.prenom)} ${esc(p.eleve.nom)}</div>
                <div style="font-size:.74rem;color:var(--text-muted)">${esc(p.eleve.matricule)} · ${esc(p.appreciation || '')}</div></div>
              <span class="badge ${App.getMentionClass(p.moyenne, c.bareme)}" style="font-size:.9rem">${fm(p.moyenne)}/${c.bareme}</span>
              ${p.id_inscription && +_f.periode !== 0 ? `<button class="btn btn-sm btn-ghost" title="Bulletin" onclick="Resultats.voirBulletin(${p.id_inscription})"><i class="fas fa-file-alt"></i></button>` : ''}
            </div>`).join('') : '<p style="color:var(--text-muted);font-size:.85rem;padding:.6rem 0">Aucune moyenne calculée pour cette classe (aucune note saisie).</p>'}
        </div>`).join('')}</div>` : '<div class="card"><p style="color:var(--text-muted)">Aucune classe pour ces filtres.</p></div>'}`;
  }
  function lignesPalmares() {
    const o = [];
    palmaresData().forEach(c => c.premiers.forEach(p => o.push({ classe: c.classe.nom, periode: c.periode.nom, rang: rangTexte(p), matricule: p.eleve.matricule, nom: p.eleve.nom, prenom: p.eleve.prenom,
      moyenne: fm(p.moyenne), bareme: c.bareme, appreciation: p.appreciation || '', statut: c.statut === 'definitif' ? 'définitif' : 'provisoire' })));
    return o;
  }
  function exporterPalmares() {
    if (!App.autoriser('palmares.imprimer')) return;
    const l = lignesPalmares(); if (!l.length) { App.toast('warning', 'Rien à exporter', 'Aucun résultat pour ces filtres.'); return; }
    DB.exportCSV(l, 'palmares_' + perInfo().court); App.toast('success', 'Export CSV', l.length + ' ligne(s).');
  }
  function imprimerPalmares() {
    if (!App.autoriser('palmares.imprimer')) return;
    const data = palmaresData(); if (!data.length) { App.toast('warning', 'Rien à imprimer', 'Aucun résultat pour ces filtres.'); return; }
    const p = perimetre(classesFiltrees().filter(c => !_f.classe || c.id === +_f.classe)), an = DB.getAnneeById(anneeId());
    const corps = data.map(c => `<h3 style="margin:14px 0 4px">${esc(c.classe.nom)} <small style="font-weight:400">(${esc(c.categorie.nom)})</small></h3>
      <table class="t"><thead><tr><th>Rang</th><th>Matricule</th><th>Nom et prénom</th><th>Moyenne</th><th>Appréciation</th></tr></thead><tbody>
      ${c.premiers.map(x => `<tr><td>${esc(rangTexte(x))}</td><td>${esc(x.eleve.matricule)}</td><td>${esc(x.eleve.nom)} ${esc(x.eleve.prenom)}</td><td>${fm(x.moyenne)}/${c.bareme}</td><td>${esc(x.appreciation || '')}</td></tr>`).join('') || '<tr><td colspan="5">Aucune moyenne calculée</td></tr>'}</tbody></table>`).join('');
    Docs.imprimer('Palmarès', `<div class="page"><h1 style="text-align:center">Palmarès — trois premiers de chaque classe</h1>
      <p style="text-align:center">${esc(DB.getEcole().nom || '')} · Année scolaire ${esc(an?.annee || '')} · ${esc(perInfo().nom)}</p>
      <p style="text-align:center;font-weight:700">${esc(Statuts.libelleDocument(p))}</p>${corps}</div>`,
      'h1{font-size:18px}.t{width:100%;border-collapse:collapse;font-size:12px}.t th,.t td{border:1px solid #333;padding:4px 6px;text-align:left}.t th{background:#eee}');
  }

  return {
    render, switchTab, setFiltre, setDate, setApprobateur,
    renderBulletins, rechercheBulletin, voirBulletin, imprimerEleve, imprimerClasse, pdfEleve, pdfClasse, exportBulletinsCSV, saisirAbsences, enregistrerAbsences,
    renderStatistiques, exporterRecap, renderPalmares, exporterPalmares, imprimerPalmares,
    bulletinHTML
  };
})();

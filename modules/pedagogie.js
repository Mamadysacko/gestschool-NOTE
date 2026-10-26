/* ═══════════════════════════════════════════════════════════
   MODULE PÉDAGOGIE — Matières, suivi des évaluations, saisie des notes

   Saisie : période → type d'évaluation → classe → matière(s) → élèves
   • Primaire : notes sur 10 · Collège / Lycée : notes sur 20 (barème imposé par le niveau de la classe)
   • Une note est enregistrée automatiquement dès qu'elle est validée (sortie de champ / Entrée)
   • Aucun calcul ici : moyennes, rangs et bulletins sont calculés par DB.calculer*()
═══════════════════════════════════════════════════════════ */

const Pedagogie = (() => {

  const esc = App.esc;
  let _sel = { periode: '', type: '', classe: '', salle: '', cm: 'all' };    // sélection de la saisie (conservée entre les onglets)
  let _queue = new Map();      // notes en attente d'enregistrement
  let _flushTimer = null;
  let _ctx = null;             // contexte de la grille affichée

  /* ════════════════════════════════
     ROUTAGE
  ════════════════════════════════ */
  function render(tab, subtab) {
    const t = ['evaluations', 'notes', 'fiches', 'historique'].includes(tab) ? tab : 'evaluations';
    // matières et affectations : Paramétrage → Matières et affectations (configuration propre à chaque année)
    const tabs = [
      { id:'evaluations', icon:'fas fa-tasks',    label:'Suivi des évaluations' },
      { id:'notes',       icon:'fas fa-pen-nib',  label:'Saisie des notes' },
      { id:'fiches',      icon:'fas fa-file-signature', label:'Fiches de notes' },
      { id:'historique',  icon:'fas fa-history',  label:'Historique des notes' }
    ];
    document.getElementById('page-content').innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1><i class="fas fa-book-open" style="color:var(--accent)"></i> Pédagogie</h1>
          <p>Évaluations, saisie des notes et fiches de notes — année ${App.esc(DB.getAnneeVue()?.annee || '—')}</p>
        </div>
      </div>
      ${App.buildTabs(tabs, t, 'Pedagogie.switchTab')}
      <div id="ped-content"></div>`;
    switchTab(t, subtab);
  }

  function switchTab(tab, subtab) {
    flushNow();
    document.querySelectorAll('#page-content > .tabs-nav .tab-btn').forEach(b => {
      const bTab = b.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
      b.classList.toggle('active', bTab === tab);
    });
    switch(tab) {
      case 'evaluations': renderEvaluations(); break;
      case 'notes':       renderNotes(); break;
      case 'fiches':      Fiches.render(); break;
      case 'historique':  renderHistoriqueNotes(); break;
    }
  }

  /* ════════════════════════════════
     HISTORIQUE DES NOTES — note par note : création, modification (ancienne → nouvelle valeur), suppression, date, auteur, motif.
     Rien n'est jamais effacé de cet historique ; il se consulte par classe, période, élève ou matière.
  ════════════════════════════════ */
  let _hn = { classe: '', periode: '', q: '', action: '', page: 1 };
  const LIB_ACTION = { creation: ['green', 'saisie'], modification: ['orange', 'modification'], suppression: ['red', 'suppression'] };
  function lignesHistorique() {
    const annee = DB.getAnneeVue(); if (!annee) return [];
    const q = String(_hn.q || '').toLowerCase();
    return DB.getHistoriqueNotes({ id_annee: annee.id, id_classe: _hn.classe || undefined, id_periode: _hn.periode || undefined, limite: 20000 })
      .filter(h => (!_hn.action || h.action === _hn.action) && (!q || [h.eleve?.prenom + ' ' + h.eleve?.nom, h.eleve?.nom + ' ' + h.eleve?.prenom, h.eleve?.matricule, h.matiere, h.par].some(t => String(t || '').toLowerCase().includes(q))));
  }
  function renderHistoriqueNotes() {
    const host = document.getElementById('ped-content'), annee = DB.getAnneeVue();
    if (!annee) { host.innerHTML = '<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i> Aucune année scolaire.</div>'; return; }
    const classes = DB.getClasses(annee.id).slice().sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
    if (_hn.classe && !classes.some(c => c.id === +_hn.classe)) { _hn.classe = ''; _hn.periode = ''; }
    const cl = _hn.classe ? DB.getClasseById(+_hn.classe) : null, periodes = cl ? DB.getPeriodes(cl.id_categorie) : [];
    if (_hn.periode && !periodes.some(p => p.id === +_hn.periode)) _hn.periode = '';
    const l = lignesHistorique(), nb = k => l.filter(h => h.action === k).length;
    const pg = App.paginate(l, _hn.page, 25);
    const fmtN = v => v === null || v === undefined ? '<span style="color:var(--text-muted)">—</span>' : String(v).replace('.', ',');
    host.innerHTML = `
      <div class="stats-grid" style="margin-bottom:1rem">
        ${[['fa-history', 'blue', l.length, 'Opérations', ''], ['fa-plus-circle', 'green', nb('creation'), 'Saisies', 'creation'], ['fa-edit', 'orange', nb('modification'), 'Modifications', 'modification'], ['fa-trash', 'red', nb('suppression'), 'Suppressions', 'suppression']]
          .map(([ico, c, v, lib, k]) => `<div class="stat-card" style="cursor:pointer" onclick="Pedagogie.filtreHistorique('action','${k}')" title="Filtrer"><div class="stat-icon ${c}"><i class="fas ${ico}"></i></div><div class="stat-info"><div class="stat-value">${v}</div><div class="stat-label">${lib}</div></div></div>`).join('')}
      </div>
      <div class="table-container">
        <div class="table-toolbar">
          <div class="table-toolbar-left" style="flex-wrap:wrap">
            <div class="search-box"><i class="fas fa-search"></i><input type="text" id="hn-q" placeholder="Élève, matricule, matière, auteur…" value="${esc(_hn.q)}" oninput="Pedagogie.filtreHistorique('q', this.value)"></div>
            <select class="filter-select" onchange="Pedagogie.filtreHistorique('classe', this.value)"><option value="">Toutes les classes</option>${classes.map(c => `<option value="${c.id}" ${+_hn.classe === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select>
            ${cl ? `<select class="filter-select" onchange="Pedagogie.filtreHistorique('periode', this.value)"><option value="">Toutes les périodes</option>${periodes.map(p => `<option value="${p.id}" ${+_hn.periode === p.id ? 'selected' : ''}>${esc(p.nom)}</option>`).join('')}</select>` : ''}
            <select class="filter-select" onchange="Pedagogie.filtreHistorique('action', this.value)"><option value="">Toutes les opérations</option>${Object.entries(LIB_ACTION).map(([k, [, t]]) => `<option value="${k}" ${_hn.action === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
          </div>
          <div class="table-toolbar-right">${DB.peut('notes.exporter') ? `<button class="btn btn-sm btn-secondary" onclick="Pedagogie.exporterHistorique()"><i class="fas fa-file-csv"></i> CSV</button>` : ''}</div>
        </div>
        ${App.buildTable([
          { label: 'Date', render: h => `<small>${App.formatDate(h.date, true)}</small>` },
          { label: 'Élève', render: h => { const i = DB.getInscriptionById(h.id_inscription), c = i ? DB.getClasseById(i.id_classe) : null;
              return `<strong>${esc(h.eleve ? h.eleve.prenom + ' ' + String(h.eleve.nom).toUpperCase() : '?')}</strong><br><small style="color:var(--text-muted)">${esc(h.eleve?.matricule || '')}${c ? ' · ' + esc(c.nom) : ''}</small>`; } },
          { label: 'Matière', render: h => `${esc(h.matiere)}<br><small style="color:var(--text-muted)">${esc(h.type)} · ${esc(DB.getPeriodeById(h.id_periode)?.nom || '')}</small>` },
          { label: 'Opération', render: h => `<span class="badge badge-${LIB_ACTION[h.action][0]}">${LIB_ACTION[h.action][1]}</span>` },
          { label: 'Avant → après', render: h => `<strong>${fmtN(h.avant)}</strong> <i class="fas fa-arrow-right" style="color:var(--text-muted);font-size:.75rem"></i> <strong>${fmtN(h.apres)}</strong>` },
          { label: 'Par', render: h => esc(h.par) },
          { label: 'Motif', render: h => esc(h.motif || '—') }
        ], pg.items, 'Aucune opération sur les notes pour ces filtres.')}
        <div class="table-footer"><span>${pg.total} opération(s)</span>${App.buildPagination(pg.page, pg.pages, 'Pedagogie.pageHistorique')}</div>
      </div>
      <p class="form-hint" style="margin-top:.6rem"><i class="fas fa-shield-alt"></i> Chaque saisie, modification ou suppression de note est enregistrée automatiquement avec sa date et son auteur ; cet historique ne peut pas être modifié depuis l'application.</p>`;
  }
  let _thn = null;
  function filtreHistorique(k, v) {
    _hn[k] = v; _hn.page = 1; if (k === 'classe') _hn.periode = '';
    if (k !== 'q') return renderHistoriqueNotes();
    clearTimeout(_thn); _thn = setTimeout(() => { renderHistoriqueNotes(); const i = document.getElementById('hn-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 200);
  }
  function pageHistorique(p) { _hn.page = p; renderHistoriqueNotes(); }
  function voirHistorique(id_classe, id_periode) { _hn = { classe: id_classe || '', periode: id_periode || '', q: '', action: '', page: 1 }; App.navigate('pedagogie', 'historique'); }
  function exporterHistorique() {
    if (!App.autoriser('notes.exporter')) return;
    const l = lignesHistorique();
    DB.exportCSV(l.map(h => ({ date: h.date, matricule: h.eleve?.matricule || '', eleve: h.eleve ? h.eleve.prenom + ' ' + h.eleve.nom : '', matiere: h.matiere, type: h.type, periode: DB.getPeriodeById(h.id_periode)?.nom || '',
      operation: h.action, avant: h.avant ?? '', apres: h.apres ?? '', par: h.par, motif: h.motif })), 'historique_notes_' + (DB.getAnneeVue()?.annee || ''));
    App.toast('success', 'Export CSV', l.length + ' opération(s).');
  }

  /* ════════════════════════════════
     MATIÈRES
  ════════════════════════════════ */
  function renderMatieres(subtab) {
    const sub = subtab || 'liste';
    document.getElementById('ped-content').innerHTML = `
      <div class="tabs-nav" style="border-bottom-color:var(--border);margin-bottom:1.25rem;">
        ${[{id:'liste',label:'Liste',icon:'fas fa-list'},{id:'nouvelle',label:'Nouvelle',icon:'fas fa-plus'}]
          .map(s => `<button class="tab-btn ${s.id===sub?'active':''}" onclick="Pedagogie.matiereSubTab('${s.id}')">
            <i class="${s.icon}"></i> ${s.label}</button>`).join('')}
      </div><div id="mat-content"></div>`;
    matiereSubTab(sub);
  }

  function matiereSubTab(sub) {
    if (sub === 'liste')    renderMatieresList();
    if (sub === 'nouvelle') renderMatiereForm(null);
  }

  function renderMatieresList() {
    const matieres = DB.getMatieres().slice().sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    const cms = DB.getClasseMatieres();
    const classes = DB.getClasses();
    const gerer = DB.peut('matieres.gerer') && !DB.consultationSeule();
    document.getElementById('mat-content').innerHTML = `
      <div class="table-container">
        <div class="table-toolbar">
          <span style="font-size:.82rem;color:var(--text-muted)">${matieres.length} matière(s) en ${esc(DB.getAnneeVue()?.annee || '')} — les coefficients se définissent par classe (onglet « Affectation aux classes »)</span>
          ${gerer ? `<button class="btn btn-primary btn-sm" onclick="Pedagogie.matiereSubTab('nouvelle')">
            <i class="fas fa-plus"></i> Nouvelle matière
          </button>` : ''}
        </div>
        ${App.buildTable([
          { label:'Matière', render: m => `<strong><i class="fas fa-atom" style="color:var(--accent);margin-right:.4rem;"></i>${esc(m.nom)}</strong>${m.code ? ` <span class="badge badge-gray">${esc(m.code)}</span>` : ''}` },
          { label:'Classes concernées', render: m => {
            const noms = cms.filter(cm => cm.id_matiere === m.id).map(cm => {
              const c = classes.find(x => x.id === cm.id_classe);
              return c ? `${esc(c.nom)} (×${cm.coefficient})` : null;
            }).filter(Boolean);
            return noms.length ? `<span style="font-size:.78rem;color:var(--text-secondary)">${noms.slice(0, 4).join(', ')}${noms.length > 4 ? ` … +${noms.length - 4}` : ''}</span>` : '<span class="badge badge-gray">non affectée</span>';
          }},
          { label:'Actions', render: m => gerer ? `
            <div class="table-actions">
              <button class="btn btn-sm btn-ghost" onclick="Pedagogie.editMatiere(${m.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Pedagogie.supprimerMatiere(${m.id})"><i class="fas fa-trash"></i></button>
            </div>` : '' }
        ], matieres, 'Aucune matière')}
      </div>`;
  }

  function renderMatiereForm(id) {
    const m = id ? DB.getMatiereById(id) : null;
    document.getElementById('mat-content').innerHTML = `
      <div class="form-card">
        <h3 style="font-size:1.1rem;font-weight:700;margin-bottom:1.5rem;">
          <i class="fas fa-atom" style="color:var(--accent)"></i> ${m ? `Modifier : ${esc(m.nom)}` : 'Nouvelle matière'}
        </h3>
        <div class="form-grid form-grid-2">
          <div class="form-group">
            <label>Nom de la matière <span class="required">*</span></label>
            <input class="form-control" id="mf-nom" value="${esc(m?.nom||'')}" placeholder="Ex: Mathématiques" />
          </div>
          <div class="form-group">
            <label>Code (facultatif)</label>
            <input class="form-control" id="mf-code" value="${esc(m?.code||'')}" placeholder="Ex: MATH" maxlength="12" />
            <span class="form-hint">Unique dans l'année ; conservé lors de la reconduction.</span>
          </div>
          <div class="form-group form-full">
            <div class="form-hint" style="padding:.55rem .75rem;background:var(--bg);border-radius:var(--radius-sm)"><i class="fas fa-info-circle"></i> Matière de l'année <strong>${esc((m ? DB.getAnneeById(m.id_annee) : DB.getAnneeVue())?.annee || '')}</strong>. Le coefficient est défini lors de l'<strong>affectation de la matière à une classe</strong> (onglet « Affectation aux classes ») et peut varier d'une classe à l'autre.</div>
          </div>
        </div>
        <div class="form-actions">
          <button class="btn btn-secondary" onclick="Pedagogie.matiereSubTab('liste')"><i class="fas fa-times"></i> Annuler</button>
          <button class="btn btn-primary" onclick="Pedagogie.saveMatiere(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>
        </div>
      </div>`;
  }

  function saveMatiere(id) {
    const nom  = document.getElementById('mf-nom').value.trim();
    const code = document.getElementById('mf-code').value.trim();
    if (!nom) { App.toast('error', 'Champ requis', 'Le nom est obligatoire.'); return; }
    try {
      if (id) {
        DB.updateMatiere(id, { nom, code });
        App.logAction('UPDATE', 'MATIERE', `Modification matière : ${nom}`);
        App.toast('success', 'Matière mise à jour');
      } else {
        DB.createMatiere({ nom, code });
        App.logAction('CREATE', 'MATIERE', `Création matière : ${nom}`);
        App.toast('success', 'Matière créée');
      }
      matiereSubTab('liste');
    } catch(err) { App.toast('error', 'Erreur', err.message); }
  }

  function editMatiere(id) { renderMatiereForm(id); }

  function supprimerMatiere(id) {
    const m = DB.getMatiereById(id);
    App.confirmModal('Supprimer la matière', `Supprimer <strong>${esc(m?.nom)}</strong> ? Elle sera retirée des classes où elle est affectée (refusé si des notes existent).`, () => {
      try { DB.deleteMatiere(id); App.logAction('DELETE', 'MATIERE', `Suppression matière : ${m?.nom}`); App.toast('success', 'Matière supprimée'); renderMatieresList(); }
      catch (err) { App.toast('error', 'Suppression impossible', err.message); }
    }, true);
  }

  /* ════════════════════════════════
     SUIVI DES ÉVALUATIONS (verrouillage, avancement de la saisie)
  ════════════════════════════════ */
  function renderEvaluations() {
    const annee = DB.getAnneeVue();
    if (!annee) { document.getElementById('ped-content').innerHTML = '<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i> Aucune année scolaire active.</div>'; return; }
    const periodes = DB.getPeriodesParNumero(null, annee.id);
    if (!periodes.length) { document.getElementById('ped-content').innerHTML = `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i> Aucune période n'est configurée pour ${esc(annee.annee)} (Paramétrage → Périodes).</div>`; return; }
    if (!_sel.periode || DB.getPeriodeById(_sel.periode)?.id_annee !== annee.id) {                // période d'une autre année : même numéro dans l'année affichée
      const num = DB.getPeriodeById(_sel.periode)?.numero;
      _sel.periode = (periodes.find(x => x.numero === num) || periodes[0]).id;
    }
    const p = +_sel.periode, pNum = DB.getPeriodeById(p).numero;
    const classes = DB.getClasses(annee.id);
    const canLock = DB.peut('notes.rouvrir');

    const rows = classes.map(cl => {
      const per = DB.calculerPeriode(cl.id, annee.id, p);
      const nbCm = per.matieres.length;
      const cells = per.types.map(t => {
        const ev = per.evaluations[t.id];
        const attendu = per.eleves.reduce((a, e) => a + e.attendu / (per.types.length || 1), 0) || per.effectif * nbCm;
        const saisi = ev ? DB.getNotes({ id_evaluation: ev.id }).length : 0;
        const pct = attendu ? Math.round(saisi / attendu * 100) : 0;
        const locked = ev?.statut === 'verrouillee';
        return `<td>
          <div style="display:flex;align-items:center;gap:.5rem;justify-content:center;">
            <div class="progress-bar" style="width:70px"><div class="progress-fill ${pct>=100?'green':pct>0?'blue':'orange'}" style="width:${pct}%"></div></div>
            <strong style="font-size:.8rem">${pct}%</strong>
            <button class="btn btn-sm btn-ghost" title="Saisir" onclick="Pedagogie.saisir(${p},'cat${cl.id_categorie}',${cl.id})"><i class="fas fa-pen-nib"></i></button>
            ${ev ? (locked
              ? `<button class="btn btn-sm btn-ghost" title="${canLock?'Déverrouiller':'Verrouillée'}" ${canLock?'':'disabled'} style="color:var(--danger)" onclick="Pedagogie.basculerVerrou(${ev.id})"><i class="fas fa-lock"></i></button>`
              : `<button class="btn btn-sm btn-ghost" title="Verrouiller (fin de saisie)" style="color:var(--success)" onclick="Pedagogie.basculerVerrou(${ev.id})"><i class="fas fa-lock-open"></i></button>`)
              : ''}
          </div></td>`;
      }).join('');
      return { cl, per, cells };
    });
    const typeNames = [...new Set(DB.getTypesEval().map(t => t.nom))];

    document.getElementById('ped-content').innerHTML = `
      <div class="filter-bar">
        <label><i class="fas fa-calendar-check"></i> Période
          <select class="filter-select" onchange="Pedagogie.setPeriodeSuivi(this.value)">
            ${periodes.map(x => `<option value="${x.id}" ${x.numero===pNum?'selected':''}>${x.nom}</option>`).join('')}
          </select></label>
        <span class="filter-note"><i class="fas fa-info-circle"></i> Les évaluations sont créées automatiquement à la première note saisie. Verrouillez une évaluation une fois la saisie terminée.</span>
      </div>
      <div class="table-container">
        <table>
          <thead><tr><th>Classe</th><th>Niveau</th><th>Élèves</th><th>Matières</th>
            <th colspan="2" style="text-align:center">Évaluations (avancement · saisie · verrou)</th></tr></thead>
          <tbody>${rows.map(r => `<tr>
            <td><strong>${esc(r.cl.nom)}</strong></td>
            <td><span class="badge badge-blue">${esc(r.per.categorie.nom)}</span> <small>/${r.per.bareme}</small></td>
            <td>${r.per.effectif}${r.per.incompletes ? ` <span class="badge badge-orange" title="Élèves dont des notes attendues ne sont pas saisies"><i class="fas fa-exclamation-triangle"></i> ${r.per.incompletes} incomplet(s)</span>` : ''}</td><td>${r.per.matieres.length}</td>
            ${r.cells}${r.per.types.length < 2 ? '<td></td>' : ''}</tr>`).join('') || '<tr><td colspan="6" class="table-empty">Aucune classe</td></tr>'}</tbody>
        </table>
      </div>
      <p style="margin-top:.75rem;font-size:.78rem;color:var(--text-muted)">Types d'évaluation par niveau : ${typeNames.join(', ')} — configurables dans Paramétrage → Types d'évaluation.</p>`;
  }

  function setPeriodeSuivi(v) { _sel.periode = +v; renderEvaluations(); }

  function basculerVerrou(id) {
    const ev = DB.getEvaluationById(id);
    const lock = ev.statut !== 'verrouillee';
    App.confirmModal(lock ? 'Verrouiller l\'évaluation' : 'Déverrouiller l\'évaluation',
      lock ? 'Les notes ne pourront plus être modifiées. Confirmer ?' : 'Les notes redeviendront modifiables. Confirmer ?', () => {
      DB.setEvaluationStatut(id, lock ? 'verrouillee' : 'ouverte');
      App.logAction('UPDATE', 'EVALUATION', `Évaluation #${id} ${lock ? 'verrouillée' : 'déverrouillée'}`);
      App.toast('success', lock ? 'Évaluation verrouillée' : 'Évaluation déverrouillée');
      if (App.currentTab === 'notes') renderNotes(); else renderEvaluations();
    }, lock);
  }

  function saisir(periode, type, classe) {
    _sel = { periode: +periode, type: /^cat/.test(type) ? type : +type, classe: +classe, cm: 'all' };
    App.navigate('pedagogie', 'notes');
  }

  /* ════════════════════════════════
     SAISIE DES NOTES
     Étape 2 : un type d'évaluation (cours OU composition) ou « Cours + Composition » côte à côte.
  ════════════════════════════════ */
  const typeCourt = t => t.code === 'cours' ? 'Cours' : t.code === 'compo' ? 'Compo' : t.nom;

  /** Types d'évaluation correspondant à la sélection (un type, ou tous ceux d'un niveau) */
  function typesSel() {
    if (!_sel.type) return [];
    const m = /^cat(\d+)$/.exec(String(_sel.type));
    if (m) return DB.getTypesEval(+m[1]);
    const t = DB.getTypeEvalById(+_sel.type);
    return t ? [t] : [];
  }

  function renderNotes() {
    const annee = DB.getAnneeVue();
    const host = document.getElementById('ped-content');
    if (!annee) { host.innerHTML = '<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i> Aucune année scolaire active.</div>'; return; }
    const cats = DB.getCategories(annee.id);
    // sélection d'une autre année (type d'évaluation d'un niveau d'une autre année) : remise à zéro
    if (_sel.type && !cats.some(c => c.id === typesSel()[0]?.id_categorie)) { _sel.type = ''; _sel.classe = ''; _sel.cm = 'all'; }
    // périodes applicables à la catégorie du type d'évaluation choisi (trimestres au primaire, semestres au collège / lycée)
    const catSel = typesSel()[0]?.id_categorie || null;
    const periodes = DB.getPeriodes(catSel, annee.id);
    if (!periodes.length) { host.innerHTML = `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i> Aucune période n'est configurée pour ${esc(annee.annee)} (Paramétrage → Périodes).</div>`; return; }
    if (!_sel.periode || !periodes.some(p => p.id === +_sel.periode)) {
      const num = DB.getPeriodeById(_sel.periode)?.numero;
      _sel.periode = (periodes.find(p => p.numero === num) || periodes[0]).id;
    }

    // par défaut : « cours + composition » de la première catégorie qui a des classes (moins de clics)
    if (!_sel.type) { const c0 = cats.find(c => DB.getClasses(annee.id).some(x => x.id_categorie === c.id)); if (c0) _sel.type = DB.getTypesEval(c0.id).length > 1 ? 'cat' + c0.id : (DB.getTypesEval(c0.id)[0]?.id || ''); }

    // type → niveau → classes
    const types = typesSel();
    const classes = types.length ? DB.getClasses(annee.id).filter(c => c.id_categorie === types[0].id_categorie) : [];
    if (_sel.classe && !classes.some(c => c.id === +_sel.classe)) { _sel.classe = ''; _sel.cm = 'all'; }
    const salles = _sel.classe ? DB.getSalles({ id_classe: +_sel.classe }) : [];
    if (_sel.salle && _sel.salle !== 'aucune' && !salles.some(x => x.id === +_sel.salle)) _sel.salle = '';
    const cms = _sel.classe ? DB.getClasseMatieres(+_sel.classe) : [];
    if (_sel.cm !== 'all' && !cms.some(c => c.id === +_sel.cm)) _sel.cm = cms[0]?.id ?? 'all';

    host.innerHTML = `
      <div class="card notes-bar">
        <div class="notes-bar-t">
          <div class="card-title"><i class="fas fa-pen-nib" style="color:var(--accent)"></i> Saisie des notes <span class="notes-an">${annee.annee}</span></div>
          <span class="save-state" id="save-state"></span>
        </div>
        <div class="note-flow">
          <div class="form-group" style="margin:0"><div class="step">1 · Période</div>
            <select class="form-control" onchange="Pedagogie.choisir('periode', this.value)">
              ${periodes.map(p => `<option value="${p.id}" ${p.id === +_sel.periode ? 'selected' : ''}>${esc(p.nom)}</option>`).join('')}
            </select></div>
          <div class="form-group" style="margin:0"><div class="step">2 · Type d'évaluation</div>
            <select class="form-control" onchange="Pedagogie.choisir('type', this.value)">
              <option value="">— Choisir —</option>
              ${cats.map(c => { const ts = DB.getTypesEval(c.id); return `<optgroup label="${esc(c.nom)} (notes sur ${c.bareme})">
                ${ts.length > 1 ? `<option value="cat${c.id}" ${String(_sel.type) === 'cat' + c.id ? 'selected' : ''}>★ ${ts.map(typeCourt).join(' + ')}</option>` : ''}
                ${ts.map(t => `<option value="${t.id}" ${t.id === +_sel.type ? 'selected' : ''}>${esc(t.nom)}</option>`).join('')}
              </optgroup>`; }).join('')}
            </select></div>
          <div class="form-group" style="margin:0"><div class="step">3 · Classe</div>
            <select class="form-control" ${types.length ? '' : 'disabled'} onchange="Pedagogie.choisir('classe', this.value)">
              <option value="">${types.length ? '— Choisir une classe —' : '— d\'abord le type —'}</option>
              ${classes.map(c => `<option value="${c.id}" ${c.id === +_sel.classe ? 'selected' : ''}>${esc(c.nom)} (${DB.getEffectif(c.id, annee.id).length} élèves)</option>`).join('')}
            </select></div>
          ${salles.length ? `<div class="form-group" style="margin:0"><div class="step">Salle</div>
            <select class="form-control" onchange="Pedagogie.choisir('salle', this.value)">${App.optionsSalles(annee.id, +_sel.classe, _sel.salle)}</select></div>` : ''}
          <div class="form-group" style="margin:0"><div class="step">4 · Matière</div>
            <select class="form-control" ${cms.length ? '' : 'disabled'} onchange="Pedagogie.choisir('cm', this.value)">
              <option value="all">Toutes les matières (${cms.length}) — grille large</option>
              ${cms.map(cm => `<option value="${cm.id}" ${cm.id === +_sel.cm ? 'selected' : ''}>${esc(DB.getMatiereById(cm.id_matiere)?.nom || '?')} (coef ${cm.coefficient})</option>`).join('')}
            </select></div>
        </div>
      </div>
      <div id="note-grid-content"></div>`;
    chargerGrille();
  }

  function choisir(key, val) {
    flushNow();
    if (key === 'type') { _sel.type = /^cat/.test(val) ? val : (val ? +val : ''); _sel.classe = ''; _sel.cm = 'all'; }
    else if (key === 'classe') { _sel.classe = val ? +val : ''; _sel.salle = ''; _sel.cm = val ? (DB.getClasseMatieres(+val)[0]?.id ?? 'all') : 'all'; }
    else if (key === 'salle') _sel.salle = val;
    else if (key === 'cm') _sel.cm = val === 'all' ? 'all' : +val;
    else _sel[key] = +val;
    renderNotes();
  }

  function chargerGrille() {
    const host = document.getElementById('note-grid-content');
    const annee = DB.getAnneeVue();
    _ctx = null;
    const types = typesSel();
    if (!types.length || !_sel.classe) {
      host.innerHTML = `<div class="empty-state"><div class="empty-state-icon"><i class="fas fa-pen-nib"></i></div>
        <h3>Choisissez le type d'évaluation puis la classe</h3>
        <p>Les matières de la classe et ses élèves s'affichent ensuite automatiquement. Chaque élève a deux notes par matière : <strong>cours</strong> et <strong>composition</strong>.</p></div>`;
      return;
    }
    const classe = DB.getClasseById(_sel.classe);
    const cat = DB.getCategorieById(classe.id_categorie);
    const periode = DB.getPeriodeById(_sel.periode);
    const effectif = DB.getEffectif(classe.id, annee.id, _sel.salle || undefined);
    const salleSel = _sel.salle && _sel.salle !== 'aucune' ? DB.getSalleById(+_sel.salle) : null;
    const allCms = DB.getClasseMatieres(classe.id).map(cm => ({ ...cm, nom: DB.getMatiereById(cm.id_matiere)?.nom || '?' }));
    const cms = _sel.cm === 'all' ? allCms : allCms.filter(c => c.id === +_sel.cm);

    if (!allCms.length) { host.innerHTML = `<div class="alert alert-warning"><i class="fas fa-exclamation-circle"></i> Aucune matière n'est affectée à <strong>${esc(classe.nom)}</strong>. <a href="#" onclick="App.navigate('parametrage','matieres','affectations');return false" style="text-decoration:underline">Affecter des matières</a>.</div>`; return; }
    if (!effectif.length) { host.innerHTML = `<div class="alert alert-warning"><i class="fas fa-exclamation-circle"></i> Aucun élève inscrit dans <strong>${esc(classe.nom)}${salleSel ? ' — ' + esc(salleSel.nom) : _sel.salle === 'aucune' ? ' (sans salle)' : ''}</strong>.</div>`; return; }

    const evs = {}, maps = {}, locked = {};
    types.forEach(t => {
      evs[t.id] = DB.findEvaluation(classe.id, annee.id, periode.id, t.id);
      maps[t.id] = evs[t.id] ? DB.getNotesMap(evs[t.id].id) : new Map();
      locked[t.id] = evs[t.id]?.statut === 'verrouillee' || annee.statut === 'cloturee';          // année clôturée : consultation seule
    });
    _ctx = { classe, cat, types, evs, locked, periode, annee, effectif, cms, bareme: cat.bareme };
    const multi = types.length > 1;
    const lockedTypes = types.filter(t => locked[t.id]);
    const canUnlock = DB.peut('notes.rouvrir');
    const validation = DB.getValidationResultats(classe.id, annee.id, periode.id);          // résultats définitifs : verrou posé par la validation
    const pRouvrir = encodeURIComponent(JSON.stringify({ id_annee: annee.id, titre: classe.nom + ' — ' + periode.nom, items: [{ id_classe: classe.id, id_periode: periode.id }] }));

    // matières complètes (toutes les notes prévues saisies pour tous les élèves) : pastille verte dans les onglets
    const complet = cm => types.every(t => cm.types_prevus?.[t.code] === false || effectif.every(({ inscription }) => maps[t.id].has(cm.id + '|' + inscription.id)));
    const mm = n => String(n).replace('.', ',');
    host.innerHTML = `
      <div class="card notes-card">
        <div class="notes-head">
          <div class="notes-title">
            <h3>${esc(classe.nom)}${salleSel ? ' — ' + esc(salleSel.nom) : ''}</h3>
            <span class="chip">${multi ? types.map(typeCourt).join(' + ') : esc(types[0].nom)}</span>
            <span class="chip">${esc(periode.nom)}</span>
            <span class="chip">Notes sur ${cat.bareme}</span>
            <span class="chip">${effectif.length} élève(s)</span>
            ${validation ? `<span class="badge badge-green" title="Validés le ${esc(new Date(validation.date).toLocaleString('fr-FR'))} par ${esc(validation.par?.nom || '')}"><i class="fas fa-lock"></i> Résultats définitifs</span>` : lockedTypes.map(t => `<span class="badge badge-red"><i class="fas fa-lock"></i> ${esc(typeCourt(t))} verrouillée</span>`).join('')}
            ${annee.statut === 'cloturee' ? '<span class="badge badge-orange"><i class="fas fa-eye"></i> Année clôturée — lecture seule</span>' : ''}
          </div>
          <div class="notes-actions">
            <div class="notes-progress" title="Notes saisies / notes attendues"><div class="progress-bar"><div class="progress-fill blue" id="np-fill" style="width:0"></div></div><span id="np-txt"></span></div>
            ${validation ? (canUnlock ? `<button class="btn btn-sm btn-warning" onclick="Statuts.rouvrir('${pRouvrir}')"><i class="fas fa-lock-open"></i> Rouvrir les résultats</button>` : '')
              : canUnlock && annee.statut !== 'cloturee' ? lockedTypes.map(t => `<button class="btn btn-sm btn-warning" onclick="Pedagogie.basculerVerrou(${evs[t.id].id})"><i class="fas fa-unlock"></i> Déverrouiller ${esc(typeCourt(t))}</button>`).join('') : ''}
            <button class="btn btn-sm btn-ghost" title="Historique des notes de cette classe pour la période" onclick="Pedagogie.voirHistorique(${classe.id}, ${periode.id})"><i class="fas fa-history"></i> Historique</button>
            ${lockedTypes.length < types.length ? `<button class="btn btn-sm btn-success" onclick="Pedagogie.flushNow(true)"><i class="fas fa-save"></i> Enregistrer</button>` : ''}
          </div>
        </div>
        <div class="mat-chips" role="tablist" aria-label="Matières">
          <button class="mat-chip ${_sel.cm === 'all' ? 'on' : ''}" role="tab" onclick="Pedagogie.choisir('cm','all')">Toutes <small>${allCms.length}</small></button>
          ${allCms.map(cm => `<button class="mat-chip ${cm.id === +_sel.cm ? 'on' : ''}" role="tab" title="Coefficient ${cm.coefficient}" onclick="Pedagogie.choisir('cm',${cm.id})">${complet(cm) ? '<i class="fas fa-check-circle ok"></i>' : ''}${esc(cm.nom)} <small>×${mm(cm.coefficient)}</small></button>`).join('')}
        </div>
        <details class="note-hint"><summary><i class="fas fa-circle-info"></i> Aide à la saisie</summary>
          <ul><li>Saisissez <strong>0</strong> uniquement pour une note réellement nulle ; une case vide = note non saisie (jamais comptée comme 0).</li>
            <li>Virgule ou point acceptés ; <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Entrée</kbd> pour passer à l'élève suivant ; chaque note est enregistrée automatiquement.</li>
            <li>Les moyennes de la classe (pied du tableau) et par élève se mettent à jour pendant la saisie.</li></ul></details>
        <div class="note-grid-wrap">
          <table class="note-grid">
            <thead>
              <tr><th class="sticky" style="text-align:left" ${multi ? 'rowspan="2"' : ''}>Élève</th>
                ${cms.map(cm => `<th class="mat" colspan="${types.length + (multi ? 1 : 0)}" title="Coefficient ${cm.coefficient}">${esc(cm.nom)} <small>coef ${mm(cm.coefficient)}</small></th>`).join('')}
                <th ${multi ? 'rowspan="2"' : ''} class="cnt">Saisies</th></tr>
              ${multi ? `<tr class="sub">${cms.map(() => types.map(t => `<th>${esc(typeCourt(t))}</th>`).join('') + '<th>Moy.</th>').join('')}</tr>` : ''}
            </thead>
            <tbody>
              ${effectif.map(({ inscription, eleve }, idx) => `<tr>
                <td class="sticky"><div class="el"><span class="el-n">${idx + 1}</span>${App.avatar(eleve, 30)}
                  <div class="el-id"><div class="el-nom">${esc(eleve.nom)} ${esc(eleve.prenom)}</div>
                  <div class="el-mat">${esc(eleve.matricule)} · ${eleve.sexe}</div></div></div></td>
                ${cms.map(cm => types.map(t => {
                  const v = maps[t.id].get(cm.id + '|' + inscription.id);
                  const off = cm.types_prevus?.[t.code] === false;
                  return `<td class="c"><input class="note-cell" type="text" inputmode="decimal" autocomplete="off" aria-label="${esc(eleve.nom)} — ${esc(cm.nom)} — ${esc(typeCourt(t))}"
                    data-cm="${cm.id}" data-type="${t.id}" data-insc="${inscription.id}" value="${v ?? ''}" ${locked[t.id] || off ? 'disabled' : ''} ${off ? 'title="Pas de note de ' + esc(typeCourt(t).toLowerCase()) + ' pour cette matière" placeholder="—"' : ''}
                    oninput="Pedagogie.surSaisie(this)" onchange="Pedagogie.surChangement(this)" onkeydown="Pedagogie.surTouche(event,this)" onfocus="this.select()" /></td>`;
                }).join('') + (multi ? `<td class="moy-cell" id="mm-${cm.id}-${inscription.id}"></td>` : '')).join('')}
                <td class="moy-cell" id="cnt-${inscription.id}"></td></tr>`).join('')}
            </tbody>
            <tfoot><tr><td class="sticky">Moyenne de la classe</td>
              ${cms.map(cm => types.map(t => `<td class="moy-cell" id="avg-${cm.id}-${t.id}"></td>`).join('') + (multi ? `<td class="moy-cell" id="avgm-${cm.id}"></td>` : '')).join('')}<td></td></tr></tfoot>
          </table>
        </div>
      </div>`;
    majPied();
    setTimeout(() => document.querySelector('.note-cell:not([disabled])')?.focus(), 80);
  }

  function recharger() { renderNotes(); }

  /** Valide un champ : retourne { ok, valeur } — vide = suppression */
  function lire(input) {
    const raw = input.value.trim().replace(',', '.');
    if (raw === '') return { ok: true, valeur: null };
    const v = Number(raw);
    if (!isFinite(v) || v < 0 || v > _ctx.bareme) return { ok: false };
    return { ok: true, valeur: v };
  }

  function surSaisie(input) {
    const r = lire(input);
    input.classList.toggle('invalid', !r.ok);
    input.title = r.ok ? '' : `Valeur invalide : la note doit être comprise entre 0 et ${_ctx.bareme}`;
    input.classList.remove('saved');
    if (r.ok) majPied();
  }

  function surChangement(input) {
    if (!_ctx) return;
    const r = lire(input);
    if (!r.ok) { setEtat('err', `Note hors barème (0 – ${_ctx.bareme})`); return; }
    const { cm, type, insc } = input.dataset;
    _queue.set(`${type}|${cm}|${insc}`, { type: +type, id_classe_matiere: +cm, id_inscription: +insc, valeur: r.valeur, el: input });
    setEtat('', 'Modification…');
    clearTimeout(_flushTimer);
    _flushTimer = setTimeout(() => flushNow(), 600);
    majPied();
  }

  function surTouche(e, input) {
    const k = e.key; if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(k)) return;
    e.preventDefault();
    const cells = [...document.querySelectorAll(`.note-cell[data-cm="${input.dataset.cm}"][data-type="${input.dataset.type}"]:not([disabled])`)];
    const i = cells.indexOf(input);
    const next = cells[k === 'ArrowUp' ? i - 1 : i + 1];
    if (next) next.focus();
    else if (k === 'Enter') { const all = [...document.querySelectorAll('.note-cell:not([disabled])')]; all[all.indexOf(input) + 1]?.focus(); }
  }

  function setEtat(cls, msg) {
    const el = document.getElementById('save-state'); if (!el) return;
    el.className = 'save-state ' + cls;
    el.innerHTML = (cls === 'ok' ? '<i class="fas fa-check-circle"></i> ' : cls === 'err' ? '<i class="fas fa-exclamation-circle"></i> ' : '<i class="fas fa-circle-notch fa-spin"></i> ') + msg;
  }

  /** Enregistre immédiatement le lot en attente (une écriture par type d'évaluation) */
  function flushNow(manual) {
    clearTimeout(_flushTimer);
    if (!_ctx || !_queue.size) { if (manual) App.toast('info', 'Rien à enregistrer', 'Toutes les notes sont déjà enregistrées.'); return; }
    const items = [..._queue.values()]; _queue = new Map();
    let total = 0;
    try {
      const parType = new Map();
      items.forEach(i => { if (!parType.has(i.type)) parType.set(i.type, []); parType.get(i.type).push(i); });
      for (const [typeId, list] of parType) {
        const ev = _ctx.evs[typeId] || (_ctx.evs[typeId] = DB.getOrCreateEvaluation(_ctx.classe.id, _ctx.annee.id, _ctx.periode.id, typeId));
        const r = DB.saveNotes(ev.id, list.map(({ id_classe_matiere, id_inscription, valeur }) => ({ id_classe_matiere, id_inscription, valeur })));
        total += r.saved + r.deleted;
        list.forEach(i => { if (i.el?.isConnected) i.el.classList.add('saved'); });
      }
      App.logAction('UPDATE', 'NOTE', `Notes ${_ctx.classe.nom} · ${_ctx.periode.nom} (${total} modification(s))`);
      setEtat('ok', `Enregistré — ${total} modification(s)`);
      if (manual) App.toast('success', 'Notes enregistrées', `${total} modification(s).`);
    } catch (err) {
      items.forEach(i => { if (i.el?.isConnected) i.el.classList.add('invalid'); });
      setEtat('err', err.message); App.toast('error', 'Enregistrement refusé', err.message, 6000);
    }
  }

  /** Moyennes de colonnes, moyenne de matière provisoire et compteurs (affichage uniquement) */
  function majPied() {
    if (!_ctx) return;
    const multi = _ctx.types.length > 1;
    const cols = {}, vals = {}, rows = {};
    document.querySelectorAll('.note-cell').forEach(inp => {
      const r = lire(inp);
      if (!r.ok || r.valeur === null) return;
      const { cm, type, insc } = inp.dataset;
      (cols[cm + '-' + type] ||= []).push(r.valeur);
      vals[`${cm}|${insc}|${type}`] = r.valeur;
      rows[insc] = (rows[insc] || 0) + 1;
    });
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    const f2 = v => v.toFixed(2).replace('.', ',');
    _ctx.cms.forEach(cm => {
      _ctx.types.forEach(t => { const el = document.getElementById(`avg-${cm.id}-${t.id}`); const v = cols[cm.id + '-' + t.id]; if (el) el.textContent = v?.length ? f2(avg(v)) : '—'; });
      if (multi) {
        const moys = [];
        _ctx.effectif.forEach(({ inscription }) => {
          const tC = _ctx.types.find(t => t.code === 'cours'), tP = _ctx.types.find(t => t.code === 'compo');
          const cours = tC ? vals[`${cm.id}|${inscription.id}|${tC.id}`] : undefined, compo = tP ? vals[`${cm.id}|${inscription.id}|${tP.id}`] : undefined;
          const m = DB.FORMULES.moyenneMatiere(cours === undefined ? null : cours, compo === undefined ? null : compo, cm.coefficient);   // (cours + compo × coef) / (coef + 1)
          const el = document.getElementById(`mm-${cm.id}-${inscription.id}`);
          if (m !== null) { moys.push(m); if (el) { el.textContent = f2(m); el.style.color = m >= _ctx.cat.seuil ? 'var(--success)' : 'var(--danger)'; } } else if (el) el.textContent = '—';
        });
        const el = document.getElementById('avgm-' + cm.id); if (el) el.textContent = moys.length ? f2(avg(moys)) : '—';
      }
    });
    const total = _ctx.cms.reduce((n, cm) => n + _ctx.types.filter(t => cm.types_prevus?.[t.code] !== false).length, 0);
    _ctx.effectif.forEach(({ inscription }) => {
      const el = document.getElementById('cnt-' + inscription.id);
      if (el) { const n = rows[inscription.id] || 0; el.innerHTML = `<span class="chip" style="${n === total ? 'color:var(--success)' : ''}">${n}/${total}</span>`; }
    });
    const attendu = total * _ctx.effectif.length, saisi = Object.values(rows).reduce((a, n) => a + n, 0);
    const fill = document.getElementById('np-fill'), txt = document.getElementById('np-txt');
    if (fill) { const p = attendu ? Math.round(saisi / attendu * 100) : 0; fill.style.width = p + '%'; fill.className = 'progress-fill ' + (p >= 100 ? 'green' : 'blue'); }
    if (txt) txt.textContent = saisi + ' / ' + attendu;
  }

  return { filtreHistorique, pageHistorique, voirHistorique, exporterHistorique,
    render, switchTab,
    renderMatieres, matiereSubTab, saveMatiere, editMatiere, supprimerMatiere,
    setPeriodeSuivi, basculerVerrou, saisir,
    choisir, surSaisie, surChangement, surTouche, flushNow, recharger
  };
})();

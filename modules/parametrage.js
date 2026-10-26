/* ═══════════════════════════════════════════════════════════
   MODULE PARAMÉTRAGE — École, Années (reconduction), Classes et niveaux, Matières et affectations,
   Catégories, Périodes, Types d'évaluation, Couleurs de l'interface, Modèles de documents

   Les rubriques annuelles (classes, matières, affectations, catégories, périodes, types) concernent TOUJOURS
   l'année sélectionnée dans la barre du haut : modifier une année ne touche jamais les autres.
═══════════════════════════════════════════════════════════ */

const Parametrage = (() => {

  let _logo;   // undefined = inchangé, null = retiré, sinon data-URL
  const esc = App.esc;

  // rubriques dans le même ordre que le menu : Établissement · Année scolaire · Structure pédagogique
  const TABS = [
    { id:'ecole',      icon:'fas fa-building',       label:'École',                    perm:'ecole.voir' },
    { id:'modeles',    icon:'fas fa-file-invoice',   label:'Modèles de documents',     perm:'ecole.voir' },
    { id:'bulletins',  icon:'fas fa-file-alt',       label:'Bulletins',                perm:'ecole.voir' },
    { id:'couleurs',   icon:'fas fa-palette',        label:'Couleurs',                 perm:'ecole.voir' },
    { id:'annees',     icon:'fas fa-calendar',       label:'Années scolaires',         perm:'annees.voir' },
    { id:'periodes',   icon:'fas fa-calendar-check', label:'Périodes',                 perm:'configuration.voir', annuel:true },
    { id:'classes',    icon:'fas fa-chalkboard',     label:'Classes et niveaux',       perm:'classes.voir',  annuel:true },
    { id:'salles',     icon:'fas fa-door-open',      label:'Salles',                   perm:'classes.voir',  annuel:true },
    { id:'matieres',   icon:'fas fa-atom',           label:'Matières et affectations', perm:'matieres.voir', annuel:true },
    { id:'categories', icon:'fas fa-tags',           label:'Catégories',               perm:'configuration.voir', annuel:true },
    { id:'types-eval', icon:'fas fa-list-check',     label:'Types d\'évaluation',      perm:'configuration.voir', annuel:true }
  ];
  const tabsVisibles = () => TABS.filter(t => DB.peut(t.perm));

  function render(tab, subtab) {
    const vis = tabsVisibles();
    const t = vis.some(x => x.id === tab) ? tab : (vis[0]?.id || 'ecole');
    document.getElementById('page-content').innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1><i class="fas fa-cog" style="color:var(--accent)"></i> Paramétrage</h1>
          <p>Configuration de l'établissement et de chaque année scolaire</p>
        </div>
      </div>
      ${App.buildTabs(vis, t, 'Parametrage.switchTab')}
      <div id="param-content"></div>`;
    switchTab(t, subtab);
  }

  function switchTab(tab, subtab) {
    document.querySelectorAll('#page-content > .tabs-nav .tab-btn').forEach(b => {
      const bTab = b.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
      b.classList.toggle('active', bTab === tab);
    });
    switch(tab) {
      case 'ecole':      renderEcole(); break;
      case 'annees':     renderAnnees(); break;
      case 'classes':    renderClasses(subtab); break;
      case 'salles':     renderSalles(); break;
      case 'matieres':   renderMatieres(subtab); break;
      case 'categories': renderCategories(); break;
      case 'periodes':   renderPeriodes(); break;
      case 'modeles':    renderModeles(); break;
      case 'types-eval': renderTypesEval(); break;
      case 'couleurs':   renderCouleurs(); break;
      case 'bulletins':  renderBulletinsConfig(); break;
    }
  }

  /** Bandeau des rubriques annuelles : année configurée + changement rapide d'année */
  function bandeauAnnee() {
    const v = DB.getAnneeVue(), annees = DB.getAnnees().slice().sort((a, b) => b.annee.localeCompare(a.annee));
    if (!v) return `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Aucune année scolaire : créez-en une dans <a href="#" onclick="Parametrage.switchTab('annees');return false" style="text-decoration:underline">Années scolaires</a>.</div></div>`;
    const st = { ouverte: ['green', 'en cours'], preparation: ['orange', 'en préparation'], cloturee: ['gray', 'clôturée — lecture seule'] }[v.statut] || ['gray', v.statut];
    return `<div class="annee-param"><i class="fas fa-calendar-alt" style="color:var(--accent)"></i>
      <span>Configuration de l'année <strong>${esc(v.annee)}</strong> <span class="badge badge-${st[0]}">${st[1]}</span></span>
      <span style="flex:1"></span>
      ${annees.length > 1 ? `<label style="display:flex;align-items:center;gap:.4rem">Changer d'année
        <select class="filter-select" onchange="App.changerAnneeVue(this.value)">${annees.map(a => `<option value="${a.id}" ${a.id === v.id ? 'selected' : ''}>${esc(a.annee)}</option>`).join('')}</select></label>` : ''}
    </div>`;
  }

  /* ════════════════════════════════
     CLASSES ET NIVEAUX (déplacé depuis Scolarité)
  ════════════════════════════════ */
  function renderClasses(subtab) {
    const v = DB.getAnneeVue();
    const cats = v ? DB.getCategories(v.id) : [];
    document.getElementById('param-content').innerHTML = `${bandeauAnnee()}
      ${v ? `<div class="card" style="margin-bottom:1rem;padding:.75rem 1rem">
        <div style="display:flex;align-items:center;gap:.6rem;flex-wrap:wrap">
          <strong style="font-size:.88rem"><i class="fas fa-layer-group" style="color:var(--accent)"></i> Niveaux de ${esc(v.annee)} :</strong>
          ${cats.map(c => `<span class="badge badge-blue" title="Notes sur ${c.bareme}, réussite ≥ ${c.seuil}">${esc(c.nom)} · /${c.bareme} · ${DB.getClasses(v.id).filter(x => x.id_categorie === c.id).length} classe(s)</span>`).join(' ') || '<span class="badge badge-gray">aucun niveau</span>'}
          <span style="flex:1"></span>
          ${DB.peut('parametrage.configuration') ? `<button class="btn btn-sm btn-secondary" onclick="Parametrage.switchTab('categories')"><i class="fas fa-sliders-h"></i> Gérer les niveaux</button>` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;margin-top:.6rem;padding-top:.6rem;border-top:1px solid var(--border)">
          <strong style="font-size:.88rem"><i class="fas fa-award" style="color:var(--accent)"></i> Classes d'examen :</strong>
          ${DB.getClasses(v.id).filter(c => c.examen).map(c => `<span class="badge badge-purple">${esc(c.nom)}</span>`).join(' ') || '<span class="badge badge-gray">aucune — toutes les classes sont intermédiaires</span>'}
          <span style="flex:1"></span>
          ${DB.peut('classes.gerer') && !DB.consultationSeule() ? `<button class="btn btn-sm btn-secondary" onclick="Parametrage.ouvrirExamens()"><i class="fas fa-award"></i> Choisir les classes d'examen</button>` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;margin-top:.6rem;padding-top:.6rem;border-top:1px solid var(--border)">
          <label style="display:flex;gap:.5rem;align-items:center;cursor:pointer;font-size:.88rem"><input type="checkbox" ${DB.optionsReinscription().examen_obligatoire ? 'checked' : ''} ${DB.peut('ecole.modifier') ? '' : 'disabled'} onchange="Parametrage.setOptionExamen(this.checked)">
            <span><strong>Champs d'examen obligatoires</strong> à la réinscription (PV, école d'origine, moyenne et rang à l'examen national)</span></label>
          <span style="flex:1"></span>
          <button class="btn btn-sm btn-secondary" onclick="Parametrage.switchTab('salles')"><i class="fas fa-door-open"></i> Gérer les salles</button>
        </div></div>` : ''}
      <div id="scolarite-content"></div>`;
    if (v) Scolarite.renderClasses(subtab);
  }

  /** Sélection des classes d'examen de l'année (les autres sont intermédiaires) — reconduite avec les classes */
  function ouvrirExamens() {
    const v = DB.getAnneeVue(), classes = DB.getClasses(v.id);
    App.openModal(`Classes d'examen — ${esc(v.annee)}`, `
      <p style="margin-bottom:.75rem;color:var(--text-secondary)">Cochez les classes qui se terminent par un examen officiel. À la réinscription, leurs élèves reçoivent une décision explicite <strong>Admis</strong> ou <strong>Redoubler</strong> (et non le seul seuil de moyenne). Les classes non cochées sont des classes intermédiaires.</p>
      ${DB.getCategories(v.id).map(cat => { const l = classes.filter(c => c.id_categorie === cat.id).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
        return l.length ? `<div class="form-section-title">${esc(cat.nom)}</div><div class="reco-grid" style="margin-bottom:.75rem">${l.map(c => `<label class="reco-item"><input type="checkbox" class="ex-cl" value="${c.id}" ${c.examen ? 'checked' : ''}><span><strong>${esc(c.nom)}</strong><small>${DB.getNbInscrits(c.id)} inscrit(s)</small></span></label>`).join('')}</div>` : ''; }).join('')}
      <p class="form-hint">La configuration est conservée lors de la reconduction des classes vers une nouvelle année.</p>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button><button class="btn btn-primary" onclick="Parametrage.saveExamens()"><i class="fas fa-save"></i> Enregistrer</button>`, 'lg');
  }
  function saveExamens() {
    try {
      const n = DB.setClassesExamen(DB.getAnneeVue().id, [...document.querySelectorAll('.ex-cl:checked')].map(x => +x.value));
      App.logAction('UPDATE', 'CLASSE', `Classes d'examen : ${n}`);
      App.closeModal(); App.toast('success', 'Classes d\'examen enregistrées', `${n} classe(s) d'examen.`); renderClasses();
    } catch (err) { App.toast('error', 'Erreur', err.message); }
  }

  /* ════════════════════════════════
     SALLES — subdivisions d'une classe (niveau) pour répartir les élèves (7ème Année → 7ème A, 7ème B…).
     Les matières, coefficients, évaluations et notes restent ceux de la classe : rien n'est dupliqué par salle.
  ════════════════════════════════ */
  let _fs = { classe: '' };
  function renderSalles() {
    const v = DB.getAnneeVue(), host = document.getElementById('param-content');
    if (!v) { host.innerHTML = bandeauAnnee(); return; }
    const classes = DB.getClasses(v.id).slice().sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
    if (_fs.classe && !classes.some(c => c.id === +_fs.classe)) _fs.classe = '';
    const gerer = DB.peut('classes.modifier') && !DB.consultationSeule(), creer = DB.peut('classes.creer') && !DB.consultationSeule();
    const vues = classes.filter(c => !_fs.classe || c.id === +_fs.classe);
    const lignes = vues.flatMap(c => {
      const salles = DB.getSalles({ id_classe: c.id }), sans = DB.getNbInscrits(c.id, v.id, 'aucune');
      if (!salles.length) return [`<tr><td><strong>${esc(c.nom)}</strong> <small style="color:var(--text-muted)">ordre ${c.ordre}</small></td><td colspan="4"><small style="color:var(--text-muted)">Aucune salle — ${DB.getNbInscrits(c.id, v.id)} élève(s) dans la classe</small></td>
        <td>${creer ? `<button class="btn btn-sm btn-secondary" onclick="Parametrage.creationRapideSalles(${c.id})"><i class="fas fa-magic"></i> Créer des salles</button>` : ''}</td></tr>`];
      return salles.map((s, k) => {
        const n = DB.getNbInscrits(c.id, v.id, s.id), pct = s.capacite ? Math.min(100, Math.round(n / s.capacite * 100)) : null;
        return `<tr>
          <td>${k === 0 ? `<strong>${esc(c.nom)}</strong> <small style="color:var(--text-muted)">ordre ${c.ordre}</small>${sans ? `<br><span class="badge badge-orange" title="Élèves inscrits sans salle">${sans} sans salle</span>` : ''}` : ''}</td>
          <td><strong>${esc(s.nom)}</strong> <small style="color:var(--text-muted)">${esc(s.code)}</small></td>
          <td>${s.capacite || '—'}</td>
          <td><div style="display:flex;align-items:center;gap:.5rem"><strong>${n}</strong>${pct !== null ? `<div class="progress-bar" style="width:70px"><div class="progress-fill ${pct >= 100 ? 'red' : pct > 85 ? 'orange' : 'green'}" style="width:${pct}%"></div></div>` : ''}</div></td>
          <td><span class="badge badge-${s.statut === 'inactive' ? 'gray' : 'green'}">${s.statut === 'inactive' ? 'inactive' : 'active'}</span></td>
          <td><div class="table-actions">
            ${gerer ? `<button class="btn btn-sm btn-ghost" title="Modifier" onclick="Parametrage.ouvrirFormSalle(${s.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-ghost" title="${s.statut === 'inactive' ? 'Activer' : 'Désactiver'}" onclick="Parametrage.basculerSalle(${s.id})"><i class="fas fa-${s.statut === 'inactive' ? 'toggle-off' : 'toggle-on'}"></i></button>` : ''}
            ${DB.peut('classes.supprimer') && !DB.consultationSeule() ? `<button class="btn btn-sm btn-ghost" style="color:var(--danger)" title="Supprimer (si jamais utilisée)" onclick="Parametrage.supprimerSalle(${s.id})"><i class="fas fa-trash"></i></button>` : ''}
          </div></td></tr>`;
      });
    }).join('');
    const total = DB.getSalles({ id_annee: v.id }).length;
    host.innerHTML = `${bandeauAnnee()}
      <div class="alert alert-info" style="margin-bottom:1rem"><i class="fas fa-door-open"></i><div>Une <strong>classe</strong> est un niveau scolaire (matières, coefficients, progression) ; ses <strong>salles</strong> répartissent les élèves (ex. 7ème Année → 7ème A, 7ème B). Si une classe a des salles actives, chaque inscription doit en choisir une. La capacité est facultative : si elle est renseignée, elle est vérifiée.</div></div>
      <div class="table-container">
        <div class="table-toolbar">
          <div class="table-toolbar-left" style="flex-wrap:wrap">
            <select class="filter-select" onchange="Parametrage.filtreSalles(this.value)"><option value="">Toutes les classes</option>${classes.map(c => `<option value="${c.id}" ${+_fs.classe === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select>
            <span style="font-size:.82rem;color:var(--text-muted)">${total} salle(s) en ${esc(v.annee)}</span></div>
          <div class="table-toolbar-right">${creer ? `<button class="btn btn-secondary btn-sm" onclick="Parametrage.creationRapideSalles(${_fs.classe || 'null'})"><i class="fas fa-magic"></i> Création rapide</button>
            <button class="btn btn-primary btn-sm" onclick="Parametrage.ouvrirFormSalle(null)"><i class="fas fa-plus"></i> Nouvelle salle</button>` : ''}</div>
        </div>
        <table><thead><tr><th>Classe</th><th>Salle</th><th>Capacité</th><th>Effectif</th><th>Statut</th><th>Actions</th></tr></thead><tbody>${lignes || '<tr><td colspan="6" class="table-empty">Aucune classe</td></tr>'}</tbody></table>
      </div>`;
  }
  function filtreSalles(v) { _fs.classe = v; renderSalles(); }
  function ouvrirFormSalle(id) {
    const s = id ? DB.getSalleById(id) : null, v = DB.getAnneeVue();
    const classes = DB.getClasses(v.id).filter(c => c.statut !== 'inactive' || c.id === s?.id_classe).sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
    App.openModal(s ? `Modifier la salle ${esc(s.nom)}` : 'Nouvelle salle', `
      <div class="form-grid form-grid-2">
        <div class="form-group form-full"><label>Classe (niveau) <span class="required">*</span></label>
          <select class="form-control" id="sa-classe">${classes.map(c => `<option value="${c.id}" ${(s ? s.id_classe : +_fs.classe) === c.id ? 'selected' : ''}>${esc(c.nom)} (ordre ${c.ordre})</option>`).join('')}</select></div>
        <div class="form-group"><label>Nom de la salle <span class="required">*</span></label><input class="form-control" id="sa-nom" value="${esc(s?.nom || '')}" placeholder="Ex : 7ème A"></div>
        <div class="form-group"><label>Code</label><input class="form-control" id="sa-code" value="${esc(s?.code || '')}" placeholder="Généré si vide" maxlength="15" style="text-transform:uppercase"></div>
        <div class="form-group"><label>Capacité (facultative)</label><input type="number" class="form-control" id="sa-cap" min="1" max="500" value="${s?.capacite ?? ''}" placeholder="Illimitée"></div>
        <div class="form-group"><label>Statut</label><select class="form-control" id="sa-statut"><option value="active" ${s?.statut !== 'inactive' ? 'selected' : ''}>Active</option><option value="inactive" ${s?.statut === 'inactive' ? 'selected' : ''}>Inactive</option></select></div>
      </div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button><button class="btn btn-primary" onclick="Parametrage.saveSalle(${id || 'null'})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }
  function saveSalle(id) {
    const g = k => document.getElementById(k).value.trim();
    const data = { id_classe: +g('sa-classe'), nom: g('sa-nom'), code: g('sa-code').toUpperCase(), capacite: g('sa-cap'), statut: g('sa-statut') };
    try { id ? DB.updateSalle(id, data) : DB.createSalle(data); App.closeModal(); App.toast('success', id ? 'Salle mise à jour' : 'Salle créée'); renderSalles(); }
    catch (err) { App.toast('error', 'Salle non enregistrée', err.message, 6000); }
  }
  function basculerSalle(id) {
    const s = DB.getSalleById(id);
    try { DB.updateSalle(id, { statut: s.statut === 'inactive' ? 'active' : 'inactive' }); App.toast('success', s.statut === 'inactive' ? 'Salle activée' : 'Salle désactivée'); renderSalles(); }
    catch (err) { App.toast('error', 'Action refusée', err.message, 6000); }
  }
  function supprimerSalle(id) {
    const s = DB.getSalleById(id);
    App.confirmModal('Supprimer la salle', `Supprimer la salle « ${esc(s.nom)} » ? (refusé si elle a déjà accueilli des élèves : désactivez-la plutôt)`, () => {
      try { DB.supprimerSalle(id); App.toast('success', 'Salle supprimée'); renderSalles(); } catch (err) { App.toast('error', 'Suppression refusée', err.message, 6000); }
    }, true);
  }
  /** Création rapide : plusieurs salles d'une classe en une fois (« 7ème A, 7ème B, 7ème C ») */
  function creationRapideSalles(id_classe) {
    const v = DB.getAnneeVue(), classes = DB.getClasses(v.id).filter(c => c.statut !== 'inactive').sort((a, b) => (a.ordre || 0) - (b.ordre || 0));
    const c0 = DB.getClasseById(id_classe) || classes[0]; if (!c0) return;
    const base = c => String(c.nom).replace(/\s*Ann[ée]e\s*/i, ' ').trim();
    App.openModal('Création rapide de salles', `
      <div class="form-group"><label>Classe</label><select class="form-control" id="rs-classe" onchange="document.getElementById('rs-noms').value = this.selectedOptions[0].dataset.ex">${classes.map(c => `<option value="${c.id}" data-ex="${esc(base(c))} A, ${esc(base(c))} B" ${c.id === c0.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select></div>
      <div class="form-group"><label>Noms des salles (séparés par des virgules)</label><input class="form-control" id="rs-noms" value="${esc(base(c0))} A, ${esc(base(c0))} B"></div>
      <div class="form-group"><label>Capacité de chaque salle (facultative)</label><input type="number" class="form-control" id="rs-cap" min="1" max="500" placeholder="Illimitée"></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button><button class="btn btn-primary" onclick="Parametrage.validerCreationRapide()"><i class="fas fa-magic"></i> Créer</button>`);
  }
  function validerCreationRapide() {
    const id_classe = +document.getElementById('rs-classe').value, cap = document.getElementById('rs-cap').value.trim();
    const noms = document.getElementById('rs-noms').value.split(',').map(x => x.trim()).filter(Boolean);
    let ok = 0; const ko = [];
    noms.forEach(nom => { try { DB.createSalle({ id_classe, nom, capacite: cap }); ok++; } catch (err) { ko.push(`${nom} : ${err.message}`); } });
    App.closeModal(); renderSalles();
    App.toast(ko.length ? 'warning' : 'success', `${ok} salle(s) créée(s)`, ko.slice(0, 2).join(' · '), 6000);
  }
  /** Options de l'établissement (Classes et niveaux) : champs d'examen national obligatoires */
  function setOptionExamen(on) {
    try { DB.setOptionsEtablissement({ examen_obligatoire: on }); App.toast('success', on ? 'Champs d\'examen obligatoires' : 'Champs d\'examen facultatifs'); }
    catch (err) { App.toast('error', 'Option refusée', err.message); renderClasses(); }
  }
  function setOptionRang(v) {
    try { DB.setOptionsEtablissement({ rang_par: v }); App.toast('success', 'Rang calculé par ' + (v === 'salle' ? 'salle' : 'classe (niveau)'), 'Bulletins, rapports et statistiques sont recalculés.'); renderBulletinsConfig(); }
    catch (err) { App.toast('error', 'Option refusée', err.message); }
  }

  /* ════════════════════════════════
     MATIÈRES ET AFFECTATIONS (déplacé depuis Pédagogie)
  ════════════════════════════════ */
  function renderMatieres(subtab) {
    const sub = String(subtab || '');
    const vue = sub.startsWith('affectations') ? 'affectations' : 'matieres';
    document.getElementById('param-content').innerHTML = `${bandeauAnnee()}
      <div class="tabs-nav" style="border-bottom-color:var(--border);margin-bottom:1rem;">
        <button class="tab-btn ${vue === 'matieres' ? 'active' : ''}" onclick="Parametrage.switchTab('matieres','liste')"><i class="fas fa-atom"></i> Matières</button>
        <button class="tab-btn ${vue === 'affectations' ? 'active' : ''}" onclick="Parametrage.switchTab('matieres','affectations')"><i class="fas fa-project-diagram"></i> Affectation aux classes (coefficients)</button>
      </div>
      <div id="ped-content"></div>`;
    if (!DB.getAnneeVue()) return;
    if (vue === 'affectations') Affectations.render(); else Pedagogie.renderMatieres(sub === 'nouvelle' ? 'nouvelle' : 'liste');
  }

  /* ════════════════════════════════
     ÉCOLE
  ════════════════════════════════ */
  function renderEcole() {
    _logo = undefined;
    const ecole = DB.getEcole();
    document.getElementById('param-content').innerHTML = `
      ${DB.peut('ecole.modifier') && !DB.consultationSeule() ? `<div class="alert alert-${DB.etablissementConfigure() ? 'info' : 'warning'}" style="max-width:700px;margin-bottom:1rem;align-items:center">
        <i class="fas fa-magic"></i><div style="flex:1">${DB.etablissementConfigure() ? 'L\'assistant de configuration reste disponible pour revoir les étapes principales.' : '<strong>Configuration initiale non terminée.</strong> L\'assistant vous guide pas à pas.'}</div>
        <button class="btn btn-sm btn-primary" onclick="Assistant.ouvrir(1)"><i class="fas fa-magic"></i> Assistant de configuration</button></div>` : ''}
      <div class="form-card" style="max-width:700px;">
        <div style="display:flex;align-items:center;gap:1.25rem;margin-bottom:1.75rem;">
          <div style="width:70px;height:70px;border-radius:var(--radius);background:linear-gradient(135deg,var(--accent),var(--primary));display:flex;align-items:center;justify-content:center;font-size:2rem;color:#fff;">
            <i class="fas fa-building"></i>
          </div>
          <div>
            <h3 style="font-size:1.2rem;font-weight:800;">${ecole.nom}</h3>
            <p style="color:var(--text-muted);font-size:.88rem;">${ecole.code_ecole}</p>
          </div>
        </div>

        <div class="form-section-title">Identité de l'établissement</div>
        <div class="form-grid form-grid-2" style="margin-bottom:1.25rem;">
          <div class="form-group">
            <label>Nom de l'école <span class="required">*</span></label>
            <input class="form-control" id="ec-nom" value="${ecole.nom||''}" />
          </div>
          <div class="form-group">
            <label>Code établissement</label>
            <input class="form-control" id="ec-code" value="${ecole.code_ecole||''}" />
          </div>
          <div class="form-group">
            <label>Sigle</label>
            <input class="form-control" id="ec-sigle" value="${ecole.sigle||''}" placeholder="Ex: ABC" />
          </div>
          <div class="form-group">
            <label>Devise</label>
            <input class="form-control" id="ec-devise" value="${App.esc(ecole.devise||'')}" placeholder="Ex. : XOF, EUR" maxlength="8" style="text-transform:uppercase" />
          </div>
        </div>

        <div class="form-section-title">Contact</div>
        <div class="form-grid form-grid-2" style="margin-bottom:1.25rem;">
          <div class="form-group">
            <label>Email</label>
            <input type="email" class="form-control" id="ec-email" value="${ecole.email||''}" />
          </div>
          <div class="form-group">
            <label>Téléphone</label>
            <input class="form-control" id="ec-tel" value="${ecole.telephone||''}" />
          </div>
          <div class="form-group">
            <label>Adresse</label>
            <input class="form-control" id="ec-adresse" value="${ecole.adresse||''}" />
          </div>
          <div class="form-group">
            <label>Quartier</label>
            <input class="form-control" id="ec-quartier" value="${ecole.quartier||''}" />
          </div>
          <div class="form-group">
            <label>Ville</label>
            <input class="form-control" id="ec-ville" value="${ecole.ville||''}" />
          </div>
          <div class="form-group">
            <label>Pays</label>
            <input class="form-control" id="ec-pays" value="${ecole.pays||''}" />
          </div>
        </div>

        <div class="form-section-title">En-tête officiel des bulletins et rapports</div>
        <div class="form-grid form-grid-2" style="margin-bottom:1.25rem;">
          <div class="form-group"><label>Ministère</label><input class="form-control" id="ec-min" value="${App.esc(ecole.ministere||'')}" placeholder="Ex. : ministère de tutelle" /></div>
          <div class="form-group"><label>Inspection régionale</label><input class="form-control" id="ec-ire" value="${App.esc(ecole.ire||'')}" placeholder="Ex. : inspection régionale" /></div>
          <div class="form-group"><label>Direction communale (DCE)</label><input class="form-control" id="ec-dce" value="${App.esc(ecole.dce||'')}" placeholder="Ex. : direction communale" /></div>
          <div class="form-group"><label>DSSE</label><input class="form-control" id="ec-dsse" value="${App.esc(ecole.dsse||'')}" placeholder="Ex. : service préfectoral" /></div>
          <div class="form-group form-full"><label>Ligne « quartier »</label><input class="form-control" id="ec-qent" value="${App.esc(ecole.quartier_entete||'')}" placeholder="Ex. : quartier ou commune" /></div>
          <div class="form-group"><label>Directeur des études</label><input class="form-control" id="ec-de" value="${App.esc(ecole.directeur_etudes||'')}" /></div>
          <div class="form-group"><label>Directeur général</label><input class="form-control" id="ec-dg" value="${App.esc(ecole.directeur_general||'')}" /></div>
          <div class="form-group form-full"><label>Logo de l'école (rond, imprimé sur les bulletins)</label>
            <div class="photo-upload">
              <div class="photo-frame" style="width:80px;height:80px;border-radius:50%" id="ec-logo-frame">${ecole.logo ? `<img src="${ecole.logo}" alt="">` : '<span>Logo</span>'}</div>
              <div style="display:flex;flex-direction:column;gap:.5rem">
                <label class="btn btn-secondary btn-sm" style="cursor:pointer"><i class="fas fa-upload"></i> Choisir un logo
                  <input type="file" accept="image/*" style="display:none" onchange="Parametrage.choisirLogo(this)" /></label>
                <button type="button" class="btn btn-ghost btn-sm" style="color:var(--danger)" onclick="Parametrage.retirerLogo()"><i class="fas fa-times"></i> Retirer</button>
              </div></div></div>
        </div>

        <div class="form-actions">
          <button class="btn btn-primary" onclick="Parametrage.saveEcole()">
            <i class="fas fa-save"></i> Enregistrer les modifications
          </button>
        </div>
      </div>`;
  }

  async function choisirLogo(input) {
    const file = input.files?.[0]; if (!file) return;
    try { _logo = await App.readImage(file, 200, 200, 0.85); document.getElementById('ec-logo-frame').innerHTML = `<img src="${_logo}" alt="">`; }
    catch (err) { App.toast('error', 'Logo', err.message); }
    input.value = '';
  }
  function retirerLogo() { _logo = null; document.getElementById('ec-logo-frame').innerHTML = '<span>Logo</span>'; }

  function saveEcole() {
    const nom = document.getElementById('ec-nom').value.trim();
    if (!nom) { App.toast('error','Requis','Le nom de l\'école est obligatoire.'); return; }
    DB.updateEcole({
      nom,
      code_ecole: document.getElementById('ec-code').value.trim(),
      sigle:      document.getElementById('ec-sigle').value.trim(),
      devise:     document.getElementById('ec-devise').value.trim(),
      email:      document.getElementById('ec-email').value.trim(),
      telephone:  document.getElementById('ec-tel').value.trim(),
      adresse:    document.getElementById('ec-adresse').value.trim(),
      quartier:   document.getElementById('ec-quartier').value.trim(),
      ville:      document.getElementById('ec-ville').value.trim(),
      pays:       document.getElementById('ec-pays').value.trim(),
      ministere:  document.getElementById('ec-min').value.trim(),
      ire:        document.getElementById('ec-ire').value.trim(),
      dce:        document.getElementById('ec-dce').value.trim(),
      dsse:       document.getElementById('ec-dsse').value.trim(),
      quartier_entete: document.getElementById('ec-qent').value.trim(),
      directeur_etudes: document.getElementById('ec-de').value.trim(),
      directeur_general: document.getElementById('ec-dg').value.trim(),
      ...(_logo !== undefined ? { logo: _logo } : {})
    });
    App.logAction('UPDATE','ECOLE','Mise à jour informations école');
    App.toast('success','École mise à jour','Les informations ont été sauvegardées.');
    _logo = undefined;
    renderEcole();
  }

  /* ════════════════════════════════
     ANNÉES SCOLAIRES
  ════════════════════════════════ */
  function renderAnnees() {
    const annees = DB.getAnnees();
    const active = DB.getAnneeActive();

    document.getElementById('param-content').innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1.25rem;flex-wrap:wrap;gap:.75rem;">
        <div>
          <h3 style="font-size:1rem;font-weight:700;">Années scolaires</h3>
          ${active ? `<p style="font-size:.85rem;color:var(--text-muted)">Année active : <strong style="color:var(--success)">${active.annee}</strong></p>` : '<p style="color:var(--warning);font-size:.85rem;"><i class="fas fa-exclamation-triangle"></i> Aucune année ouverte</p>'}
        </div>
        <button class="btn btn-primary" onclick="Parametrage.ouvrirFormAnnee(null)">
          <i class="fas fa-plus"></i> Nouvelle année
        </button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:1rem;">
        ${annees.map(a => {
          const isActive = a.statut === 'ouverte';
          const isClosed = a.statut === 'cloturee';
          const colors = { preparation:'orange', ouverte:'green', cloturee:'gray' };
          const icons  = { preparation:'fa-hourglass-start', ouverte:'fa-circle', cloturee:'fa-lock' };
          return `
            <div class="card" style="${isActive?'border-color:var(--success);border-width:2px;':''} position:relative;">
              ${isActive ? '<div style="position:absolute;top:.75rem;right:.75rem;"><span class="badge badge-green"><i class="fas fa-circle"></i> Active</span></div>' : ''}
              <div style="display:flex;align-items:center;gap:.85rem;margin-bottom:1rem;">
                <div style="width:48px;height:48px;border-radius:var(--radius-sm);background:var(--${colors[a.statut]==='gray'?'bg':''}${colors[a.statut]==='green'?'success-light':colors[a.statut]==='orange'?'warning-light':'bg'});display:flex;align-items:center;justify-content:center;font-size:1.2rem;color:var(--${colors[a.statut]==='green'?'success':colors[a.statut]==='orange'?'warning':'text-muted'})">
                  <i class="fas ${icons[a.statut]}"></i>
                </div>
                <div>
                  <div style="font-weight:800;font-size:1.1rem;">${a.annee}</div>
                  <span class="badge badge-${colors[a.statut]==='green'?'green':colors[a.statut]==='orange'?'orange':'gray'}">${a.statut}</span>
                </div>
              </div>
              <div style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">
                <div>Début : <strong>${a.date_debut ? App.formatDate(a.date_debut) : '—'}</strong></div>
                <div>Fin : <strong>${a.date_fin ? App.formatDate(a.date_fin) : '—'}</strong></div>
                <div>Configuration : <strong>${DB.getClasses(a.id).length}</strong> classe(s) · <strong>${DB.getMatieres(a.id).length}</strong> matière(s) · <strong>${DB.getCategories(a.id).length}</strong> niveau(x)</div>
                ${(() => { const r = DB.getReconductions().find(x => x.id_annee_cible === a.id); return r ? `<div><i class="fas fa-copy"></i> Reconduite depuis <strong>${esc(DB.getAnneeById(r.id_annee_source)?.annee || '?')}</strong> le ${App.formatDate(r.date)}</div>` : ''; })()}
              </div>
              <div style="display:flex;gap:.5rem;flex-wrap:wrap;">
                <button class="btn btn-sm ${DB.getAnneeVue()?.id === a.id ? 'btn-primary' : 'btn-outline'}" onclick="App.changerAnneeVue(${a.id})" title="Afficher et configurer cette année"><i class="fas fa-eye"></i> ${DB.getAnneeVue()?.id === a.id ? 'Sélectionnée' : 'Sélectionner'}</button>
                ${!isClosed ? `<button class="btn btn-sm btn-secondary" onclick="Parametrage.ouvrirFormAnnee(${a.id})"><i class="fas fa-edit"></i> Modifier</button>` : ''}
                ${!isClosed && annees.length > 1 ? `<button class="btn btn-sm btn-secondary" onclick="Parametrage.ouvrirReconduction(${a.id})" title="Reconduire la configuration d'une autre année"><i class="fas fa-copy"></i> Reconduire…</button>` : ''}
                ${a.statut === 'preparation' ? `<button class="btn btn-sm btn-success" onclick="Parametrage.changerStatutAnnee(${a.id},'ouverte')"><i class="fas fa-lock-open"></i> Ouvrir</button>` : ''}
                ${a.statut === 'ouverte'     ? `<button class="btn btn-sm btn-warning" onclick="Parametrage.changerStatutAnnee(${a.id},'cloturee')"><i class="fas fa-lock"></i> Clôturer</button>` : ''}
                ${a.statut === 'cloturee'    ? `<button class="btn btn-sm btn-secondary" onclick="Parametrage.changerStatutAnnee(${a.id},'ouverte')"><i class="fas fa-undo"></i> Réouvrir</button>` : ''}
                ${!isActive ? `<button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Parametrage.supprimerAnnee(${a.id})"><i class="fas fa-trash"></i></button>` : ''}
              </div>
            </div>`;
        }).join('') || '<div class="empty-state"><div class="empty-state-icon"><i class="fas fa-calendar"></i></div><h3>Aucune année scolaire</h3></div>'}
      </div>`;
  }

  let _cleLicence = '';      // clé saisie dans le formulaire, conservée jusqu'à la fenêtre de reconduction
  function verifierLicenceForm() {
    const msg = document.getElementById('af-licence-msg');
    try { const r = DB.verifierCleLicence(document.getElementById('af-licence').value); msg.innerHTML = `<span style="color:var(--${r.valide ? 'success' : 'danger'})"><i class="fas fa-${r.valide ? 'check' : 'times'}-circle"></i> ${App.esc(r.message)}</span>`; }
    catch (err) { msg.textContent = err.message; }
  }
  function ouvrirFormAnnee(id) {
    const a = id ? DB.getAnneeById(id) : null;
    App.openModal(a ? `Modifier : ${a.annee}` : 'Nouvelle année scolaire', `
      <div class="form-grid form-grid-2">
        <div class="form-group form-full">
          <label>Libellé (ex: 2025-2026) <span class="required">*</span></label>
          <input class="form-control" id="af-annee" value="${a?.annee||''}" placeholder="2025-2026" />
        </div>
        <div class="form-group">
          <label>Date de début</label>
          <input type="date" class="form-control" id="af-debut" value="${a?.date_debut||''}" />
        </div>
        <div class="form-group">
          <label>Date de fin</label>
          <input type="date" class="form-control" id="af-fin" value="${a?.date_fin||''}" />
        </div>
        <div class="form-group form-full">
          <label>Statut initial</label>
          <select class="form-control" id="af-statut">
            <option value="preparation" ${!a||a.statut==='preparation'?'selected':''}>En préparation</option>
            <option value="ouverte" ${a?.statut==='ouverte'?'selected':''}>Ouverte</option>
          </select>
        </div>
        ${a ? '' : `<div class="form-group form-full">
          <label><i class="fas fa-key" style="color:var(--accent)"></i> Clé de licence <span class="required">*</span></label>
          <div style="display:flex;gap:.5rem"><input class="form-control" id="af-licence" placeholder="MKS-XXXXX-XXXXX-XXXXX-XXXXX" autocomplete="off" spellcheck="false" style="font-family:monospace;letter-spacing:.5px;text-transform:uppercase">
            ${DB.estSuperAdmin() ? `<button type="button" class="btn btn-secondary" onclick="Parametrage.verifierLicenceForm()" title="Vérifier sans consommer"><i class="fas fa-check-circle"></i></button>` : ''}</div>
          <span class="form-hint" id="af-licence-msg">Chaque nouvelle année scolaire consomme une clé, utilisable une seule fois — ${DB.licencesRestantes()} clé(s) restante(s).</span>
        </div>`}
      </div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
        <button class="btn btn-primary" onclick="Parametrage.saveAnnee(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }

  function saveAnnee(id) {
    const annee  = document.getElementById('af-annee').value.trim();
    const debut  = document.getElementById('af-debut').value;
    const fin    = document.getElementById('af-fin').value;
    const statut = document.getElementById('af-statut').value;
    if (!annee) { App.toast('error','Requis','Le libellé de l\'année est obligatoire.'); return; }
    const data = { annee, date_debut: debut||null, date_fin: fin||null, statut };
    if (!id) {
      _cleLicence = (document.getElementById('af-licence')?.value || '').trim();
      if (!_cleLicence) { App.toast('error', 'Clé de licence', 'Saisissez la clé de licence : chaque nouvelle année scolaire en consomme une.'); return; }
      if (!DB.licencesRestantes()) { App.toast('error', 'Licence épuisée', 'Les 10 clés de licence ont été utilisées.'); return; }
      // contrôles avant la fenêtre de reconduction (le moteur les refait au moment de l'enregistrement)
      if (!/^\d{4}-\d{4}$/.test(annee)) { App.toast('error', 'Libellé invalide', 'Format attendu : 2025-2026.'); return; }
      if (DB.getAnnees().some(a => a.annee === annee)) { App.toast('error', 'Doublon', 'Cette année scolaire existe déjà.'); return; }
      if (debut && fin && fin < debut) { App.toast('error', 'Dates', 'La date de fin précède la date de début.'); return; }
      if (DB.getAnnees().length) { ouvrirReconduction(null, data); return; }       // fenêtre de confirmation : reconduire la configuration ?
      return creerAnnee(data, null);
    }
    try {
      DB.updateAnnee(id, data);
      App.logAction('UPDATE','ANNEE',`Modification année ${annee}`);
      App.toast('success','Année mise à jour');
      App.closeModal();
      App.updateYearUI();
      renderAnnees();
    } catch(err) { App.toast('error','Erreur',err.message); }
  }

  /* ════════════════════════════════
     RECONDUCTION DE LA CONFIGURATION
     • à la création d'une année : fenêtre de confirmation (année source + éléments) → création ET reconduction en une transaction
     • sur une année existante : bouton « Reconduire… » (répétable, aucun doublon : les éléments déjà présents sont réutilisés)
  ════════════════════════════════ */
  const ELEMENTS = [
    { k: 'categories',   icon: 'fa-tags',             lib: 'Catégories / niveaux',      desc: 'barèmes, seuils, appréciations, décisions' },
    { k: 'periodes',     icon: 'fa-calendar-check',   lib: 'Périodes',                  desc: 'trimestres, semestres' },
    { k: 'types',        icon: 'fa-list-check',       lib: 'Types d\'évaluation',       desc: 'cours, composition…' },
    { k: 'classes',      icon: 'fa-chalkboard',       lib: 'Classes',                   desc: 'noms, codes, ordre, succession — sans élèves' },
    { k: 'salles',       icon: 'fa-door-open',        lib: 'Salles',                    desc: 'salles de chaque classe, capacités' },
    { k: 'matieres',     icon: 'fa-atom',             lib: 'Matières',                  desc: 'noms et codes' },
    { k: 'affectations', icon: 'fa-project-diagram',  lib: 'Affectations des matières', desc: 'matières par classe, coefficients, notes prévues' }
  ];
  let _reco = null;   // { cible: id | null, data: année à créer | null, source, sel: {k: bool} }

  function ouvrirReconduction(id_cible, data) {
    const autres = DB.getAnnees().filter(a => a.id !== id_cible).sort((a, b) => b.annee.localeCompare(a.annee));
    if (!autres.length) { App.toast('warning', 'Reconduction', 'Aucune autre année à reconduire.'); return; }
    const src = (DB.getAnneeActive() && DB.getAnneeActive().id !== id_cible ? DB.getAnneeActive() : null) || autres.find(a => a.statut !== 'preparation') || autres[0];
    _reco = { cible: id_cible, data: data || null, source: src.id, sel: Object.fromEntries(ELEMENTS.map(e => [e.k, true])) };
    const cible = id_cible ? DB.getAnneeById(id_cible) : null;
    const titre = data ? `Nouvelle année ${esc(data.annee)} — reconduire la configuration ?` : `Reconduire la configuration vers ${esc(cible.annee)}`;
    App.openModal(titre, `
      <p style="margin-bottom:.9rem;color:var(--text-secondary)">${data
        ? 'Voulez-vous reprendre la configuration d\'une année précédente ? Des copies <strong>indépendantes</strong> sont créées pour la nouvelle année : elles sont immédiatement utilisables et modifiables sans toucher à l\'année source.'
        : 'Les éléments déjà présents dans cette année (même nom) sont <strong>réutilisés</strong> : la reconduction peut être relancée sans créer de doublons.'}</p>
      <div class="form-group"><label>Année source <span class="required">*</span></label>
        <select class="form-control" id="reco-source" onchange="Parametrage.recoSource(this.value)">
          ${autres.map(a => `<option value="${a.id}" ${a.id === src.id ? 'selected' : ''}>${esc(a.annee)}${a.statut === 'ouverte' ? ' (en cours)' : a.statut === 'cloturee' ? ' (clôturée)' : ' (préparation)'}</option>`).join('')}</select></div>
      <div class="form-section-title" style="display:flex;justify-content:space-between;align-items:center">Éléments à reconduire
        <span style="font-weight:500;font-size:.78rem"><a href="#" onclick="Parametrage.recoTout(true);return false">Tout cocher</a> · <a href="#" onclick="Parametrage.recoTout(false);return false">Tout décocher</a></span></div>
      <div class="reco-grid" id="reco-items"></div>
      <div class="alert alert-info" style="margin-top:1rem"><i class="fas fa-shield-alt"></i><div>Ne sont <strong>jamais</strong> reconduits : élèves inscrits, inscriptions, notes, compositions, évaluations, bulletins et résultats. L'historique de l'année source reste intact et consultable.
        ${data ? '<br>Sans reconduction, la nouvelle année reçoit les niveaux, périodes et types d\'évaluation par défaut.' : ''}</div></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       ${data ? '<button class="btn btn-secondary" onclick="Parametrage.validerReconduction(false)"><i class="fas fa-plus"></i> Créer sans reconduire</button>' : ''}
       <button class="btn btn-primary" onclick="Parametrage.validerReconduction(true)"><i class="fas fa-copy"></i> ${data ? 'Créer et reconduire' : 'Reconduire'}</button>`, 'lg');
    dessinerReco();
  }
  function dessinerReco() {
    const n = DB.apercuReconduction(_reco.source), eff = DB.elementsReconduction(_reco.sel);
    const requisPar = k => ({ categories: 'classes, périodes ou types', classes: 'affectations', matieres: 'affectations' })[k] || '';
    document.getElementById('reco-items').innerHTML = ELEMENTS.map(e => {
      const force = eff[e.k] && !_reco.sel[e.k];
      return `<label class="reco-item ${force ? 'force' : ''}" ${force ? `title="Ajouté automatiquement : requis par ${requisPar(e.k)}"` : ''}>
        <input type="checkbox" ${eff[e.k] ? 'checked' : ''} onchange="Parametrage.recoCocher('${e.k}', this.checked)">
        <span><strong><i class="fas ${e.icon}" style="color:var(--accent)"></i> ${e.lib} <span class="badge badge-gray">${n[e.k]}</span></strong>
          <small>${e.desc}${force ? ' — <em>requis</em>' : ''}</small></span></label>`;
    }).join('');
  }
  function recoSource(v) { _reco.source = +v; dessinerReco(); }
  function recoTout(on) { ELEMENTS.forEach(e => { _reco.sel[e.k] = on; }); dessinerReco(); }
  function recoCocher(k, on) {
    _reco.sel[k] = on;
    if (!on && DB.elementsReconduction(_reco.sel)[k]) App.toast('info', 'Élément requis', 'Il reste nécessaire aux autres éléments cochés.');
    dessinerReco();
  }
  function validerReconduction(reconduire) {
    const elements = DB.elementsReconduction(_reco.sel);
    if (reconduire && !Object.values(elements).some(Boolean)) { App.toast('error', 'Reconduction', 'Cochez au moins un élément.'); return; }
    if (_reco.data) return creerAnnee(_reco.data, reconduire ? { id_annee_source: _reco.source, elements } : null);
    App.busy('Reconduction en cours…', () => {
      try {
        const r = DB.reconduireConfiguration(_reco.source, _reco.cible, elements);
        App.closeModal(); afficherBilan(DB.getAnneeById(_reco.cible), r); renderAnnees();
      } catch (err) { App.toast('error', 'Reconduction annulée', err.message + ' Aucune donnée n\'a été modifiée.', 7000); }
    });
  }
  function creerAnnee(data, reconduction) {
    App.busy(reconduction ? 'Création de l\'année et reconduction…' : 'Création de l\'année…', () => {
      try {
        const rec = DB.createAnnee(data, { ...(reconduction ? { reconduction } : {}), cle_licence: _cleLicence });
        _cleLicence = '';
        App.logAction('CREATE', 'ANNEE', `Création année ${rec.annee}${reconduction ? ' avec reconduction' : ''}`);
        App.closeModal(); App.updateYearUI(); renderAnnees();
        afficherBilan(rec, rec.reconduction || null);
      } catch (err) { App.toast('error', 'Création annulée', err.message + ' Aucune donnée n\'a été enregistrée.', 7000); }
    });
  }
  /** Bilan après création / reconduction, avec accès direct à la configuration de l'année */
  function afficherBilan(annee, r) {
    const lignes = r ? ELEMENTS.filter(e => r.elements[e.k]).map(e => `<tr><td><i class="fas ${e.icon}" style="color:var(--accent)"></i> ${e.lib}</td>
        <td style="text-align:center"><span class="badge badge-green">${r.crees[e.k]} créé(s)</span></td>
        <td style="text-align:center">${r.existants[e.k] ? `<span class="badge badge-gray">${r.existants[e.k]} déjà présent(s)</span>` : '—'}</td></tr>`).join('') : '';
    App.openModal(`Année ${esc(annee.annee)} ${r ? '— configuration reconduite' : 'créée'}`, `
      ${r ? `<p style="margin-bottom:.75rem">Depuis <strong>${esc(DB.getAnneeById(r.id_annee_source)?.annee || '')}</strong> :</p>
        <table style="width:100%"><thead><tr><th style="text-align:left">Élément</th><th>Créés</th><th>Réutilisés</th></tr></thead><tbody>${lignes}</tbody></table>`
        : '<p>La nouvelle année a reçu les niveaux, périodes et types d\'évaluation par défaut. Ajoutez ses classes et matières dans Paramétrage.</p>'}
      <div class="alert alert-info" style="margin-top:1rem"><i class="fas fa-info-circle"></i><div>Aucun élève, note ni résultat n'a été copié. Inscrivez les élèves (Scolarité → Inscriptions) ou réinscrivez les élèves de l'année précédente (Scolarité → Réinscription).</div></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>
       <button class="btn btn-primary" onclick="App.closeModal();App.changerAnneeVue(${annee.id});App.navigate('parametrage','classes')"><i class="fas fa-sliders-h"></i> Configurer ${esc(annee.annee)}</button>`);
  }

  function changerStatutAnnee(id, statut) {
    const labels = { ouverte:'Ouvrir', cloturee:'Clôturer (lecture seule)', preparation:'Remettre en préparation' };
    const danger = statut === 'cloturee';
    App.confirmModal(`${labels[statut]} l'année`, `Cette action modifiera le statut de l'année scolaire. Confirmer ?`, () => {
      try {
        DB.updateAnnee(id, { statut });
        App.logAction('UPDATE','ANNEE',`Statut année #${id} → ${statut}`);
        App.toast('success','Statut mis à jour', `Année → ${statut}`);
        App.updateYearUI();
        renderAnnees();
      } catch(err) { App.toast('error','Erreur',err.message); }
    }, danger);
  }

  function supprimerAnnee(id) {
    App.confirmModal('Supprimer l\'année', 'Supprimer cette année scolaire ? (refusé si elle contient des classes)', () => {
      try { DB.deleteAnnee(id); App.toast('warning','Année supprimée'); App.updateYearUI(); renderAnnees(); }
      catch (err) { App.toast('error','Suppression impossible', err.message); }
    }, true);
  }

  /* ════════════════════════════════
     MODÈLES DE DOCUMENTS (en-têtes, signatures, mentions des bulletins / rapports / fiches)
     Tout ce qui est propre à un pays ou à un établissement se règle ici : rien n'est codé en dur.
  ════════════════════════════════ */
  let _drapeau;   // undefined = inchangé, null = retiré, sinon data-URL
  async function choisirDrapeau(input) {
    const f = input.files?.[0]; if (!f) return;
    try { _drapeau = await App.readImage(f, 420, 340, 0.92, 'contain'); document.getElementById('mo-dr-frame').innerHTML = `<img src="${_drapeau}" alt="">`; }
    catch (err) { App.toast('error', 'Image invalide', err.message); }
  }
  function retirerDrapeau() { _drapeau = null; document.getElementById('mo-dr-frame').innerHTML = '<span>Aucune image</span>'; }
  function renderModeles() {
    _drapeau = undefined;
    const e = DB.getEcole(), m = { ...DB.defaultModele(), ...(e.modele || {}) }, h = Docs.infoEntete(e);
    const g = (id, label, val, hint = '', ph = '') => `<div class="form-group"><label>${label}</label><input class="form-control" id="mo-${id}" value="${App.esc(val ?? '')}" placeholder="${App.esc(ph)}">${hint ? `<span class="form-hint">${hint}</span>` : ''}</div>`;
    const chk = (id, label, on) => `<label style="display:flex;gap:.45rem;align-items:center;cursor:pointer"><input type="checkbox" id="mo-${id}" ${on ? 'checked' : ''}> ${label}</label>`;
    document.getElementById('param-content').innerHTML = `
      <div class="form-card">
        <h3 style="font-size:1.05rem;font-weight:700;margin-bottom:.25rem"><i class="fas fa-file-invoice" style="color:var(--accent)"></i> En-tête et modèles de documents</h3>
        <p class="form-hint" style="margin-bottom:1rem">Bulletins, rapports, fiches de notes et pages de garde utilisent ces réglages. Laissez un champ vide pour qu'il soit déduit de <strong>Paramétrage → École</strong> ; un champ vide et sans équivalent n'affiche rien.</p>

        <div class="form-section-title">En-tête — côté gauche (administration de tutelle)</div>
        <div class="form-group"><label>Lignes (une par ligne)</label>
          <textarea class="form-control" id="mo-entete_gauche" rows="5" placeholder="${App.esc(h.gauche.join('\n'))}">${App.esc((m.entete_gauche || []).join('\n'))}</textarea>
          <span class="form-hint">Vide = ministère, inspection, direction communale, DSSE et ligne « quartier » de l'onglet École.</span></div>

        <div class="form-section-title">En-tête — centre (nom de l'établissement)</div>
        <div class="form-grid form-grid-2">
          ${g('nom_ligne1', 'Nom — ligne 1', m.nom_ligne1, 'Ex. : Groupe scolaire', h.ligne1)}
          ${g('nom_ligne2', 'Nom — ligne 2 (grande)', m.nom_ligne2, 'Ex. : nom de l’établissement', h.ligne2)}
        </div>
        <div style="display:flex;gap:1.5rem;flex-wrap:wrap;margin:.25rem 0 1rem">${chk('initiales_colorees', 'Initiales des mots en couleur d\'alerte', m.initiales_colorees !== false)}</div>

        <div class="form-section-title">En-tête — côté droit (pays)</div>
        <div class="form-grid form-grid-2">
          ${g('republique', 'Intitulé de l\'État', m.republique)}
          ${g('devise_pays', 'Devise', m.devise_pays)}
          ${g('pays_court', 'Nom court du pays (sous le drapeau)', m.pays_court)}
          <div class="form-group"><label>Drapeau (3 bandes)</label>
            <div style="display:flex;gap:.5rem;align-items:center">${[0, 1, 2].map(i => `<input type="color" id="mo-dr${i}" value="${App.esc(m.drapeau[i] || '#000000')}" style="width:52px;height:38px;padding:2px">`).join('')}
              ${chk('afficher_drapeau', 'Afficher', m.afficher_drapeau)}</div></div>
        </div>

        <div class="form-group"><label>Image du drapeau (remplace les 3 bandes et le nom court)</label>
          <div class="photo-upload"><div class="photo-frame" id="mo-dr-frame" style="width:120px;height:96px">${m.drapeau_image ? `<img src="${m.drapeau_image}" alt="">` : '<span>Aucune image</span>'}</div>
            <div><label class="btn btn-secondary btn-sm" style="cursor:pointer"><i class="fas fa-upload"></i> Choisir une image<input type="file" accept="image/*" style="display:none" onchange="Parametrage.choisirDrapeau(this)"></label>
              <button class="btn btn-sm btn-ghost" onclick="Parametrage.retirerDrapeau()">Retirer</button></div></div>
          <span class="form-hint">Affichée à droite de l'en-tête des bulletins et des fiches de notes.</span></div>

        <div class="form-section-title">Signatures, mention et pied de page</div>
        <div class="form-grid form-grid-2">
          ${g('fonction_1', 'Fonction du 1er signataire (nom : École → Directeur des études)', m.fonction_1)}
          ${g('fonction_2', 'Fonction du 2ème signataire (nom : École → Directeur général)', m.fonction_2)}
          <div class="form-group"><label>Responsable qui approuve les documents</label>
            <select class="form-control" id="mo-approbateur">
              <option value="etudes" ${m.approbateur === 'etudes' ? 'selected' : ''}>Directeur des études (à gauche)</option>
              <option value="general" ${m.approbateur === 'general' ? 'selected' : ''}>Directeur général (à droite)</option>
              <option value="les_deux" ${!['etudes', 'general'].includes(m.approbateur) ? 'selected' : ''}>Les deux</option></select>
            <span class="form-hint">Le responsable choisi a l'espace « Lu et approuvé » avec ligne de signature. Modifiable au moment de l'impression (bulletins, rapports, fiches).</span></div>
          ${g('ville_signature', 'Lieu de signature', m.ville_signature, 'Repli si la ville de l\'établissement n\'est pas renseignée.')}
          ${g('pied', 'Pied de page', m.pied, 'Vide = commune, quartier, téléphone et e-mail de l\'onglet École.', h.pied)}
          <div class="form-group form-full"><label>Mention en bas du bulletin (NB)</label><textarea class="form-control" id="mo-mention_nb" rows="2">${App.esc(m.mention_nb)}</textarea></div>
        </div>

        <div class="form-section-title">Couleurs et options du bulletin</div>
        <div class="form-grid form-grid-3">
          <div class="form-group"><label>En-têtes de tableaux</label><input type="color" class="form-control" id="mo-couleur_entete" value="${App.esc(m.couleur_entete)}" style="height:40px;padding:2px"></div>
          <div class="form-group"><label>Appréciations et avertissements</label><input type="color" class="form-control" id="mo-couleur_alerte" value="${App.esc(m.couleur_alerte)}" style="height:40px;padding:2px"></div>
          <div class="form-group"><label>Couleur d'accent (bandeau du type d'établissement)</label><input type="color" class="form-control" id="mo-couleur" value="${App.esc(m.couleur)}" style="height:40px;padding:2px"></div>
          <div class="form-group"><label>Titre des certificats et attestations</label><input type="color" class="form-control" id="mo-couleur_titre" value="${App.esc(m.couleur_titre || '#1a3a6b')}" style="height:40px;padding:2px"></div>
          <div class="form-group"><label>Bordure des certificats et attestations</label><input type="color" class="form-control" id="mo-couleur_bordure" value="${App.esc(m.couleur_bordure || '#1a3a6b')}" style="height:40px;padding:2px"></div>
        </div>
        <div style="display:flex;gap:1.5rem;flex-wrap:wrap;margin-bottom:1rem">${chk('filigrane', 'Logo en filigrane', m.filigrane !== false)} <span class="form-hint">Photo, colonnes et signatures du bulletin : <a href="#" onclick="Parametrage.switchTab('bulletins');return false" style="text-decoration:underline">Configuration des bulletins</a>.</span></div>

        <div class="form-actions">
          <button class="btn btn-secondary" onclick="Parametrage.reinitialiserModele()"><i class="fas fa-undo"></i> Valeurs par défaut</button>
          <button class="btn btn-primary" onclick="Parametrage.saveModele()"><i class="fas fa-save"></i> Enregistrer</button>
        </div>
      </div>
      <div class="alert alert-info" style="margin-top:1rem"><i class="fas fa-info-circle"></i><div>Le nom, le logo, l'adresse, le type d'établissement et les coordonnées viennent de l'onglet <strong>École</strong> ; les barèmes, appréciations et décisions de <strong>Catégories</strong> ; les périodes de <strong>Périodes</strong> ; les matières et coefficients de <strong>Paramétrage → Matières et affectations</strong>.</div></div>`;
  }
  function saveModele() {
    const v = id => document.getElementById('mo-' + id).value.trim();
    const c = id => document.getElementById('mo-' + id).checked;
    DB.updateEcole({ modele: {
      ...(DB.getEcole().modele || {}),
      entete_gauche: document.getElementById('mo-entete_gauche').value.split(/\r?\n/).map(x => x.trim()).filter(Boolean),
      nom_ligne1: v('nom_ligne1'), nom_ligne2: v('nom_ligne2'), initiales_colorees: c('initiales_colorees'),
      republique: v('republique'), devise_pays: v('devise_pays'), pays_court: v('pays_court'), ville_signature: v('ville_signature'), pied: v('pied'),
      fonction_1: v('fonction_1'), fonction_2: v('fonction_2'), approbateur: document.getElementById('mo-approbateur').value, mention_nb: v('mention_nb'),
      couleur: document.getElementById('mo-couleur').value, couleur_entete: document.getElementById('mo-couleur_entete').value, couleur_alerte: document.getElementById('mo-couleur_alerte').value,
      couleur_titre: document.getElementById('mo-couleur_titre').value, couleur_bordure: document.getElementById('mo-couleur_bordure').value,
      drapeau: [0, 1, 2].map(i => document.getElementById('mo-dr' + i).value), afficher_drapeau: c('afficher_drapeau'), filigrane: c('filigrane'),
      ...(_drapeau !== undefined ? { drapeau_image: _drapeau || '', drapeau_image_init: true } : {}) } });
    _drapeau = undefined;
    App.logAction('UPDATE', 'MODELE', 'Modèles de documents mis à jour');
    App.toast('success', 'Modèles enregistrés', 'Appliqués aux bulletins, rapports et fiches.');
  }
  function reinitialiserModele() {
    App.confirmModal('Valeurs par défaut', 'Rétablir les valeurs par défaut des modèles de documents ?', () => { DB.updateEcole({ modele: DB.defaultModele() }); renderModeles(); App.toast('success', 'Modèles réinitialisés'); });
  }

  /* ════════════════════════════════
     CATÉGORIES
  ════════════════════════════════ */
  function renderCategories() {
    const cats = DB.getCategories();
    document.getElementById('param-content').innerHTML = `${bandeauAnnee()}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;">
        <h3 style="font-size:1rem;font-weight:700;">Catégories (niveaux) de l'année</h3>
        <button class="btn btn-primary btn-sm" onclick="Parametrage.ouvrirFormCategorie(null)">
          <i class="fas fa-plus"></i> Nouvelle catégorie
        </button>
      </div>
      <div class="table-container">
        ${App.buildTable([
          { label:'#', render: c => `<span class="badge badge-blue">${c.id}</span>` },
          { label:'Nom', render: c => `<strong>${App.esc(c.nom)}</strong>` },
          { label:'Notes sur', render: c => `<span class="badge badge-blue">/ ${c.bareme}</span>` },
          { label:'Seuil de réussite', render: c => `<span class="badge badge-green">≥ ${c.seuil}</span>` },
          { label:'Seuil de passage', render: c => `<span class="badge badge-blue" title="Moyenne annuelle minimale pour passer en classe supérieure (classes intermédiaires)">≥ ${DB.seuilPassage(c)}</span>` },
          { label:'Classes associées', render: c => {
            const cls   = DB.getClasses(c.id_annee).filter(x => x.id_categorie === c.id);
            return `<span class="badge badge-purple">${cls.length} classe(s)</span>`;
          }},
          { label:'Périodes', render: c => DB.getPeriodes(c.id).map(p => `<span class="badge badge-gray">${App.esc(p.court)}</span>`).join(' ') || '—' },
          { label:'Barème', render: c => c.bareme_valide ? '<span class="badge badge-green"><i class="fas fa-check"></i> validé</span>' : '<span class="badge badge-orange" title="Appréciations et décisions à confirmer par la direction">à valider</span>' },
          { label:'Types d\'éval.', render: c => {
            const nb = DB.getTypesEval(c.id).length;
            return `<span class="badge badge-orange">${nb} type(s)</span>`;
          }},
          { label:'Actions', render: c => `
            <div class="table-actions">
              <button class="btn btn-sm btn-ghost" title="Appréciations et décisions de passage" onclick="Parametrage.ouvrirBareme(${c.id})"><i class="fas fa-sliders-h"></i></button>
              <button class="btn btn-sm btn-ghost" onclick="Parametrage.ouvrirFormCategorie(${c.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Parametrage.supprimerCategorie(${c.id})"><i class="fas fa-trash"></i></button>
            </div>` }
        ], cats, 'Aucune catégorie')}
      </div>`;
  }

  function ouvrirFormCategorie(id) {
    const c = id ? DB.getCategorieById(id) : null;
    App.openModal(c ? `Modifier : ${c.nom}` : 'Nouvelle catégorie', `
      <div class="form-group">
        <label>Nom de la catégorie <span class="required">*</span></label>
        <input class="form-control" id="cat-nom" value="${App.esc(c?.nom||'')}" placeholder="Ex: Collège" />
      </div>
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Notes sur (barème) <span class="required">*</span></label>
          <input type="number" class="form-control" id="cat-bar" value="${c?.bareme||20}" min="1" max="100" />
          <span class="form-hint">10 au primaire, 20 au collège et au lycée.</span></div>
        <div class="form-group"><label>Seuil de réussite <span class="required">*</span></label>
          <input type="number" class="form-control" id="cat-seuil" value="${c?.seuil||10}" min="0.5" step="0.5" />
          <span class="form-hint">Moyenne à partir de laquelle l'élève a réussi (5 au primaire, 10 sinon).</span></div>
        <div class="form-group"><label>Seuil de passage annuel</label>
          <input type="number" class="form-control" id="cat-passage" value="${c?.seuil_passage ?? ''}" min="0.5" step="0.25" placeholder="= seuil de réussite" />
          <span class="form-hint">Moyenne annuelle minimale pour passer en classe supérieure (classes intermédiaires). Vide = seuil de réussite.</span></div>
      </div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
        <button class="btn btn-primary" onclick="Parametrage.saveCategorie(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }

  function saveCategorie(id) {
    const nom = document.getElementById('cat-nom').value.trim();
    const bareme = +document.getElementById('cat-bar').value, seuil = +document.getElementById('cat-seuil').value;
    const sp = document.getElementById('cat-passage').value.trim(), seuil_passage = sp === '' ? null : +sp.replace(',', '.');
    if (!nom) { App.toast('error','Requis','Le nom est obligatoire.'); return; }
    try {
      if (id) { DB.updateCategorie(id, { nom, bareme, seuil, seuil_passage }); App.toast('success','Catégorie mise à jour'); }
      else    { DB.createCategorie({ nom, bareme, seuil, seuil_passage });      App.toast('success','Catégorie créée','Types « cours » et « composition » ajoutés.'); }
      App.closeModal();
      renderCategories();
    } catch(err) { App.toast('error','Erreur',err.message); }
  }

  /* ── Appréciations et décisions annuelles d'une catégorie (modifiables, à valider par la direction) ── */
  let _bar = null;
  function ouvrirBareme(id) {
    const c = DB.getCategorieById(id);
    _bar = { id, appreciations: c.appreciations.map(x => ({ ...x })), decisions: c.decisions.map(x => ({ ...x })) };
    App.openModal(`Appréciations et décisions — ${App.esc(c.nom)} (notes sur ${c.bareme})`, '<div id="bar-body"></div>',
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       ${!DB.estPrimaire(c) ? '<button class="btn btn-warning" onclick="Parametrage.appliquerReference()"><i class="fas fa-magic"></i> Charger le barème de référence</button>' : ''}
       <button class="btn btn-primary" onclick="Parametrage.saveBareme()"><i class="fas fa-check"></i> Enregistrer et valider</button>`, 'lg');
    dessinerBareme();
  }
  function dessinerBareme() {
    const c = DB.getCategorieById(_bar.id);
    const ligne = (kind, x, i, milieu) => `<tr>
      <td><input type="number" class="form-control" style="width:90px" step="0.01" min="0" max="${c.bareme}" value="${x.min}" onchange="Parametrage.editBareme('${kind}',${i},'min',this.value)"></td>
      <td>${milieu}</td>
      <td><button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Parametrage.retirerLigneBareme('${kind}',${i})"><i class="fas fa-trash"></i></button></td></tr>`;
    const choix = (i, v) => `<select class="form-control" onchange="Parametrage.editBareme('decisions',${i},'decision',this.value)">${['passage', 'passage_revision', 'redoublement']
      .map(k => `<option value="${k}" ${v === k ? 'selected' : ''}>${DB.DECISIONS[k]}</option>`).join('')}</select>`;
    const ordonne = a => a.map((x, i) => [x, i]).sort((p, q) => q[0].min - p[0].min);
    document.getElementById('bar-body').innerHTML = `
      ${!c.bareme_valide ? '<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Ce barème est <strong>provisoire</strong> : il n\'a pas encore été confirmé par la direction. Enregistrez-le pour le valider.</div></div>' : ''}
      <div class="form-section-title">Appréciations (moyenne ≥ seuil)</div>
      <table style="width:100%"><thead><tr><th style="text-align:left">Seuil (≥)</th><th style="text-align:left">Appréciation</th><th></th></tr></thead><tbody>
        ${ordonne(_bar.appreciations).map(([x, i]) => ligne('appreciations', x, i, `<input class="form-control" value="${App.esc(x.label)}" onchange="Parametrage.editBareme('appreciations',${i},'label',this.value)">`)).join('')}</tbody></table>
      <button class="btn btn-sm btn-secondary" style="margin:.5rem 0 1rem" onclick="Parametrage.ajouterLigneBareme('appreciations')"><i class="fas fa-plus"></i> Ajouter une ligne</button>
      <div class="form-section-title">Décision annuelle proposée (moyenne annuelle ≥ seuil)</div>
      <table style="width:100%"><thead><tr><th style="text-align:left">Seuil (≥)</th><th style="text-align:left">Décision</th><th></th></tr></thead><tbody>
        ${ordonne(_bar.decisions).map(([x, i]) => ligne('decisions', x, i, choix(i, x.decision))).join('')}</tbody></table>
      <button class="btn btn-sm btn-secondary" style="margin:.5rem 0" onclick="Parametrage.ajouterLigneBareme('decisions')"><i class="fas fa-plus"></i> Ajouter une ligne</button>
      <p class="form-hint">La décision n'est qu'une <strong>proposition</strong> : la décision définitive est prise dans Scolarité → Réinscription.</p>`;
  }
  const editBareme = (kind, i, champ, v) => { _bar[kind][i][champ] = champ === 'min' ? Number(v) : v; dessinerBareme(); };
  const ajouterLigneBareme = kind => { _bar[kind].push(kind === 'decisions' ? { min: 0.01, decision: 'passage' } : { min: 0.01, label: 'Nouvelle' }); dessinerBareme(); };
  const retirerLigneBareme = (kind, i) => { _bar[kind].splice(i, 1); dessinerBareme(); };
  function appliquerReference() {
    _bar.appreciations = DB.REFERENCE_SECONDAIRE.filter((x, k, a) => a.findIndex(y => y.min === x.min) === k).map(x => ({ ...x }));
    dessinerBareme(); App.toast('info', 'Barème de référence chargé', 'Vérifiez-le puis enregistrez pour le valider.');
  }
  function saveBareme() {
    try {
      DB.updateCategorie(_bar.id, {
        appreciations: _bar.appreciations.map(x => ({ min: +x.min, label: String(x.label).trim() })),
        decisions: _bar.decisions.map(x => ({ min: +x.min, decision: x.decision })), bareme_valide: true });
      App.logAction('UPDATE', 'CATEGORIE', `Barème et décisions validés (catégorie #${_bar.id})`);
      App.closeModal(); App.toast('success', 'Barème enregistré', 'Les moyennes et décisions sont recalculées.'); renderCategories();
    } catch (err) { App.toast('error', 'Barème invalide', err.message); }
  }

  function supprimerCategorie(id) {
    App.confirmModal('Supprimer la catégorie', 'Confirmer la suppression ?', () => {
      try { DB.deleteCategorie(id); App.toast('success','Supprimée'); renderCategories(); }
      catch (err) { App.toast('error','Suppression impossible', err.message); }
    }, true);
  }

  /* ════════════════════════════════
     PÉRIODES (trimestres ou semestres)
  ════════════════════════════════ */
  function renderPeriodes() {
    const ps = DB.getPeriodes();
    document.getElementById('param-content').innerHTML = `${bandeauAnnee()}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;flex-wrap:wrap;gap:.75rem">
        <div><h3 style="font-size:1rem;font-weight:700;">Périodes d'évaluation</h3>
          <p style="font-size:.82rem;color:var(--text-muted)">Chaque période est rattachée à une ou plusieurs catégories : <strong>primaire = 3 trimestres (T1-T3)</strong>, <strong>collège et lycée = 2 semestres (S1-S2)</strong>. Les formulaires de notes, bulletins et rapports n'affichent que les périodes de la catégorie de la classe.</p></div>
        <button class="btn btn-primary btn-sm" onclick="Parametrage.ouvrirFormPeriode(null)"><i class="fas fa-plus"></i> Nouvelle période</button>
      </div>
      <div class="table-container">${App.buildTable([
        { label:'N°', render: p => `<span class="badge badge-blue">${p.numero}</span>` },
        { label:'Nom', render: p => `<strong>${App.esc(p.nom)}</strong>` },
        { label:'Abréviation (bulletin)', render: p => App.esc(p.court) },
        { label:'Catégories', render: p => (p.categories?.length ? DB.getCategories().filter(c => p.categories.includes(c.id)) : DB.getCategories()).map(c => `<span class="badge badge-blue">${App.esc(c.nom)}</span>`).join(' ') },
        { label:'Évaluations', render: p => `<span class="badge badge-purple">${DB.getEvaluations({ id_periode: p.id }).length}</span>` },
        { label:'Actions', render: p => `<div class="table-actions">
          <button class="btn btn-sm btn-ghost" onclick="Parametrage.ouvrirFormPeriode(${p.id})"><i class="fas fa-edit"></i></button>
          <button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Parametrage.supprimerPeriode(${p.id})"><i class="fas fa-trash"></i></button></div>` }
      ], ps, 'Aucune période')}</div>
      <div class="alert alert-info" style="margin-top:1rem"><i class="fas fa-info-circle"></i>
        <div>Pour changer le découpage d'une catégorie, créez les périodes voulues en les rattachant à la catégorie, puis retirez celle-ci des anciennes périodes (impossible tant que des notes y sont saisies).</div></div>`;
  }

  function ouvrirFormPeriode(id) {
    const p = id ? DB.getPeriodeById(id) : null;
    App.openModal(p ? 'Modifier la période' : 'Nouvelle période', `
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Nom <span class="required">*</span></label>
          <input class="form-control" id="pe-nom" value="${App.esc(p?.nom||'')}" placeholder="Ex: 1er Semestre" /></div>
        <div class="form-group"><label>Abréviation</label>
          <input class="form-control" id="pe-court" value="${App.esc(p?.court||'')}" placeholder="Ex: 1er" /></div>
        <div class="form-group form-full"><label>Catégories concernées <span class="required">*</span></label>
          <div style="display:flex;gap:1rem;flex-wrap:wrap">${DB.getCategories().map(c => `<label style="display:flex;align-items:center;gap:.35rem;cursor:pointer">
            <input type="checkbox" class="pe-cat" value="${c.id}" ${(p && (p.categories?.length ? p.categories.includes(c.id) : true)) ? 'checked' : ''}> ${App.esc(c.nom)}</label>`).join('')}</div>
          <span class="form-hint">Une période n'apparaît que pour les classes des catégories cochées.</span></div>
      </div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-primary" onclick="Parametrage.savePeriode(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }
  function savePeriode(id) {
    const nom = document.getElementById('pe-nom').value.trim(), court = document.getElementById('pe-court').value.trim();
    const categories = [...document.querySelectorAll('.pe-cat:checked')].map(x => +x.value);
    try {
      if (id) DB.updatePeriode(id, { nom, court, categories }); else DB.createPeriode({ nom, court, categories });
      App.logAction(id ? 'UPDATE' : 'CREATE', 'PERIODE', `Période : ${nom}`);
      App.closeModal(); App.toast('success', 'Période enregistrée'); renderPeriodes();
    } catch (err) { App.toast('error', 'Erreur', err.message); }
  }
  function supprimerPeriode(id) {
    App.confirmModal('Supprimer la période', 'Supprimer cette période ? (refusé si des notes existent)', () => {
      try { DB.deletePeriode(id); App.toast('success', 'Période supprimée'); renderPeriodes(); }
      catch (err) { App.toast('error', 'Suppression impossible', err.message); }
    }, true);
  }

  /* ════════════════════════════════
     TYPES D'ÉVALUATION
  ════════════════════════════════ */
  function renderTypesEval() {
    const types = DB.getTypesEval();
    const cats  = DB.getCategories();
    document.getElementById('param-content').innerHTML = `${bandeauAnnee()}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;">
        <h3 style="font-size:1rem;font-weight:700;">Types d'évaluation</h3>
        <button class="btn btn-primary btn-sm" onclick="Parametrage.ouvrirFormTypeEval(null)">
          <i class="fas fa-plus"></i> Nouveau type
        </button>
      </div>

      <!-- Groupés par catégorie -->
      ${cats.map(cat => {
        const typesCat = types.filter(t => t.id_categorie === cat.id);
        if (!typesCat.length) return '';
        return `
          <div class="card" style="margin-bottom:1rem;">
            <div class="card-header">
              <div class="card-title"><i class="fas fa-tag"></i> ${cat.nom}</div>
              <span class="badge badge-blue">${typesCat.length} type(s)</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:.75rem;">
              ${typesCat.map(t => `
                <div style="background:var(--bg);border-radius:var(--radius-sm);padding:.85rem;display:flex;justify-content:space-between;align-items:center;">
                  <div>
                    <div style="font-weight:700;">${App.esc(t.nom)}</div>
                    <div style="font-size:.78rem;color:var(--text-muted)">Rôle : ${({cours:'moyenne de cours',compo:'composition'})[t.code]||'autre (non utilisé dans les calculs)'}</div>
                  </div>
                  <div style="display:flex;gap:.35rem;">
                    <button class="btn btn-sm btn-ghost btn-icon" onclick="Parametrage.ouvrirFormTypeEval(${t.id})"><i class="fas fa-edit"></i></button>
                    <button class="btn btn-sm btn-ghost btn-icon" style="color:var(--danger)" onclick="Parametrage.supprimerTypeEval(${t.id})"><i class="fas fa-trash"></i></button>
                  </div>
                </div>`).join('')}
            </div>
          </div>`;
      }).join('')}

      ${!types.length ? `<div class="empty-state"><div class="empty-state-icon"><i class="fas fa-list"></i></div><h3>Aucun type d'évaluation</h3></div>` : ''}`;
  }

  function ouvrirFormTypeEval(id) {
    const t    = id ? DB.getTypeEvalById(id) : null;
    const cats = DB.getCategories();
    App.openModal(t ? `Modifier : ${t.nom}` : 'Nouveau type d\'évaluation', `
      <div class="form-grid form-grid-2">
        <div class="form-group">
          <label>Nom <span class="required">*</span></label>
          <input class="form-control" id="te-nom" value="${t?.nom||''}" placeholder="Ex: Devoir" />
        </div>
        <div class="form-group">
          <label>Catégorie <span class="required">*</span></label>
          <select class="form-control" id="te-cat" ${t ? 'disabled' : ''}>
            <option value="">— Choisir —</option>
            ${cats.map(c => `<option value="${c.id}" ${t?.id_categorie===c.id?'selected':''}>${c.nom}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Rôle dans les calculs</label>
          <select class="form-control" id="te-code">
            ${[['cours','Moyenne de cours'],['compo','Composition'],['autre','Autre']].map(([v,l]) => `<option value="${v}" ${(t?.code||'autre')===v?'selected':''}>${l}</option>`).join('')}
          </select>
          <span class="form-hint">Seuls les rôles « cours » et « composition » entrent dans les moyennes. Les coefficients utilisés sont ceux de l'affectation des matières aux classes.</span>
        </div>
      </div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
        <button class="btn btn-primary" onclick="Parametrage.saveTypeEval(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }

  function saveTypeEval(id) {
    const nom  = document.getElementById('te-nom').value.trim();
    const cat  = +document.getElementById('te-cat').value;
    if (!nom || !cat) { App.toast('error','Requis','Nom et catégorie sont obligatoires.'); return; }
    try {
      const code = document.getElementById('te-code').value;
      if (id) { DB.updateTypeEval(id, { nom, code }); App.toast('success','Mis à jour'); }
      else    { DB.createTypeEval({ nom, id_categorie: cat, code });     App.toast('success','Créé'); }
      App.closeModal();
      renderTypesEval();
    } catch(err) { App.toast('error','Erreur',err.message); }
  }

  function supprimerTypeEval(id) {
    App.confirmModal('Supprimer le type', 'Confirmer ?', () => {
      try { DB.deleteTypeEval(id); App.toast('success','Supprimé'); renderTypesEval(); }
      catch (err) { App.toast('error','Suppression impossible', err.message); }
    }, true);
  }

  /* ════════════════════════════════
     CONFIGURATION DES BULLETINS
     Niveaux : établissement → catégorie → classe (le plus précis l'emporte). Masquer un élément ne supprime aucune donnée.
     Aperçu sur un vrai bulletin avec les options en cours (avant enregistrement), impression et PDF de l'aperçu.
  ════════════════════════════════ */
  const _bc = { niveau: 'etablissement', id: null, opts: null, perso: true, insc: null, periode: null };
  const SOURCES = { defaut: 'par défaut', etablissement: 'établissement', categorie: 'catégorie', classe: 'classe' };
  function renderBulletinsConfig() {
    const v = DB.getAnneeVue(), gerer = DB.peut('ecole.modifier') && !(_bc.niveau !== 'etablissement' && DB.consultationSeule());
    const cats = v ? DB.getCategories(v.id) : [], classes = v ? DB.getClasses(v.id).slice().sort((a, b) => a.id_categorie - b.id_categorie || a.nom.localeCompare(b.nom, 'fr', { numeric: true })) : [];
    if (_bc.niveau === 'categorie' && !cats.some(c => c.id === _bc.id)) _bc.id = cats[0]?.id ?? null;
    if (_bc.niveau === 'classe' && !classes.some(c => c.id === _bc.id)) _bc.id = classes[0]?.id ?? null;
    if (_bc.niveau !== 'etablissement' && !_bc.id) _bc.niveau = 'etablissement';
    // réglage stocké au niveau choisi, sinon valeurs héritées (affichées, non modifiables tant que « personnaliser » n'est pas coché)
    const stocke = DB.getConfigBulletinNiveau(_bc.niveau, _bc.id);
    const classeRef = _bc.niveau === 'classe' ? _bc.id : _bc.niveau === 'categorie' ? classes.find(c => c.id_categorie === _bc.id)?.id : null;
    const herite = (() => {                                               // ce que ce niveau hérite des niveaux supérieurs
      if (_bc.niveau === 'etablissement') return DB.getConfigBulletin(null);
      if (_bc.niveau === 'categorie') { const e = DB.getConfigBulletin(null); return e; }
      const cl = DB.getClasseById(_bc.id), c = DB.getConfigBulletinNiveau('categorie', cl.id_categorie);
      return c ? { ...DB.getConfigBulletin(null), ...c, _source: Object.fromEntries(Object.keys(c).map(k => [k, 'categorie'])) } : DB.getConfigBulletin(null);
    })();
    if (_bc.opts === null) { _bc.perso = _bc.niveau === 'etablissement' || !!stocke; _bc.opts = { ...herite, ...(stocke || {}) }; delete _bc.opts._source; }
    const actif = gerer && _bc.perso;
    // aperçu : un élève d'une classe du périmètre
    const classesScope = _bc.niveau === 'classe' ? classes.filter(c => c.id === _bc.id) : _bc.niveau === 'categorie' ? classes.filter(c => c.id_categorie === _bc.id) : classes;
    const eleves = classesScope.flatMap(c => DB.getEffectif(c.id, v?.id).map(x => ({ x, c })));
    if (!eleves.some(e => e.x.inscription.id === _bc.insc)) _bc.insc = eleves[0]?.x.inscription.id ?? null;
    const clInsc = _bc.insc ? DB.getClasseById(DB.getInscriptionById(_bc.insc).id_classe) : null;
    const periodes = clInsc ? DB.getPeriodes(clInsc.id_categorie) : [];
    if (!periodes.some(p => p.id === _bc.periode)) _bc.periode = periodes[0]?.id ?? null;
    const lib = { etablissement: 'Établissement', categorie: 'Catégorie', classe: 'Classe' };
    document.getElementById('param-content').innerHTML = `${_bc.niveau !== 'etablissement' ? bandeauAnnee() : ''}
      <div class="couleurs-grid">
        <div class="form-card">
          <h3 style="font-size:1.05rem;font-weight:700;margin-bottom:.25rem"><i class="fas fa-file-alt" style="color:var(--accent)"></i> Configuration des bulletins</h3>
          <div class="form-group" style="margin:.5rem 0 .75rem"><label>Rang calculé dans</label>
            <select class="form-control" ${DB.peut('ecole.modifier') ? '' : 'disabled'} onchange="Parametrage.setOptionRang(this.value)"><option value="classe" ${DB.getEcole().rang_par !== 'salle' ? 'selected' : ''}>la classe (tout le niveau, toutes salles)</option><option value="salle" ${DB.getEcole().rang_par === 'salle' ? 'selected' : ''}>la salle de l'élève</option></select>
            <span class="form-hint">S'applique à tout l'établissement : bulletins, classements, palmarès. Les moyennes ne changent pas.</span></div>
          <p class="form-hint" style="margin-bottom:.9rem">Choisissez les éléments imprimés. Le réglage le plus précis s'applique : <strong>classe</strong>, sinon <strong>catégorie</strong>, sinon <strong>établissement</strong>. Les informations masquées restent enregistrées dans la base.</p>
          <div class="form-grid form-grid-2">
            <div class="form-group"><label>Niveau de configuration</label>
              <select class="form-control" onchange="Parametrage.bcNiveau(this.value)">${['etablissement', 'categorie', 'classe'].map(n => `<option value="${n}" ${_bc.niveau === n ? 'selected' : ''}>${lib[n]}</option>`).join('')}</select></div>
            ${_bc.niveau === 'categorie' ? `<div class="form-group"><label>Catégorie (${esc(v?.annee || '')})</label><select class="form-control" onchange="Parametrage.bcCible(this.value)">${cats.map(c => `<option value="${c.id}" ${c.id === _bc.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select></div>` : ''}
            ${_bc.niveau === 'classe' ? `<div class="form-group"><label>Classe (${esc(v?.annee || '')})</label><select class="form-control" onchange="Parametrage.bcCible(this.value)">${classes.map(c => `<option value="${c.id}" ${c.id === _bc.id ? 'selected' : ''}>${esc(c.nom)}${DB.getConfigBulletinNiveau('classe', c.id) ? ' ★' : ''}</option>`).join('')}</select></div>` : ''}
          </div>
          ${_bc.niveau !== 'etablissement' ? `<label style="display:flex;gap:.5rem;align-items:center;margin:.25rem 0 .75rem;cursor:pointer"><input type="checkbox" ${_bc.perso ? 'checked' : ''} ${gerer ? '' : 'disabled'} onchange="Parametrage.bcPerso(this.checked)">
            <span><strong>Personnaliser pour ce${_bc.niveau === 'classe' ? 'tte classe' : 'tte catégorie'}</strong> — sinon le réglage ${_bc.niveau === 'classe' ? 'de la catégorie ou de l\'établissement' : 'de l\'établissement'} s'applique</span></label>` : ''}
          <div class="reco-grid">${DB.ELEMENTS_BULLETIN.map(([k, l]) => `<label class="reco-item${actif ? '' : ' force'}"><input type="checkbox" ${_bc.opts[k] ? 'checked' : ''} ${actif ? '' : 'disabled'} onchange="Parametrage.bcOption('${k}', this.checked)">
            <span><strong>${esc(l)}</strong><small>${_bc.perso ? (_bc.opts[k] ? 'affiché' : 'masqué') : 'hérité : ' + SOURCES[herite._source?.[k] || 'defaut']}</small></span></label>`).join('')}</div>
          ${_bc.opts.absences ? '<p class="form-hint" style="margin-top:.5rem"><i class="fas fa-info-circle"></i> Les absences se saisissent dans Résultats → Bulletins (bouton « Absences » d\'une classe).</p>' : ''}
          ${gerer ? `<div class="form-actions" style="margin-top:1rem">
            ${_bc.niveau !== 'etablissement' && stocke ? '<button class="btn btn-secondary" onclick="Parametrage.bcHeritage()"><i class="fas fa-level-up-alt"></i> Revenir à l\'héritage</button>' : ''}
            ${_bc.niveau === 'etablissement' && stocke ? '<button class="btn btn-secondary" onclick="Parametrage.bcHeritage()"><i class="fas fa-undo"></i> Valeurs par défaut</button>' : ''}
            <button class="btn btn-primary" onclick="Parametrage.bcEnregistrer()"><i class="fas fa-save"></i> Enregistrer</button></div>`
          : '<p class="form-hint"><i class="fas fa-lock"></i> Lecture seule : la modification exige la permission « Établissement — Modifier »' + (DB.consultationSeule() ? ' (et une année non clôturée pour une catégorie ou une classe)' : '') + '.</p>'}
        </div>
        <div>
          <div class="form-section-title" style="display:flex;justify-content:space-between;align-items:center;gap:.5rem;flex-wrap:wrap">Aperçu avant impression
            <span style="display:flex;gap:.4rem">${DB.peut('bulletins.imprimer') ? '<button class="btn btn-sm btn-success" onclick="Parametrage.bcImprimer()"><i class="fas fa-print"></i> Imprimer</button>' : ''}
              ${DB.peut('bulletins.exporter') ? '<button class="btn btn-sm btn-danger" onclick="Parametrage.bcPdf()"><i class="fas fa-file-pdf"></i> PDF</button>' : ''}</span></div>
          ${eleves.length ? `<div style="display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:.6rem">
              <select class="filter-select" onchange="Parametrage.bcApercu('insc', this.value)">${eleves.map(({ x, c }) => `<option value="${x.inscription.id}" ${x.inscription.id === _bc.insc ? 'selected' : ''}>${esc(x.eleve.prenom)} ${esc(x.eleve.nom)} — ${esc(c.nom)}</option>`).join('')}</select>
              <select class="filter-select" onchange="Parametrage.bcApercu('periode', this.value)">${periodes.map(p => `<option value="${p.id}" ${p.id === _bc.periode ? 'selected' : ''}>${esc(p.nom)}</option>`).join('')}</select></div>
            <style>${Bulletin.CSS}</style>
            <div id="bc-apercu" style="overflow:auto;max-height:780px;background:#e5e7eb;padding:10px;border-radius:var(--radius-sm)"><div style="background:#fff;padding:6px;min-width:640px">${Bulletin.html(_bc.insc, _bc.periode, new Date().toISOString().slice(0, 10), { config: _bc.opts })}</div></div>
            <p class="form-hint" style="margin-top:.4rem">Aperçu avec les options affichées à gauche${_bc.perso ? '' : ' (héritées)'}. Les bulletins de Résultats utilisent la configuration <strong>enregistrée</strong>.</p>`
          : '<div class="alert alert-info"><i class="fas fa-info-circle"></i><div>Aucun élève inscrit dans ce périmètre pour l\'année sélectionnée : l\'aperçu apparaîtra dès qu\'un élève sera inscrit.</div></div>'}
        </div>
      </div>`;
  }
  function bcNiveau(n) { _bc.niveau = n; _bc.id = null; _bc.opts = null; renderBulletinsConfig(); }
  function bcCible(id) { _bc.id = +id; _bc.opts = null; renderBulletinsConfig(); }
  function bcPerso(on) { _bc.perso = on; if (!on) _bc.opts = null; renderBulletinsConfig(); if (!on) _bc.perso = false; }
  function bcOption(k, on) { _bc.opts[k] = on; renderBulletinsConfig(); }
  function bcApercu(k, val) { _bc[k] = +val; renderBulletinsConfig(); }
  function bcEnregistrer() {
    try {
      DB.setConfigBulletin(_bc.niveau, _bc.id, _bc.perso ? _bc.opts : null);
      App.toast('success', 'Configuration enregistrée', 'Appliquée aux bulletins (aperçu, impression et PDF).'); _bc.opts = null; renderBulletinsConfig();
    } catch (err) { App.toast('error', 'Enregistrement refusé', err.message); }
  }
  function bcHeritage() {
    App.confirmModal('Configuration des bulletins', _bc.niveau === 'etablissement' ? 'Revenir aux valeurs par défaut de l\'établissement ?' : 'Supprimer la personnalisation de ce niveau (le réglage supérieur s\'appliquera) ?', () => {
      try { DB.setConfigBulletin(_bc.niveau, _bc.id, null); _bc.opts = null; App.toast('success', 'Réglage supprimé'); renderBulletinsConfig(); }
      catch (err) { App.toast('error', 'Action refusée', err.message); }
    });
  }
  const _pageApercu = () => `<div class="page">${Bulletin.html(_bc.insc, _bc.periode, new Date().toISOString().slice(0, 10), { config: _bc.opts })}</div>`;
  function bcImprimer() { if (!_bc.insc || !App.autoriser('bulletins.imprimer')) return; Docs.imprimer('Aperçu du bulletin', _pageApercu(), Bulletin.CSS); }
  function bcPdf() { if (!_bc.insc || !App.autoriser('bulletins.exporter')) return; Docs.exporterPDF('apercu_bulletin', _pageApercu(), Bulletin.CSS + '.bul{width:100%}'); }

  /* ════════════════════════════════
     COULEURS DE L'INTERFACE
     Enregistrées avec l'établissement (ecole.interface → database.txt), appliquées à l'écran pour tous ses utilisateurs.
     Les documents officiels (bulletins, fiches, rapports, attestations) gardent leurs couleurs propres (Modèles de documents).
  ════════════════════════════════ */
  const COULEURS = [
    { k: 'principale', lib: 'Couleur principale',  desc: 'Barre latérale, en-têtes' },
    { k: 'secondaire', lib: 'Couleur secondaire',  desc: 'Dégradé de la barre latérale (haut)' },
    { k: 'boutons',    lib: 'Boutons',             desc: 'Boutons d\'action principaux' },
    { k: 'menu_actif', lib: 'Menu actif',          desc: 'Rubrique sélectionnée dans le menu' },
    { k: 'accent',     lib: 'Accentuation',        desc: 'Icônes, liens, onglets actifs, focus' }
  ];
  const PALETTES = [
    { nom: 'Défaut',      c: null },
    { nom: 'Émeraude',    c: { principale: '#064e3b', secondaire: '#022c22', boutons: '#059669', menu_actif: '#34d399', accent: '#10b981' } },
    { nom: 'Bordeaux',    c: { principale: '#7f1d1d', secondaire: '#450a0a', boutons: '#b91c1c', menu_actif: '#f87171', accent: '#dc2626' } },
    { nom: 'Violet',      c: { principale: '#3b0764', secondaire: '#1e0336', boutons: '#7c3aed', menu_actif: '#a78bfa', accent: '#8b5cf6' } },
    { nom: 'Ardoise',     c: { principale: '#334155', secondaire: '#0f172a', boutons: '#0ea5e9', menu_actif: '#38bdf8', accent: '#0284c7' } }
  ];
  let _coul = null;
  function renderCouleurs() {
    _coul = { ...App.COULEURS_DEFAUT, ...(DB.getEcole().interface || {}) };
    const perso = !!DB.getEcole().interface;
    document.getElementById('param-content').innerHTML = `
      <div class="couleurs-grid">
        <div class="form-card">
          <h3 style="font-size:1.05rem;font-weight:700;margin-bottom:.25rem"><i class="fas fa-palette" style="color:var(--accent)"></i> Couleurs de l'interface</h3>
          <p class="form-hint" style="margin-bottom:.75rem">${perso ? 'Palette personnalisée en vigueur.' : 'Palette par défaut en vigueur.'} Les modifications s'affichent dans l'aperçu ; elles ne s'appliquent qu'après « Enregistrer ».</p>
          ${COULEURS.map(x => `<div class="couleur-ligne">
            <input type="color" id="co-${x.k}" value="${esc(_coul[x.k])}" oninput="Parametrage.couleurApercu('${x.k}', this.value)">
            <div class="lib"><strong>${x.lib}</strong><small>${x.desc}</small></div><code id="co-${x.k}-hex">${esc(_coul[x.k])}</code></div>`).join('')}
          <div class="form-section-title" style="margin-top:1rem">Palettes prêtes à l'emploi</div>
          <div style="display:flex;gap:.5rem;flex-wrap:wrap">${PALETTES.map((p, i) => `<button class="btn btn-sm btn-secondary" onclick="Parametrage.couleurPalette(${i})">
            <span style="display:inline-flex;gap:2px;margin-right:.3rem">${['principale', 'boutons', 'accent'].map(k => `<i style="display:inline-block;width:10px;height:14px;border-radius:2px;background:${esc((p.c || App.COULEURS_DEFAUT)[k])}"></i>`).join('')}</span>${esc(p.nom)}</button>`).join('')}</div>
          <div class="form-actions" style="margin-top:1.25rem">
            <button class="btn btn-secondary" onclick="Parametrage.resetCouleurs()"><i class="fas fa-undo"></i> Couleurs par défaut</button>
            <button class="btn btn-primary" onclick="Parametrage.saveCouleurs()"><i class="fas fa-save"></i> Enregistrer</button>
          </div>
        </div>
        <div>
          <div class="form-section-title">Aperçu</div>
          <div class="apercu-ui" id="co-apercu">
            <div class="ap-side"><div class="ap-logo"><i class="fas fa-graduation-cap"></i> ${esc(DB.getEcole().sigle || 'École')}</div>
              <div class="ap-it"><i class="fas fa-th-large"></i> Tableau de bord</div><div class="ap-it on"><i class="fas fa-cog"></i> Paramétrage</div><div class="ap-it"><i class="fas fa-chart-bar"></i> Résultats</div></div>
            <div class="ap-main">
              <div class="ap-titre"><i class="fas fa-chalkboard"></i> Classes <span class="ap-badge">2025-2026</span></div>
              <div class="ap-carte">Effectif calculé automatiquement · <span class="ap-lien">Voir le détail</span></div>
              <div style="display:flex;gap:.5rem;flex-wrap:wrap"><button class="btn btn-sm btn-primary" type="button"><i class="fas fa-save"></i> Enregistrer</button>
                <button class="btn btn-sm btn-outline" type="button">Secondaire</button><button class="btn btn-sm btn-secondary" type="button">Annuler</button></div>
            </div>
          </div>
          <div class="alert alert-info" style="margin-top:1rem"><i class="fas fa-file-alt"></i><div>Les bulletins, fiches de notes, rapports et attestations ne sont <strong>pas</strong> concernés : leurs couleurs se règlent dans <a href="#" onclick="Parametrage.switchTab('modeles');return false" style="text-decoration:underline">Modèles de documents</a>.</div></div>
        </div>
      </div>`;
    majApercuCouleurs();
  }
  function majApercuCouleurs() {
    const el = document.getElementById('co-apercu'); if (!el) return;
    Object.entries(App.variablesCouleurs(_coul)).forEach(([k, v]) => el.style.setProperty(k, v));
    COULEURS.forEach(x => { const i = document.getElementById('co-' + x.k), h = document.getElementById('co-' + x.k + '-hex'); if (i) i.value = _coul[x.k]; if (h) h.textContent = _coul[x.k]; });
  }
  function couleurApercu(k, v) { _coul[k] = v; majApercuCouleurs(); }
  function couleurPalette(i) { _coul = { ...App.COULEURS_DEFAUT, ...(PALETTES[i].c || {}) }; majApercuCouleurs(); }
  function saveCouleurs() {
    const valide = v => /^#[0-9a-f]{6}$/i.test(v);
    if (!COULEURS.every(x => valide(_coul[x.k]))) { App.toast('error', 'Couleur invalide', 'Utilisez le sélecteur de couleur.'); return; }
    const defaut = COULEURS.every(x => _coul[x.k].toLowerCase() === App.COULEURS_DEFAUT[x.k].toLowerCase());
    try {
      DB.updateEcole({ interface: defaut ? null : COULEURS.reduce((o, x) => ({ ...o, [x.k]: _coul[x.k].toLowerCase() }), {}) });
      App.appliquerCouleurs();
      App.logAction('UPDATE', 'ECOLE', 'Couleurs de l\'interface ' + (defaut ? 'réinitialisées' : 'personnalisées'));
      App.toast('success', 'Couleurs enregistrées', 'Appliquées à l\'interface pour tous les utilisateurs de l\'établissement.');
      renderCouleurs();
    } catch (err) { App.toast('error', 'Erreur', err.message); }
  }
  function resetCouleurs() {
    App.confirmModal('Couleurs par défaut', 'Rétablir les couleurs d\'origine de l\'interface ?', () => {
      try { DB.updateEcole({ interface: null }); App.appliquerCouleurs(); App.toast('success', 'Couleurs par défaut rétablies'); renderCouleurs(); }
      catch (err) { App.toast('error', 'Erreur', err.message); }
    });
  }

  return { verifierLicenceForm,
    render, switchTab,
    ouvrirExamens, saveExamens, ouvrirReconduction, recoSource, recoTout, recoCocher, validerReconduction,
    renderCouleurs, couleurApercu, couleurPalette, saveCouleurs, resetCouleurs,
    renderSalles, filtreSalles, ouvrirFormSalle, saveSalle, basculerSalle, supprimerSalle, creationRapideSalles, validerCreationRapide, setOptionExamen, setOptionRang,
    renderBulletinsConfig, bcNiveau, bcCible, bcPerso, bcOption, bcApercu, bcEnregistrer, bcHeritage, bcImprimer, bcPdf,
    saveEcole, choisirLogo, retirerLogo,
    renderModeles, saveModele, reinitialiserModele, choisirDrapeau, retirerDrapeau, renderPeriodes, ouvrirFormPeriode, savePeriode, supprimerPeriode,
    renderAnnees, ouvrirFormAnnee, saveAnnee, changerStatutAnnee, supprimerAnnee,
    renderCategories, ouvrirFormCategorie, saveCategorie, supprimerCategorie, ouvrirBareme, editBareme, ajouterLigneBareme, retirerLigneBareme, appliquerReference, saveBareme,
    renderTypesEval, ouvrirFormTypeEval, saveTypeEval, supprimerTypeEval
  };
})();

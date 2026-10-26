/* ═══════════════════════════════════════════════════════════
   MODULE SCOLARITÉ — Élèves, Classes, Inscriptions (les passages se décident dans Réinscription)
═══════════════════════════════════════════════════════════ */

const Scolarite = (() => {

  let _page = { eleves: 1, classes: 1, inscriptions: 1, passages: 1 };
  let _search = { eleves: '', classes: '', inscriptions: '' };
  let _filter = { eleves: 'actif', classes: '', inscriptions: '' };
  let _fe = { classe: '', salle: '', sexe: '' };   // filtres de la liste des élèves
  let _photo;                            // photo en cours d'édition (undefined = inchangée, null = retirée)
  const optionsClasseSalle = (...a) => App.optionsClasseSalle(...a), lireClasseSalle = v => App.lireClasseSalle(v);

  /* ════════════════════════════════
     ROUTAGE PRINCIPAL
  ════════════════════════════════ */
  function render(tab, subtab) {
    const t = tab || 'eleves';
    const annee = DB.getAnneeVue();
    const tabs = [
      { id:'eleves',       icon:'fas fa-user-graduate', label:'Élèves' },
      { id:'inscriptions', icon:'fas fa-clipboard-list', label:'Inscriptions' },
      { id:'reinscription', icon:'fas fa-user-check',  label:'Réinscription' },

    ];
    const html = `
      <div class="page-header">
        <div class="page-header-left">
          <h1><i class="fas fa-school" style="color:var(--accent)"></i> Scolarité</h1>
          <p>Gestion des élèves, classes et inscriptions</p>
        </div>
        ${annee ? `<div><span class="badge badge-${annee.statut === 'ouverte' ? 'green' : annee.statut === 'cloturee' ? 'gray' : 'orange'}"><i class="fas fa-circle"></i> ${annee.annee} — ${({ ouverte: 'En cours', cloturee: 'Clôturée', preparation: 'En préparation' })[annee.statut] || annee.statut}</span></div>` : '<div><span class="badge badge-orange"><i class="fas fa-exclamation-circle"></i> Aucune année active</span></div>'}
      </div>
      ${App.buildTabs(tabs, t, 'Scolarite.switchTab')}
      ${['inscriptions', 'reinscription'].includes(t) ? `
        <div class="form-actions no-print" style="justify-content:flex-end;margin:-.25rem 0 1rem">
          <button class="btn btn-secondary" onclick="Scolarite.imprimerFormulaire('inscription')"><i class="fas fa-print"></i> Fiche d'inscription vierge</button>
          <button class="btn btn-primary" onclick="Scolarite.imprimerFormulaire('reinscription')"><i class="fas fa-print"></i> Fiche de réinscription vierge</button>
          <button class="btn btn-outline" onclick="Scolarite.imprimerFormulaire('tous')"><i class="fas fa-copy"></i> Les deux fiches (2 pages)</button>
        </div>` : ''}
      <div id="scolarite-content"></div>
    `;
    document.getElementById('page-content').innerHTML = html;
    switchTab(t, subtab);
  }

  function switchTab(tab, subtab) {
    document.querySelectorAll('#page-content > .tabs-nav .tab-btn').forEach(b => {
      const bTab = b.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
      b.classList.toggle('active', bTab === tab);
    });
    switch (tab) {
      case 'eleves':       renderEleves(subtab); break;
      case 'inscriptions': renderInscriptions(subtab); break;
      case 'reinscription': Reinscription.render(subtab); break;

    }
  }

  function imprimerFormulaire(type) {
    if (!['inscription', 'reinscription', 'tous'].includes(type)) {
      App.toast('error', 'Formulaire indisponible', 'Le type de formulaire demandé est inconnu.');
      return;
    }
    const ecole = DB.getEcole() || {};
    const annee = DB.getAnneeVue()?.annee || '';
    const titres = { inscription: "Fiche d'inscription", reinscription: 'Fiche de réinscription' };
    const titre = type === 'tous' ? 'Formulaires scolaires' : titres[type];
    const types = type === 'tous' ? ['inscription', 'reinscription'] : [type];
    const logo = ecole.logo ? `<img class="logo" src="${App.esc(ecole.logo)}" alt="Logo de l'établissement">` : '';
    const lignes = (items, colonnes = 2) => `<div class="grid cols-${colonnes}">${items.map(label =>
      `<div class="field"><span class="label">${App.esc(label)}</span><span class="write-line"></span></div>`
    ).join('')}</div>`;
    const cases = items => `<div class="checks">${items.map(label =>
      `<span class="check-item"><i></i>${App.esc(label)}</span>`
    ).join('')}</div>`;
    const section = (titreSection, contenu) => `<section><h2>${App.esc(titreSection)}</h2>${contenu}</section>`;
    const contenuFormulaire = type => type === 'inscription' ? `
      ${section('1. Identité de l’élève', `
        ${lignes(['Nom de famille', 'Prénoms'])}
        ${lignes(['Date de naissance', 'Lieu de naissance'])}
        ${lignes(['Nationalité', 'Matricule (réservé à l’école)'])}
        <div class="field"><span class="label">Sexe</span>${cases(['Fille', 'Garçon'])}</div>
        ${lignes(['Adresse / quartier', 'Commune / ville'])}
      `)}
      ${section('2. Parents ou responsables légaux', `
        ${lignes(['Nom et prénom du père', 'Téléphone du père'])}
        ${lignes(['Profession du père', 'Nom et prénom de la mère'])}
        ${lignes(['Téléphone de la mère', 'Profession de la mère'])}
        ${lignes(['Responsable légal (si différent)', 'Téléphone du responsable'])}
        ${lignes(['Adresse du responsable'], 1)}
      `)}
      ${section('3. Scolarité antérieure et demande', `
        ${lignes(['Dernier établissement fréquenté', 'Dernière classe fréquentée'])}
        ${lignes(['Année scolaire précédente', 'Classe demandée'])}
        <div class="field"><span class="label">Pièces présentées</span>${cases(['Extrait de naissance', 'Bulletin / certificat', 'Photos', 'Autre'])}</div>
        ${lignes(['Autre pièce (préciser)'], 1)}
      `)}
      ${section('4. Santé et personne à contacter en cas d’urgence', `
        ${lignes(['Groupe sanguin (facultatif)', 'Allergies / informations médicales utiles'])}
        ${lignes(['Nom du contact d’urgence', 'Téléphone du contact d’urgence'])}
      `)}
      ${section('5. Déclaration et signatures', `
        <p class="declaration">Je certifie exacts les renseignements fournis et m’engage à informer l’établissement de tout changement. Le règlement intérieur de l’école sera remis et expliqué à l’élève et à son responsable.</p>
        ${lignes(['Fait à', 'Le'])}
        <div class="signatures"><div>Signature de l’élève <small>(si applicable)</small></div><div>Signature du parent / responsable légal</div><div>Visa de l’administration</div></div>
      `)}
    ` : `
      ${section('1. Identification de l’élève', `
        ${lignes(['Nom de famille', 'Prénoms'])}
        ${lignes(['Matricule', 'Date et lieu de naissance'])}
        ${lignes(['Nom du parent / responsable légal', 'Téléphone principal'])}
      `)}
      ${section('2. Année et parcours scolaire', `
        ${lignes(['Année scolaire de réinscription', 'Classe demandée'])}
        ${lignes(['Classe fréquentée l’année précédente', 'Salle précédente (si connue)'])}
        <div class="field"><span class="label">Situation à la fin de l’année précédente</span>${cases(['Admis(e) / passage', 'Redoublement', 'Fin de cycle', 'Autre'])}</div>
        ${lignes(['Précision / autre situation'], 1)}
        <div class="field"><span class="label">Type de dossier</span>${cases(['Réinscription normale', 'Retour après interruption', 'Transfert / changement'])}</div>
        ${lignes(['Dernier établissement fréquenté (si différent)', 'Dernière année suivie (si interruption)'])}
      `)}
      ${section('3. Mise à jour des coordonnées et informations', `
        ${lignes(['Adresse actuelle / quartier', 'Téléphone secondaire'])}
        ${lignes(['Profession du parent / responsable', 'Contact à prévenir en cas d’urgence'])}
        ${lignes(['Changement de situation médicale ou allergies'], 1)}
        <div class="field"><span class="label">Documents joints / présentés</span>${cases(['Bulletin précédent', 'Déclaration de résultats (retour)', 'Justificatif de transfert', 'Autre'])}</div>
        ${lignes(['Autre document (préciser)'], 1)}
      `)}
      ${section('4. Engagement et signatures', `
        <p class="declaration">Je demande la réinscription de l’élève et certifie exacts les renseignements communiqués. Je m’engage à signaler tout changement de coordonnées et à respecter le règlement intérieur de l’établissement.</p>
        ${lignes(['Fait à', 'Le'])}
        <div class="signatures"><div>Signature de l’élève</div><div>Signature du parent / responsable légal</div><div>Décision et visa de l’administration</div></div>
      `)}
    `;
    const popup = window.open('', '_blank');
    if (!popup) {
      App.toast('error', 'Impression impossible', 'Autorisez les fenêtres pop-up pour ouvrir le formulaire imprimable.');
      return;
    }
    popup.document.open();
    popup.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${App.esc(titre)} — ${App.esc(ecole.nom || 'Établissement')}</title>
      <style>
        *{box-sizing:border-box}body{margin:0;background:#e9edf2;color:#172334;font:12px Arial,Helvetica,sans-serif}
        .toolbar{position:sticky;top:0;z-index:2;display:flex;justify-content:center;gap:10px;padding:12px;background:#17365d}
        .toolbar button{border:0;border-radius:5px;background:#fff;color:#17365d;padding:9px 18px;font-weight:700;cursor:pointer}
        .toolbar .close{background:#dce5ef}.sheet{width:210mm;min-height:297mm;margin:18px auto;padding:11mm 13mm;background:#fff;box-shadow:0 2px 14px #192b4030}
        .school-head{display:grid;grid-template-columns:70px 1fr 130px;align-items:center;gap:12px;border-bottom:3px solid #17365d;padding-bottom:10px}
        .logo{width:64px;height:64px;object-fit:contain}.school-name{text-align:center;color:#17365d;font-size:18px;font-weight:800;text-transform:uppercase}
        .school-meta{text-align:center;line-height:1.5;color:#4b596a;font-size:10px}.doc-meta{text-align:right;font-size:10px;line-height:1.8;color:#3e4e61}
        h1{text-align:center;color:#17365d;font-size:17px;letter-spacing:.06em;text-transform:uppercase;margin:14px 0 4px}
        .subtitle{text-align:center;color:#536274;margin:0 0 14px;font-size:10px}
        section{border:1px solid #c8d2df;border-radius:4px;margin:0 0 6px;padding:0 8px 4px;break-inside:avoid}
        h2{background:#edf2f8;color:#17365d;font-size:10px;margin:0 -8px 4px;padding:5px 8px;border-bottom:1px solid #c8d2df;text-transform:uppercase;letter-spacing:.035em}
        .grid{display:grid;gap:2px 12px;margin-bottom:2px}.cols-1{grid-template-columns:1fr}.cols-2{grid-template-columns:1fr 1fr}
        .field{margin:2px 0 3px}.label{display:block;color:#3e4e61;font-size:8px;font-weight:700;margin-bottom:1px}
        .write-line{display:block;height:14px;border-bottom:1px solid #7c8998}
        .checks{display:flex;flex-wrap:wrap;gap:5px 14px;min-height:16px;align-items:center}
        .check-item{display:inline-flex;align-items:center;gap:4px;font-size:9px}.check-item i{width:10px;height:10px;border:1px solid #5e6c7b;display:inline-block}
        .declaration{font-size:9px;line-height:1.4;margin:3px 0 6px;text-align:justify}
        .signatures{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:7px}
        .signatures div{height:42px;border:1px solid #c8d2df;padding:5px;font-weight:700;font-size:8px;color:#3e4e61}
        .signatures small{font-weight:400}.foot{border-top:1px solid #c8d2df;padding-top:4px;text-align:center;color:#647386;font-size:8px;margin-top:6px}
        @page{size:A4 portrait;margin:0}
        @media print{html,body{width:210mm;margin:0;background:#fff}.toolbar{display:none}.sheet{width:210mm;height:297mm;min-height:0;margin:0;padding:10mm 12mm;box-shadow:none;overflow:hidden;break-after:page;page-break-after:always}.sheet:last-child{break-after:auto;page-break-after:auto}.page-break{break-before:page;page-break-before:always}section{break-inside:avoid;page-break-inside:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
        @media screen and (max-width:760px){.sheet{width:100%;min-height:0;margin:0;padding:18px}.school-head{grid-template-columns:46px 1fr}.logo{width:42px;height:42px}.doc-meta{grid-column:1/-1;text-align:center}.signatures{grid-template-columns:1fr}}
      </style></head><body>
      <div class="toolbar"><button onclick="window.print()">🖨 Imprimer / Enregistrer en PDF</button><button class="close" onclick="window.close()">Fermer</button></div>
      ${types.map((formType, index) => `<main class="sheet ${index ? 'page-break' : ''}">
        <header class="school-head">${logo}<div><div class="school-name">${App.esc(ecole.nom || 'Nom de l’établissement')}</div>
          <div class="school-meta">${App.esc(ecole.adresse || '')}${ecole.ville ? ` · ${App.esc(ecole.ville)}` : ''}${ecole.telephone ? `<br>Tél. : ${App.esc(ecole.telephone)}` : ''}${ecole.email ? ` · ${App.esc(ecole.email)}` : ''}</div></div>
          <div class="doc-meta">Année scolaire<br><strong>${App.esc(annee || '________________')}</strong><br>Réf. dossier : ______________</div>
        </header>
        <h1>${App.esc(titres[formType])}</h1><p class="subtitle">Veuillez remplir lisiblement les champs et joindre les pièces demandées par l’établissement.</p>
        ${contenuFormulaire(formType)}
        <footer class="foot">${App.esc(ecole.nom || 'Établissement scolaire')} · Document à compléter et à remettre à l’administration</footer>
      </main>`).join('')}
      </body></html>`);
    popup.document.close();
    popup.setTimeout(() => { popup.focus(); popup.print(); }, 300);
  }

  /* ════════════════════════════════
     ONGLET ÉLÈVES
  ════════════════════════════════ */
  function renderEleves(subtab) {
    const sub = subtab || 'liste';
    const subTabs = [
      { id:'liste',    label:'Liste',        icon:'fas fa-list' },
      { id:'nouveau',  label:'Nouvel élève', icon:'fas fa-plus' },
      { id:'inactifs', label:'Inactifs',     icon:'fas fa-archive' }
    ];
    let html = `<div class="tabs-nav" style="border-bottom-color:var(--border);margin-bottom:1.25rem;">
      ${subTabs.map(s => `<button class="tab-btn ${s.id===sub?'active':''}" onclick="Scolarite.eleveSubTab('${s.id}')">
        <i class="${s.icon}"></i> ${s.label}
      </button>`).join('')}
    </div><div id="eleve-sub-content"></div>`;
    document.getElementById('scolarite-content').innerHTML = html;
    eleveSubTab(sub);
  }

  function eleveSubTab(sub) {
    document.querySelectorAll('#scolarite-content .tab-btn').forEach(b => {
      const txt = b.textContent.trim();
      b.classList.toggle('active',
        (sub==='liste' && txt.includes('Liste')) ||
        (sub==='nouveau' && txt.includes('Nouvel')) ||
        (sub==='inactifs' && txt.includes('Inactifs'))
      );
    });
    if (sub === 'liste')   renderElevesListe();
    if (sub === 'nouveau') renderEleveForm(null);
    if (sub === 'inactifs') renderElevesInactifs();
  }

  function renderElevesListe(page = 1) {
    _page.eleves = page;
    const annee = DB.getAnneeVue();
    const classes = annee ? DB.getClasses(annee.id) : [];
    let eleves = DB.getEleves(1);
    if (_search.eleves) {
      const q = _search.eleves.toLowerCase();
      eleves = eleves.filter(e => (e.prenom + ' ' + e.nom + ' ' + e.matricule).toLowerCase().includes(q));
    }
    if (_fe.sexe) eleves = eleves.filter(e => e.sexe === _fe.sexe);
    if (_fe.classe && annee) {
      eleves = eleves.filter(e => {
        const i = DB.getInscriptionEleve(e.id, annee.id);
        return _fe.classe === 'none' ? !i : i && i.id_classe === +_fe.classe && (!_fe.salle || (_fe.salle === 'aucune' ? !i.id_salle : i.id_salle === +_fe.salle));
      });
    }
    eleves = eleves.slice().sort((a, b) => (a.nom + a.prenom).localeCompare(b.nom + b.prenom, 'fr'));
    const { items, pages, total } = App.paginate(eleves, page, 12);
    const esc = App.esc;

    document.getElementById('eleve-sub-content').innerHTML = `
      <div class="table-container">
        <div class="table-toolbar">
          <div class="table-toolbar-left" style="flex-wrap:wrap;">
            <div class="search-box">
              <i class="fas fa-search"></i>
              <input type="text" id="eleve-search" placeholder="Nom, prénom, matricule…" value="${esc(_search.eleves)}"
                oninput="Scolarite.searchEleves(this.value)" />
            </div>
            <select class="filter-select" onchange="Scolarite.filtrerEleves('classe', this.value)">
              <option value="">Toutes les classes</option>
              ${classes.map(c => `<option value="${c.id}" ${+_fe.classe === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}
              <option value="none" ${_fe.classe === 'none' ? 'selected' : ''}>Non inscrits</option>
            </select>
            ${_fe.classe && _fe.classe !== 'none' && DB.getSalles({ id_classe: +_fe.classe }).length ? `<select class="filter-select" onchange="Scolarite.filtrerEleves('salle', this.value)">${App.optionsSalles(annee.id, +_fe.classe, _fe.salle)}</select>` : ''}
            <select class="filter-select" onchange="Scolarite.filtrerEleves('sexe', this.value)">
              <option value="">Tous</option>
              <option value="M" ${_fe.sexe === 'M' ? 'selected' : ''}>Garçons</option>
              <option value="F" ${_fe.sexe === 'F' ? 'selected' : ''}>Filles</option>
            </select>
            <span style="font-size:.82rem;color:var(--text-muted)">${total} élève(s)</span>
          </div>
          <div class="table-toolbar-right">
            <button class="btn btn-secondary btn-sm" onclick="Scolarite.ouvrirImport()"><i class="fas fa-file-import"></i> Importer</button>
            <button class="btn btn-secondary btn-sm" onclick="Scolarite.exportEleves()"><i class="fas fa-file-csv"></i> CSV</button>
            ${DB.peut('rapports.voir') ? `<button class="btn btn-secondary btn-sm" onclick="Scolarite.ouvrirRapportEleves()" title="Rapport détaillé avec les coordonnées et la classe"><i class="fas fa-file-alt"></i> Rapport détaillé</button>` : ''}
            <button class="btn btn-primary btn-sm" onclick="Scolarite.eleveSubTab('nouveau')"><i class="fas fa-plus"></i> Nouvel élève</button>
          </div>
        </div>
        <div class="alert alert-info" style="margin:0 1rem 1rem"><i class="fas fa-info-circle"></i><div><strong>Besoin d'une liste à transmettre ou imprimer ?</strong> Le rapport détaillé reprend l'identité, la classe et les coordonnées des élèves ; sans filtre de classe, il signale aussi les dossiers actifs hors effectif. Les filtres de classe et de salle sont conservés. Si « Non inscrits » est sélectionné, le rapport général s'ouvre et présente ces dossiers dans une section distincte.</div></div>
        ${App.buildTable([
          { key:'matricule', label:'Matricule' },
          { label:'Élève', render: e => `
            <div style="display:flex;align-items:center;gap:.65rem;">
              ${App.avatar(e, 38)}
              <div>
                <div style="font-weight:600;">${esc(e.prenom)} ${esc(e.nom)}</div>
                <div style="font-size:.75rem;color:var(--text-muted)">${e.date_naissance ? App.formatDate(e.date_naissance) : '—'}</div>
              </div>
            </div>` },
          { label:'Sexe', render: e => `<span class="badge ${e.sexe==='F'?'badge-purple':'badge-blue'}">${e.sexe==='F'?'♀ Fille':'♂ Garçon'}</span>` },
          { label:'Classe', render: e => {
            if (!annee) return '<span class="badge badge-gray">—</span>';
            const insc = DB.getInscriptionEleve(e.id, annee.id);
            if (!insc) return '<span class="badge badge-orange">Non inscrit</span>';
            const sa = insc.id_salle ? DB.getSalleById(insc.id_salle) : null;
            return `<span class="badge badge-green">${esc(DB.getClasseById(insc.id_classe)?.nom || '?')}</span>${sa ? ` <span class="badge badge-blue">${esc(sa.nom)}</span>` : ''}`;
          }},
          { label:'Contact parent', render: e => esc(e.telephone_parent || '—') },
          { label:'Actions', render: e => `
            <div class="table-actions">
              <button class="btn btn-sm btn-ghost" title="Fiche" onclick="Scolarite.ficheEleve(${e.id})"><i class="fas fa-eye"></i></button>
              <button class="btn btn-sm btn-ghost" title="Modifier" onclick="Scolarite.editEleve(${e.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-ghost" title="Archiver" style="color:var(--danger)" onclick="Scolarite.archiverEleve(${e.id})"><i class="fas fa-archive"></i></button>
            </div>` }
        ], items, 'Aucun élève trouvé')}
        <div class="table-footer">
          <span>Affichage ${total ? (page-1)*12+1 : 0}–${Math.min(page*12,total)} sur ${total}</span>
          ${App.buildPagination(page, pages, 'Scolarite.renderElevesListe')}
        </div>
      </div>`;
    const box = document.getElementById('eleve-search');             // garde le curseur pendant la frappe
    if (box && document.activeElement !== box && _search.eleves) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
  }

  function filtrerEleves(key, val) { _fe[key] = val; if (key === 'classe') _fe.salle = ''; renderElevesListe(1); }

  function renderElevesInactifs() {
    const eleves = DB.getEleves(0);
    document.getElementById('eleve-sub-content').innerHTML = `
      <div class="table-container">
        <div class="table-toolbar">
          <div class="table-toolbar-left">
            <span style="font-size:.88rem;color:var(--text-muted)"><i class="fas fa-archive"></i> ${eleves.length} élève(s) archivé(s)</span>
          </div>
        </div>
        ${App.buildTable([
          { key:'matricule', label:'Matricule' },
          { label:'Élève', render: e => `<strong>${e.prenom} ${e.nom}</strong>` },
          { label:'Date création', render: e => App.formatDate(e.date_creation) },
          { label:'Actions', render: e => `
            <button class="btn btn-sm btn-success" onclick="Scolarite.restaurerEleve(${e.id})">
              <i class="fas fa-undo"></i> Restaurer
            </button>` }
        ], eleves, 'Aucun élève archivé')}
      </div>`;
  }

  function renderEleveForm(id) {
    const eleve = id ? DB.getEleveById(id) : null;
    const esc = App.esc;
    const annee = DB.getAnneeVue();
    const classes = annee ? DB.getClasses(annee.id) : [];
    const insc = eleve && annee ? DB.getInscriptionEleve(eleve.id, annee.id) : null;
    _photo = undefined;
    const titre = eleve ? `Modifier : ${esc(eleve.prenom)} ${esc(eleve.nom)}` : 'Nouvel élève';
    document.getElementById('eleve-sub-content').innerHTML = `
      <div class="form-card">
        <h3 style="font-size:1.1rem;font-weight:700;margin-bottom:1.5rem;">
          <i class="fas fa-user-graduate" style="color:var(--accent)"></i> ${titre}
        </h3>
        <div class="form-section-title">Photo</div>
        <div class="photo-upload" style="margin-bottom:1.25rem;">
          <div class="photo-frame" id="ef-photo-frame">${eleve?.photo ? `<img src="${eleve.photo}" alt="">` : '<span><i class="fas fa-camera" style="font-size:1.4rem"></i><br>Aucune photo</span>'}</div>
          <div style="display:flex;flex-direction:column;gap:.5rem;">
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;"><i class="fas fa-upload"></i> Choisir une photo
              <input type="file" accept="image/*" style="display:none" onchange="Scolarite.choisirPhoto(this)" /></label>
            <button type="button" class="btn btn-ghost btn-sm" style="color:var(--danger)" onclick="Scolarite.retirerPhoto()"><i class="fas fa-times"></i> Retirer</button>
            <span class="form-hint">JPG/PNG — recadrée automatiquement au format portrait.</span>
          </div>
        </div>
        <div class="form-section-title">Identité</div>
        <div class="form-grid" style="margin-bottom:1.25rem;">
          <div class="form-group">
            <label>Prénom <span class="required">*</span></label>
            <input class="form-control" id="ef-prenom" value="${esc(eleve?.prenom||'')}" placeholder="Ex: Mamadou" />
          </div>
          <div class="form-group">
            <label>Nom <span class="required">*</span></label>
            <input class="form-control" id="ef-nom" value="${esc(eleve?.nom||'')}" placeholder="Ex: Diallo" />
          </div>
          <div class="form-group">
            <label>Sexe <span class="required">*</span></label>
            <select class="form-control" id="ef-sexe">
              <option value="">— Choisir —</option>
              <option value="M" ${eleve?.sexe==='M'?'selected':''}>Masculin</option>
              <option value="F" ${eleve?.sexe==='F'?'selected':''}>Féminin</option>
            </select>
          </div>
          <div class="form-group">
            <label>Date de naissance</label>
            <input type="date" class="form-control" id="ef-ddn" value="${eleve?.date_naissance||''}" />
          </div>
          <div class="form-group">
            <label>Lieu de naissance</label>
            <input class="form-control" id="ef-lieu" value="${esc(eleve?.lieu_naissance||'')}" placeholder="Ex. : ville de naissance" />
          </div>
          <div class="form-group">
            <label>Matricule</label>
            <input class="form-control" id="ef-mat" value="${esc(eleve?.matricule||'')}" placeholder="Auto-généré si vide" />
          </div>
        </div>
        <div class="form-section-title">Classe${annee ? ` — ${annee.annee}` : ''}</div>
        <div class="form-grid" style="margin-bottom:1.25rem;">
          <div class="form-group">
            <label>Classe et salle</label>
            <select class="form-control" id="ef-classe" ${!annee ? 'disabled' : ''}>
              <option value="">— ${eleve ? 'Non inscrit' : 'Inscrire plus tard'} —</option>
              ${optionsClasseSalle(classes.filter(c => c.statut !== 'inactive'), annee?.id, insc)}
            </select>
            <span class="form-hint">L'élève retrouvera automatiquement les matières, notes et bulletins de cette classe. Un élève déjà scolarisé les années précédentes se réinscrit dans Scolarité → Réinscription.</span>
          </div>
        </div>
        <div class="form-section-title">Informations parent / tuteur</div>
        <div class="form-grid" style="margin-bottom:1.25rem;">
          <div class="form-group">
            <label>Nom du père</label>
            <input class="form-control" id="ef-pere" value="${esc(eleve?.nom_pere||'')}" />
          </div>
          <div class="form-group">
            <label>Nom de la mère</label>
            <input class="form-control" id="ef-mere" value="${esc(eleve?.nom_mere||'')}" />
          </div>
          <div class="form-group">
            <label>Parent / tuteur (contact)</label>
            <input class="form-control" id="ef-parent" value="${esc(eleve?.nom_parent||'')}" />
          </div>
          <div class="form-group">
            <label>Téléphone parent</label>
            <input class="form-control" id="ef-tel" value="${esc(eleve?.telephone_parent||'')}" />
          </div>
          <div class="form-group form-full">
            <label>Adresse</label>
            <input class="form-control" id="ef-adresse" value="${esc(eleve?.adresse||'')}" />
          </div>
        </div>
        <div class="form-actions">
          <button class="btn btn-secondary" onclick="Scolarite.eleveSubTab('liste')">
            <i class="fas fa-times"></i> Annuler
          </button>
          <button class="btn btn-primary" onclick="Scolarite.saveEleve(${id||'null'})">
            <i class="fas fa-save"></i> ${eleve ? 'Mettre à jour' : 'Enregistrer'}
          </button>
        </div>
      </div>`;
  }

  async function choisirPhoto(input) {
    const file = input.files?.[0]; if (!file) return;
    try {
      _photo = await App.readImage(file);
      document.getElementById('ef-photo-frame').innerHTML = `<img src="${_photo}" alt="">`;
    } catch (err) { App.toast('error', 'Photo', err.message); }
    input.value = '';
  }
  function retirerPhoto() {
    _photo = null;
    document.getElementById('ef-photo-frame').innerHTML = '<span><i class="fas fa-camera" style="font-size:1.4rem"></i><br>Aucune photo</span>';
  }

  function saveEleve(id) {
    const prenom = document.getElementById('ef-prenom').value.trim();
    const nom    = document.getElementById('ef-nom').value.trim();
    const sexe   = document.getElementById('ef-sexe').value;
    const [id_classe, id_salle] = lireClasseSalle(document.getElementById('ef-classe').value);
    if (!prenom || !nom || !sexe) {
      App.toast('error', 'Champs requis', 'Prénom, nom et sexe sont obligatoires.'); return;
    }
    const data = {
      prenom, nom, sexe,
      date_naissance: document.getElementById('ef-ddn').value || null,
      lieu_naissance: document.getElementById('ef-lieu').value.trim() || null,
      matricule:      document.getElementById('ef-mat').value.trim() || null,
      nom_parent:     document.getElementById('ef-parent').value.trim() || null,
      nom_pere:       document.getElementById('ef-pere').value.trim() || null,
      nom_mere:       document.getElementById('ef-mere').value.trim() || null,
      telephone_parent: document.getElementById('ef-tel').value.trim() || null,
      adresse:        document.getElementById('ef-adresse').value.trim() || null
    };
    if (_photo !== undefined) data.photo = _photo;
    const annee = DB.getAnneeVue();
    try {
      let eleve;
      if (id) {
        eleve = DB.updateEleve(id, data);
        App.logAction('UPDATE', 'ELEVE', `Modification élève #${id} : ${prenom} ${nom}`);
      } else {
        eleve = DB.createEleve(data);
        App.logAction('CREATE', 'ELEVE', `Création élève : ${prenom} ${nom} (${eleve.matricule})`);
      }
      if (!id && annee) {
        // nouvel élève : on poursuit directement vers l'inscription (élève et classe déjà renseignés)
        _insc = { eleve: eleve.id, annee: annee.id, cat: '', classe: id_classe || '', salle: id_salle || '', q: '', page: 1 };
        App.toast('success', 'Élève créé', `Matricule : ${eleve.matricule} — poursuivez l'inscription.`);
        App.navigate('scolarite', 'inscriptions', 'nouvelle');
        return;
      }
      if (annee && id_classe) {
        const insc = DB.getInscriptionEleve(eleve.id, annee.id);
        try {
          if (!insc) { DB.createInscription({ id_eleve: eleve.id, id_annee: annee.id, id_classe, id_salle }); App.logAction('CREATE', 'INSCRIPTION', `Inscription ${prenom} ${nom} en ${DB.getClasseById(id_classe)?.nom}`); }
          else if (insc.id_classe !== id_classe || (insc.id_salle || null) !== id_salle) DB.updateInscription(insc.id, { id_classe, id_salle, motif: 'Modification depuis la fiche élève' });
        } catch (err) { App.toast('warning', 'Élève enregistré, classe non modifiée', err.message, 6000); eleveSubTab('liste'); return; }
      }
      App.toast('success', id ? 'Élève mis à jour' : 'Élève créé', `Matricule : ${eleve.matricule}`);
      eleveSubTab('liste');
    } catch(err) { App.toast('error', 'Erreur', err.message); }
  }

  function ficheEleve(id) {
    const e = DB.getEleveById(id);
    if (!e) return;
    const esc = App.esc;
    const annee = DB.getAnneeVue();
    const insc  = annee ? DB.getInscriptionEleve(e.id, annee.id) : null;
    const cl    = insc  ? DB.getClasseById(insc.id_classe) : null;
    const cat   = cl ? DB.getCategorieById(cl.id_categorie) : null;
    const calc  = insc ? DB.calculerClasse(insc.id_classe, annee.id) : null;
    const historiqueInscs = DB.getInscriptions({ id_eleve: e.id });
    const fm = v => v === null || v === undefined ? '—' : v.toFixed(2).replace('.', ',');
    const perf = calc ? DB.getPeriodes(cl.id_categorie).map(p => {
      const r = calc.periodes[p.id].eleves.find(x => x.id_inscription === insc.id);
      return `<tr><td style="padding:.4rem;border:1px solid var(--border)">${p.nom}</td>
        <td style="padding:.4rem;border:1px solid var(--border);text-align:center"><strong>${fm(r?.moyenne_generale)}</strong>/${cat.bareme}</td>
        <td style="padding:.4rem;border:1px solid var(--border);text-align:center">${DB.rangLabel(r?.rang)} / ${calc.periodes[p.id].effectif}</td>
        <td style="padding:.4rem;border:1px solid var(--border)">${r?.appreciation || '—'}</td></tr>`;
    }).join('') : '';

    App.openModal(`Fiche élève — ${esc(e.prenom)} ${esc(e.nom)}`, `
      <div class="profile-header">
        ${e.photo ? `<img class="eleve-photo square" src="${e.photo}" style="width:84px;height:104px" alt="">` : `<div class="profile-avatar">${App.getInitials(e.prenom, e.nom)}</div>`}
        <div class="profile-info">
          <h2>${esc(e.prenom)} ${esc(e.nom)}</h2>
          <p>${esc(e.matricule)}</p>
          <div class="profile-badges">
            <span class="profile-badge">${e.sexe==='F'?'♀ Fille':'♂ Garçon'}</span>
            ${e.date_naissance ? `<span class="profile-badge">Né(e) le ${App.formatDate(e.date_naissance)}</span>` : ''}
            ${e.lieu_naissance ? `<span class="profile-badge">${esc(e.lieu_naissance)}</span>` : ''}
          </div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1rem;">
        <div>
          <div class="form-section-title">Informations</div>
          <p><strong>Parent :</strong> ${esc(e.nom_parent||'—')}</p>
          <p><strong>Tél parent :</strong> ${esc(e.telephone_parent||'—')}</p>
          <p><strong>Adresse :</strong> ${esc(e.adresse||'—')}</p>
        </div>
        <div>
          <div class="form-section-title">Scolarité en cours</div>
          ${insc ? `
            <p><strong>Classe :</strong> ${esc(cl?.nom||'?')} <span class="badge badge-blue">${esc(cat?.nom||'')}</span></p>
            <p><strong>Salle :</strong> ${insc.id_salle ? esc(DB.getSalleById(insc.id_salle)?.nom || '?') : '<span style="color:var(--text-muted)">—</span>'}</p>
            <p><strong>Statut :</strong> <span class="badge badge-green">${insc.statut}</span></p>
            <p><strong>Matières :</strong> ${DB.getClasseMatieres(cl.id).length}</p>
          ` : '<p style="color:var(--text-muted)">Non inscrit cette année</p>'}
        </div>
      </div>
      ${perf ? `<div class="form-section-title">Résultats ${annee.annee}</div>
      <table style="width:100%;border-collapse:collapse;font-size:.85rem;margin-bottom:1rem">
        <thead><tr style="background:var(--bg)"><th style="padding:.4rem;border:1px solid var(--border)">Période</th><th style="padding:.4rem;border:1px solid var(--border)">Moyenne</th>
        <th style="padding:.4rem;border:1px solid var(--border)">Rang</th><th style="padding:.4rem;border:1px solid var(--border)">Appréciation</th></tr></thead>
        <tbody>${perf}</tbody></table>` : ''}
      <div class="form-section-title">Historique des inscriptions</div>
      <table style="width:100%;border-collapse:collapse;font-size:.85rem;">
        <thead><tr style="background:var(--bg)">
          <th style="padding:.5rem;text-align:left;border:1px solid var(--border)">Année</th>
          <th style="padding:.5rem;text-align:left;border:1px solid var(--border)">Classe</th>
          <th style="padding:.5rem;text-align:left;border:1px solid var(--border)">Statut</th>
          <th style="padding:.5rem;text-align:left;border:1px solid var(--border)">Date</th>
        </tr></thead>
        <tbody>
          ${historiqueInscs.map(i => `<tr>
              <td style="padding:.5rem;border:1px solid var(--border)">${DB.getAnneeById(i.id_annee)?.annee||i.id_annee}</td>
              <td style="padding:.5rem;border:1px solid var(--border)">${esc(DB.getClasseById(i.id_classe)?.nom||'?')}</td>
              <td style="padding:.5rem;border:1px solid var(--border)"><span class="badge badge-blue">${i.statut}</span></td>
              <td style="padding:.5rem;border:1px solid var(--border)">${App.formatDate(i.date_inscription)}</td>
            </tr>`).join('') || '<tr><td colspan="4" style="padding:1rem;text-align:center;color:var(--text-muted)">Aucune inscription</td></tr>'}
        </tbody>
      </table>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>
        ${DB.peut('inscriptions.voir') ? `<button class="btn btn-outline" onclick="App.closeModal();App.navigate('scolarite','reinscription',${e.id})"><i class="fas fa-user-check"></i> Réinscription / historique</button>` : ''}
        <button class="btn btn-primary" onclick="App.closeModal();Scolarite.editEleve(${e.id})"><i class="fas fa-edit"></i> Modifier</button>`,
    'lg');
  }

  /** Ouvre le formulaire de modification (charge les informations de l'élève). Depuis n'importe quel écran : la page Élèves est reconstruite si besoin. */
  function editEleve(id) {
    App.closeModal();
    if (!DB.getEleveById(id)) { App.toast('error', 'Élève introuvable', 'Cette fiche n\'existe plus.'); return; }
    if (App.currentModule !== 'scolarite' || App.currentTab !== 'eleves' || !document.getElementById('scolarite-content')) {
      App.navigate('scolarite', 'eleves'); setTimeout(() => editEleve(id), 220); return;
    }
    renderEleves('liste');                                   // reconstruit l'onglet (conteneur du formulaire)
    document.querySelectorAll('#scolarite-content .tab-btn').forEach(b => b.classList.remove('active'));
    renderEleveForm(id);
    document.getElementById('eleve-sub-content')?.scrollIntoView({ block: 'start' });
  }

  function archiverEleve(id) {
    App.confirmModal('Archiver l\'élève', 'Cet élève sera archivé mais ses données seront conservées. Continuer ?', () => {
      DB.archiverEleve(id);
      App.logAction('UPDATE', 'ELEVE', `Archivage élève #${id}`);
      App.toast('warning', 'Élève archivé', 'Retrouvez-le dans l\'onglet Inactifs.');
      renderElevesListe(_page.eleves);
    });
  }

  function restaurerEleve(id) {
    DB.restaurerEleve(id);
    App.toast('success', 'Élève restauré', 'L\'élève est à nouveau actif.');
    renderElevesInactifs();
  }

  function searchEleves(val) {
    _search.eleves = val;
    renderElevesListe(1);
  }

  function ouvrirRapportEleves() {
    if (!App.autoriser('rapports.voir')) return;
    const annee = DB.getAnneeVue();
    Rapports._f.type = 'liste';
    Rapports._f.classe = _fe.classe && _fe.classe !== 'none' ? _fe.classe : '';
    Rapports._f.salle = _fe.salle || '';
    Rapports._f.categorie = '';
    Rapports._f.niveau = '';
    if (annee) Rapports._f.annee = annee.id;
    App.navigate('resultats', 'rapports');
  }

  function exportEleves() {
    if (!App.autoriser('eleves.exporter')) return;
    const an = DB.getAnneeVue();
    const eleves = DB.getEleves(1).map(e => { const i = an ? DB.getInscriptionEleve(e.id, an.id) : null; return {
      matricule: e.matricule, prenom: e.prenom, nom: e.nom,
      classe: i ? DB.getClasseById(i.id_classe)?.nom || '' : '', salle: i?.id_salle ? DB.getSalleById(i.id_salle)?.nom || '' : '',
      sexe: e.sexe, date_naissance: e.date_naissance || '',
      lieu_naissance: e.lieu_naissance || '',
      nom_parent: e.nom_parent || '', telephone_parent: e.telephone_parent || '',
      adresse: e.adresse || ''
    }; });
    DB.exportCSV(eleves, `eleves_actifs_${new Date().toISOString().slice(0,10)}`);
    App.toast('success', 'Export CSV', `${eleves.length} élève(s) exporté(s).`);
  }

  /* ════════════════════════════════
     ONGLET CLASSES
  ════════════════════════════════ */
  function renderClasses(subtab) {
    const sub = subtab || 'liste';
    const annee = DB.getAnneeVue();
    const subTabs = [
      { id:'liste',    label:'Liste',            icon:'fas fa-list' },
      { id:'nouvelle', label:'Nouvelle classe',  icon:'fas fa-plus' },
    ];
    let html = `<div class="tabs-nav" style="border-bottom-color:var(--border);margin-bottom:1.25rem;">
      ${subTabs.map(s => `<button class="tab-btn ${s.id===sub?'active':''}" onclick="Scolarite.classeSubTab('${s.id}')">
        <i class="${s.icon}"></i> ${s.label}
      </button>`).join('')}
    </div><div id="classe-sub-content"></div>`;
    document.getElementById('scolarite-content').innerHTML = html;
    classeSubTab(sub);
  }

  function classeSubTab(sub) {
    if (sub === 'liste')    renderClassesListe();
    if (sub === 'nouvelle') renderClasseForm(null);
  }

  /** Résumé lisible de la règle de succession d'une classe */
  function libSuccession(c) {
    const s = c.succession || { mode: 'auto' };
    if (s.mode === 'fin') return '<span class="badge badge-gray"><i class="fas fa-flag-checkered"></i> fin de cycle</span>';
    if (s.mode === 'liste') return s.codes.map(k => `<span class="badge badge-blue">${App.esc(DB.getClasses(c.id_annee).find(x => x.code === k)?.nom || k)}</span>`).join(' ');
    const r = DB.classesSuivantes(c.id, c.id_annee);
    return r.classes.length ? `<small style="color:var(--text-muted)">auto →</small> ${r.classes.map(x => `<span class="badge badge-blue">${App.esc(x.nom)}</span>`).join(' ')}`
      : '<span class="badge badge-orange" title="Aucune classe d\'ordre supérieur : configurez la succession">à configurer</span>';
  }

  function renderClassesListe() {
    const annee = DB.getAnneeVue();
    const classes = annee ? DB.getClasses(annee.id).slice().sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || a.nom.localeCompare(b.nom, 'fr', { numeric: true })) : [];
    const gerer = DB.peut('classes.modifier') && !DB.consultationSeule();
    const totalInscrits = classes.reduce((s, c) => s + DB.getNbInscrits(c.id, annee.id), 0);

    document.getElementById('classe-sub-content').innerHTML = `
      <div class="table-container">
        <div class="table-toolbar">
          <div class="table-toolbar-left">
            <span style="font-size:.82rem;color:var(--text-muted)">${classes.length} classe(s) · ${totalInscrits} élève(s) inscrit(s) — ${annee?.annee||'aucune année'} · triées par ordre de progression</span>
          </div>
          <div class="table-toolbar-right">
            ${DB.peut('classes.creer') && !DB.consultationSeule() ? `<button class="btn btn-primary btn-sm" onclick="Scolarite.classeSubTab('nouvelle')">
              <i class="fas fa-plus"></i> Nouvelle classe
            </button>` : ''}
          </div>
        </div>
        ${App.buildTable([
          { label:'Ordre', render: c => `<span class="badge badge-blue" title="Numéro d'ordre de progression">${c.ordre ?? '?'}</span>` },
          { label:'Classe', render: c => `<strong>${App.esc(c.nom)}</strong> <small style="color:var(--text-muted)">${App.esc(c.code || '')}</small>
              ${c.examen ? ' <span class="badge badge-purple" title="Classe d\'examen">examen</span>' : ''}${c.statut === 'inactive' ? ' <span class="badge badge-gray">inactive</span>' : ''}` },
          { label:'Niveau', render: c => {
            const cat = DB.getCategorieById(c.id_categorie);
            return `<span class="badge badge-blue">${App.esc(cat?.nom||'?')}</span> <small style="color:var(--text-muted)">/${cat?.bareme||'?'}</small>`;
          }},
          { label:'Salles', render: c => { const s = DB.getSalles({ id_classe: c.id });
            return s.length ? s.map(x => `<span class="badge badge-${x.statut === 'inactive' ? 'gray' : 'green'}" title="${App.esc(x.code)}">${App.esc(x.nom)} · ${DB.getNbInscrits(c.id, annee.id, x.id)}${x.capacite ? '/' + x.capacite : ''}</span>`).join(' ')
              : '<small style="color:var(--text-muted)">aucune</small>'; } },
          { label:'Effectif', render: c => {
            const eff = DB.getEffectif(c.id, annee.id), f = eff.filter(x => x.eleve.sexe === 'F').length;
            return `<span style="font-weight:700" title="Calculé à partir des inscriptions actives de ${App.esc(annee.annee)}">${eff.length}</span> <small style="color:var(--text-muted)">(${eff.length - f} G · ${f} F)</small>`;
          }},
          { label:'Classe suivante', render: c => libSuccession(c) },
          { label:'Matières', render: c => `<span class="badge badge-purple">${DB.getClasseMatieres(c.id).length}</span>` },
          { label:'Actions', render: c => `
            <div class="table-actions">
              <button class="btn btn-sm btn-ghost" title="Détail" onclick="Scolarite.detailClasse(${c.id})"><i class="fas fa-eye"></i></button>
              ${gerer ? `<button class="btn btn-sm btn-ghost" title="Modifier" onclick="Scolarite.editClasse(${c.id})"><i class="fas fa-edit"></i></button>` : ''}
              ${DB.peut('affectations.modifier') && !DB.consultationSeule() ? `<button class="btn btn-sm btn-ghost" title="Affecter matières" onclick="Scolarite.affecterMatieres(${c.id})"><i class="fas fa-book"></i></button>` : ''}
              ${DB.peut('classes.supprimer') && !DB.consultationSeule() ? `<button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Scolarite.supprimerClasse(${c.id})"><i class="fas fa-trash"></i></button>` : ''}
            </div>` }
        ], classes, 'Aucune classe pour cette année')}
      </div>`;
  }

  function renderClasseForm(id) {
    const cl = id ? DB.getClasseById(id) : null;
    const annee = cl ? DB.getAnneeById(cl.id_annee) : DB.getAnneeVue();
    if (!annee) { document.getElementById('classe-sub-content').innerHTML = '<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i> Créez d\'abord une année scolaire.</div>'; return; }
    const esc = App.esc, categories = DB.getCategories(annee.id);
    const nb = cl ? DB.getNbInscrits(cl.id, cl.id_annee) : 0;
    const autres = DB.getClasses(annee.id).filter(c => c.id !== cl?.id).sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
    const s = cl?.succession || { mode: 'auto', codes: [] };
    document.getElementById('classe-sub-content').innerHTML = `
      <div class="form-card">
        <h3 style="font-size:1.1rem;font-weight:700;margin-bottom:1.5rem;">
          <i class="fas fa-chalkboard" style="color:var(--accent)"></i> ${cl ? `Modifier : ${esc(cl.nom)}` : 'Nouvelle classe'} <small style="color:var(--text-muted);font-weight:500">— ${esc(annee.annee)}</small>
        </h3>
        <div class="form-section-title">Identification</div>
        <div class="form-grid form-grid-3" style="margin-bottom:1rem;">
          <div class="form-group"><label>Nom de la classe <span class="required">*</span></label>
            <input class="form-control" id="cf-nom" value="${esc(cl?.nom||'')}" placeholder="Ex : 7ème Année" /></div>
          <div class="form-group"><label>Code</label>
            <input class="form-control" id="cf-code" value="${esc(cl?.code||'')}" placeholder="Généré si vide (ex. 7EME)" maxlength="15" style="text-transform:uppercase" />
            <span class="form-hint">Unique dans l'année ; sert aux règles de succession.</span></div>
          <div class="form-group"><label>Catégorie scolaire <span class="required">*</span></label>
            <select class="form-control" id="cf-cat"><option value="">— Choisir —</option>
              ${categories.map(c => `<option value="${c.id}" ${cl?.id_categorie===c.id?'selected':''}>${esc(c.nom)} (notes sur ${c.bareme})</option>`).join('')}</select></div>
          <div class="form-group"><label>Numéro d'ordre de progression <span class="required">*</span></label>
            <input type="number" class="form-control" id="cf-ordre" min="1" max="99" step="1" value="${cl?.ordre ?? ''}" placeholder="Ex : 7" oninput="Scolarite.majSuccessionForm(${cl?.id || 'null'})" />
            <span class="form-hint">Niveau scolaire (1ère année = 1 … 12ème année = 12). Plusieurs classes peuvent partager le même ordre. Ce n'est ni le nom ni la salle.</span></div>
          <div class="form-group"><label>Statut</label>
            <select class="form-control" id="cf-statut"><option value="active" ${cl?.statut !== 'inactive' ? 'selected' : ''}>Active</option><option value="inactive" ${cl?.statut === 'inactive' ? 'selected' : ''}>Inactive (non proposée)</option></select></div>
          <div class="form-group"><label>&nbsp;</label>
            <label style="display:flex;gap:.5rem;align-items:center;cursor:pointer;margin-top:.4rem"><input type="checkbox" id="cf-examen" ${cl?.examen ? 'checked' : ''}> <span><strong>Classe d'examen</strong></span></label>
            <span class="form-hint">Décision officielle à la réinscription + PV, école d'origine, moyenne et rang à l'examen national.</span></div>
        </div>
        <div class="form-section-title">Succession (classe supérieure autorisée l'année suivante)</div>
        <div class="form-grid form-grid-2" style="margin-bottom:.5rem">
          <div class="form-group"><label>Règle</label>
            <select class="form-control" id="cf-succ-mode" onchange="Scolarite.majSuccessionForm(${cl?.id || 'null'})">
              <option value="auto" ${s.mode === 'auto' ? 'selected' : ''}>Automatique : classes de l'ordre supérieur le plus proche</option>
              <option value="liste" ${s.mode === 'liste' ? 'selected' : ''}>Classes choisies</option>
              <option value="fin" ${s.mode === 'fin' ? 'selected' : ''}>Fin de cycle : aucune classe supérieure</option></select></div>
          <div class="form-group" id="cf-succ-liste" style="${s.mode === 'liste' ? '' : 'display:none'}"><label>Classes autorisées (ordre supérieur uniquement)</label>
            <div id="cf-succ-codes" style="display:flex;flex-wrap:wrap;gap:.35rem .9rem">${autres.map(c => `<label style="display:flex;gap:.35rem;align-items:center;cursor:pointer" data-ordre="${c.ordre}">
              <input type="checkbox" class="cf-succ" value="${esc(c.code)}" ${s.codes.includes(c.code) ? 'checked' : ''}> ${esc(c.nom)} <small style="color:var(--text-muted)">(ordre ${c.ordre})</small></label>`).join('') || '<small>Aucune autre classe</small>'}</div></div>
        </div>
        <div id="cf-succ-apercu" class="form-hint" style="margin-bottom:1rem"></div>
        <div class="alert alert-info" style="margin-bottom:1.25rem"><i class="fas fa-users"></i><div><strong>Effectif : ${nb} élève(s)</strong> — calculé automatiquement à partir des inscriptions de l'année. Répartissez les élèves dans des <a href="#" onclick="App.navigate('parametrage','salles');return false" style="text-decoration:underline">salles</a> (7ème A, 7ème B…) : les matières et coefficients restent ceux de la classe.</div></div>
        <div class="form-actions">
          <button class="btn btn-secondary" onclick="Scolarite.classeSubTab('liste')"><i class="fas fa-times"></i> Annuler</button>
          <button class="btn btn-primary" onclick="Scolarite.saveClasse(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>
        </div>
      </div>`;
    majSuccessionForm(cl?.id || null);
  }
  /** Formulaire de classe : affiche la liste des classes choisies et l'aperçu de la succession (jamais une classe d'ordre inférieur ou égal) */
  function majSuccessionForm(id) {
    const mode = document.getElementById('cf-succ-mode')?.value, ordre = +document.getElementById('cf-ordre')?.value || 0;
    const zone = document.getElementById('cf-succ-liste'); if (zone) zone.style.display = mode === 'liste' ? '' : 'none';
    document.querySelectorAll('#cf-succ-codes label').forEach(l => { const ok = +l.dataset.ordre > ordre; l.style.opacity = ok ? '' : '.45'; const cb = l.querySelector('input'); cb.disabled = !ok; if (!ok) cb.checked = false; });
    const annee = id ? DB.getClasseById(id)?.id_annee : DB.getAnneeVue()?.id;
    const sup = DB.getClasses(annee).filter(c => c.id !== id && c.statut !== 'inactive' && c.ordre > ordre);
    const min = sup.length ? Math.min(...sup.map(c => c.ordre)) : null;
    const el = document.getElementById('cf-succ-apercu'); if (!el) return;
    el.innerHTML = mode === 'fin' ? '<i class="fas fa-flag-checkered"></i> Fin de cycle : à la réinscription, « Passer » clôture le parcours de l\'élève.'
      : mode === 'liste' ? '<i class="fas fa-info-circle"></i> Seules les classes cochées seront proposées pour un passage.'
      : !ordre ? 'Indiquez le numéro d\'ordre pour voir la classe suivante.'
      : min === null ? '<span style="color:var(--warning)"><i class="fas fa-exclamation-triangle"></i> Aucune classe d\'ordre supérieur cette année : choisissez « Fin de cycle » ou créez la classe suivante.</span>'
      : `<i class="fas fa-arrow-right"></i> Classe(s) suivante(s) : ${sup.filter(c => c.ordre === min).map(c => App.esc(c.nom)).join(', ')} (ordre ${min}).`;
  }

  function saveClasse(id) {
    const v = k => document.getElementById(k).value.trim();
    const data = { nom: v('cf-nom'), code: v('cf-code').toUpperCase(), id_categorie: +v('cf-cat'), id_annee: DB.getAnneeVue()?.id, ordre: v('cf-ordre') === '' ? '' : Number(v('cf-ordre')),
      statut: v('cf-statut'), examen: document.getElementById('cf-examen').checked,
      succession: { mode: v('cf-succ-mode'), codes: [...document.querySelectorAll('.cf-succ:checked')].map(x => x.value) } };
    if (id) data.id_annee = DB.getClasseById(id).id_annee;
    if (!data.nom || !data.id_categorie || data.ordre === '') { App.toast('error', 'Champs requis', 'Nom, catégorie et numéro d\'ordre sont obligatoires.'); return; }
    try {
      if (id) { DB.updateClasse(id, data); App.logAction('UPDATE', 'CLASSE', `Modification classe #${id} : ${data.nom}`); App.toast('success', 'Classe mise à jour'); }
      else { const rec = DB.createClasse(data); App.logAction('CREATE', 'CLASSE', `Création classe : ${data.nom}`); App.toast('success', 'Classe créée', `Code ${rec.code} · ordre ${rec.ordre}`); }
      classeSubTab('liste');
    } catch (err) { App.toast('error', 'Classe non enregistrée', err.message, 7000); }
  }

  function editClasse(id) { renderClasseForm(id); }

  function supprimerClasse(id) {
    const cl = DB.getClasseById(id);
    App.confirmModal('Supprimer la classe', `Supprimer la classe <strong>${cl?.nom}</strong> ? Les inscriptions liées seront affectées.`, () => {
      try {
        DB.deleteClasse(id);
        App.toast('success', 'Classe supprimée');
        renderClassesListe();
      } catch(err) { App.toast('error', 'Erreur', err.message); }
    }, true);
  }

  function detailClasse(id) {
    const cl = DB.getClasseById(id);
    const cat = DB.getCategorieById(cl?.id_categorie);
    const cms = DB.getClasseMatieres(id);
    const eff = DB.getEffectif(id, cl?.id_annee);
    App.openModal(`Classe : ${cl?.nom}`, `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1rem;">
        <div>
          <p><strong>Niveau :</strong> ${App.esc(cat?.nom||'?')} (notes sur ${cat?.bareme||'?'})</p>
          <p><strong>Année :</strong> ${App.esc(DB.getAnneeById(cl?.id_annee)?.annee || '?')}</p>
          <p><strong>Effectif :</strong> ${eff.length} élève(s) — ${eff.filter(x => x.eleve.sexe === 'F').length} fille(s)</p>
        </div>
        <div>
          <p><strong>Matières affectées :</strong> ${cms.length}</p>
          <p><strong>Ordre de progression :</strong> ${cl?.ordre ?? '—'}${cl?.examen ? ' <span class="badge badge-orange">Classe d\'examen</span>' : ''}</p>
        </div>
      </div>
      <div class="form-section-title">Salles (effectifs par salle)</div>
      ${(() => { const ss = DB.getSalles({ id_classe: id }); if (!ss.length) return '<p style="color:var(--text-muted)">Aucune salle : tous les élèves sont dans la classe.</p>';
        const sans = eff.filter(x => !x.inscription.id_salle).length;
        return `<div style="display:flex;flex-wrap:wrap;gap:.5rem;margin-bottom:1rem">${ss.map(s => { const n = eff.filter(x => x.inscription.id_salle === s.id).length;
          return `<span class="badge badge-${s.statut === 'inactive' ? 'gray' : 'blue'}" style="font-size:.85rem">${App.esc(s.nom)} : ${n}${s.capacite ? ' / ' + s.capacite : ''}${s.statut === 'inactive' ? ' (inactive)' : ''}</span>`; }).join('')}${sans ? `<span class="badge badge-orange">${sans} sans salle</span>` : ''}</div>`; })()}
      <div class="form-section-title">Matières affectées (communes à toutes les salles)</div>
      ${cms.length ? `<table style="width:100%;border-collapse:collapse;font-size:.85rem;">
        <thead><tr style="background:var(--bg)">
          <th style="padding:.5rem;border:1px solid var(--border)">Matière</th>
          <th style="padding:.5rem;border:1px solid var(--border)">Coefficient</th>
          <th style="padding:.5rem;border:1px solid var(--border)">Barème</th>
        </tr></thead>
        <tbody>
          ${cms.map(cm => {
            const m = DB.getMatiereById(cm.id_matiere);
            return `<tr>
              <td style="padding:.5rem;border:1px solid var(--border)">${m?.nom||'?'}</td>
              <td style="padding:.5rem;border:1px solid var(--border);text-align:center">${cm.coefficient}</td>
              <td style="padding:.5rem;border:1px solid var(--border);text-align:center">${cm.bareme}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>` : '<p style="color:var(--text-muted)">Aucune matière affectée</p>'}
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>
        <button class="btn btn-primary" onclick="App.closeModal();Scolarite.affecterMatieres(${id})"><i class="fas fa-book"></i> Gérer les matières</button>`, 'lg');
  }

  function affecterMatieres(id_classe) {
    const cl = DB.getClasseById(id_classe);
    const cat = DB.getCategorieById(cl.id_categorie);
    const matieres = DB.getMatieres(cl.id_annee);
    const cms = DB.getClasseMatieres(id_classe);
    const autres = DB.getClasses(cl.id_annee).filter(c => c.id !== cl.id && DB.getClasseMatieres(c.id).length);

    App.openModal(`Matières et coefficients — ${App.esc(cl.nom)}`, `
      <div class="alert alert-info" style="margin-bottom:1rem"><i class="fas fa-info-circle"></i>
        <div>Niveau <strong>${App.esc(cat.nom)}</strong> : notes sur <strong>${cat.bareme}</strong>. Cochez les matières enseignées dans cette classe et fixez leur coefficient.</div></div>
      ${autres.length ? `<div class="form-group" style="margin-bottom:1rem">
        <label>Copier les matières d'une autre classe</label>
        <select class="form-control" onchange="Scolarite.copierAffectations(this.value)">
          <option value="">— Choisir une classe —</option>
          ${autres.map(c => `<option value="${c.id}">${App.esc(c.nom)} (${DB.getClasseMatieres(c.id).length} matières)</option>`).join('')}
        </select></div>` : ''}
      <div id="affect-list" style="display:flex;flex-direction:column;gap:.5rem;max-height:380px;overflow-y:auto;">
        ${matieres.map(m => {
          const ex = cms.find(cm => cm.id_matiere === m.id);
          const locked = ex && DB.getNotes({ id_classe_matiere: ex.id }).length > 0;
          return `<div style="display:flex;align-items:center;gap:1rem;padding:.6rem .75rem;background:var(--bg);border-radius:var(--radius-sm);">
            <input type="checkbox" id="am-${m.id}" ${ex?'checked':''} ${locked?'disabled title="Des notes existent"':''} style="width:16px;height:16px;" />
            <label for="am-${m.id}" style="flex:1;font-weight:600;cursor:pointer;">${App.esc(m.nom)} ${locked?'<span class="badge badge-gray">notes saisies</span>':''}</label>
            <label style="font-size:.8rem;color:var(--text-muted)">Coef</label>
            <input type="number" id="am-coef-${m.id}" value="${ex?.coefficient ?? 1}" min="0.5" step="0.5"
              style="width:70px;padding:.3rem .5rem;border:1px solid var(--border);border-radius:4px;background:var(--bg-input);color:var(--text-primary);" />
          </div>`;
        }).join('')}
      </div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
        <button class="btn btn-primary" onclick="Scolarite.saveAffectations(${id_classe})"><i class="fas fa-save"></i> Enregistrer</button>`, 'lg');
  }

  function copierAffectations(id_source) {
    if (!id_source) return;
    DB.getMatieres(DB.getClasseById(id_source)?.id_annee).forEach(m => {
      const cm = DB.getClasseMatieres(+id_source).find(x => x.id_matiere === m.id);
      const cb = document.getElementById(`am-${m.id}`);
      if (cb && !cb.disabled) cb.checked = !!cm;
      if (cm) document.getElementById(`am-coef-${m.id}`).value = cm.coefficient;
    });
  }

  function saveAffectations(id_classe) {
    const liste = [];
    DB.getMatieres(DB.getClasseById(id_classe)?.id_annee).forEach(m => {
      const cb = document.getElementById(`am-${m.id}`);
      if (cb && (cb.checked || cb.disabled && DB.getClasseMatieres(id_classe).some(cm => cm.id_matiere === m.id)))
        liste.push({ id_matiere: m.id, coefficient: +document.getElementById(`am-coef-${m.id}`).value });
    });
    try {
      DB.setAffectationsClasse(id_classe, liste);
      App.closeModal();
      App.logAction('UPDATE', 'CLASSE', `Affectation matières classe #${id_classe} (${liste.length} matières)`);
      App.toast('success', 'Matières mises à jour', `${liste.length} matière(s) affectée(s).`);
      renderClassesListe();
    } catch (err) { App.toast('error', 'Erreur', err.message); }
  }

  /* ════════════════════════════════
     ONGLET INSCRIPTIONS
  ════════════════════════════════ */
  function renderInscriptions(subtab) {
    const sub = subtab || 'liste';
    const annee = DB.getAnneeVue();
    const subTabs = [
      { id:'liste',    label:'En cours',       icon:'fas fa-list' },
      { id:'nouvelle', label:'Nouvelle',        icon:'fas fa-plus' },
      { id:'historique', label:'Historique',   icon:'fas fa-history' }
    ];
    document.getElementById('scolarite-content').innerHTML = `
      <div class="tabs-nav" style="border-bottom-color:var(--border);margin-bottom:1.25rem;">
        ${subTabs.map(s => `<button class="tab-btn ${s.id===sub?'active':''}" onclick="Scolarite.inscSubTab('${s.id}')">
          <i class="${s.icon}"></i> ${s.label}
        </button>`).join('')}
      </div><div id="insc-sub-content"></div>`;
    inscSubTab(sub);
  }

  function inscSubTab(sub) {
    document.querySelectorAll('#scolarite-content .tabs-nav .tab-btn').forEach(b => b.classList.toggle('active', b.getAttribute('onclick')?.includes("'" + sub + "'")));
    if (sub !== 'nouvelle') _insc.dernier = null;
    if (sub === 'liste')      renderInscriptionsListe();
    if (sub === 'nouvelle')   renderInscriptionForm();
    if (sub === 'historique') renderInscriptionsHistorique();
  }

  let _fi = { classe: '', salle: '' };
  function renderInscriptionsListe() {
    const annee = DB.getAnneeVue(), esc = App.esc;
    if (!annee) {
      document.getElementById('insc-sub-content').innerHTML = `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i> Aucune année scolaire active.</div>`;
      return;
    }
    const classes = DB.getClasses(annee.id).slice().sort((x, y) => (x.ordre || 0) - (y.ordre || 0) || x.nom.localeCompare(y.nom, 'fr', { numeric: true }));
    if (_fi.classe && !classes.some(c => c.id === +_fi.classe)) _fi = { classe: '', salle: '' };
    const eleves = new Map(DB.getEleves().map(e => [e.id, e]));
    let inscs = DB.getInscriptions({ id_annee: annee.id, id_classe: _fi.classe || undefined, id_salle: _fi.salle || undefined });
    if (_search.inscriptions) { const q = _n(_search.inscriptions); inscs = inscs.filter(i => { const e = eleves.get(i.id_eleve); return e && _n(e.prenom + ' ' + e.nom + ' ' + e.matricule).includes(q); }); }
    inscs = inscs.slice().sort((x, y) => { const ex = eleves.get(x.id_eleve), ey = eleves.get(y.id_eleve); return ((ex?.nom || '') + ex?.prenom).localeCompare((ey?.nom || '') + ey?.prenom, 'fr'); });
    const { items, pages, total } = App.paginate(inscs, _page.inscriptions);
    const sansSalle = DB.getInscriptions({ id_annee: annee.id }).filter(i => !i.id_salle && DB.getSalles({ id_classe: i.id_classe, actives: true }).length && i.statut === 'inscrit').length;
    document.getElementById('insc-sub-content').innerHTML = `
      ${sansSalle ? `<div class="alert alert-warning" style="margin-bottom:.75rem"><i class="fas fa-door-open"></i><div>${sansSalle} élève(s) inscrit(s) dans une classe à salles n'ont pas encore de salle : utilisez le bouton « Modifier » de leur ligne pour les affecter.</div></div>` : ''}
      <div class="table-container">
        <div class="table-toolbar">
          <div class="table-toolbar-left" style="flex-wrap:wrap">
            <div class="search-box">
              <i class="fas fa-search"></i>
              <input type="text" placeholder="Chercher élève…" oninput="Scolarite.searchInscs(this.value)" value="${esc(_search.inscriptions)}" />
            </div>
            <select class="filter-select" onchange="Scolarite.filterInscs('classe', this.value)" title="Classe (niveau)">
              <option value="">Toutes les classes</option>
              ${classes.map(c => `<option value="${c.id}" ${+_fi.classe === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}
            </select>
            <select class="filter-select" onchange="Scolarite.filterInscs('salle', this.value)" title="Salle">${App.optionsSalles(annee.id, _fi.classe ? +_fi.classe : null, _fi.salle)}</select>
          </div>
          <div class="table-toolbar-right">
            <span class="badge badge-green">${total} inscription(s)</span>
            ${DB.peut('inscriptions.creer') && !DB.consultationSeule() ? `<button class="btn btn-primary btn-sm" onclick="Scolarite.inscSubTab('nouvelle')"><i class="fas fa-plus"></i> Nouvelle inscription</button>` : ''}
          </div>
        </div>
        ${App.buildTable([
          { label:'Élève', render: i => { const e = eleves.get(i.id_eleve);
            return e ? `<strong>${esc(e.prenom)} ${esc(e.nom)}</strong><br><small style="color:var(--text-muted)">${esc(e.matricule)}</small>` : '?'; } },
          { label:'Classe', render: i => { const cl = DB.getClasseById(i.id_classe); return cl ? `<span class="badge badge-blue">${esc(cl.nom)}</span>` : '?'; } },
          { label:'Salle', render: i => { const sa = i.id_salle ? DB.getSalleById(i.id_salle) : null;
            return sa ? `<span class="badge badge-green">${esc(sa.nom)}</span>${(i.historique_salles || []).length ? ' <i class="fas fa-history" style="color:var(--text-muted)" title="A changé de salle"></i>' : ''}`
              : DB.getSalles({ id_classe: i.id_classe, actives: true }).length ? '<span class="badge badge-orange">à affecter</span>' : '<small style="color:var(--text-muted)">—</small>'; } },
          { label:'Date inscription', render: i => App.formatDate(i.date_inscription) },
          { label:'Statut', render: i => {
            const colors = { inscrit:'green', transfere:'orange', termine:'blue', abandon:'red' };
            return `<span class="badge badge-${colors[i.statut]||'gray'}">${i.statut}</span>`;
          }},
          { label:'Actions', render: i => `
            <div class="table-actions">
              <button class="btn btn-sm btn-ghost" onclick="Scolarite.ficheEleve(${i.id_eleve})" title="Fiche élève"><i class="fas fa-eye"></i></button>
              ${DB.peut('inscriptions.modifier') && !DB.consultationSeule() ? `<button class="btn btn-sm btn-ghost" onclick="Scolarite.modifierStatutInsc(${i.id})" title="Modifier (salle, classe, statut)"><i class="fas fa-edit"></i></button>` : ''}
            </div>` }
        ], items, 'Aucune inscription')}
        <div class="table-footer">
          <span>${total} inscription(s)</span>
          ${App.buildPagination(_page.inscriptions, pages, 'Scolarite.goPageInsc')}
        </div>
      </div>`;
  }

  /* ── Formulaire d'inscription (nouveaux élèves) ──
     • candidats : seuls les élèves sans inscription dans l'année choisie ; les élèves déjà scolarisés sont renvoyés vers la Réinscription ;
       les déjà inscrits sont masqués (affichables pour corriger leur inscription par la procédure autorisée)
     • classe puis salle (salles de la classe choisie uniquement) ; vérification de l'inscription existante avant validation
     • après validation : liste des élèves disponibles et effectifs actualisés sans recharger ; anti-double soumission */
  let _insc = { eleve: null, annee: null, cat: '', classe: '', salle: '', q: '', page: 1, voirTous: false, dernier: null };
  const _digits = s => String(s ?? '').replace(/\D/g, '');

  /** État de chaque élève actif pour l'année : dispo | scolarise (→ Réinscription) | inscrit (→ correction) */
  function etatsCandidats(id_annee) {
    const parEleve = new Map();
    DB.getInscriptions().forEach(i => { const l = parEleve.get(i.id_eleve) || []; l.push(i); parEleve.set(i.id_eleve, l); });
    return DB.getEleves(1).map(e => {
      const l = parEleve.get(e.id) || [], ex = l.find(i => i.id_annee === +id_annee);
      return { e, ex: ex || null, etat: ex ? 'inscrit' : l.length ? 'scolarise' : 'dispo' };
    });
  }

  function renderInscriptionForm() {
    const host = document.getElementById('insc-sub-content');
    const annees = DB.getAnnees().filter(a => a.statut !== 'cloturee');
    if (!annees.length) {
      host.innerHTML = `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i> Aucune année scolaire ouverte ou en préparation. Impossible d'inscrire.</div>`;
      return;
    }
    if (!_insc.annee || !annees.some(a => a.id === +_insc.annee) || _insc._vue !== DB.getAnneeVue()?.id) { _insc._vue = DB.getAnneeVue()?.id; _insc.annee = (annees.find(a => a.id === DB.getAnneeVue()?.id) || annees[0]).id; }
    const esc = App.esc, an = DB.getAnneeById(+_insc.annee);
    let eleve = _insc.eleve ? DB.getEleveById(_insc.eleve) : null;
    if (_insc.eleve && !eleve) { _insc.eleve = null; eleve = null; }
    const classesAnnee = DB.getClasses(_insc.annee).filter(c => c.statut !== 'inactive').sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
    const cats = DB.getCategories(_insc.annee).filter(c => classesAnnee.some(x => x.id_categorie === c.id));
    if (_insc.classe) { const cl = classesAnnee.find(c => c.id === +_insc.classe); if (!cl) { _insc.classe = ''; _insc.salle = ''; } else _insc.cat = cl.id_categorie; }
    const classes = classesAnnee.filter(c => !_insc.cat || c.id_categorie === +_insc.cat);
    const cl = _insc.classe ? DB.getClasseById(+_insc.classe) : null;
    const salles = cl ? DB.getSalles({ id_classe: cl.id, actives: true }) : [];
    if (_insc.salle && !salles.some(x => x.id === +_insc.salle)) _insc.salle = '';
    const etats = etatsCandidats(_insc.annee), nb = k => etats.filter(x => x.etat === k).length;
    const deja = eleve ? DB.getInscriptionEleve(eleve.id, +_insc.annee) : null;
    const scolarise = eleve && !deja && DB.getInscriptions({ id_eleve: eleve.id }).length > 0;
    const pret = !!(eleve && !deja && !scolarise && cl && (!salles.length || _insc.salle));
    const etape = (n, t, fait) => `<div class="form-section-title" style="display:flex;align-items:center;gap:.5rem"><span class="badge badge-${fait ? 'green' : 'blue'}" style="min-width:1.6rem;justify-content:center">${fait ? '<i class="fas fa-check"></i>' : n}</span> ${t}</div>`;

    host.innerHTML = `
      ${_insc.dernier ? `<div class="alert alert-success" style="margin-bottom:1rem;align-items:center"><i class="fas fa-check-circle"></i>
        <div style="flex:1"><strong>${esc(_insc.dernier.nom)}</strong> inscrit(e) en <strong>${esc(_insc.dernier.classe)}</strong> (${esc(_insc.dernier.annee)}). La liste des élèves disponibles et les effectifs ont été actualisés.</div>
        <button class="btn btn-sm btn-secondary" onclick="Scolarite.inscSubTab('liste')"><i class="fas fa-list"></i> Voir les inscriptions</button></div>` : ''}
      <div class="form-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;margin-bottom:1rem">
          <h3 style="font-size:1.1rem;font-weight:700;margin:0"><i class="fas fa-clipboard-check" style="color:var(--accent)"></i> Nouvelle inscription — ${esc(an?.annee || '')}</h3>
          <div style="display:flex;gap:.4rem;flex-wrap:wrap">
            <span class="badge badge-green" title="Élèves jamais inscrits dans l'établissement">${nb('dispo')} disponible(s)</span>
            <span class="badge badge-blue" title="Anciens élèves : à traiter dans Scolarité → Réinscription">${nb('scolarise')} à réinscrire</span>
            <span class="badge badge-gray" title="Déjà inscrits pour cette année">${nb('inscrit')} déjà inscrit(s)</span></div></div>
        ${etape(1, 'Élève', !!eleve)}
        ${eleve ? `<div class="alert alert-info" style="align-items:center">
            ${App.avatar(eleve, 44)}
            <div style="flex:1"><strong>${esc(eleve.prenom)} ${esc(String(eleve.nom).toUpperCase())}</strong> — ${esc(eleve.matricule)}<br>
              <small>${eleve.sexe === 'F' ? 'Fille' : 'Garçon'}${eleve.date_naissance ? ' · né(e) le ' + App.formatDate(eleve.date_naissance) : ''}${eleve.nom_parent ? ' · parent : ' + esc(eleve.nom_parent) : ''}${eleve.telephone_parent ? ' · ' + esc(eleve.telephone_parent) : ''}</small></div>
            <button class="btn btn-sm btn-secondary" onclick="Scolarite.inscChanger()">Changer</button></div>`
        : `<div class="search-box" style="max-width:none;margin-bottom:.6rem"><i class="fas fa-search"></i>
            <input type="text" id="insc-q" placeholder="Matricule, nom, prénom ou téléphone…" value="${esc(_insc.q)}" oninput="Scolarite.inscSearch(this.value)" autocomplete="off"></div>
           <div id="insc-results"></div>`}
        ${etape(2, 'Année, classe et salle', !!(cl && (!salles.length || _insc.salle)))}
        <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin-bottom:1rem;">
          <div class="form-group"><label>Année scolaire <span class="required">*</span></label>
            <select class="form-control" onchange="Scolarite.inscSet('annee', this.value)">${annees.map(a => `<option value="${a.id}" ${a.id === +_insc.annee ? 'selected' : ''}>${a.annee}${a.statut === 'ouverte' ? ' (active)' : ' (préparation)'}</option>`).join('')}</select></div>
          <div class="form-group"><label>Catégorie</label>
            <select class="form-control" onchange="Scolarite.inscSet('cat', this.value)"><option value="">— Toutes —</option>
              ${cats.map(c => `<option value="${c.id}" ${+_insc.cat === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select></div>
          <div class="form-group"><label>Classe <span class="required">*</span></label>
            <select class="form-control" id="insc-classe" onchange="Scolarite.inscSet('classe', this.value)"><option value="">— Choisir la classe —</option>
              ${classes.map(c => `<option value="${c.id}" ${+_insc.classe === c.id ? 'selected' : ''}>${esc(c.nom)} (${DB.getNbInscrits(c.id, +_insc.annee)} inscrit(s))</option>`).join('')}</select></div>
          <div class="form-group"><label>Salle ${salles.length ? '<span class="required">*</span>' : ''}</label>
            <select class="form-control" id="insc-salle" ${salles.length ? '' : 'disabled'} onchange="Scolarite.inscSet('salle', this.value)">
              ${!cl ? '<option value="">— Choisissez d\'abord la classe —</option>' : !salles.length ? '<option value="">Aucune salle pour cette classe</option>'
                : '<option value="">— Choisir la salle —</option>' + salles.map(x => { const n = DB.getNbInscrits(cl.id, +_insc.annee, x.id), plein = x.capacite && n >= x.capacite;
                  return `<option value="${x.id}" ${+_insc.salle === x.id ? 'selected' : ''} ${plein ? 'disabled' : ''}>${esc(x.nom)} — ${n}${x.capacite ? '/' + x.capacite : ''} élève(s)${plein ? ' (complète)' : ''}</option>`; }).join('')}
            </select><span class="form-hint">Seules les salles actives de la classe choisie sont proposées.</span></div>
        </div>
        <div id="insc-check-msg" style="margin-bottom:.75rem;">${messageDoublon(eleve)}</div>
        <div class="form-actions">
          <button class="btn btn-secondary" onclick="Scolarite.inscSubTab('liste')"><i class="fas fa-times"></i> Fermer</button>
          <button class="btn btn-primary" id="insc-valider" ${pret ? '' : 'disabled title="Choisissez un élève disponible, la classe et la salle"'} onclick="Scolarite.saveInscription()"><i class="fas fa-save"></i> Inscrire</button>
        </div>
      </div>`;
    if (!eleve) { dessinerResultatsEleves(etats); const q = document.getElementById('insc-q'); if (q && _insc.dernier) q.focus(); }
  }

  function messageDoublon(eleve) {
    if (!eleve) return '';
    const ex = DB.getInscriptionEleve(eleve.id, +_insc.annee);
    const an = DB.getAnneeById(+_insc.annee)?.annee;
    if (ex) return `<div class="alert alert-warning"><i class="fas fa-exclamation-circle"></i><div>Cet élève est déjà inscrit en <strong>${App.esc(DB.getClasseById(ex.id_classe)?.nom || '?')}${ex.id_salle ? ' — ' + App.esc(DB.getSalleById(ex.id_salle)?.nom || '') : ''}</strong> pour ${an} : une seconde inscription n'est pas possible.
      ${DB.peut('inscriptions.modifier') ? `<br><button class="btn btn-sm btn-outline" style="margin-top:.4rem" onclick="Scolarite.modifierStatutInsc(${ex.id})"><i class="fas fa-edit"></i> Corriger son inscription</button>` : ''}</div></div>`;
    if (DB.getInscriptions({ id_eleve: eleve.id }).length) return `<div class="alert alert-info"><i class="fas fa-user-check"></i><div>Cet élève a déjà été scolarisé dans l'établissement : utilisez <a href="#" onclick="App.navigate('scolarite','reinscription',${eleve.id});return false" style="text-decoration:underline">Scolarité → Réinscription</a> (règles de passage, déclaration en cas de retour).</div></div>`;
    return `<div class="alert alert-success"><i class="fas fa-check-circle"></i> Cet élève n'est pas encore inscrit pour ${an}.</div>`;
  }

  /** Candidats : élèves disponibles (et anciens élèves signalés vers la Réinscription) ; la saisie ne reconstruit que cette zone */
  function dessinerResultatsEleves(etats) {
    const box = document.getElementById('insc-results'); if (!box) return;
    const q = _n(_insc.q), qd = _digits(_insc.q);
    let l = (etats || etatsCandidats(_insc.annee));
    if (q) l = l.filter(({ e }) => _n(e.matricule).includes(q) || _n(e.nom).includes(q) || _n(e.prenom).includes(q) || _n(e.prenom + ' ' + e.nom).includes(q) || _n(e.nom + ' ' + e.prenom).includes(q)
      || (qd.length >= 3 && _digits(e.telephone_parent).includes(qd)));
    const masques = l.filter(x => x.etat === 'inscrit').length;
    if (!_insc.voirTous) l = l.filter(x => x.etat !== 'inscrit');
    const ordre = { dispo: 0, scolarise: 1, inscrit: 2 };
    l = l.slice().sort((a, b) => ordre[a.etat] - ordre[b.etat] || (a.e.nom + a.e.prenom).localeCompare(b.e.nom + b.e.prenom, 'fr'));
    const pg = App.paginate(l, _insc.page, 6), esc = App.esc;
    box.innerHTML = (pg.total ? `<div class="table-container" style="margin:0"><table><tbody>${pg.items.map(({ e, ex, etat }) => `<tr ${etat === 'dispo' ? `style="cursor:pointer" onclick="Scolarite.inscChoisir(${e.id})"` : ''}>
        <td style="width:46px">${App.avatar(e, 34)}</td>
        <td><strong>${esc(e.prenom)} ${esc(String(e.nom).toUpperCase())}</strong><br><small style="color:var(--text-muted)">${esc(e.matricule)} · ${e.sexe === 'F' ? 'F' : 'M'}${e.date_naissance ? ' · ' + App.formatDate(e.date_naissance) : ''}</small></td>
        <td><small>${esc(e.nom_parent || '')}<br>${esc(e.telephone_parent || '')}</small></td>
        <td>${etat === 'dispo' ? '<span class="badge badge-green">disponible</span>' : etat === 'scolarise' ? '<span class="badge badge-blue">ancien élève</span>'
          : `<span class="badge badge-gray">déjà inscrit · ${esc(DB.getClasseById(ex.id_classe)?.nom || '')}${ex.id_salle ? ' — ' + esc(DB.getSalleById(ex.id_salle)?.nom || '') : ''}</span>`}</td>
        <td style="text-align:right">${etat === 'dispo' ? '<button class="btn btn-sm btn-primary">Choisir</button>'
          : etat === 'scolarise' ? `<button class="btn btn-sm btn-outline" onclick="event.stopPropagation();App.navigate('scolarite','reinscription',${e.id})"><i class="fas fa-user-check"></i> Réinscription</button>`
          : DB.peut('inscriptions.modifier') ? `<button class="btn btn-sm btn-secondary" onclick="event.stopPropagation();Scolarite.modifierStatutInsc(${ex.id})"><i class="fas fa-edit"></i> Corriger</button>` : ''}</td></tr>`).join('')}</tbody></table>
      <div class="table-footer"><span>${pg.total} élève(s)${q ? ' trouvé(s)' : ''}</span>${App.buildPagination(pg.page, pg.pages, 'Scolarite.inscPage')}</div></div>`
      : `<p style="color:var(--text-muted);padding:.5rem">Aucun élève disponible${q ? ' pour cette recherche' : ''}. <a href="#" onclick="App.navigate('scolarite','eleves','nouveau');return false" style="text-decoration:underline">Créer un nouvel élève</a>.</p>`)
      + (masques ? `<p class="form-hint" style="margin-top:.35rem"><i class="fas fa-eye${_insc.voirTous ? '-slash' : ''}"></i> ${masques} élève(s) déjà inscrit(s) ${_insc.voirTous ? 'affiché(s) pour correction' : 'masqué(s)'} —
          <a href="#" onclick="Scolarite.inscVoirTous();return false" style="text-decoration:underline">${_insc.voirTous ? 'les masquer' : 'les afficher pour corriger une inscription'}</a></p>` : '');
  }

  function inscSearch(v) { _insc.q = v; _insc.page = 1; _insc.dernier = null; dessinerResultatsEleves(); }
  function inscPage(p) { _insc.page = p; dessinerResultatsEleves(); }
  function inscVoirTous() { _insc.voirTous = !_insc.voirTous; _insc.page = 1; dessinerResultatsEleves(); }
  function inscChoisir(id) {
    if (DB.getInscriptionEleve(id, +_insc.annee)) { App.toast('warning', 'Déjà inscrit', 'Cet élève a déjà une inscription pour cette année.'); return; }
    _insc.eleve = id; _insc.dernier = null; renderInscriptionForm();
  }
  function inscChanger() { _insc.eleve = null; renderInscriptionForm(); }
  function inscSet(k, v) {
    if (k === 'classe_salle') { const [c, sa] = lireClasseSalle(v); _insc.classe = c || ''; _insc.salle = sa || ''; renderInscriptionForm(); return; }
    _insc[k] = v === '' ? '' : +v;
    if (k === 'annee') { _insc.cat = ''; _insc.classe = ''; _insc.salle = ''; _insc.page = 1; }
    if (k === 'cat') { _insc.classe = ''; _insc.salle = ''; }
    if (k === 'classe') _insc.salle = '';
    renderInscriptionForm();
  }

  function saveInscription() {
    return App.uneFois('inscription', () => {
      const id_eleve = +_insc.eleve, id_classe = +_insc.classe, id_annee = +_insc.annee, id_salle = +_insc.salle || null;
      if (!id_eleve) { App.liberer('inscription'); App.toast('error', 'Élève requis', 'Recherchez puis choisissez un élève.'); return; }
      if (!id_classe) { App.liberer('inscription'); App.toast('error', 'Classe requise', 'Choisissez la classe.'); return; }
      if (DB.getInscriptionEleve(id_eleve, id_annee)) { App.liberer('inscription'); App.toast('warning', 'Déjà inscrit', 'Cet élève a déjà une inscription pour cette année : aucune seconde inscription n\'est créée.'); renderInscriptionForm(); return; }
      const btn = document.getElementById('insc-valider'); if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Enregistrement…'; }
      try {
        const e = DB.getEleveById(id_eleve), cl = DB.getClasseById(id_classe);
        DB.createInscription({ id_eleve, id_annee, id_classe, id_salle });
        const sa = id_salle ? DB.getSalleById(id_salle) : null, lib = cl?.nom + (sa ? ' — ' + sa.nom : '');
        App.logAction('CREATE', 'INSCRIPTION', `Inscription ${e?.prenom} ${e?.nom} en ${lib}`);
        App.toast('success', 'Inscription réussie', `${e?.prenom} ${e?.nom} inscrit(e) en ${lib}`);
        _insc = { ..._insc, eleve: null, q: '', page: 1, dernier: { nom: `${e?.prenom} ${e?.nom}`, classe: lib, annee: DB.getAnneeById(id_annee)?.annee || '' } };
        renderInscriptionForm();                                // classe et salle conservées pour enchaîner les inscriptions
      } catch (err) {
        App.liberer('inscription');
        if (err.code === 'PERMISSION' && /Réinscription/.test(err.message)) {
          App.openModal('Élève déjà scolarisé', `<div class="alert alert-info"><i class="fas fa-user-check"></i><div>${App.esc(err.message)}</div></div>
            <p>La réinscription applique les règles de passage (moyenne annuelle, succession des classes) et, pour un retour après une interruption, exige une déclaration de résultat.</p>`,
            `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button><button class="btn btn-primary" onclick="App.closeModal();App.navigate('scolarite','reinscription',${id_eleve})"><i class="fas fa-user-check"></i> Ouvrir la réinscription</button>`);
        } else App.toast('error', 'Inscription refusée', err.message, 7000);
        renderInscriptionForm();
      }
    });
  }

  function renderInscriptionsHistorique() {
    const inscs = DB.getInscriptions(), annulees = DB.getInscriptionsAnnulees();
    const eleves = new Map(DB.getEleves().map(e => [e.id, e])), nomE = id => { const e = eleves.get(id); return e ? `${App.esc(e.prenom)} ${App.esc(e.nom)}` : '?'; };
    const libCS = i => App.esc((DB.getClasseById(i.id_classe)?.nom || '?') + (i.id_salle ? ' — ' + (DB.getSalleById(i.id_salle)?.nom || '') : ''));
    const { items } = App.paginate(inscs.slice().reverse(), 1, 30);
    document.getElementById('insc-sub-content').innerHTML = `
      <div class="table-container">
        <div class="table-toolbar"><span style="font-size:.82rem;color:var(--text-muted)">${inscs.length} inscription(s) au total · 30 plus récentes</span></div>
        ${App.buildTable([
          { label:'Élève', render: i => nomE(i.id_eleve) },
          { label:'Année', render: i => DB.getAnneeById(i.id_annee)?.annee || i.id_annee },
          { label:'Classe — salle', render: libCS },
          { label:'Statut', render: i => `<span class="badge badge-blue">${i.statut}</span>` },
          { label:'Modifications', render: i => (i.historique_modifications || []).length ? `<span class="badge badge-orange" title="${App.esc((i.historique_modifications || []).map(h => App.formatDate(h.date) + ' : ' + h.motif).join(' | '))}">${i.historique_modifications.length} correction(s)</span>` : '—' },
          { label:'Date', render: i => App.formatDate(i.date_inscription) }
        ], items, 'Aucun historique')}
      </div>
      ${annulees.length ? `<div class="table-container" style="margin-top:1rem">
        <div class="table-toolbar"><strong><i class="fas fa-ban"></i> Inscriptions annulées (conservées pour la traçabilité)</strong></div>
        ${App.buildTable([
          { label:'Élève', render: i => nomE(i.id_eleve) },
          { label:'Année', render: i => DB.getAnneeById(i.id_annee)?.annee || i.id_annee },
          { label:'Classe — salle', render: libCS },
          { label:'Annulée le', render: i => App.formatDate(i.annulee_le, true) },
          { label:'Par', render: i => App.esc(i.annulee_par?.nom || i.annulee_par || '—') },
          { label:'Motif', render: i => App.esc(i.motif_annulation) }
        ], annulees.slice().reverse(), '')}</div>` : ''}`;
  }

  /** Correction d'une inscription (classe, salle, statut) : motif obligatoire si la classe ou le statut change ; historique complet affiché */
  function modifierStatutInsc(id) {
    const i = DB.getInscriptionById(id);
    if (!i) { App.toast('error', 'Inscription introuvable'); return; }
    const e = DB.getEleveById(i.id_eleve), esc = App.esc;
    const classes = DB.getClasses(i.id_annee).filter(c => c.statut !== 'inactive' || c.id === i.id_classe).sort((a, b) => (a.ordre || 0) - (b.ordre || 0));
    const nomCS = (c, s) => esc((DB.getClasseById(c)?.nom || '?') + (s ? ' — ' + (DB.getSalleById(s)?.nom || '?') : ''));
    const histS = (i.historique_salles || []).map(h => `<li>${App.formatDate(h.date)} : ${esc(DB.getSalleById(h.id_salle_avant)?.nom || 'sans salle')} → ${esc(DB.getSalleById(h.id_salle_apres)?.nom || 'sans salle')}${h.motif ? ' — ' + esc(h.motif) : ''}</li>`).join('');
    const histM = (i.historique_modifications || []).map(h => `<li>${App.formatDate(h.date, true)} — ${esc(h.par?.nom || h.par || '')} : ${nomCS(h.avant.id_classe, h.avant.id_salle)} (${h.avant.statut}) → ${nomCS(h.apres.id_classe, h.apres.id_salle)} (${h.apres.statut})${h.motif ? ' — <em>' + esc(h.motif) + '</em>' : ''}</li>`).join('');
    App.openModal('Inscription — ' + esc(e?.prenom + ' ' + e?.nom) + ' — ' + esc(DB.getAnneeById(i.id_annee)?.annee || ''), `
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Classe</label>
          <select class="form-control" id="ms-classe" onchange="Scolarite.majSallesEdition(${id})">${classes.map(c => `<option value="${c.id}" ${c.id === i.id_classe ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select>
          <span class="form-hint">Changer de classe est refusé si l'élève a déjà des notes.</span></div>
        <div class="form-group"><label>Salle</label><select class="form-control" id="ms-salle"></select></div>
        <div class="form-group"><label>Statut</label>
          <select class="form-control" id="ms-statut">${DB.STATUTS_INSCRIPTION.map(s => `<option value="${s}" ${i.statut === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
          <span class="form-hint">« transfere » ou « abandon » : l'élève ne figure plus dans les notes, bulletins et rapports.</span></div>
        <div class="form-group"><label>Motif <span class="required">*</span></label><input class="form-control" id="ms-motif" maxlength="300" placeholder="Obligatoire si la classe ou le statut change">
          <span class="form-hint">Conservé dans l'historique de l'inscription et le journal d'audit.</span></div>
      </div>
      ${histM ? `<div class="form-group"><label>Historique des modifications</label><ul style="margin:0;padding-left:1.1rem;font-size:.85rem">${histM}</ul></div>` : ''}
      ${histS ? `<div class="form-group"><label>Historique des salles</label><ul style="margin:0;padding-left:1.1rem;font-size:.85rem">${histS}</ul></div>` : ''}`,
      `${DB.peut('inscriptions.supprimer') && !DB.consultationSeule() ? `<button class="btn btn-danger" style="margin-right:auto" onclick="Scolarite.annulerInsc(${id})"><i class="fas fa-ban"></i> Annuler l'inscription</button>` : ''}
       <button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>
       <button class="btn btn-primary" id="ms-valider" onclick="Scolarite.saveInscriptionEdit(${id})"><i class="fas fa-save"></i> Enregistrer</button>`, 'lg');
    majSallesEdition(id);
  }
  /** Salles proposées = salles de la classe choisie (la salle actuelle reste sélectionnée si la classe ne change pas) */
  function majSallesEdition(id) {
    const i = DB.getInscriptionById(id), sel = document.getElementById('ms-salle'), idc = +document.getElementById('ms-classe').value;
    const ss = DB.getSalles({ id_classe: idc }).filter(x => x.statut !== 'inactive' || x.id === i.id_salle);
    sel.disabled = !ss.length;
    sel.innerHTML = !ss.length ? '<option value="">Aucune salle pour cette classe</option>' : '<option value="">— Choisir la salle —</option>' + ss.map(x => {
      const n = DB.getNbInscrits(idc, i.id_annee, x.id), plein = x.capacite && n >= x.capacite && x.id !== i.id_salle;
      return `<option value="${x.id}" ${x.id === i.id_salle && idc === i.id_classe ? 'selected' : ''} ${plein ? 'disabled' : ''}>${App.esc(x.nom)} — ${n}${x.capacite ? '/' + x.capacite : ''}${plein ? ' (complète)' : ''}</option>`; }).join('');
  }

  function saveInscriptionEdit(id) {
    App.uneFois('insc-edit-' + id, () => {
      try {
        const id_classe = +document.getElementById('ms-classe').value, id_salle = +document.getElementById('ms-salle').value || null;
        DB.updateInscription(id, { id_classe, id_salle, motif: document.getElementById('ms-motif').value.trim(), statut: document.getElementById('ms-statut').value });
        App.closeModal();
        App.toast('success', 'Inscription mise à jour', 'La modification et son motif sont enregistrés dans l\'historique.');
        rafraichirInscriptions();
      } catch (err) { App.liberer('insc-edit-' + id); App.toast('error', 'Modification refusée', err.message, 7000); }
    });
  }

  /** Annulation d'une inscription saisie par erreur (permission « Inscriptions — Annuler ») : motif obligatoire, archivée et tracée */
  function annulerInsc(id) {
    const i = DB.getInscriptionById(id), e = DB.getEleveById(i?.id_eleve);
    App.openModal('Annuler l\'inscription', `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>L'inscription de <strong>${App.esc(e?.prenom + ' ' + e?.nom)}</strong> sera retirée des effectifs.
      Elle est <strong>conservée</strong> dans l'historique des inscriptions annulées (motif, date, auteur). Si elle provient d'une réinscription, cette décision est marquée « annulée » et l'inscription d'origine retrouve son statut.
      Refusé si des notes, des absences ou une décision ultérieure en dépendent.</div></div>
      <div class="form-group"><label>Motif de l'annulation <span class="required">*</span></label><input class="form-control" id="an-motif" maxlength="300" placeholder="Ex. : élève inscrit par erreur dans la mauvaise année"></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Retour</button><button class="btn btn-danger" onclick="Scolarite.validerAnnulationInsc(${id})"><i class="fas fa-ban"></i> Confirmer l'annulation</button>`);
  }
  function validerAnnulationInsc(id) {
    App.uneFois('insc-annul-' + id, () => {
      try { DB.annulerInscription(id, document.getElementById('an-motif').value); App.closeModal(); App.toast('success', 'Inscription annulée', 'Elle reste consultable dans Inscriptions → Historique.'); rafraichirInscriptions(); }
      catch (err) { App.liberer('insc-annul-' + id); App.toast('error', 'Annulation refusée', err.message, 8000); }
    });
  }
  /** Après une modification : l'écran d'inscription actif (liste ou formulaire) est reconstruit avec les données à jour */
  function rafraichirInscriptions() {
    const actif = document.querySelector('#scolarite-content .tabs-nav .tab-btn.active')?.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
    if (document.getElementById('insc-sub-content')) inscSubTab(actif || 'liste'); else App.navigate(App.state?.module || 'scolarite', App.state?.tab || 'inscriptions');
  }

  function searchInscs(val) { _search.inscriptions = val; _page.inscriptions = 1; renderInscriptionsListe(); const b = document.querySelector('#insc-sub-content .search-box input'); if (b) { b.focus(); b.setSelectionRange(val.length, val.length); } }
  function filterInscs(k, val) { if (k === 'classe') { _fi.classe = val; _fi.salle = ''; } else _fi.salle = val; _page.inscriptions = 1; renderInscriptionsListe(); }
  function goPageInsc(p)    { _page.inscriptions = p; renderInscriptionsListe(); }

  /* ════════════════════════════════
     ONGLET PASSAGES
  ════════════════════════════════ */


  /* ════════════════════════════════
     IMPORT ÉLÈVES (CSV / Excel) ET PHOTOS EN LOT
     Colonnes reconnues : Matricule · Prénom et nom (ou Prénom + Nom) · Sexe · Classe · Photo
  ════════════════════════════════ */
  const _n = s => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
  const _compact = s => _n(s).replace(/\s/g, '');
  let _importRows = [];

  function ouvrirImport() {
    App.openModal('Importer des élèves', `
      <p style="color:var(--text-secondary);margin-bottom:.85rem">Fichier <strong>Excel (.xlsx)</strong> ou <strong>CSV</strong> avec les colonnes :
        <em>Matricule, Prénom et nom, Sexe, Classe, Photo</em> (comme la feuille « Information_eleves » de vos classeurs).
        Le dernier mot de « Prénom et nom » est pris comme nom de famille.</p>
      <label class="btn btn-primary" style="cursor:pointer"><i class="fas fa-folder-open"></i> Choisir le fichier
        <input type="file" accept=".xlsx,.xls,.csv,.txt" style="display:none" onchange="Scolarite.lireFichierImport(this)" /></label>
      <div id="import-preview" style="margin-top:1rem"></div>
      <hr style="margin:1.25rem 0;border:none;border-top:1px solid var(--border)">
      <p style="color:var(--text-secondary);margin-bottom:.6rem"><strong>Photos en lot</strong> — sélectionnez plusieurs images nommées d'après le <em>matricule</em> ou la colonne <em>Photo</em> de l'import.</p>
      <label class="btn btn-secondary" style="cursor:pointer"><i class="fas fa-images"></i> Choisir les photos
        <input type="file" accept="image/*" multiple style="display:none" onchange="Scolarite.importerPhotos(this)" /></label>
      <div id="photos-result" style="margin-top:.75rem"></div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>
        <button class="btn btn-success hidden" id="btn-do-import" onclick="Scolarite.confirmerImport()"><i class="fas fa-check"></i> Importer</button>`, 'lg');
  }

  function _parseCSV(text) {
    const first = text.split(/\r?\n/)[0] || '';
    const d = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === d) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
    return rows;
  }

  function _loadXLSX() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'lib/xlsx.full.min.js';   // copie locale (SheetJS 0.18.5) : aucune connexion requise
      s.onload = res; s.onerror = () => rej(new Error('Lecteur Excel indisponible : enregistrez le fichier en CSV.'));
      document.head.appendChild(s);
    });
  }

  async function lireFichierImport(input) {
    const file = input.files?.[0]; if (!file) return;
    const box = document.getElementById('import-preview');
    try {
      let rows;
      if (/\.(xlsx|xls)$/i.test(file.name)) {
        await _loadXLSX();
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      } else rows = _parseCSV(await file.text());
      _importRows = _analyserImport(rows);
      _afficherApercuImport(box);
    } catch (err) { box.innerHTML = `<div class="alert alert-danger"><i class="fas fa-exclamation-circle"></i> ${App.esc(err.message)}</div>`; }
  }

  function _analyserImport(rows) {
    const hi = rows.findIndex(r => r.some(c => /matricule|nom/i.test(String(c))));
    if (hi < 0) throw new Error('En-têtes introuvables (Matricule, Prénom et nom, Sexe…).');
    const head = rows[hi].map(_n);
    const col = pred => head.findIndex(pred);
    const iMat = col(h => h.includes('matricule'));
    const iFull = col(h => /(prenoms? et nom|nom et prenoms?|nom complet)/.test(h));
    const iPre = col(h => /^prenoms?$/.test(h));
    const iNom = col(h => h === 'nom');
    const iSexe = col(h => h.startsWith('sexe'));
    const iCl = col(h => h.startsWith('classe'));
    const iPh = col(h => h.startsWith('photo'));
    if (iFull < 0 && (iPre < 0 || iNom < 0)) throw new Error('Colonne « Prénom et nom » (ou Prénom + Nom) introuvable.');
    const annee = DB.getAnneeVue();
    const classes = annee ? DB.getClasses(annee.id) : [];
    const seen = new Set();
    return rows.slice(hi + 1).filter(r => r.some(c => String(c).trim())).map((r, k) => {
      let prenom, nom;
      if (iFull >= 0) { const p = String(r[iFull]).trim().split(/\s+/); nom = p.length > 1 ? p.pop() : p[0]; prenom = p.join(' ') || nom; }
      else { prenom = String(r[iPre]).trim(); nom = String(r[iNom]).trim(); }
      const sx = String(iSexe >= 0 ? r[iSexe] : '').trim().toUpperCase()[0];
      const sexe = sx === 'F' ? 'F' : sx === 'M' ? 'M' : '';
      const matricule = iMat >= 0 ? String(r[iMat]).trim() : '';
      const classeTxt = iCl >= 0 ? String(r[iCl]).trim() : '';
      const classe = classeTxt ? classes.find(c => _compact(c.nom) === _compact(classeTxt)) : null;
      const photo = iPh >= 0 ? String(r[iPh]).trim() : '';
      const issues = [];
      if (!nom || !prenom) issues.push('nom manquant');
      if (!sexe) issues.push('sexe invalide');
      if (matricule && DB.getEleveByMatricule(matricule)) issues.push('matricule déjà utilisé');
      if (matricule && seen.has(matricule)) issues.push('matricule en double dans le fichier');
      if (matricule) seen.add(matricule);
      const warn = classeTxt && !classe ? `classe « ${classeTxt} » inconnue` : '';
      return { k, prenom, nom, sexe, matricule, classe, classeTxt, photo, issues, warn };
    });
  }

  function _afficherApercuImport(box) {
    const ok = _importRows.filter(r => !r.issues.length);
    box.innerHTML = `
      <div class="alert ${ok.length ? 'alert-success' : 'alert-warning'}"><i class="fas fa-info-circle"></i>
        <div><strong>${ok.length}</strong> ligne(s) importable(s) sur ${_importRows.length}.${_importRows.length - ok.length ? ` ${_importRows.length - ok.length} ignorée(s).` : ''}</div></div>
      <div style="max-height:260px;overflow:auto">${App.buildTable([
        { label: 'Matricule', render: r => App.esc(r.matricule || 'auto') },
        { label: 'Prénom', render: r => App.esc(r.prenom) }, { label: 'Nom', render: r => App.esc(r.nom) },
        { label: 'Sexe', key: 'sexe' },
        { label: 'Classe', render: r => r.classe ? App.esc(r.classe.nom) : (r.classeTxt ? `<span class="badge badge-orange">${App.esc(r.classeTxt)}</span>` : '—') },
        { label: 'État', render: r => r.issues.length ? `<span class="badge badge-red">${r.issues.join(', ')}</span>` : (r.warn ? `<span class="badge badge-orange">${r.warn}</span>` : '<span class="badge badge-green">OK</span>') }
      ], _importRows, 'Vide')}</div>`;
    document.getElementById('btn-do-import').classList.toggle('hidden', !ok.length);
  }

  function confirmerImport() {
    let n = 0, ins = 0; const errs = [];
    _importRows.filter(r => !r.issues.length).forEach(r => {
      try {
        const e = DB.createEleve({ prenom: r.prenom, nom: r.nom, sexe: r.sexe, matricule: r.matricule || null,
          photo_ref: r.photo ? r.photo.replace(/\.[a-z0-9]+$/i, '').toLowerCase() : null });
        n++;
        if (r.classe) { try { DB.createInscription({ id_eleve: e.id, id_annee: r.classe.id_annee, id_classe: r.classe.id }); ins++; } catch (err) { errs.push(`${r.nom} : ${err.message}`); } }
      } catch (err) { errs.push(`${r.nom} : ${err.message}`); }
    });
    App.logAction('CREATE', 'ELEVE', `Import de ${n} élève(s) (${ins} inscrit(s))`);
    App.closeModal();
    App.toast(errs.length ? 'warning' : 'success', 'Import terminé', `${n} élève(s) créé(s), ${ins} inscrit(s)${errs.length ? ` — ${errs.length} problème(s)` : ''}.`, 6000);
    renderElevesListe(1);
  }

  async function importerPhotos(input) {
    const files = [...(input.files || [])]; const out = document.getElementById('photos-result');
    if (!files.length) return;
    let ok = 0; const miss = [];
    const eleves = DB.getEleves();
    for (const f of files) {
      const base = f.name.replace(/\.[a-z0-9]+$/i, '').toLowerCase();
      const e = eleves.find(x => (x.photo_ref && x.photo_ref === base) || _n(x.matricule) === base);
      if (!e) { miss.push(f.name); continue; }
      try { DB.updateEleve(e.id, { photo: await App.readImage(f) }); ok++; } catch (err) { miss.push(f.name); }
    }
    out.innerHTML = `<div class="alert ${miss.length ? 'alert-warning' : 'alert-success'}"><i class="fas fa-images"></i>
      <div><strong>${ok}</strong> photo(s) associée(s).${miss.length ? ` Sans correspondance : ${miss.slice(0, 8).map(App.esc).join(', ')}${miss.length > 8 ? '…' : ''}` : ''}</div></div>`;
    input.value = '';
    if (ok) renderElevesListe(_page.eleves);
  }

  /* ════════════════════════════════
     EXPORTS
  ════════════════════════════════ */
  return {
    render, switchTab, imprimerFormulaire,
    eleveSubTab, classeSubTab, inscSubTab, renderClasses, majSuccessionForm,
    renderElevesListe, renderElevesInactifs,
    saveEleve, editEleve, ficheEleve, filtrerEleves, choisirPhoto, retirerPhoto,
    ouvrirImport, lireFichierImport, confirmerImport, importerPhotos, copierAffectations, archiverEleve, restaurerEleve, searchEleves, exportEleves, ouvrirRapportEleves,
    renderClassesListe, saveClasse, editClasse, supprimerClasse, detailClasse,
    affecterMatieres, saveAffectations,
    renderInscriptionsListe, saveInscription, modifierStatutInsc, saveInscriptionEdit, searchInscs, filterInscs, goPageInsc,
    inscSearch, inscPage, inscChoisir, inscChanger, inscSet, inscVoirTous, majSallesEdition, annulerInsc, validerAnnulationInsc
  };
})();

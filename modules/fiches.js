/* ═══════════════════════════════════════════════════════════
   FICHES DE NOTES — feuilles à remplir par les enseignants (Pédagogie → Fiches de notes)

   • Primaire        : « FICHE DE NOTE POUR LA COMPOSITION » ou « … DE COURS » (filtre Type de notes) — une feuille par classe,
                       une colonne par matière de la classe, période choisie.
   • Collège / Lycée : « FICHE DES NOTES » — une feuille par matière de la classe
                       (coefficient inclus), une colonne « NOTE COMPO » par période.
   Tout est généré automatiquement : en-tête et logo (Paramétrage → École et Modèles de documents),
   année scolaire, classe, matières, coefficients, élèves (matricule, nom, sexe).
   Option : pré-remplir avec les notes déjà saisies. Espace de signature (Directeur des études à gauche, Directeur général à droite, approbation au choix) en bas de chaque fiche.
═══════════════════════════════════════════════════════════ */

const Fiches = (() => {

  const esc = App.esc;
  const _f = { annee: null, classe: '', periode: 1, matiere: 'all', prefill: false, type: 'compo', approbateur: '' };   // type : cours | compo (primaire)

  const RED = '#c8102e';

  /* ── Styles : aperçu, impression et PDF ── */
  const CSS = `
    .fiche { background:#fff; color:#000; font-family:Arial,Helvetica,sans-serif; font-size:11px; padding:10px 14px; }
    .fiche table { border-collapse:collapse; }
    .fiche table.hd { width:100%; margin-bottom:6px; }
    .fiche table.hd td { vertical-align:top; border:none; padding:0; }
    .fiche .org { line-height:1.45; font-weight:700; font-size:11px; }
    .fiche .org span { font-weight:400; }
    .fiche .ctr { text-align:center; }
    .fiche .ctr .nom { font-size:17px; font-weight:900; letter-spacing:.2px; line-height:1.15; }
    .fiche .ctr .nom .ini { color:var(--c-al,#c8102e); }
    .fiche .ctr img { height:84px; display:block; margin:4px auto 0; }
    .fiche .rep-guinee { text-align:center; }
    .fiche .rep-guinee .t1 { font-size:14px; font-weight:900; }
    .fiche .rep-guinee .t2 { font-size:8.5px; font-weight:700; margin-bottom:5px; }
    .fiche .flag { display:inline-flex; height:40px; }
    .fiche .flag i { display:block; width:36px; height:40px; }
    .fiche .gn { display:block; color:${RED}; font:italic 800 19px 'Segoe Script','Brush Script MT',cursive; margin-top:3px; }
    .fiche .info { margin:6px 0 2px; font-size:13px; font-weight:700; }
    .fiche .info .dots { font-weight:400; }
    .fiche h1.bar { background:#d9d9d9; text-align:center; margin:6px 0 0; padding:5px 0; font:900 22px 'Rockwell','Georgia',serif; letter-spacing:1.5px; text-transform:uppercase; }
    .fiche { display:flex; flex-direction:column; }
    .fiche.fp { min-height:176mm; } .fiche.fc { min-height:262mm; }
    .fiche .bas { margin-top:auto; padding-top:4mm; }
    .rep .page.fiche { padding:2mm 1mm 5mm; }
    .fiche table.grid { width:100%; margin-top:6px; }
    .fiche table.grid thead { display:table-header-group; } .fiche table.grid tr { page-break-inside:avoid; }
    .fiche table.grid th, .fiche table.grid td { border:1.2px solid #000; padding:4px 5px; font-size:10.5px; }
    .fiche table.grid th { text-align:center; text-transform:uppercase; font-weight:800; font-family:Arial,sans-serif; background:#ffd966; vertical-align:middle; line-height:1.15; }
    .fiche table.grid td { height:7.2mm; }
    .fiche table.grid td.c { text-align:center; }
    .fiche table.grid td.n { text-align:center; font-weight:700; color:#333; background:#f3f4f6; }
    .fiche table.grid td.saisie { background:#fff; }
    .fiche table.grid tbody tr:nth-child(even) td:not(.n) { background:#fafafa; }
    .fiche .meta { display:flex; justify-content:space-between; gap:10px; font:700 12px Arial,sans-serif; margin:6px 0 2px; }
    .fiche .meta span u { font-weight:800; }
    .rep .page.fiche { page-break-after:always; }
    .rep .page.fiche:last-child { page-break-after:auto; }
    @media print { .page.fiche { padding:0; } }`;

  /* ── En-tête : calculé par Docs.infoEntete() depuis la configuration (Paramétrage → École / Modèles de documents) ── */
  const logoSrc = e => e.logo || '';
  const modele = () => ({ ...DB.defaultModele(), ...(DB.getEcole().modele || {}) });
  const drapeauImg = () => modele().drapeau_image ? `<img src="${modele().drapeau_image}" alt="" style="height:64px">` : '';
  const drapeau = () => drapeauImg() || (modele().afficher_drapeau ? `<span class="flag">${modele().drapeau.map(c => `<i style="background:${esc(c)}"></i>`).join('')}</span>` : '');
  /** Nom en deux lignes, initiales colorées selon la configuration */
  function nomEcole(e) { const h = Docs.infoEntete(e); return [h.ligne1 && esc(h.ligne1), h.ligne2Html].filter(Boolean).join(' '); }

  function enteteGauche(e, annee, avecAnnee) {
    const h = Docs.infoEntete(e);
    return `<div class="org">${h.gauche.map(esc).join('<br>')}${h.tel ? `<br>TEL: ${esc(h.tel)}` : ''}
      ${avecAnnee ? `<br>ANNÉE SCOLAIRE: ${esc(annee?.annee || '')}` : ''}</div>`;
  }

  /** En-tête « primaire » (modèle 2) : drapeau à droite, classe et trimestre sous le logo */
  function enteteFichePrimaire(e, annee, classe, periode) {
    return `<table class="hd"><tr>
      <td style="width:30%">${enteteGauche(e, annee, true)}</td>
      <td class="ctr"><div class="nom">${nomEcole(e)}</div>
        <img src="${logoSrc(e)}" alt="">
        <div class="info" style="text-align:left;display:inline-block;margin-left:10px;">Classe: ${esc(classe.nom)}<br>Trimestre: ${esc(periode.court || periode.nom)}</div></td>
      <td style="width:22%;text-align:center;">${drapeau()}${modele().drapeau_image ? '' : `<span class="gn">${esc(modele().pays_court)}</span>`}</td>
    </tr></table>`;
  }

  /** En-tête « collège / lycée » (modèle 1) : logo au centre, République de Guinée à droite */
  function enteteFicheSecondaire(e) {
    return `<table class="hd"><tr>
      <td style="width:32%">${enteteGauche(e, null, false)}</td>
      <td class="ctr"><div class="nom" style="font-size:16px">${nomEcole(e)}</div><img src="${logoSrc(e)}" alt=""></td>
      <td style="width:30%" class="rep-guinee"><div class="t1">${esc(modele().republique)}</div><div class="t2">${esc(String(modele().devise_pays).toUpperCase())}</div>${drapeau()}${modele().drapeau_image ? '' : `<span class="gn">${esc(modele().pays_court)}</span>`}</td>
    </tr></table>`;
  }

  /* ── Sélection ── */
  function anneeId() {
    if (!_f.annee || _f._vue !== DB.getAnneeVue()?.id) { _f._vue = DB.getAnneeVue()?.id; _f.annee = _f._vue || DB.getAnnees()[0]?.id || null; }
    return +_f.annee;
  }
  const estPrimaire = cat => !!cat && (/prim/i.test(cat.nom) || +cat.bareme <= 10);

  /** Matières affectées à la classe, avec nom et coefficient */
  function matieresDeClasse(id_classe) {
    return DB.getClasseMatieres(id_classe)
      .map(cm => ({ cm, nom: DB.getMatiereById(cm.id_matiere)?.nom || '—' }))
      .sort((a, b) => a.cm.id - b.cm.id);
  }

  /** Notes déjà saisies du type demandé (cours | compo) : « id_classe_matiere|id_inscription|id_periode » → valeur */
  function notesType(classe, cat, code) {
    const t = DB.getTypesEval(cat.id).find(x => x.code === code);
    const m = new Map();
    if (!t) return m;
    DB.getPeriodes(cat.id).forEach(p => {
      const ev = DB.findEvaluation(classe.id, anneeId(), p.id, t.id);
      if (ev) DB.getNotesMap(ev.id).forEach((v, k) => m.set(k + '|' + p.id, v));
    });
    return m;
  }
  const fmtNote = v => (v === null || v === undefined || v === '') ? '' : String(v).replace('.', ',');

  /* ════════════════════════════════
     CONSTRUCTION DES FEUILLES
  ════════════════════════════════ */
  const aujourdhui = () => new Date().toISOString().slice(0, 10);
  const signature = e => Docs.blocSignatures(e, aujourdhui(), { approbateur: _f.approbateur, hauteur: 14 });

  function fichePrimaire(e, annee, classe, periode, effectif, mats, notes, code) {
    const estCours = code === 'cours';
    const rows = effectif.map(({ inscription, eleve }, i) => `<tr>
        <td class="n">${i + 1}</td><td class="c">${esc(eleve.matricule || '')}</td>
        <td>${esc(eleve.prenom)} <b>${esc(String(eleve.nom).toUpperCase())}</b></td>
        <td class="c">${esc(eleve.sexe || '')}</td>
        ${mats.map(m => `<td class="c saisie">${fmtNote(notes?.get(m.cm.id + '|' + inscription.id + '|' + periode.id))}</td>`).join('')}
      </tr>`).join('');
    return `<div class="page fiche fp">
      ${enteteFichePrimaire(e, annee, classe, periode)}
      <h1 class="bar">${estCours ? 'Fiche de note de cours' : 'Fiche de note pour la composition'}</h1>
      <div class="meta"><span><u>Type de notes</u> : ${estCours ? 'COURS' : 'COMPOSITION (COMPO)'}</span><span><u>Effectif</u> : ${effectif.length}</span><span><u>Barème</u> : notes sur 10</span></div>
      <table class="grid"><thead><tr>
        <th style="width:4%">N°</th><th style="width:11%">Matricule</th><th style="width:22%">Prénom et nom</th><th style="width:4%">Sexe</th>
        ${mats.map(m => `<th>${esc(m.nom)}<br><span style="font-weight:600;text-transform:none;font-size:9px">coef ${esc(String(m.cm.coefficient).replace('.', ','))}</span></th>`).join('')}
      </tr></thead><tbody>${rows || `<tr><td colspan="${4 + mats.length}" class="c">Aucun élève inscrit</td></tr>`}</tbody></table>
      <div class="bas">${signature(e)}</div>
    </div>`;
  }

  function ficheSecondaire(e, annee, classe, mat, periodes, effectif, notes) {
    const rows = effectif.map(({ inscription, eleve }, i) => `<tr>
        <td class="n">${i + 1}</td><td class="c">${esc(eleve.matricule || '')}</td>
        <td>${esc(eleve.prenom)} <b>${esc(String(eleve.nom).toUpperCase())}</b></td>
        <td class="c">${esc(eleve.sexe || '')}</td>
        ${periodes.map(p => `<td class="c saisie">${fmtNote(notes?.get(mat.cm.id + '|' + inscription.id + '|' + p.id))}</td>`).join('')}
      </tr>`).join('');
    return `<div class="page fiche fc">
      ${enteteFicheSecondaire(e)}
      <div class="meta"><span><u>Classe</u> : ${esc(classe.nom)}${classe.salle ? ' — ' + esc(classe.salle) : ''}</span><span><u>Année scolaire</u> : ${esc(annee?.annee || '')}</span></div>
      <p class="info" style="text-align:center;margin-top:6px;">MATIÈRE : ${esc(mat.nom.toUpperCase())} &nbsp;&nbsp;&nbsp; Coeff ${esc(String(mat.cm.coefficient).replace('.', ','))}</p>
      <h1 class="bar">Fiche des notes</h1>
      <table class="grid"><thead>
        <tr><th rowspan="2" style="width:5%">N°</th><th rowspan="2" style="width:14%">Matricule</th><th rowspan="2">Prénom et nom</th><th rowspan="2" style="width:6%">Sexe</th>
          ${periodes.map(p => `<th>${esc(p.nom)}</th>`).join('')}</tr>
        <tr>${periodes.map(() => `<th>Note compo</th>`).join('')}</tr>
      </thead><tbody>${rows || `<tr><td colspan="${4 + periodes.length}" class="c">Aucun élève inscrit</td></tr>`}</tbody></table>
      <div class="bas">${signature(e)}</div>
    </div>`;
  }

  /** Construit le document complet pour la sélection courante */
  function construire() {
    const classe = _f.classe ? DB.getClasseById(_f.classe) : null;
    if (!classe) return null;
    const cat = DB.getCategorieById(classe.id_categorie);
    const annee = DB.getAnneeById(anneeId());
    const e = DB.getEcole();
    const effectif = DB.getEffectif(classe.id, anneeId());
    const mats = matieresDeClasse(classe.id);
    const primaire = estPrimaire(cat);
    const code = primaire && _f.type === 'cours' ? 'cours' : 'compo';
    const notes = _f.prefill ? notesType(classe, cat, code) : null;
    const periodes = DB.getPeriodes(cat.id);
    const periode = DB.periodeDeClasse(classe.id, _f.periode) || periodes[0];
    let html = '', titre = '', nb = 0;
    if (primaire) {
      html = fichePrimaire(e, annee, classe, periode, effectif, mats, notes, code);
      titre = `Fiche ${code === 'cours' ? 'cours' : 'composition'} ${classe.nom} ${periode.nom}`; nb = 1;
    } else {
      const choisies = _f.matiere === 'all' ? mats : mats.filter(m => m.cm.id === +_f.matiere);
      html = choisies.map(m => ficheSecondaire(e, annee, classe, m, periodes, effectif, notes)).join('');
      titre = `Fiches de notes ${classe.nom}${choisies.length === 1 ? ' ' + choisies[0].nom : ''}`; nb = choisies.length;
    }
    return { html, titre, primaire, code, classe, cat, periode, nb, effectif: effectif.length, mats };
  }

  /* ════════════════════════════════
     ÉCRAN
  ════════════════════════════════ */
  function render() {
    const host = document.getElementById('ped-content');
    const classes = DB.getClasses(anneeId());
    if (_f.classe && !classes.some(c => c.id === +_f.classe)) _f.classe = '';
    if (!_f.classe && classes.length) _f.classe = classes[0].id;
    const doc = construire();
    const cats = DB.getCategories();

    if (doc && doc.mats.length && _f.matiere !== 'all' && !doc.mats.some(m => m.cm.id === +_f.matiere)) { _f.matiere = 'all'; return render(); }

    // fiche pré-remplie avec des notes : document lié aux notes → statut provisoire / définitif
    let pStat = null;
    if (_f.prefill && doc) {
      const per = doc.primaire ? [doc.periode] : DB.getPeriodes(doc.cat.id);
      pStat = { id_annee: anneeId(), titre: doc.classe.nom + (doc.primaire ? ' — ' + doc.periode.nom : ' — toutes les périodes'), items: per.map(p => ({ id_classe: doc.classe.id, id_periode: p.id })) };
      setTimeout(() => Statuts.demander(pStat), 150);
    }
    host.innerHTML = `
      <style>${CSS}
        .fiche-preview { background:#e5e7eb; border-radius:var(--radius,10px); padding:14px; overflow-x:auto; }
        .fiche-preview .page.fiche { margin:0 auto 14px; box-shadow:0 2px 8px rgba(0,0,0,.25); min-width:720px; max-width:${doc?.primaire ? '1100px' : '800px'}; }</style>
      <div class="filter-bar">
        <label><i class="fas fa-calendar"></i> Année
          <select class="filter-select" onchange="Fiches.set('annee', this.value)">
            ${DB.getAnnees().map(a => `<option value="${a.id}" ${a.id === anneeId() ? 'selected' : ''}>${a.annee}${a.statut === 'ouverte' ? ' (active)' : ''}</option>`).join('')}
          </select></label>
        <label><i class="fas fa-chalkboard"></i> Classe
          <select class="filter-select" onchange="Fiches.set('classe', this.value)">
            ${cats.map(c => { const l = classes.filter(x => x.id_categorie === c.id); return l.length
              ? `<optgroup label="${esc(c.nom)}">${l.map(x => `<option value="${x.id}" ${+_f.classe === x.id ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</optgroup>` : ''; }).join('')}
          </select></label>
        ${doc?.primaire ? `<label><i class="fas fa-calendar-check"></i> Période
          <select class="filter-select" onchange="Fiches.set('periode', this.value)">
            ${DB.getPeriodes(doc.cat.id).map(p => `<option value="${p.id}" ${doc.periode.id === p.id ? 'selected' : ''}>${esc(p.nom)}</option>`).join('')}
          </select></label>` : ''}
        ${doc?.primaire ? `<label><i class="fas fa-list-check"></i> Type de notes
          <select class="filter-select" onchange="Fiches.set('type', this.value)">
            <option value="compo" ${doc.code === 'compo' ? 'selected' : ''}>Composition (Compo)</option>
            <option value="cours" ${doc.code === 'cours' ? 'selected' : ''}>Cours</option></select></label>` : ''}
        ${doc && !doc.primaire ? `<label><i class="fas fa-atom"></i> Matière
          <select class="filter-select" onchange="Fiches.set('matiere', this.value)">
            <option value="all">Toutes les matières (${doc.mats.length})</option>
            ${doc.mats.map(m => `<option value="${m.cm.id}" ${+_f.matiere === m.cm.id ? 'selected' : ''}>${esc(m.nom)}</option>`).join('')}
          </select></label>` : ''}
        <label style="display:flex;align-items:center;gap:.4rem;cursor:pointer;">
          <input type="checkbox" ${_f.prefill ? 'checked' : ''} onchange="Fiches.set('prefill', this.checked)">
          Pré-remplir avec les notes de ${doc?.primaire && doc.code === 'cours' ? 'cours' : 'composition'} saisies</label>
        <label><i class="fas fa-signature"></i> Approbation
          <select class="filter-select" onchange="Fiches.set('approbateur', this.value)">${Docs.optionsApprobation(_f.approbateur)}</select></label>
      </div>
      ${!doc ? '<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Aucune classe pour cette année scolaire.</div></div>'
        : !doc.mats.length ? `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Aucune matière n'est affectée à <strong>${esc(doc.classe.nom)}</strong>.
            Affectez-les dans <a href="#" onclick="App.navigate('scolarite','classes');return false" style="text-decoration:underline">Scolarité → Classes</a> (icône <i class="fas fa-book"></i>).</div></div>`
        : `<div class="card" style="margin-bottom:1rem;">
            <div class="card-header" style="flex-wrap:wrap;gap:.75rem;">
              <div><div class="card-title">${esc(doc.classe.nom)} — ${esc(doc.cat.nom)}</div>
                <div class="card-subtitle">${doc.effectif} élève(s) · ${doc.mats.length} matière(s) · ${doc.nb} feuille(s) · modèle ${doc.primaire ? 'primaire — ' + (doc.code === 'cours' ? 'notes de cours' : 'notes de composition') : 'collège / lycée'}</div></div>
              <div style="display:flex;gap:.6rem;flex-wrap:wrap;">
                <button class="btn btn-sm btn-primary" onclick="Fiches.imprimer()"><i class="fas fa-print"></i> Imprimer</button>
                <button class="btn btn-sm btn-danger" onclick="Fiches.pdf()"><i class="fas fa-file-pdf"></i> PDF</button>
                <button class="btn btn-sm btn-secondary" onclick="Fiches.excel()"><i class="fas fa-file-excel"></i> Excel</button>
              </div></div></div>
          ${pStat ? Statuts.barre(pStat) : ''}
          <div class="fiche-preview">${doc.html}</div>`}`;
  }

  function set(k, v) {
    _f[k] = (k === 'periode') ? +v : v;
    if (k === 'annee') { _f.classe = ''; _f.matiere = 'all'; }
    if (k === 'classe') _f.matiere = 'all';
    render();
  }

  /* ── Sorties ── */
  const sortie = fn => {
    const d = construire();
    if (!d || !d.mats.length) { App.toast('warning', 'Rien à produire', 'Choisissez une classe qui a des matières.'); return; }
    fn(d);
  };
  const nomFichier = t => t.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_');
  const imprimer = () => sortie(d => Docs.imprimer(d.titre, d.html, CSS, { landscape: d.primaire }));
  const pdf      = () => sortie(d => Docs.exporterPDF(nomFichier(d.titre), d.html, CSS, { landscape: d.primaire }));
  const excel    = () => sortie(d => Docs.exporterXLSX(nomFichier(d.titre), d.html));

  return { render, set, imprimer, pdf, excel, construire, CSS };
})();

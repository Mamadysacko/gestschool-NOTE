/* ═══════════════════════════════════════════════════════════
   FICHES DE NOTES — feuilles à remplir par les enseignants (Pédagogie → Fiches de notes)

   • Primaire        : « FICHE DE NOTE POUR LA COMPOSITION » ou « … DE COURS » (filtre Type de notes) — une feuille par classe,
                       une colonne par matière de la classe, période choisie.
   • Collège / Lycée : « FICHE DES NOTES » — une feuille par matière de la classe
                       (coefficient inclus), une colonne « NOTE COMPO » par période.
   Tout est généré automatiquement : en-tête et logo (Paramétrage → École et Modèles de documents),
   année scolaire, classe, matières, coefficients, élèves (matricule, nom, sexe).
   Les cases de notes sont TOUJOURS vides (fiche à remplir à la main) : aucune note enregistrée n'y est reportée ni modifiée.
   Bas de fiche : Directeur des études à gauche, Professeur à droite ; filtre « Signatures » : les deux, ou un seul
   (la zone de l'autre disparaît complètement).
═══════════════════════════════════════════════════════════ */

const Fiches = (() => {

  const esc = App.esc;
  const _f = { annee: null, classe: '', salle: '', periode: 1, matiere: 'all', type: 'compo', approbateur: '', enseignant: '' };   // type : cours | compo (primaire)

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
    .fiche .rep-pays { text-align:center; }
    .fiche .rep-pays .t1 { font-size:14px; font-weight:900; }
    .fiche .rep-pays .t2 { font-size:8.5px; font-weight:700; margin-bottom:5px; }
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
    .fiche .sg-lieu { text-align:right; font:700 12px Arial,sans-serif; margin-top:5mm; }
    .fiche table.signatures { width:100%; border-collapse:collapse; margin-top:2mm; page-break-inside:avoid; break-inside:avoid; font:12px Arial,sans-serif; }
    .fiche table.signatures td { width:42%; vertical-align:top; padding:0 2mm; }
    .fiche table.signatures td.vide { width:16%; } .fiche table.signatures td.libre { width:58%; }
    .fiche table.signatures td.sg-de { text-align:left; } .fiche table.signatures td.sg-pr { text-align:right; }
    .fiche table.signatures .t { font-weight:800; text-transform:uppercase; font-size:11px; }
    .fiche table.signatures .mention { font-size:9.5px; font-style:italic; margin-top:1mm; }
    .fiche table.signatures .zone { height:16mm; border-bottom:1px dotted #000; margin:1mm 0; }
    .fiche table.signatures .nom { font-weight:700; min-height:5mm; }
    .fiche table.signatures .pts { display:inline-block; width:55mm; border-bottom:1px dotted #000; height:4mm; }
    .fiche table.signatures .date { font-size:10px; margin-top:1mm; }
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
      <td style="width:30%" class="rep-pays"><div class="t1">${esc(modele().republique)}</div><div class="t2">${esc(String(modele().devise_pays).toUpperCase())}</div>${drapeau()}${modele().drapeau_image ? '' : `<span class="gn">${esc(modele().pays_court)}</span>`}</td>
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


  /* ════════════════════════════════
     CONSTRUCTION DES FEUILLES
  ════════════════════════════════ */
  const aujourdhui = () => new Date().toISOString().slice(0, 10);
  /**
   * Signatures de la fiche : Directeur des études à GAUCHE, Professeur à DROITE.
   * Signataires (filtre « Signatures ») : les deux · Directeur des études uniquement · Professeur uniquement —
   * la zone du signataire non retenu n'est pas imprimée du tout (ni cadre, ni espace vide).
   */
  const SIGNATAIRES = { les_deux: 'Directeur des études et professeur', etudes: 'Directeur des études uniquement', professeur: 'Professeur uniquement' };
  const signataires = () => SIGNATAIRES[_f.approbateur] ? _f.approbateur : 'les_deux';
  function signature(e, matiere) {
    const s = signataires(), md = modele(), nomProf = String(_f.enseignant || '').trim();
    const lieu = e.ville || md.ville_signature || '';
    const date = new Date().toLocaleDateString('fr-FR');
    const de = `<td class="sg-de"><div class="t">${esc(md.fonction_1 || 'Le Directeur des Études')}</div>
        <div class="mention">Lu et approuvé</div><div class="zone"></div>
        <div class="nom">${esc(e.directeur_etudes || '')}</div></td>`;
    const pr = `<td class="sg-pr"><div class="t">Le Professeur${matiere ? ' — ' + esc(matiere) : ''}</div>
        <div class="mention">Signature</div><div class="zone"></div>
        <div class="nom">${nomProf ? esc(nomProf) : '<span class="pts"></span>'}</div>
        <div class="date">Fiche remise le : ........ / ........ / ............</div></td>`;
    // un seul signataire : il garde sa place (gauche ou droite) ; le reste de la ligne est un simple blanc, sans cadre ni ligne
    const cellules = s === 'etudes' ? `${de}<td class="libre"></td>` : s === 'professeur' ? `<td class="libre"></td>${pr}` : `${de}<td class="vide"></td>${pr}`;
    return `<div class="sg-lieu">${lieu ? esc(lieu) + ', le ' : 'Le '}${esc(date)}</div>
      <table class="signatures"><tr>${cellules}</tr></table>`;
  }
  const ligneEnseignant = () => `<span><u>Enseignant(e)</u> : ${_f.enseignant.trim() ? esc(_f.enseignant.trim()) : '.....................................'}</span>`;

  const libSalle = () => _f.salle && _f.salle !== 'aucune' ? DB.getSalleById(+_f.salle) : null;
  const libClasseFiche = classe => esc(classe.nom) + (libSalle() ? ' — ' + esc(libSalle().nom) : '');
  function fichePrimaire(e, annee, classe, periode, effectif, mats, code) {
    const estCours = code === 'cours';
    const rows = effectif.map(({ inscription, eleve }, i) => `<tr>
        <td class="n">${i + 1}</td><td class="c">${esc(eleve.matricule || '')}</td>
        <td>${esc(eleve.prenom)} <b>${esc(String(eleve.nom).toUpperCase())}</b></td>
        <td class="c">${esc(eleve.sexe || '')}</td>
        ${mats.map(() => '<td class="c saisie"></td>').join('')}
      </tr>`).join('');
    return `<div class="page fiche fp">
      ${enteteFichePrimaire(e, annee, classe, periode)}
      <h1 class="bar">${estCours ? 'Fiche de note de cours' : 'Fiche de note pour la composition'}</h1>
      <div class="meta"><span><u>Classe</u> : ${libClasseFiche(classe)}</span><span><u>Année scolaire</u> : ${esc(annee?.annee || '')}</span><span><u>Type de notes</u> : ${estCours ? 'COURS' : 'COMPOSITION (COMPO)'}</span><span><u>Effectif</u> : ${effectif.length}</span><span><u>Barème</u> : notes sur 10</span></div>
      <div class="meta">${ligneEnseignant()}<span><u>Matières</u> : ${mats.length}</span></div>
      <table class="grid"><thead><tr>
        <th style="width:4%">N°</th><th style="width:11%">Matricule</th><th style="width:22%">Prénom et nom</th><th style="width:4%">Sexe</th>
        ${mats.map(m => `<th>${esc(m.nom)}<br><span style="font-weight:600;text-transform:none;font-size:9px">coef ${esc(String(m.cm.coefficient).replace('.', ','))}</span></th>`).join('')}
      </tr></thead><tbody>${rows || `<tr><td colspan="${4 + mats.length}" class="c">Aucun élève inscrit</td></tr>`}</tbody></table>
      <div class="bas">${signature(e)}</div>
    </div>`;
  }

  function ficheSecondaire(e, annee, classe, mat, periodes, effectif) {
    const rows = effectif.map(({ inscription, eleve }, i) => `<tr>
        <td class="n">${i + 1}</td><td class="c">${esc(eleve.matricule || '')}</td>
        <td>${esc(eleve.prenom)} <b>${esc(String(eleve.nom).toUpperCase())}</b></td>
        <td class="c">${esc(eleve.sexe || '')}</td>
        ${periodes.map(() => '<td class="c saisie"></td>').join('')}
      </tr>`).join('');
    return `<div class="page fiche fc">
      ${enteteFicheSecondaire(e)}
      <div class="meta"><span><u>Classe</u> : ${libClasseFiche(classe)}</span><span><u>Année scolaire</u> : ${esc(annee?.annee || '')}</span><span><u>Effectif</u> : ${effectif.length}</span></div>
      <div class="meta">${ligneEnseignant()}</div>
      <p class="info" style="text-align:center;margin-top:6px;">MATIÈRE : ${esc(mat.nom.toUpperCase())} &nbsp;&nbsp;&nbsp; Coeff ${esc(String(mat.cm.coefficient).replace('.', ','))}</p>
      <h1 class="bar">Fiche des notes</h1>
      <table class="grid"><thead>
        <tr><th rowspan="2" style="width:5%">N°</th><th rowspan="2" style="width:14%">Matricule</th><th rowspan="2">Prénom et nom</th><th rowspan="2" style="width:6%">Sexe</th>
          ${periodes.map(p => `<th>${esc(p.nom)}</th>`).join('')}</tr>
        <tr>${periodes.map(() => `<th>Note compo</th>`).join('')}</tr>
      </thead><tbody>${rows || `<tr><td colspan="${4 + periodes.length}" class="c">Aucun élève inscrit</td></tr>`}</tbody></table>
      <div class="bas">${signature(e, mat.nom)}</div>
    </div>`;
  }

  /** Construit le document complet pour la sélection courante */
  function construire() {
    const classe = _f.classe ? DB.getClasseById(_f.classe) : null;
    if (!classe) return null;
    const cat = DB.getCategorieById(classe.id_categorie);
    const annee = DB.getAnneeById(anneeId());
    const e = DB.getEcole();
    if (_f.salle && _f.salle !== 'aucune' && DB.getSalleById(+_f.salle)?.id_classe !== classe.id) _f.salle = '';
    const effectif = DB.getEffectif(classe.id, anneeId(), _f.salle || undefined);
    const sa = libSalle(), suf = sa ? ' ' + sa.nom : '';
    const mats = matieresDeClasse(classe.id);
    const primaire = estPrimaire(cat);
    const code = primaire && _f.type === 'cours' ? 'cours' : 'compo';
    const periodes = DB.getPeriodes(cat.id);
    const periode = DB.periodeDeClasse(classe.id, _f.periode) || periodes[0];
    let html = '', titre = '', nb = 0;
    if (primaire) {
      html = fichePrimaire(e, annee, classe, periode, effectif, mats, code);
      titre = `Fiche ${code === 'cours' ? 'cours' : 'composition'} ${classe.nom}${suf} ${periode.nom}`; nb = 1;
    } else {
      const choisies = _f.matiere === 'all' ? mats : mats.filter(m => m.cm.id === +_f.matiere);
      html = choisies.map(m => ficheSecondaire(e, annee, classe, m, periodes, effectif)).join('');
      titre = `Fiches de notes ${classe.nom}${suf}${choisies.length === 1 ? ' ' + choisies[0].nom : ''}`; nb = choisies.length;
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
    const cats = DB.getCategories(anneeId());

    if (doc && doc.mats.length && _f.matiere !== 'all' && !doc.mats.some(m => m.cm.id === +_f.matiere)) { _f.matiere = 'all'; return render(); }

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
        ${doc && DB.getSalles({ id_classe: doc.classe.id }).length ? `<label><i class="fas fa-door-open"></i> Salle
          <select class="filter-select" onchange="Fiches.set('salle', this.value)">${App.optionsSalles(anneeId(), doc.classe.id, _f.salle)}</select></label>` : ''}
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
        <label><i class="fas fa-chalkboard-teacher"></i> Enseignant(e)
          <input type="text" class="form-control" style="padding:.35rem .5rem;min-width:190px" placeholder="Nom imprimé sur la fiche" value="${esc(_f.enseignant)}" onchange="Fiches.set('enseignant', this.value)"></label>
        <label><i class="fas fa-signature"></i> Signatures
          <select class="filter-select" onchange="Fiches.set('approbateur', this.value)">${Object.entries(SIGNATAIRES).map(([k, l]) => `<option value="${k}" ${signataires() === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      ${!doc ? '<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Aucune classe pour cette année scolaire.</div></div>'
        : !doc.mats.length ? `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Aucune matière n'est affectée à <strong>${esc(doc.classe.nom)}</strong>.
            Affectez-les dans <a href="#" onclick="App.navigate('parametrage','matieres','affectations');return false" style="text-decoration:underline">Paramétrage → Matières et affectations</a>.</div></div>`
        : `<div class="card" style="margin-bottom:1rem;">
            <div class="card-header" style="flex-wrap:wrap;gap:.75rem;">
              <div><div class="card-title">${libClasseFiche(doc.classe)} — ${esc(doc.cat.nom)}</div>
                <div class="card-subtitle">${doc.effectif} élève(s) · ${doc.mats.length} matière(s) · ${doc.nb} feuille(s) · modèle ${doc.primaire ? 'primaire — ' + (doc.code === 'cours' ? 'notes de cours' : 'notes de composition') : 'collège / lycée'}</div></div>
              <div style="display:flex;gap:.6rem;flex-wrap:wrap;">
                <button class="btn btn-sm btn-primary" onclick="Fiches.imprimer()"><i class="fas fa-print"></i> Imprimer</button>
                <button class="btn btn-sm btn-danger" onclick="Fiches.pdf()"><i class="fas fa-file-pdf"></i> PDF</button>
                <button class="btn btn-sm btn-secondary" onclick="Fiches.excel()"><i class="fas fa-file-excel"></i> Excel</button>
              </div></div></div>
          <div class="fiche-preview">${doc.html}</div>`}`;
  }

  function set(k, v) {
    if (k === 'annee') { _f.classe = ''; _f.salle = ''; _f.matiere = 'all'; App.changerAnneeVue(+v); return; }      // année du filtre = année sélectionnée
    _f[k] = (k === 'periode') ? +v : v;
    if (k === 'classe') { _f.matiere = 'all'; _f.salle = ''; }
    render();
  }

  /* ── Sorties ── */
  const sortie = fn => {
    const d = construire();
    if (!d || !d.mats.length) { App.toast('warning', 'Rien à produire', 'Choisissez une classe qui a des matières.'); return; }
    fn(d);
  };
  const nomFichier = t => t.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_');
  const imprimer = () => App.autoriser('notes.imprimer') && sortie(d => Docs.imprimer(d.titre, d.html, CSS, { landscape: d.primaire }));
  const pdf      = () => App.autoriser('notes.exporter') && sortie(d => Docs.exporterPDF(nomFichier(d.titre), d.html, CSS, { landscape: d.primaire }));
  const excel    = () => App.autoriser('notes.exporter') && sortie(d => Docs.exporterXLSX(nomFichier(d.titre), d.html));

  return { render, set, imprimer, pdf, excel, construire, CSS };
})();

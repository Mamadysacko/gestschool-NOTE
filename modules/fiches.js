/* ═══════════════════════════════════════════════════════════
   FICHES DE NOTES — feuilles à remplir par les enseignants (Pédagogie → Fiches de notes)

   • Primaire        : « FICHE DE NOTE POUR LA COMPOSITION » ou « … DE COURS » (filtre Type de notes) — une feuille par classe,
                       une colonne par matière de la classe, période choisie.
   • Collège / Lycée : « FICHE DES NOTES » — une feuille par matière de la classe (coefficient inclus).
                       Filtre « Type de notes » :
                         – Notes de cours  : pour chaque période (semestre / trimestre), une colonne par mois évalué,
                                             subdivisée en O (évaluation ordinaire) | E (évaluation écrite),
                                             puis « MOYENNE COURS » de la période ;
                         – Composition     : une colonne « NOTE COMPO » par période ;
                         – Cours + compo   : les deux à la suite pour chaque période.
                       Filtre « Période » : toute l'année ou une seule période. Les mois de chaque période sont
                       modifiables (mémorisés sur ce poste) ; par défaut OCT·NOV·DEC / AVRIL·MAI·JUIN en semestres.
   Tout est généré automatiquement : en-tête et logo (Paramétrage → École et Modèles de documents),
   année scolaire, classe, matières, coefficients, élèves (matricule, nom, sexe).
   Les cases de notes sont TOUJOURS vides (fiche à remplir à la main) : aucune note enregistrée n'y est reportée ni modifiée.
   Bas de fiche : Directeur des études à gauche, Professeur à droite ; filtre « Signatures » : les deux, ou un seul
   (la zone de l'autre disparaît complètement).
═══════════════════════════════════════════════════════════ */

const Fiches = (() => {

  const esc = App.esc;
  const _f = {
    annee: null, classe: '', salle: '', periode: 1, matiere: 'all',
    type: 'compo',                       // primaire : cours | compo
    typeSec: 'cours',                    // collège / lycée : cours | compo | complet
    periodeSec: 'all',                   // collège / lycée : 'all' ou id de période
    colonnes: 'oe',                      // collège / lycée (cours) : oe = O | E par mois · une = une note par mois
    approbateur: '', enseignant: '', zoom: 'fit'
  };

  const RED = '#c8102e';
  const SEUIL_CONFIRMATION = 10;         // au-delà de ce nombre de feuilles, confirmation avant impression / PDF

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
    .fiche.paysage .ctr img { height:66px; }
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
    .fiche table.grid tbody tr:nth-child(even) td:not(.n):not(.moy) { background:#fafafa; }
    /* regroupements de colonnes (collège / lycée) */
    .fiche table.grid th.grp { background:#f6c544; font-size:11.5px; letter-spacing:.6px; }
    .fiche table.grid th.mois { background:#ffe699; font-size:9.5px; }
    .fiche table.grid th.sub { background:#fff2cc; font-size:9px; padding:2px 1px; width:auto; }
    .fiche table.grid th.moy { background:#d9e2f3; font-size:9px; }
    .fiche table.grid td.moy { background:#eef3fb; }
    .fiche table.grid .sep { border-left:2.6px solid #000; }
    .fiche.dense table.grid th, .fiche.dense table.grid td { padding:3px 2px; font-size:9.5px; }
    .fiche table.grid.fixe { table-layout:fixed; }
    .fiche table.grid th.etroit { font-size:7.5px; padding:2px 0; letter-spacing:0; }
    .fiche table.grid td.saisie:not(.moy) { height:7.6mm; }
    .fiche.dense table.grid td { height:7.2mm; }
    .fiche.dense table.grid td.saisie:not(.moy) { height:7.6mm; }
    .fiche.dense table.grid td.nom-el { font-size:10px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:52mm; }
    .fiche .legende { margin:4px 0 0; font-size:9.5px; font-style:italic; color:#222; }
    .fiche .meta { display:flex; justify-content:space-between; flex-wrap:wrap; gap:4px 14px; font:700 12px Arial,sans-serif; margin:6px 0 2px; }
    .fiche .meta span u { font-weight:800; }
    .fiche .sg-lieu { text-align:right; font:700 12px Arial,sans-serif; margin-top:5mm; }
    .fiche table.signatures { width:100%; border-collapse:collapse; margin-top:2mm; page-break-inside:avoid; break-inside:avoid; font:12px Arial,sans-serif; }
    .fiche table.signatures td { width:42%; vertical-align:top; padding:0 2mm; }
    .fiche table.signatures td.vide { width:16%; } .fiche table.signatures td.libre { width:58%; }
    .fiche table.signatures td.sg-de { text-align:left; } .fiche table.signatures td.sg-pr { text-align:right; }
    .fiche table.signatures .t { font-weight:800; text-transform:uppercase; font-size:11px; }
    .fiche table.signatures .mention { font-size:9.5px; font-style:italic; margin-top:1mm; }
    .fiche table.signatures .zone { height:16mm; border-bottom:1px dotted #000; margin:1mm 0; }
    .fiche.paysage table.signatures .zone { height:12mm; }
    .fiche table.signatures .nom { font-weight:700; min-height:5mm; }
    .fiche table.signatures .pts { display:inline-block; width:55mm; border-bottom:1px dotted #000; height:4mm; }
    .fiche table.signatures .date { font-size:10px; margin-top:1mm; }
    .rep .page.fiche { page-break-after:always; }
    .rep .page.fiche:last-child { page-break-after:auto; }
    /* ── Présentation premium : bleu marine et or, couleurs conservées à l'impression et dans le PDF ── */
    .fiche { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .fiche h1.bar { background:#1a3a6b; color:#fff; font:800 19px 'Georgia','Times New Roman',serif; letter-spacing:3px; padding:6px 0 5px;
                    border-top:2px solid #c9a227; border-bottom:3px solid #c9a227; margin-top:8px; }
    .fiche .info { color:#1a3a6b; letter-spacing:.4px; }
    .fiche .meta { background:#f5f7fb; border:1px solid #c9d3e6; border-left:4px solid #c9a227; border-radius:3px; padding:4px 9px; color:#1f2937; }
    .fiche .meta + .meta { margin-top:3px; }
    .fiche .meta span u { text-decoration:none; color:#1a3a6b; font-weight:800; }
    .fiche table.grid { border:1.8px solid #1a3a6b; margin-top:8px; }
    .fiche table.grid th, .fiche table.grid td { border:.9px solid #3b4a63; }
    .fiche table.grid th { background:#1a3a6b; color:#fff; letter-spacing:.3px; }
    .fiche table.grid th.grp { background:#c9a227; color:#1a1a1a; font-size:11.5px; letter-spacing:1.2px; }
    .fiche table.grid th.mois { background:#2f5597; color:#fff; font-size:9.5px; }
    .fiche table.grid th.sub { background:#dbe4f3; color:#1a3a6b; font-size:9.5px; font-weight:900; }
    .fiche table.grid th.moy { background:#f3e3b0; color:#1a3a6b; font-size:9px; }
    .fiche table.grid td.moy { background:#fdf9ee; }
    .fiche table.grid td.n { background:#eef2f8; color:#1a3a6b; }
    .fiche table.grid tbody tr:nth-child(even) td:not(.n):not(.moy) { background:#f7f9fc; }
    .fiche table.grid td.nom-el b { color:#111; letter-spacing:.2px; }
    .fiche table.grid .sep { border-left:2.4px solid #1a3a6b; }
    .fiche .legende { border-top:1px solid #c9d3e6; padding-top:3px; color:#374151; }
    .fiche table.signatures .t { color:#1a3a6b; letter-spacing:.5px; }
    .fiche table.signatures .zone { border:1px dashed #9aa8c2; border-radius:3px; background:#fbfcfe; }
    @media print { .page.fiche { padding:0; } }`;

  /* ── Styles de l'écran (filtres, résumé, aperçu) — jamais imprimés ── */
  const CSS_ECRAN = `
    .fn-panel { background:var(--bg-card); border:1px solid var(--border); border-radius:var(--radius,10px); padding:1rem 1.1rem; margin-bottom:1rem; }
    .fn-groups { display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:1rem 1.25rem; }
    .fn-group { border:1px solid var(--border); border-radius:var(--radius-sm,8px); padding:.65rem .85rem .85rem; margin:0; min-width:0; }
    .fn-group legend { padding:0 .4rem; font-size:.74rem; font-weight:800; letter-spacing:.06em; text-transform:uppercase; color:var(--accent); }
    .fn-group legend i { margin-right:.3rem; }
    .fn-fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:.6rem .75rem; }
    .fn-field { display:flex; flex-direction:column; gap:.25rem; font-size:.78rem; font-weight:600; color:var(--text-secondary); min-width:0; }
    .fn-field .filter-select, .fn-field .form-control { width:100%; min-width:0; }
    .fn-field small { font-weight:400; color:var(--text-muted,#6b7280); font-size:.72rem; }
    .fn-mois { margin-top:1rem; padding:.75rem .85rem; border:1px dashed var(--border); border-radius:var(--radius-sm,8px); background:var(--bg-hover,rgba(0,0,0,.02)); }
    .fn-mois-head { display:flex; align-items:center; gap:.6rem; flex-wrap:wrap; margin-bottom:.55rem; font-size:.8rem; font-weight:700; color:var(--text-secondary); }
    .fn-mois-head .btn { margin-left:auto; }
    .fn-summary .card-header { flex-wrap:wrap; gap:.75rem; align-items:center; }
    .fn-chips { display:flex; flex-wrap:wrap; gap:.4rem; margin-top:.45rem; }
    .fn-chip { display:inline-flex; align-items:center; gap:.35rem; padding:.2rem .6rem; border-radius:999px; font-size:.74rem; font-weight:600;
               background:var(--bg-hover,#f1f5f9); color:var(--text-secondary); border:1px solid var(--border); }
    .fn-chip i { color:var(--accent); }
    .fn-chip.warn { background:#fff7ed; color:#9a3412; border-color:#fed7aa; } .fn-chip.warn i { color:#ea580c; }
    .fn-actions { display:flex; gap:.5rem; flex-wrap:wrap; margin-left:auto; }
    .fn-actions .sep-v { width:1px; align-self:stretch; background:var(--border); margin:0 .15rem; }
    .fn-preview-bar { display:flex; align-items:center; gap:.75rem; flex-wrap:wrap; padding:.55rem .85rem; background:#374151; color:#f9fafb;
                      border-radius:var(--radius,10px) var(--radius,10px) 0 0; font-size:.8rem; }
    .fn-preview-bar .sp { flex:1; }
    .fn-preview-bar select { background:#4b5563; color:#fff; border:1px solid #6b7280; border-radius:6px; padding:.2rem .4rem; font-size:.78rem; }
    .fn-preview-bar button { background:transparent; color:#fff; border:1px solid #6b7280; border-radius:6px; padding:.22rem .55rem; cursor:pointer; font-size:.78rem; }
    .fn-preview-bar button:hover { background:#4b5563; }
    .fiche-preview { background:#9ca3af; border-radius:0 0 var(--radius,10px) var(--radius,10px); padding:18px; overflow:auto; max-height:78vh; }
    .fiche-preview .page.fiche { margin:0 auto 18px; box-shadow:0 4px 14px rgba(0,0,0,.35); }
    .fiche-preview .page.fiche.fc { width:194mm; } .fiche-preview .page.fiche.fp { width:281mm; }
    .fn-plein { position:fixed; inset:0; z-index:1500; display:flex; flex-direction:column; background:#1f2937; }
    .fn-plein .fn-preview-bar { border-radius:0; }
    .fn-plein .fiche-preview { flex:1; max-height:none; border-radius:0; }`;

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

  /* ── Types de notes du collège / lycée ── */
  const TYPES_SEC = {
    cours:   { lib: 'Notes de cours (O / E par mois)', court: 'NOTES DE COURS' },
    compo:   { lib: 'Notes de composition',            court: 'COMPOSITION' },
    complet: { lib: 'Cours + composition',             court: 'COURS ET COMPOSITION' }
  };
  const typeSec = () => TYPES_SEC[_f.typeSec] ? _f.typeSec : 'cours';
  const COLONNES = { oe: 'O | E par mois', une: 'Une note par mois' };

  /* ── Mois évalués par période (cours) : valeurs par défaut + personnalisation mémorisée sur ce poste ── */
  const CLE_MOIS = 'gs_fiches_mois';
  const MAX_MOIS = 6;
  let _mois = (() => { try { return JSON.parse(localStorage.getItem(CLE_MOIS)) || {}; } catch { return {}; } })();
  const sauverMois = () => { try { localStorage.setItem(CLE_MOIS, JSON.stringify(_mois)); } catch { /* stockage indisponible : réglage gardé pour la session */ } };
  const MOIS_DEFAUT = {
    1: [['OCT', 'NOV', 'DEC', 'JANV', 'FÉV', 'MARS']],
    2: [['OCT', 'NOV', 'DEC'], ['AVRIL', 'MAI', 'JUIN']],
    3: [['OCT', 'NOV', 'DEC'], ['JANV', 'FÉV', 'MARS'], ['AVRIL', 'MAI', 'JUIN']]
  };
  const lireListeMois = s => String(s || '').split(/[,;/|]+/).map(x => x.trim().toUpperCase()).filter(Boolean);
  function moisParDefaut(p, toutes) {
    const i = toutes.findIndex(x => x.id === p.id);
    return MOIS_DEFAUT[toutes.length]?.[i] || ['ÉVAL. 1', 'ÉVAL. 2', 'ÉVAL. 3'];
  }
  function moisDe(p, toutes) {
    const perso = lireListeMois(_mois[p.id]).slice(0, MAX_MOIS);
    return perso.length ? perso : moisParDefaut(p, toutes);
  }

  /* ════════════════════════════════
     CONSTRUCTION DES FEUILLES
  ════════════════════════════════ */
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
  const coef = m => esc(String(m.cm.coefficient).replace('.', ','));
  const celluleEleve = (eleve, i) => `<td class="n">${i + 1}</td><td class="c">${esc(eleve.matricule || '')}</td>
        <td class="nom-el">${esc(eleve.prenom)} <b>${esc(String(eleve.nom).toUpperCase())}</b></td>
        <td class="c">${esc(eleve.sexe || '')}</td>`;

  function fichePrimaire(e, annee, classe, periode, effectif, mats, code) {
    const estCours = code === 'cours';
    const rows = effectif.map(({ eleve }, i) => `<tr>
        ${celluleEleve(eleve, i)}
        ${mats.map(() => '<td class="c saisie"></td>').join('')}
      </tr>`).join('');
    return `<div class="page fiche fp">
      ${enteteFichePrimaire(e, annee, classe, periode)}
      <h1 class="bar">${estCours ? 'Fiche de note de cours' : 'Fiche de note pour la composition'}</h1>
      <div class="meta"><span><u>Classe</u> : ${libClasseFiche(classe)}</span><span><u>Année scolaire</u> : ${esc(annee?.annee || '')}</span><span><u>Type de notes</u> : ${estCours ? 'COURS' : 'COMPOSITION (COMPO)'}</span><span><u>Effectif</u> : ${effectif.length}</span><span><u>Barème</u> : notes sur 10</span></div>
      <div class="meta">${ligneEnseignant()}<span><u>Matières</u> : ${mats.length}</span></div>
      <table class="grid"><thead><tr>
        <th style="width:4%">N°</th><th style="width:11%">Matricule</th><th style="width:22%">Prénom et nom</th><th style="width:4%">Sexe</th>
        ${mats.map(m => `<th>${esc(m.nom)}<br><span style="font-weight:600;text-transform:none;font-size:9px">coef ${coef(m)}</span></th>`).join('')}
      </tr></thead><tbody>${rows || `<tr><td colspan="${4 + mats.length}" class="c">Aucun élève inscrit</td></tr>`}</tbody></table>
      <div class="bas">${signature(e)}</div>
    </div>`;
  }

  /**
   * Structure des colonnes de notes (collège / lycée) pour chaque période retenue :
   *   cours   → mois × (O | E) puis MOYENNE COURS
   *   compo   → NOTE COMPO
   *   complet → mois × (O | E), MOYENNE COURS, NOTE COMPO
   */
  function structureColonnes(periodes, toutes, type) {
    const cours = type !== 'compo', compo = type !== 'cours', k = _f.colonnes === 'une' ? 1 : 2;
    return periodes.map(p => {
      const mois = cours ? moisDe(p, toutes) : [];
      return { p, mois, k, cours, compo, largeur: mois.length * k + (cours ? 1 : 0) + (compo ? 1 : 0) };
    });
  }

  /**
   * Largeurs des colonnes (tableau à disposition fixe) : TOUTES les cases de notes (O, E, MOY. COURS, NOTE COMPO)
   * sont écrites à la main et ont donc la MÊME largeur ; les colonnes d'identité sont resserrées au profit des notes.
   */
  function colgroup(cols) {
    const avecCours = cols.some(c => c.cours);
    const fixes = avecCours ? [2.6, 6.6, 14.4, 3.6] : [5, 14, 32, 6];
    const nbNotes = cols.reduce((n, c) => n + c.largeur, 0);
    const lNote = nbNotes ? (100 - fixes.reduce((a, b) => a + b, 0)) / nbNotes : 0;
    const w = v => `<col style="width:${v.toFixed(2)}%">`;
    return `<colgroup>${fixes.map(w).join('')}${w(lNote).repeat(nbNotes)}</colgroup>`;
  }

  function enteteGrille(cols) {
    const avecCours = cols.some(c => c.cours), oe = avecCours && cols[0].k === 2;
    const nb = avecCours ? (oe ? 3 : 2) : 2;                       // nombre de lignes d'en-tête
    const fixe = `<th rowspan="${nb}">N°</th><th rowspan="${nb}">Matricule</th>
      <th rowspan="${nb}">Prénom et nom</th><th rowspan="${nb}">Sexe</th>`;
    const l1 = cols.map(c => `<th class="grp sep" colspan="${c.largeur}">${esc(c.p.nom)}</th>`).join('');
    const l2 = cols.map(c => {
      if (!c.cours) return `<th class="moy sep" rowspan="${nb - 1}">Note compo</th>`;
      return c.mois.map((m, i) => `<th class="mois${i === 0 ? ' sep' : ''}" colspan="${c.k}">${esc(m)}</th>`).join('')
        + `<th class="moy" rowspan="${nb - 1}">Moy.<br>cours</th>`
        + (c.compo ? `<th class="moy" rowspan="${nb - 1}">Note<br>compo</th>` : '');
    }).join('');
    const l3 = oe ? cols.map(c => c.cours ? c.mois.map((_, i) => `<th class="sub${i === 0 ? ' sep' : ''}">O</th><th class="sub">E</th>`).join('') : '').join('') : '';
    return `<thead><tr>${fixe}${l1}</tr><tr>${l2}</tr>${l3 ? `<tr>${l3}</tr>` : ''}</thead>`;
  }

  function cellulesNotes(cols) {
    return cols.map(c => {
      if (!c.cours) return '<td class="c saisie sep"></td>';
      const cases = c.mois.map((_, i) => Array.from({ length: c.k }, (_, j) => `<td class="c saisie${i === 0 && j === 0 ? ' sep' : ''}"></td>`).join('')).join('');
      return cases + '<td class="c saisie moy"></td>' + (c.compo ? '<td class="c saisie moy"></td>' : '');
    }).join('');
  }

  function legende(cols, type) {
    if (type === 'compo') return '<p class="legende">NOTE COMPO : note de la composition de fin de période.</p>';
    const parts = [];
    if (cols[0]?.k === 2) parts.push('O : note de l\'évaluation ordinaire', 'E : note de l\'évaluation écrite');
    parts.push('MOY. COURS : moyenne des notes de cours de la période');
    if (type === 'complet') parts.push('NOTE COMPO : note de la composition de fin de période');
    return `<p class="legende">${parts.join(' — ')}.</p>`;
  }

  function ficheSecondaire(e, annee, classe, cat, mat, cols, effectif, type, paysage) {
    const nbNotes = cols.reduce((n, c) => n + c.largeur, 0);
    const rows = effectif.map(({ eleve }, i) => `<tr>${celluleEleve(eleve, i)}${cellulesNotes(cols)}</tr>`).join('');
    const libPeriodes = cols.length === 1 ? esc(cols[0].p.nom) : 'Année complète (' + cols.map(c => esc(c.p.court || c.p.nom)).join(', ') + ')';
    return `<div class="page fiche ${paysage ? 'fp paysage' : 'fc'}${nbNotes > 10 ? ' dense' : ''}">
      ${enteteFicheSecondaire(e)}
      <div class="meta"><span><u>Classe</u> : ${libClasseFiche(classe)}</span><span><u>Année scolaire</u> : ${esc(annee?.annee || '')}</span><span><u>Effectif</u> : ${effectif.length}</span><span><u>Barème</u> : notes sur ${esc(String(cat?.bareme || 20))}</span></div>
      <div class="meta">${ligneEnseignant()}<span><u>Type de notes</u> : ${TYPES_SEC[type].court}</span><span><u>Période</u> : ${libPeriodes}</span></div>
      <p class="info" style="text-align:center;margin-top:6px;">MATIÈRE : ${esc(mat.nom.toUpperCase())} &nbsp;&nbsp;&nbsp; Coeff ${coef(mat)}</p>
      <h1 class="bar">Fiche des notes</h1>
      <table class="grid fixe">${colgroup(cols)}${enteteGrille(cols)}
      <tbody>${rows || `<tr><td colspan="${4 + nbNotes}" class="c">Aucun élève inscrit</td></tr>`}</tbody></table>
      ${legende(cols, type)}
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
    const periodes = DB.getPeriodes(cat.id);
    let html = '', titre = '', nb = 0, paysage = true, code, periode = null, choixPeriodes = [], cols = [];
    if (primaire) {
      code = _f.type === 'cours' ? 'cours' : 'compo';
      periode = DB.periodeDeClasse(classe.id, _f.periode) || periodes[0];
      if (periode) {
        html = fichePrimaire(e, annee, classe, periode, effectif, mats, code);
        titre = `Fiche ${code === 'cours' ? 'cours' : 'composition'} ${classe.nom}${suf} ${periode.nom}`; nb = 1;
      }
    } else {
      code = typeSec();
      if (_f.periodeSec !== 'all' && !periodes.some(p => p.id === +_f.periodeSec)) _f.periodeSec = 'all';
      choixPeriodes = _f.periodeSec === 'all' ? periodes : periodes.filter(p => p.id === +_f.periodeSec);
      cols = structureColonnes(choixPeriodes, periodes, code);
      const nbNotes = cols.reduce((n, c) => n + c.largeur, 0);
      paysage = code !== 'compo' || nbNotes > 4;               // fiche de cours (O / E) : A4 paysage
      const choisies = _f.matiere === 'all' ? mats : mats.filter(m => m.cm.id === +_f.matiere);
      if (choixPeriodes.length) html = choisies.map(m => ficheSecondaire(e, annee, classe, cat, m, cols, effectif, code, paysage)).join('');
      const libP = choixPeriodes.length === 1 ? ' ' + choixPeriodes[0].nom : '';
      titre = `Fiches ${code === 'compo' ? 'compo' : code === 'cours' ? 'cours' : 'cours-compo'} ${classe.nom}${suf}${choisies.length === 1 ? ' ' + choisies[0].nom : ''}${libP}`;
      nb = choixPeriodes.length ? choisies.length : 0;
    }
    return { html, titre, primaire, code, classe, cat, periode, periodes, choixPeriodes, cols, nb, paysage, effectif: effectif.length, mats };
  }

  /* ════════════════════════════════
     ÉCRAN
  ════════════════════════════════ */
  const champ = (icone, libelle, controle, aide = '') =>
    `<label class="fn-field"><span><i class="fas ${icone}"></i> ${libelle}</span>${controle}${aide ? `<small>${aide}</small>` : ''}</label>`;
  const select = (cle, options) => `<select class="filter-select" onchange="Fiches.set('${cle}', this.value)">${options}</select>`;
  const opt = (v, l, sel) => `<option value="${esc(String(v))}" ${sel ? 'selected' : ''}>${esc(l)}</option>`;

  function panneauFiltres(doc, classes, cats) {
    const selection = [
      champ('fa-calendar', 'Année scolaire', select('annee', DB.getAnnees().map(a => opt(a.id, a.annee + (a.statut === 'ouverte' ? ' (active)' : ''), a.id === anneeId())).join(''))),
      champ('fa-chalkboard', 'Classe', select('classe', cats.map(c => { const l = classes.filter(x => x.id_categorie === c.id); return l.length
        ? `<optgroup label="${esc(c.nom)}">${l.map(x => opt(x.id, x.nom, +_f.classe === x.id)).join('')}</optgroup>` : ''; }).join(''))),
      doc && DB.getSalles({ id_classe: doc.classe.id }).length
        ? champ('fa-door-open', 'Salle', `<select class="filter-select" onchange="Fiches.set('salle', this.value)">${App.optionsSalles(anneeId(), doc.classe.id, _f.salle)}</select>`) : '',
      doc && !doc.primaire && doc.mats.length
        ? champ('fa-atom', 'Matière', select('matiere', opt('all', `Toutes les matières (${doc.mats.length})`, _f.matiere === 'all') + doc.mats.map(m => opt(m.cm.id, m.nom, +_f.matiere === m.cm.id)).join(''))) : ''
    ];
    let contenu = [];
    if (doc?.primaire) contenu = [
      champ('fa-list-check', 'Type de notes', select('type', opt('compo', 'Composition (Compo)', doc.code === 'compo') + opt('cours', 'Cours', doc.code === 'cours'))),
      champ('fa-calendar-check', 'Période', select('periode', doc.periodes.map(p => opt(p.id, p.nom, doc.periode?.id === p.id)).join('')))
    ];
    else if (doc) contenu = [
      champ('fa-list-check', 'Type de notes', select('typeSec', Object.entries(TYPES_SEC).map(([k, t]) => opt(k, t.lib, doc.code === k)).join(''))),
      champ('fa-calendar-check', 'Période', select('periodeSec', opt('all', `Toute l'année (${doc.periodes.length} période${doc.periodes.length > 1 ? 's' : ''})`, _f.periodeSec === 'all')
        + doc.periodes.map(p => opt(p.id, p.nom, +_f.periodeSec === p.id)).join(''))),
      doc.code !== 'compo' ? champ('fa-table-columns', 'Colonnes par mois', select('colonnes', Object.entries(COLONNES).map(([k, l]) => opt(k, l, _f.colonnes === k)).join(''))) : ''
    ];
    const signatures = [
      champ('fa-chalkboard-teacher', 'Enseignant(e)', `<input type="text" class="form-control" placeholder="Nom imprimé sur la fiche" value="${esc(_f.enseignant)}" onchange="Fiches.set('enseignant', this.value)">`, 'Laisser vide : ligne pointillée à compléter.'),
      champ('fa-signature', 'Signatures', select('approbateur', Object.entries(SIGNATAIRES).map(([k, l]) => opt(k, l, signataires() === k)).join('')))
    ];
    const groupe = (icone, titre, champs) => `<fieldset class="fn-group"><legend><i class="fas ${icone}"></i>${titre}</legend><div class="fn-fields">${champs.filter(Boolean).join('')}</div></fieldset>`;
    const mois = doc && !doc.primaire && doc.code !== 'compo' && doc.choixPeriodes.length ? `<div class="fn-mois">
        <div class="fn-mois-head"><i class="fas fa-calendar-days"></i> Mois évalués par période
          <small style="font-weight:400">— séparés par des virgules, ${MAX_MOIS} au maximum (mémorisés sur ce poste)</small>
          <button class="btn btn-sm btn-secondary" onclick="Fiches.retablirMois()"><i class="fas fa-rotate-left"></i> Valeurs par défaut</button></div>
        <div class="fn-fields">${doc.choixPeriodes.map(p => champ('fa-calendar', esc(p.nom),
          `<input type="text" class="form-control" value="${esc(moisDe(p, doc.periodes).join(', '))}" placeholder="${esc(moisParDefaut(p, doc.periodes).join(', '))}" onchange="Fiches.setMois(${p.id}, this.value)">`)).join('')}</div>
      </div>` : '';
    return `<div class="fn-panel">
      <div class="fn-groups">
        ${groupe('fa-filter', 'Sélection', selection)}
        ${doc ? groupe('fa-file-lines', 'Contenu de la fiche', contenu) : ''}
        ${groupe('fa-pen-nib', 'Enseignant et signatures', signatures)}
      </div>${mois}</div>`;
  }

  function resume(doc) {
    const chips = [
      ['fa-user-graduate', `${doc.effectif} élève${doc.effectif > 1 ? 's' : ''}`, !doc.effectif],
      ['fa-book', `${doc.mats.length} matière${doc.mats.length > 1 ? 's' : ''}`],
      ['fa-copy', `${doc.nb} feuille${doc.nb > 1 ? 's' : ''}`],
      ['fa-list-check', doc.primaire ? (doc.code === 'cours' ? 'Notes de cours' : 'Notes de composition') : TYPES_SEC[doc.code].lib],
      ['fa-calendar-check', doc.primaire ? (doc.periode?.nom || '—') : (doc.choixPeriodes.length === 1 ? doc.choixPeriodes[0].nom : 'Toute l\'année')],
      ['fa-file', `A4 ${doc.paysage ? 'paysage' : 'portrait'}`]
    ].map(([i, l, w]) => `<span class="fn-chip${w ? ' warn' : ''}"><i class="fas ${i}"></i>${esc(l)}</span>`).join('');
    return `<div class="card fn-summary" style="margin-bottom:1rem;">
      <div class="card-header">
        <div><div class="card-title">${libClasseFiche(doc.classe)} — ${esc(doc.cat.nom)}</div>
          <div class="card-subtitle">Modèle ${doc.primaire ? 'primaire' : 'collège / lycée'} · cases de notes vides, à remplir à la main</div>
          <div class="fn-chips">${chips}</div></div>
        <div class="fn-actions">
          <button class="btn btn-sm btn-primary" onclick="Fiches.imprimer()" title="Ouvre l'aperçu d'impression dans une nouvelle fenêtre"><i class="fas fa-print"></i> Aperçu et impression</button>
          <span class="sep-v"></span>
          <button class="btn btn-sm btn-danger" onclick="Fiches.pdf()" title="Télécharger un fichier PDF A4"><i class="fas fa-file-pdf"></i> PDF</button>
          <button class="btn btn-sm btn-success" onclick="Fiches.excel()" title="Télécharger un classeur Excel (une feuille par fiche)"><i class="fas fa-file-excel"></i> Excel</button>
        </div></div></div>`;
  }

  function apercu(doc) {
    const zooms = { fit: 'Ajuster à la largeur', '0.5': '50 %', '0.75': '75 %', '1': '100 %', '1.25': '125 %' };
    return `<div id="fn-apercu"${_f.plein ? ' class="fn-plein"' : ''}>
      <div class="fn-preview-bar"><i class="fas fa-eye"></i><strong>Aperçu avant impression</strong>
        <span>${doc.nb} page${doc.nb > 1 ? 's' : ''} · A4 ${doc.paysage ? 'paysage' : 'portrait'}</span><span class="sp"></span>
        <label>Zoom <select onchange="Fiches.set('zoom', this.value)">${Object.entries(zooms).map(([k, l]) => `<option value="${k}" ${_f.zoom === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <button onclick="Fiches.pleinEcran()"><i class="fas fa-${_f.plein ? 'compress' : 'expand'}"></i> ${_f.plein ? 'Quitter le plein écran' : 'Plein écran'}</button>
        ${_f.plein ? '<button onclick="Fiches.imprimer()"><i class="fas fa-print"></i> Imprimer</button>' : ''}
      </div>
      <div class="fiche-preview"><div class="fiche-preview-inner">${doc.html}</div></div></div>`;
  }

  /** Zoom de l'aperçu : « ajuster » calcule l'échelle d'après la largeur disponible */
  function appliquerZoom() {
    const box = document.querySelector('#fn-apercu .fiche-preview'), inner = box?.querySelector('.fiche-preview-inner');
    const page = inner?.querySelector('.page.fiche'); if (!inner || !page) return;
    inner.style.zoom = 1;
    const z = _f.zoom === 'fit' ? Math.min(1.25, Math.max(0.35, (box.clientWidth - 40) / page.offsetWidth)) : +_f.zoom || 1;
    inner.style.zoom = z;
  }

  function render() {
    const host = document.getElementById('ped-content');
    const classes = DB.getClasses(anneeId());
    if (_f.classe && !classes.some(c => c.id === +_f.classe)) _f.classe = '';
    if (!_f.classe && classes.length) _f.classe = classes[0].id;
    const doc = construire();
    const cats = DB.getCategories(anneeId());

    if (doc && doc.mats.length && _f.matiere !== 'all' && !doc.mats.some(m => m.cm.id === +_f.matiere)) { _f.matiere = 'all'; return render(); }

    const alerte = (type, icone, html) => `<div class="alert alert-${type}"><i class="fas ${icone}"></i><div>${html}</div></div>`;
    let corps;
    if (!doc) corps = alerte('warning', 'fa-exclamation-triangle', 'Aucune classe pour cette année scolaire. Créez-en une dans <strong>Paramétrage → Classes</strong>.');
    else if (!doc.mats.length) corps = alerte('warning', 'fa-exclamation-triangle', `Aucune matière n'est affectée à <strong>${esc(doc.classe.nom)}</strong>.
        Affectez-les dans <a href="#" onclick="App.navigate('parametrage','matieres','affectations');return false" style="text-decoration:underline">Paramétrage → Matières et affectations</a>.`);
    else if (!doc.periodes.length) corps = alerte('warning', 'fa-exclamation-triangle', `Aucune période (trimestre / semestre) n'est définie pour <strong>${esc(doc.cat.nom)}</strong>.
        Créez-les dans <strong>Paramétrage → Périodes</strong>.`);
    else corps = `${!doc.effectif ? alerte('info', 'fa-circle-info', 'Aucun élève inscrit dans cette sélection : la fiche sera produite sans ligne d\'élève.') : ''}
        ${resume(doc)}${apercu(doc)}`;

    host.innerHTML = `<style>${CSS}${CSS_ECRAN}</style>${panneauFiltres(doc, classes, cats)}${corps}`;
    appliquerZoom();
    if (!_lieResize) { _lieResize = true; window.addEventListener('resize', () => { if (_f.zoom === 'fit') appliquerZoom(); }); }
  }
  let _lieResize = false;

  function set(k, v) {
    if (k === 'annee') { _f.classe = ''; _f.salle = ''; _f.matiere = 'all'; _f.periodeSec = 'all'; App.changerAnneeVue(+v); return; }      // année du filtre = année sélectionnée
    _f[k] = (k === 'periode') ? +v : v;
    if (k === 'classe') { _f.matiere = 'all'; _f.salle = ''; _f.periodeSec = 'all'; }
    if (k === 'zoom') return appliquerZoom();
    render();
  }

  function setMois(id_periode, valeur) {
    const liste = lireListeMois(valeur);
    if (!liste.length) {
      delete _mois[id_periode];
      App.toast('info', 'Mois par défaut rétablis', 'La liste vide a été remplacée par les mois par défaut.');
    } else {
      if (liste.length > MAX_MOIS) App.toast('warning', 'Trop de mois', `${MAX_MOIS} mois au maximum par période : seuls les ${MAX_MOIS} premiers sont gardés.`, 5000);
      _mois[id_periode] = liste.slice(0, MAX_MOIS).join(', ');
    }
    sauverMois(); render();
  }
  function retablirMois() {
    const doc = construire();
    (doc?.choixPeriodes || []).forEach(p => delete _mois[p.id]);
    sauverMois(); render();
    App.toast('success', 'Mois rétablis', 'Les mois par défaut sont de nouveau utilisés.');
  }
  function pleinEcran() {
    _f.plein = !_f.plein; render();
    if (_f.plein) document.addEventListener('keydown', function quitter(ev) { if (ev.key === 'Escape') { document.removeEventListener('keydown', quitter); if (_f.plein) pleinEcran(); } });
  }

  /* ── Sorties : contrôles, confirmation pour les gros volumes, puis production ── */
  const sortie = (fn, verbe) => {
    const d = construire();
    if (!d) { App.toast('error', 'Aucune classe', 'Sélectionnez une classe avant de produire une fiche.'); return; }
    if (!d.mats.length) { App.toast('warning', 'Rien à produire', `Aucune matière n'est affectée à ${d.classe.nom}.`); return; }
    if (!d.nb || !d.html) { App.toast('warning', 'Rien à produire', 'Aucune période n\'est définie pour cette classe.'); return; }
    const lancer = () => { try { fn(d); } catch (err) { console.error('[Fiches]', err); App.toast('error', 'Échec de la production', err.message || 'Erreur inattendue.', 6000); } };
    const avert = [];
    if (!d.effectif) avert.push('La sélection ne contient <strong>aucun élève</strong> : les fiches seront vides.');
    if (d.nb > SEUIL_CONFIRMATION) avert.push(`<strong>${d.nb} feuilles</strong> vont être produites (une par matière).`);
    if (avert.length) return App.confirmModal('Confirmer la production', `${avert.join('<br>')}<br><br>${verbe} quand même ?`, lancer);
    lancer();
  };
  const nomFichier = t => t.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_');
  const imprimer = () => App.autoriser('notes.imprimer') && sortie(d => {
    Docs.imprimer(d.titre, d.html, CSS, { landscape: d.paysage });
    App.toast('success', 'Aperçu ouvert', `${d.nb} feuille(s) — cliquez sur « Imprimer / PDF » dans la nouvelle fenêtre.`);
  }, 'Ouvrir l\'aperçu');
  const pdf      = () => App.autoriser('notes.exporter') && sortie(d => Docs.exporterPDF(nomFichier(d.titre), d.html, CSS, { landscape: d.paysage }), 'Générer le PDF');
  const excel    = () => App.autoriser('notes.exporter') && sortie(d => Docs.exporterXLSX(nomFichier(d.titre), d.html), 'Exporter vers Excel');

  return { render, set, setMois, retablirMois, pleinEcran, imprimer, pdf, excel, construire, CSS };
})();

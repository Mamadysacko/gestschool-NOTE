/* ═══════════════════════════════════════════════════════════
   RAPPORTS SCOLAIRES (Résultats → Rapports)

   Quatre rapports, chacun en version PÉRIODIQUE (T1-T3 au primaire, S1-S2 au collège / lycée) et ANNUELLE :
     1. Liste des élèves par classe
     2. Rapport de classement par classe (moyennes, rangs, appréciations, décisions)
     3. Rapport statistique (effectifs, réussite / échec, appréciations, matières)
     4. Fiche centralisatrice (une colonne par matière, générée depuis les affectations de la classe)
   Chaque rapport commence par UNE page de garde, puis son contenu. Aucun calcul ici : tout vient de DB.calculerClasse().
   La moyenne annuelle est la moyenne des périodes DISTINCTES de la catégorie ; une période manquante rend le résultat « provisoire ».
═══════════════════════════════════════════════════════════ */

const Rapports = (() => {

  const esc = App.esc;
  const fm = Docs.fmt, pc = Docs.pct;
  const _f = { annee: null, categorie: '', niveau: '', classe: '', salle: '', periode: 1, type: 'classement', approbateur: '', date: new Date().toISOString().slice(0, 10),
    rAnnee: 'vue', rDerniere: '', rStatut: '', rDecision: '' };      // filtres propres au rapport « Retours et interruptions »

  const TYPES = [
    { id: 'liste',      label: 'Liste des élèves',       icon: 'fas fa-list-ol',          titre: 'RÉPERTOIRE DÉTAILLÉ DES ÉLÈVES' },
    { id: 'classement', label: 'Classement par classe',  icon: 'fas fa-sort-numeric-down', titre: 'RAPPORT DE CLASSEMENT PAR CLASSE' },
    { id: 'stat',       label: 'Rapport statistique',    icon: 'fas fa-chart-bar',        titre: 'RAPPORT STATISTIQUE' },
    { id: 'central',    label: 'Fiche centralisatrice',  icon: 'fas fa-table',            titre: 'FICHE CENTRALISATRICE DES NOTES' },
    { id: 'retours',    label: 'Retours et interruptions', icon: 'fas fa-undo',           titre: 'ANALYSE DES RÉINSCRIPTIONS DE RETOUR' }
  ];

  const CSS = `
    .rep .garde { page-break-after: always; break-after: page; break-inside: avoid; page-break-inside: avoid; height: 252mm; overflow: hidden; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;
      border: 5px double #1a3a6b; padding: 18mm 14mm; margin: 0 0 6mm; font-family: 'Times New Roman', serif; color: #000; }
    .rep .garde.land { height: 168mm; padding: 8mm 14mm; } .rep .garde.land hr { margin: 6mm 0; } .rep .garde.land .resp { margin-top: 8mm; } .rep .garde.land h1.titre { margin: 4mm 0 2mm; font-size: 23px; }
    .rep .garde.land img.logo { height: 28mm; margin-bottom: 4mm; }
    .rep .garde img.logo { height: 38mm; margin-bottom: 8mm; }
    .rep .page { page-break-after: always !important; break-after: page; } .rep .page:last-child { page-break-after: auto !important; break-after: auto; }
    ${Graph.CSS}
    .rep .garde .ecole { font-size: 22px; font-weight: 900; letter-spacing: 1px; color: #1a3a6b; text-transform: uppercase; }
    .rep .garde .sous { font-size: 12px; margin-top: 3mm; line-height: 1.5; }
    .rep .garde hr { width: 60%; border: 0; border-top: 2px solid #1a3a6b; margin: 12mm 0; }
    .rep .garde .annee { font-size: 16px; font-weight: 700; }
    .rep .garde h1.titre { font-size: 26px; margin: 8mm 0 4mm; letter-spacing: 1px; line-height: 1.25; }
    .rep .garde .periode { font-size: 18px; font-weight: 800; color: #c00000; text-transform: uppercase; margin-bottom: 5mm; }
    .rep .garde .portee { font-size: 14px; line-height: 1.6; }
    .rep .garde .resp { margin-top: 22mm; font-size: 13px; }
    .rep .garde .resp .fn { font-weight: 700; text-transform: uppercase; }
    .rep .garde .gen { margin-top: 10mm; font-size: 11px; color: #444; }
    .rep .pfoot { margin-top: 8px; padding-top: 3px; border-top: 1px solid #888; font: 9px Arial, sans-serif; color: #444; display: flex; justify-content: space-between; }
    .rep table.grid td.l { text-align: left; } .rep .prov { color: #c00000; font-weight: 700; }
    .rep .note { font: italic 10px Arial, sans-serif; margin: 2px 0 6px; }
    .rep .student-grid { table-layout: fixed; font-size: 9px; }
    .rep .student-grid th, .rep .student-grid td { padding: 2px 4px; vertical-align: top; overflow-wrap: anywhere; }
    .rep .student-section { text-align: left; margin: 10px 0 4px; font: 700 11px Arial, sans-serif; }
    @page { @bottom-right { content: 'Page ' counter(page) ' / ' counter(pages); font: 9px Arial; } }`;

  /* ── filtres ── */
  const anneeId = () => { if (!_f.annee || _f._vue !== DB.getAnneeVue()?.id) { _f._vue = DB.getAnneeVue()?.id; _f.annee = _f._vue || DB.getAnnees()[0]?.id || null; } return +_f.annee; };
  const niveauDe = c => { const m = /(\d+)/.exec(c.nom); return m ? +m[1] : null; };
  /* ── salles : le filtre « Salle » restreint élèves, résultats et statistiques ; les matières restent celles de la classe ── */
  const salleF = () => _f.salle && _f.salle !== 'aucune' ? DB.getSalleById(+_f.salle) : null;
  const sf = () => _f.salle || undefined;
  const dansSalle = r => !_f.salle || (_f.salle === 'aucune' ? !r.id_salle : r.id_salle === +_f.salle);
  const lib = c => c.nom + (salleF()?.id_classe === c.id ? ' — ' + salleF().nom : _f.salle === 'aucune' ? ' (sans salle)' : '');
  const effectifF = (cl, id_annee) => DB.getEffectif(cl.id, id_annee, sf());
  /** Résultats d'une période restreints à la salle (effectif, moyenne de la classe, extrêmes recalculés) */
  function filtrerPer(per) {
    if (!_f.salle || !per) return per;
    const el = per.eleves.filter(dansSalle), v = el.map(e => e.moyenne_generale).filter(x => x !== null);
    return { ...per, eleves: el, effectif: el.length, avec_resultat: v.length, moyenne_classe: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, max: v.length ? Math.max(...v) : null, min: v.length ? Math.min(...v) : null };
  }
  const periodeF = (id_classe, id_annee, id_periode) => filtrerPer(DB.calculerPeriode(id_classe, id_annee, id_periode));
  function calcF(id_classe, id_annee) {
    const c = DB.calculerClasse(id_classe, id_annee); if (!_f.salle || !c) return c;
    const periodes = {}; Object.keys(c.periodes).forEach(k => { periodes[k] = filtrerPer(c.periodes[k]); });
    return { ...c, periodes, annuel: c.annuel.filter(dansSalle) };
  }
  /** Effectifs par salle d'une classe (le niveau, puis chaque salle) */
  function effectifsSalles(cl, id_annee) {
    const ss = DB.getSalles({ id_classe: cl.id }); if (!ss.length || _f.salle) return '';
    const sans = DB.getNbInscrits(cl.id, id_annee, 'aucune');
    return ' — ' + ss.map(x => `${esc(x.nom)} : <b>${DB.getNbInscrits(cl.id, id_annee, x.id)}</b>`).join(' · ') + (sans ? ` · sans salle : <b>${sans}</b>` : '');
  }
  const periodeDe = (cl, numero) => DB.getPeriodes(cl.id_categorie).find(p => p.numero === numero) || null;
  const annuel = () => +_f.periode === 0;

  function classesBase() { return DB.getClasses(anneeId()).filter(c => !_f.categorie || c.id_categorie === +_f.categorie); }
  function classesFiltrees() {
    return classesBase().filter(c => (!_f.niveau || niveauDe(c) === +_f.niveau) && (!salleF() || salleF().id_classe === c.id) && (!_f.classe || c.id === +_f.classe))
      .sort((a, b) => a.id_categorie - b.id_categorie || (niveauDe(a) ?? 99) - (niveauDe(b) ?? 99) || lib(a).localeCompare(lib(b), 'fr'));
  }

  function render() {
    const host = document.getElementById('res-content');
    if (!DB.getAnnees().length) {
      host.innerHTML = `<div class="gs-vide"><div class="gs-vide-icone"><i class="fas fa-print"></i></div><h3>Aucune donnée à analyser</h3>
        <p>Les rapports apparaîtront dès qu'une année scolaire, des classes et des élèves seront enregistrés.</p></div>`;
      return;
    }
    const ecole = DB.getEcole();
    const base = classesBase();
    const niveaux = [...new Set(base.map(niveauDe).filter(v => v !== null))].sort((a, b) => a - b);
    if (_f.salle && _f.salle !== 'aucune' && !base.some(c => c.id === salleF()?.id_classe)) _f.salle = '';
    if (_f.salle === 'aucune' && !_f.classe) _f.salle = '';
    const salles = _f.classe ? DB.getSalles({ id_classe: +_f.classe }) : DB.getSalles({ id_annee: anneeId() }).filter(x => base.some(c => c.id === x.id_classe));
    if (_f.categorie && !DB.getCategories(anneeId()).some(c => c.id === +_f.categorie)) { _f.categorie = ''; _f.classe = ''; _f.niveau = ''; }
    const groupes = DB.getPeriodesParNumero(_f.categorie ? +_f.categorie : null, anneeId());
    if (!annuel() && !groupes.some(g => g.numero === +_f.periode)) _f.periode = groupes[0]?.numero ?? 0;
    if (_f.classe && !classesFiltrees().some(c => c.id === +_f.classe)) _f.classe = '';
    const doc = construire();
    const pStat = perimetre(classesFiltrees().filter(c => annuel() || periodeDe(c, +_f.periode)));
    if (!['retours', 'liste'].includes(_f.type)) setTimeout(() => Statuts.demander(pStat), 150);

    host.innerHTML = `
      <div class="filter-bar">
        <label><i class="fas fa-school"></i> Établissement
          <select class="filter-select" disabled><option>${esc(ecole.nom || '')}</option></select></label>
        <label><i class="fas fa-calendar"></i> Année scolaire
          <select class="filter-select" onchange="Rapports.set('annee', this.value)">${DB.getAnnees().map(a => `<option value="${a.id}" ${a.id === anneeId() ? 'selected' : ''}>${a.annee}${a.statut === 'ouverte' ? ' (active)' : ''}</option>`).join('')}</select></label>
        <label><i class="fas fa-layer-group"></i> Catégorie
          <select class="filter-select" onchange="Rapports.set('categorie', this.value)"><option value="">Toutes</option>${DB.getCategories(anneeId()).map(c => `<option value="${c.id}" ${+_f.categorie === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select></label>
        ${niveaux.length > 1 ? `<label><i class="fas fa-stairs"></i> Niveau
          <select class="filter-select" onchange="Rapports.set('niveau', this.value)"><option value="">Tous</option>${niveaux.map(n => `<option value="${n}" ${+_f.niveau === n ? 'selected' : ''}>${n}${n === 1 ? 'ère' : 'ème'}</option>`).join('')}</select></label>` : ''}
        <label><i class="fas fa-chalkboard"></i> Classe
          <select class="filter-select" onchange="Rapports.set('classe', this.value)"><option value="">Toutes les classes</option>${classesFiltrees().map(c => `<option value="${c.id}" ${+_f.classe === c.id ? 'selected' : ''}>${esc(lib(c))}</option>`).join('')}</select></label>
        ${salles.length ? `<label><i class="fas fa-door-open"></i> Salle
          <select class="filter-select" onchange="Rapports.set('salle', this.value)">${App.optionsSalles(anneeId(), _f.classe ? +_f.classe : null, _f.salle)}</select></label>` : ''}
        ${_f.type === 'retours' ? filtresRetours() : _f.type === 'liste' ? '' : `<label><i class="fas fa-calendar-check"></i> Période
          <select class="filter-select" onchange="Rapports.set('periode', this.value)">
            ${groupes.map(g => `<option value="${g.numero}" ${!annuel() && +_f.periode === g.numero ? 'selected' : ''}>${esc(g.nom)}</option>`).join('')}
            <option value="0" ${annuel() ? 'selected' : ''}>Année entière (rapport annuel)</option></select></label>`}
        <label><i class="fas fa-signature"></i> Approbation
          <select class="filter-select" onchange="Rapports.set('approbateur', this.value)">${Docs.optionsApprobation(_f.approbateur)}</select></label>
        <label><i class="fas fa-calendar-day"></i> Date d'édition
          <input type="date" class="form-control" style="padding:.35rem .5rem" value="${_f.date}" onchange="Rapports.set('date', this.value)"></label>
      </div>
      <div class="card" style="margin-bottom:1rem;padding:.6rem .9rem;">
        <div style="display:flex;flex-wrap:wrap;gap:.6rem;align-items:center">
          ${TYPES.map(t => `<button class="btn btn-sm ${t.id === _f.type ? 'btn-primary' : 'btn-secondary'}" onclick="Rapports.set('type','${t.id}')"><i class="${t.icon}"></i> ${t.label}</button>`).join('')}
          <span style="flex:1"></span>
          ${DB.peut('rapports.imprimer') ? `<button class="btn btn-sm btn-success" onclick="Rapports.imprimer()"><i class="fas fa-print"></i> Imprimer</button>` : ''}
          ${DB.peut('rapports.exporter') ? `<button class="btn btn-sm btn-danger" onclick="Rapports.exporter('pdf')"><i class="fas fa-file-pdf"></i> PDF</button>
          <button class="btn btn-sm btn-primary" onclick="Rapports.exporter('xlsx')"><i class="fas fa-file-excel"></i> Excel</button>
          <button class="btn btn-sm btn-secondary" onclick="Rapports.exporter('doc')"><i class="fas fa-file-word"></i> Word</button>
          <button class="btn btn-sm btn-secondary" onclick="Rapports.exporter('csv')"><i class="fas fa-file-csv"></i> CSV</button>` : ''}
        </div></div>
      ${_f.type === 'liste' ? `<div class="alert alert-info" style="margin-bottom:.75rem"><i class="fas fa-info-circle"></i><div><strong>Mode d'emploi :</strong> choisissez l'année puis, au besoin, une catégorie, une classe et une salle. Le répertoire présente l'identité, la scolarité et les coordonnées disponibles. Depuis le répertoire, les filtres de classe et de salle sont repris ; la recherche textuelle et le filtre de sexe ne sont pas appliqués au rapport. Vérifiez les filtres avant impression ou export ; les informations personnelles sont à usage administratif.</div></div>` : ''}
      ${['retours', 'liste'].includes(_f.type) ? '' : Statuts.barre(pStat)}
      ${doc.avertissements.map(a => `<div class="alert alert-warning" style="margin-bottom:.6rem"><i class="fas fa-exclamation-triangle"></i><div>${a}</div></div>`).join('')}
      <style>${Docs.REPORT_CSS}${CSS}</style>
      <div style="overflow:auto;border:1px solid var(--border);border-radius:var(--radius-sm)"><div class="rep" id="rapport-zone">${doc.cover}${doc.body}</div></div>`;
  }

  function set(k, v) {
    if (k === 'annee') { _f.classe = ''; _f.niveau = ''; _f.salle = ''; _f.categorie = ''; App.changerAnneeVue(+v); return; }   // année du filtre = année sélectionnée
    _f[k] = ['periode', 'niveau'].includes(k) ? (v === '' ? '' : +v) : v;
    if (k === 'categorie') { _f.niveau = ''; _f.classe = ''; _f.salle = ''; }
    if (k === 'niveau') { _f.classe = ''; _f.salle = ''; }
    if (k === 'classe') _f.salle = '';
    App.busy('Génération du rapport…', render);
  }

  /* ── briques communes ── */
  let _mention = '';
  const pfoot = (titre, annee, per) => `<div class="pfoot"><span>${esc(DB.getEcole().nom || '')}</span><span>${esc(titre)} — ${esc(per)}${_mention ? ' — ' + esc(_mention) : ''}</span><span>Année scolaire ${esc(annee.annee)}</span></div>`;
  const periodeLabel = classes => annuel() ? 'Rapport annuel'
    : [...new Set(classes.map(c => periodeDe(c, +_f.periode)?.nom).filter(Boolean))].join(' / ');

  function pageGarde(type, annee, classes, perLabel, paysage) {
    const e = DB.getEcole();
    const cats = [...new Set(classes.map(c => DB.getCategorieById(c.id_categorie)?.nom))].filter(Boolean);
    const titre = TYPES.find(t => t.id === type).titre;
    const generee = new Date().toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
    return `<div class="page garde${paysage ? ' land' : ''}">
      ${e.logo ? `<img class="logo" src="${e.logo}" alt="">` : ''}
      <div class="ecole">${esc(e.nom || '')}</div>
      <div class="sous">${esc([e.adresse, e.quartier, e.ville].filter(Boolean).join(', '))}<br>${esc(e.telephone || '')}${e.email ? ' — ' + esc(e.email) : ''}</div>
      <hr>
      <div class="annee">Année scolaire ${esc(annee.annee)}</div>
      <h1 class="titre">${esc(titre)}</h1>
      <div class="periode">${esc(perLabel)}</div>
      ${_mention ? `<div class="statut-doc" style="font-weight:700;letter-spacing:.5px;margin-top:6px;color:${/DÉFINITIFS/.test(_mention) && !/PARTIEL/.test(_mention) ? '#15803d' : '#b45309'}">${esc(_mention)}</div>` : ''}
      <div class="portee"><b>Catégorie :</b> ${esc(cats.join(', ') || '—')}<br>
        <b>${classes.length > 1 ? 'Classes' : 'Classe'} :</b> ${esc(classes.length > 6 ? classes.length + ' classes' : classes.map(lib).join(', ') || '—')}</div>
      <div class="resp"><span class="fn">Le Directeur des Études</span><br><br><br>${esc(e.directeur_etudes || '')}</div>
      <div class="gen">Document généré le ${esc(generee)} · Édition du ${esc(Docs.isoToFr(_f.date))}</div>
    </div>`;
  }

  /** Périmètre des résultats provisoires / définitifs du rapport affiché */
  function perimetre(classes) {
    const items = classes.map(c => ({ id_classe: c.id, id_periode: annuel() ? 0 : periodeDe(c, +_f.periode)?.id })).filter(i => i.id_periode !== undefined);
    return { id_annee: anneeId(), titre: (classes.length === 1 ? lib(classes[0]) : classes.length + ' classes') + ' — ' + (annuel() ? 'année scolaire' : periodeLabel(classes)), items };
  }
  const entete = () => Docs.enteteRapport(DB.getEcole(), DB.getAnneeById(anneeId()));
  const sign = () => Docs.blocSignatures(DB.getEcole(), _f.date, { approbateur: _f.approbateur });
  const tri = (a, b) => (a.rang || 999) - (b.rang || 999) || a.eleve.nom.localeCompare(b.eleve.nom, 'fr');
  const moyAnn = arr => arr.length && arr.every(v => v !== null && v !== undefined) ? arr.reduce((x, y) => x + y, 0) / arr.length : null;

  /** Données annuelles consolidées d'une classe : une entrée par élève, valeurs par période DISTINCTE de la catégorie */
  function donneesAnnuelles(cl) {
    const calc = calcF(cl.id, anneeId());
    const plist = calc.liste_periodes;
    const dernier = calc.periodes[plist[plist.length - 1].id];
    const lignes = calc.annuel.map(a => {
      const parPer = plist.map(p => calc.periodes[p.id].eleves.find(x => x.id_inscription === a.id_inscription));
      const mat = dernier.matieres.map(cm => ({ cm, moy: moyAnn(parPer.map(r => r?.matieres[cm.id]?.moyenne)) }));
      const total = mat.every(m => m.moy !== null) ? mat.reduce((s, m) => s + m.moy * m.cm.coefficient, 0) : null;
      return { a, parPer, mat, total };
    });
    return { calc, plist, dernier, lignes, cat: calc.categorie, bareme: calc.categorie.bareme, seuil: calc.categorie.seuil };
  }
  const reussi = (v, seuil) => v !== null && v !== undefined && DB.round(v, 6) >= seuil;
  const typeNom = t => t.code === 'cours' ? 'MOYENNE COURS' : t.code === 'compo' ? 'MOYENNE COMPO' : t.nom.toUpperCase();

  /* ════════ GRAPHIQUES ════════ */
  const grille = (...c) => { const l = c.filter(Boolean); return l.length ? `<div class="gr-grid">${l.join('')}</div>` : ''; };
  const pctB = (v, b) => v === null || v === undefined || !b ? null : Math.round(v / b * 1000) / 10;
  const moyenneDe = a => { const v = a.filter(x => x !== null && x !== undefined); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const ageDe = e => { if (!e.date_naissance) return null; const d = new Date(e.date_naissance); if (isNaN(d)) return null; const n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--; return a >= 0 && a < 40 ? a : null; };
  const titreGr = t => `<h2 class="gr-t">${esc(t)}</h2>`;

  function grListe(cl, eff) {
    if (!eff.length) return '';
    const F = eff.filter(x => x.eleve.sexe === 'F').length, ages = {};
    eff.forEach(x => { const a = ageDe(x.eleve); if (a !== null) ages[a] = (ages[a] || 0) + 1; });
    const ks = Object.keys(ages).map(Number).sort((a, b) => a - b);
    return titreGr('Analyse graphique — ' + lib(cl)) + grille(
      Graph.donut({ titre: 'Répartition garçons / filles', parts: [{ label: 'Garçons', valeur: eff.length - F, couleur: '#2563eb' }, { label: 'Filles', valeur: F, couleur: '#db2777' }] }),
      ks.length ? Graph.barres({ titre: 'Répartition des élèves par âge', labels: ks.map(k => k + ' ans'), series: [{ nom: 'Élèves', valeurs: ks.map(k => ages[k]) }] }) : '');
  }
  /** Les trois premiers d'une classe (rang compétition : tous les ex æquo sont conservés ; ordre : moyenne de composition, puis alphabétique) */
  function premiersClasse(notes) {
    return notes.filter(r => r.rang && r.rang <= 3)
      .sort((a, b) => a.rang - b.rang || ((b.moy_compo ?? -1) - (a.moy_compo ?? -1)) || (a.eleve.nom + a.eleve.prenom).localeCompare(b.eleve.nom + b.eleve.prenom, 'fr'))
      .map(r => ({ r, rangTxt: (r.rang === 1 ? '1er' : r.rang + 'e') + (notes.filter(x => x.rang === r.rang).length > 1 ? ' ex æquo' : '') }));
  }
  function grClassementP(per, rows) {
    const notes = rows.filter(r => r.moyenne_generale !== null), ok = notes.filter(r => reussi(r.moyenne_generale, per.seuil)).length;
    return titreGr('Analyse graphique — ' + lib(per.classe)) + grille(
      Graph.histogramme({ titre: 'Répartition des moyennes générales', valeurs: notes.map(r => r.moyenne_generale), bareme: per.bareme }),
      Graph.donut({ titre: 'Réussite à la période', parts: [{ label: 'Moyenne atteinte', valeur: ok, couleur: '#16a34a' }, { label: 'Sous la moyenne', valeur: notes.length - ok, couleur: '#dc2626' }] }),
      Graph.barresH({ titre: 'Trois premiers de la classe', items: premiersClasse(notes).map(p => ({ label: p.rangTxt + ' · ' + p.r.eleve.prenom + ' ' + String(p.r.eleve.nom).toUpperCase(), valeur: Math.round(p.r.moyenne_generale * 100) / 100 })), max: per.bareme }));
  }
  function grClassementA(d, rows, moyCl, cl) {
    const notes = d.lignes.filter(l => l.a.moyenne !== null);
    const dec = c => d.lignes.filter(l => l.a.complet && l.a.decision?.code === c).length;
    return titreGr('Analyse graphique — ' + lib(cl)) + grille(
      Graph.ligne({ titre: 'Évolution de la moyenne de la classe', labels: [...d.plist.map(p => p.nom), 'Annuelle'], series: [{ nom: 'Moyenne de la classe', valeurs: [...d.plist.map(p => d.calc.periodes[p.id].moyenne_classe), moyCl].map(v => v === null ? null : Math.round(v * 100) / 100) }], max: d.bareme }),
      Graph.histogramme({ titre: 'Répartition des moyennes annuelles', valeurs: notes.map(l => l.a.moyenne), bareme: d.bareme }),
      Graph.donut({ titre: 'Décisions proposées', parts: [{ label: 'Passage', valeur: dec('passage'), couleur: '#16a34a' }, { label: 'Passage avec révision', valeur: dec('passage_revision'), couleur: '#f59e0b' }, { label: 'Redoublement', valeur: dec('redoublement'), couleur: '#dc2626' }, { label: 'Résultats incomplets', valeur: d.lignes.filter(l => !l.a.complet).length, couleur: '#9ca3af' }] }));
  }
  function grCentral(cl, mats, lignes, bareme) {
    const notes = lignes.filter(l => l.moy !== null);
    return titreGr('Analyse graphique — ' + lib(cl)) + grille(
      Graph.barres({ titre: 'Moyenne de la classe par matière (sur ' + bareme + ')', labels: mats.map(m => m.nom), series: [{ nom: 'Moyenne', valeurs: mats.map((m, k) => { const v = lignes.map(l => l.mat[k]).filter(x => x !== null); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length * 100) / 100 : null; }) }], max: bareme }),
      Graph.histogramme({ titre: 'Répartition des moyennes générales', valeurs: notes.map(l => l.moy), bareme }));
  }
  /** Synthèse comparant les classes (une seule page, uniquement s'il y a plusieurs classes) */
  function syntheseClasses(classes, annee, perLabel, titreRapport) {
    if (classes.length < 2) return '';
    const L = classes.map(cl => {
      if (annuel()) { const d = donneesAnnuelles(cl), v = d.lignes.map(l => l.a.moyenne).filter(x => x !== null);
        return { nom: lib(cl), bareme: d.bareme, moy: moyenneDe(v), ok: v.filter(x => reussi(x, d.seuil)).length, n: v.length }; }
      const per = periodeF(cl.id, annee.id, periodeDe(cl, +_f.periode).id), v = per.eleves.map(e => e.moyenne_generale).filter(x => x !== null);
      return { nom: lib(cl), bareme: per.bareme, moy: per.moyenne_classe, ok: v.filter(x => reussi(x, per.seuil)).length, n: v.length };
    });
    return `<div class="page">${entete()}<h1>Synthèse graphique — ${esc(titreRapport)}</h1><p class="sub">Année scolaire ${annee.annee} — ${esc(perLabel)} — comparaison des ${classes.length} classes</p>
      ${grille(
        Graph.barres({ titre: 'Moyenne de la classe (en % du barème)', labels: L.map(x => x.nom), series: [{ nom: 'Moyenne', valeurs: L.map(x => pctB(x.moy, x.bareme)) }], max: 100, suffixe: '%' }),
        Graph.barres({ titre: 'Réussite et échec (en %)', labels: L.map(x => x.nom), series: [{ nom: 'Réussite', valeurs: L.map(x => x.n ? Math.round(x.ok / x.n * 100) : null), couleur: '#16a34a' }, { nom: 'Échec', valeurs: L.map(x => x.n ? Math.round((x.n - x.ok) / x.n * 100) : null), couleur: '#dc2626' }], max: 100, suffixe: '%' }),
        Graph.barres({ titre: 'Effectif noté par classe', labels: L.map(x => x.nom), series: [{ nom: 'Élèves notés', valeurs: L.map(x => x.n) }] }))}
      ${sign()}${pfoot('Synthèse graphique', annee, perLabel)}</div>`;
  }
  function syntheseListe(classes, annee, perLabel) {
    if (classes.length < 2) return '';
    const eff = classes.map(cl => effectifF(cl, annee.id)), F = eff.map(l => l.filter(x => x.eleve.sexe === 'F').length);
    return `<div class="page">${entete()}<h1>Synthèse graphique — Effectifs</h1><p class="sub">Année scolaire ${annee.annee} — ${classes.length} classes</p>
      ${grille(
        Graph.barres({ titre: 'Garçons et filles par classe', labels: classes.map(lib), series: [{ nom: 'Garçons', valeurs: eff.map((l, i) => l.length - F[i]), couleur: '#2563eb' }, { nom: 'Filles', valeurs: F, couleur: '#db2777' }] }),
        Graph.donut({ titre: 'Effectif total par catégorie', parts: DB.getCategories(anneeId()).map((c, i) => ({ label: c.nom, valeur: classes.reduce((s, cl, k) => s + (cl.id_categorie === c.id ? eff[k].length : 0), 0), couleur: Graph.PAL[i] })) }))}
      ${sign()}${pfoot('Synthèse graphique', annee, perLabel)}</div>`;
  }

  /* ════════ 1 · LISTE DES ÉLÈVES ════════ */
  function rapportListe(classes, annee, perLabel) {
    const csv = [];
    const ligneCsv = (e, inscription, numero, classe, salle, statut) => ({
      numero, matricule: e.matricule || '', prenom: e.prenom || '', nom: e.nom || '',
      sexe: e.sexe === 'F' ? 'Féminin' : e.sexe === 'M' ? 'Masculin' : '',
      date_naissance: e.date_naissance || '', lieu_naissance: e.lieu_naissance || '',
      categorie: classe ? DB.getCategorieById(classe.id_categorie)?.nom || '' : '',
      classe: classe?.nom || '', salle: salle?.nom || '', statut_eleve: e.actif ? 'Actif' : 'Archivé',
      statut_inscription: statut, date_inscription: inscription?.date_inscription ? Docs.isoToFr(inscription.date_inscription.slice(0, 10)) : '',
      parent_tuteur: e.nom_parent || '', telephone_parent: e.telephone_parent || '',
      nom_pere: e.nom_pere || '', nom_mere: e.nom_mere || '', adresse: e.adresse || ''
    });
    const contact = e => [e.nom_pere && `Père : ${e.nom_pere}`, e.nom_mere && `Mère : ${e.nom_mere}`].filter(Boolean).join(' · ') || '—';
    const naissance = e => [e.date_naissance ? Docs.isoToFr(e.date_naissance) : '', e.lieu_naissance || ''].filter(Boolean).join(' · ') || '—';
    let body = classes.map(cl => {
      const cat = DB.getCategorieById(cl.id_categorie), eff = effectifF(cl, annee.id), F = eff.filter(x => x.eleve.sexe === 'F').length;
      eff.forEach((x, i) => csv.push(ligneCsv(x.eleve, x.inscription, i + 1, cl, x.salle,
        ({ inscrit: 'Inscrit', termine: 'Terminé', transfere: 'Transféré', abandon: 'Abandon' })[x.inscription.statut] || x.inscription.statut || '')));
      return `<div class="page">${entete()}
        <h1>Liste des élèves — ${esc(lib(cl))} (${esc(cat.nom)})</h1>
        <p class="sub">Année scolaire ${esc(annee.annee)} — Effectif : <b>${eff.length}</b> (garçons ${eff.length - F}, filles ${F})${effectifsSalles(cl, annee.id)}</p>
        <div class="student-section">1. Identité et scolarité</div>
        <table class="grid student-grid"><thead><tr><th>N°</th><th>Matricule</th><th>Nom et prénoms</th><th>Sexe</th><th>Date et lieu de naissance</th><th>Classe / salle</th><th>Statut et date d'inscription</th></tr></thead>
        <tbody>${eff.map((x, i) => `<tr><td class="c">${i + 1}</td><td>${esc(x.eleve.matricule || '—')}</td>
          <td><b>${esc(String(x.eleve.nom || '').toUpperCase())}</b> ${esc(x.eleve.prenom || '')}</td><td class="c">${x.eleve.sexe === 'F' ? 'Féminin' : x.eleve.sexe === 'M' ? 'Masculin' : '—'}</td>
          <td>${esc(naissance(x.eleve))}</td><td>${esc(cl.nom + (x.salle ? ' — ' + x.salle.nom : ''))}</td>
          <td>${esc(({ inscrit: 'Inscrit', termine: 'Terminé', transfere: 'Transféré', abandon: 'Abandon' })[x.inscription.statut] || x.inscription.statut || '—')} · ${x.inscription.date_inscription ? Docs.isoToFr(x.inscription.date_inscription.slice(0, 10)) : 'date non renseignée'}</td></tr>`).join('') || '<tr><td colspan="7" class="c">Aucun élève inscrit</td></tr>'}</tbody></table>
        <div class="student-section">2. Coordonnées de la famille et adresse</div>
        <table class="grid student-grid"><thead><tr><th>N°</th><th>Élève</th><th>Parent / tuteur</th><th>Téléphone du responsable</th><th>Parents</th><th>Adresse</th></tr></thead>
        <tbody>${eff.map((x, i) => `<tr><td class="c">${i + 1}</td><td>${esc(x.eleve.prenom || '')} ${esc(x.eleve.nom || '')}</td>
          <td>${esc(x.eleve.nom_parent || '—')}</td><td>${esc(x.eleve.telephone_parent || '—')}</td>
          <td>${esc(contact(x.eleve))}</td><td>${esc(x.eleve.adresse || '—')}</td></tr>`).join('') || '<tr><td colspan="6" class="c">Aucun contact renseigné</td></tr>'}</tbody></table>
        ${grListe(cl, eff)}
        ${sign()}${pfoot('Liste des élèves', annee, perLabel)}</div>`;
    }).join('');
    const inscritsAnnee = new Set(classes.flatMap(cl => DB.getEffectif(cl.id, annee.id).map(x => x.eleve.id)));
    const sansInscription = !_f.classe && !_f.categorie && !_f.niveau && !_f.salle
      ? DB.getEleves(1).filter(e => !inscritsAnnee.has(e.id))
        .sort((a, b) => (a.nom + a.prenom).localeCompare(b.nom + b.prenom, 'fr'))
      : [];
    if (sansInscription.length) {
      sansInscription.forEach((e, i) => csv.push(ligneCsv(e, null, i + 1, null, null, 'Hors effectif de l’année')));
      const rows = sansInscription.map((e, i) => `<tr><td class="c">${i + 1}</td><td>${esc(e.matricule || '—')}</td>
        <td><b>${esc(String(e.nom || '').toUpperCase())}</b> ${esc(e.prenom || '')}</td><td>${esc(e.sexe === 'F' ? 'Féminin' : e.sexe === 'M' ? 'Masculin' : '—')}</td>
        <td>${esc(naissance(e))}</td><td>${esc(e.nom_parent || '—')}<br>${esc(e.telephone_parent || '—')}</td><td>${esc(e.adresse || '—')}</td></tr>`).join('');
      body += `<div class="page">${entete()}<h1>Dossiers actifs hors effectif</h1>
        <p class="sub">Année scolaire ${esc(annee.annee)} — ${sansInscription.length} dossier(s) actif(s) sans inscription comptée dans l'effectif de l'année affichée. Vérifiez leur situation auprès du secrétariat.</p>
        <table class="grid student-grid"><thead><tr><th>N°</th><th>Matricule</th><th>Nom et prénoms</th><th>Sexe</th><th>Date et lieu de naissance</th><th>Parent / téléphone</th><th>Adresse</th></tr></thead><tbody>${rows}</tbody></table>
        ${sign()}${pfoot('Dossiers actifs hors effectif', annee, perLabel)}</div>`;
    }
    return { body: body + syntheseListe(classes, annee, perLabel), csv, paysage: true };
  }

  /* ════════ 2 · CLASSEMENT ════════ */
  function rapportClassement(classes, annee, perLabel) {
    const csv = [];
    const body = classes.map(cl => {
      if (annuel()) {
        const d = donneesAnnuelles(cl);
        const rows = d.lignes.slice().sort((x, y) => tri(x.a, y.a));
        const moys = d.lignes.map(l => l.a.moyenne).filter(v => v !== null);
        const moyCl = moys.length ? moys.reduce((s, v) => s + v, 0) / moys.length : null;
        const heads = d.plist.map(p => p.nom.toUpperCase());
        rows.forEach((l, i) => { const o = { classe: lib(cl), numero: i + 1, nom_prenoms: `${l.a.eleve.nom} ${l.a.eleve.prenom}` };
          d.plist.forEach((p, k) => { o[p.court] = fm(l.parPer[k]?.moyenne_generale); }); o.moyenne_annuelle = fm(l.a.moyenne); o.rang = l.a.rang ? DB.rangLabel(l.a.rang) : '';
          o.appreciation = l.a.moyenne === null ? '' : l.a.appreciation; o.decision = l.a.complet ? l.a.decision?.libelle : 'Résultats incomplets'; csv.push(o); });
        return `<div class="page">${entete()}
          <h1>Classement annuel — ${esc(lib(cl))}</h1>
          <p class="sub">Année scolaire ${annee.annee} — Effectif : <b>${rows.length}</b> — Moyenne annuelle de la classe : <b>${fm(moyCl)}</b> / ${d.bareme}</p>
          <table class="grid"><thead><tr><th>N°</th><th>Nom et prénoms</th>${heads.map(h => `<th>${esc(h)}</th>`).join('')}<th>MOYENNE ANNUELLE</th><th>RANG ANNUEL</th><th>APPRÉCIATION</th><th>DÉCISION DE PASSAGE</th></tr></thead>
          <tbody>${rows.map((l, i) => `<tr><td class="c">${i + 1}</td><td class="l">${esc(String(l.a.eleve.nom).toUpperCase())} ${esc(l.a.eleve.prenom)}</td>
            ${l.parPer.map(r => `<td class="c">${r?.moyenne_generale == null ? '' : fm(r.moyenne_generale)}</td>`).join('')}
            <td class="c"><b>${l.a.moyenne === null ? '' : fm(l.a.moyenne)}</b>${l.a.complet ? '' : '<span class="prov">*</span>'}</td><td class="c">${l.a.rang ? DB.rangLabel(l.a.rang) : ''}</td>
            <td class="l">${l.a.moyenne === null ? '' : esc(l.a.appreciation)}</td><td class="l">${l.a.complet ? esc(l.a.decision?.libelle || '') : '<span class="prov">Résultats incomplets</span>'}</td></tr>`).join('') || `<tr><td colspan="${6 + heads.length}" class="c">Aucun élève</td></tr>`}</tbody></table>
          <p class="note"><span class="prov">*</span> Résultat provisoire : toutes les périodes ne sont pas complètes. La décision n'est qu'une proposition, soumise à l'approbation de la direction.</p>
          ${grClassementA(d, rows, moyCl, cl)}
          ${sign()}${pfoot('Classement annuel', annee, perLabel)}</div>`;
      }
      const per = periodeF(cl.id, annee.id, periodeDe(cl, +_f.periode).id);
      const rows = per.eleves.slice().sort(tri);
      rows.forEach((r, i) => { const o = { classe: lib(cl), numero: i + 1, nom_prenoms: `${r.eleve.nom} ${r.eleve.prenom}` };
        per.types.forEach(t => { o[typeNom(t)] = fm(r.moy_types[t.id]); }); o.moyenne_generale = fm(r.moyenne_generale); o.rang = r.rang ? DB.rangLabel(r.rang) : '';
        o.appreciation = r.moyenne_generale === null ? '' : r.appreciation; csv.push(o); });
      return `<div class="page">${entete()}
        <h1>Classement du ${esc(per.periode.nom.toLowerCase())} — ${esc(lib(cl))}</h1>
        <p class="sub">Année scolaire ${annee.annee} — Effectif : <b>${rows.length}</b> — Moyenne de la classe : <b>${fm(per.moyenne_classe)}</b> / ${per.bareme}</p>
        <table class="grid"><thead><tr><th>N°</th><th>Nom et prénoms</th>${per.types.map(t => `<th>${esc(typeNom(t))}</th>`).join('')}<th>MOYENNE GÉNÉRALE</th><th>RANG</th><th>APPRÉCIATION</th><th>DÉCISION</th></tr></thead>
        <tbody>${rows.map((r, i) => `<tr><td class="c">${i + 1}</td><td class="l">${esc(String(r.eleve.nom).toUpperCase())} ${esc(r.eleve.prenom)}</td>
          ${per.types.map(t => `<td class="c">${r.moy_types[t.id] === null ? '' : fm(r.moy_types[t.id])}</td>`).join('')}
          <td class="c"><b>${r.moyenne_generale === null ? '' : fm(r.moyenne_generale)}</b>${r.statut === 'definitif' || r.statut === 'vide' ? '' : '<span class="prov">*</span>'}</td>
          <td class="c">${r.rang ? DB.rangLabel(r.rang) : ''}</td><td class="l">${r.moyenne_generale === null ? '' : esc(r.appreciation)}</td>
          <td class="l">${r.moyenne_generale === null ? '' : reussi(r.moyenne_generale, per.seuil) ? 'Moyenne atteinte' : 'Sous la moyenne'}</td></tr>`).join('') || `<tr><td colspan="${6 + per.types.length}" class="c">Aucun élève</td></tr>`}</tbody></table>
        <p class="note"><span class="prov">*</span> Résultat provisoire (notes manquantes ou évaluation non verrouillée).</p>
        ${grClassementP(per, rows)}
        ${sign()}${pfoot('Classement', annee, perLabel)}</div>`;
    }).join('');
    return { body: body + syntheseClasses(classes, annee, perLabel, 'Classement'), csv, paysage: annuel() };
  }

  /* ════════ 4 · FICHE CENTRALISATRICE ════════ */
  function rapportCentral(classes, annee, perLabel) {
    const csv = [];
    const body = classes.map(cl => {
      let mats, lignes, titre, bareme, moyCl, seuil;
      if (annuel()) {
        const d = donneesAnnuelles(cl);
        mats = d.dernier.matieres; bareme = d.bareme; seuil = d.seuil; titre = 'Fiche centralisatrice annuelle';
        lignes = d.lignes.slice().sort((x, y) => tri(x.a, y.a)).map(l => ({ eleve: l.a.eleve, mat: l.mat.map(m => m.moy), total: l.total, moy: l.a.moyenne, rang: l.a.rang, app: l.a.appreciation, prov: !l.a.complet }));
        const mm = d.lignes.map(l => l.a.moyenne).filter(v => v !== null); moyCl = mm.length ? mm.reduce((s, v) => s + v, 0) / mm.length : null;
      } else {
        const per = periodeF(cl.id, annee.id, periodeDe(cl, +_f.periode).id);
        mats = per.matieres; bareme = per.bareme; seuil = per.seuil; titre = `Fiche centralisatrice — ${per.periode.nom}`; moyCl = per.moyenne_classe;
        lignes = per.eleves.slice().sort(tri).map(r => ({ eleve: r.eleve, mat: mats.map(cm => r.matieres[cm.id].moyenne), total: r.nb_saisies ? r.total_points : null, moy: r.moyenne_generale, rang: r.rang, app: r.appreciation, prov: r.statut !== 'definitif' && r.statut !== 'vide' }));
      }
      const totCoef = mats.reduce((s, m) => s + m.coefficient, 0);
      lignes.forEach(l => { const o = { classe: lib(cl), matricule: l.eleve.matricule, prenom: l.eleve.prenom, nom: l.eleve.nom };
        mats.forEach((m, k) => { o[m.nom] = fm(l.mat[k]); }); o.total = fm(l.total); o.moyenne_generale = fm(l.moy); o.rang = l.rang ? DB.rangLabel(l.rang) : ''; o.appreciation = l.moy === null ? '' : l.app; csv.push(o); });
      const nbCols = 6 + mats.length;
      return `<div class="page">${entete()}
        <h1>${esc(titre)} — ${esc(lib(cl))}</h1>
        <p class="sub">Année scolaire ${annee.annee} — Effectif : <b>${lignes.length}</b> — Notes sur ${bareme}${annuel() ? ' — moyennes annuelles par matière' : ''}</p>
        <table class="grid"><thead><tr><th>N°</th><th>Matricule</th><th>Prénom et nom</th>
          ${mats.map(m => `<th>${esc(m.nom)}<br><small>coef ${m.coefficient}</small></th>`).join('')}<th>TOTAL<br><small>(Σ coef = ${totCoef})</small></th><th>MOYENNE GÉNÉRALE</th><th>RANG</th><th>APPRÉCIATION</th></tr></thead>
        <tbody>${lignes.map((l, i) => `<tr><td class="c">${i + 1}</td><td>${esc(l.eleve.matricule)}</td><td class="l">${esc(l.eleve.prenom)} <b>${esc(String(l.eleve.nom).toUpperCase())}</b></td>
          ${l.mat.map(v => `<td class="c">${v === null ? '' : fm(v)}</td>`).join('')}<td class="c">${l.total === null ? '' : fm(l.total)}</td>
          <td class="c"><b>${l.moy === null ? '' : fm(l.moy)}</b>${l.prov ? '<span class="prov">*</span>' : ''}</td><td class="c">${l.rang ? DB.rangLabel(l.rang) : ''}</td><td class="l">${l.moy === null ? '' : esc(l.app)}</td></tr>`).join('')
          || `<tr><td colspan="${nbCols}" class="c">Aucun élève</td></tr>`}
          <tr class="tot"><td colspan="3">MOYENNE DE LA CLASSE</td>${mats.map((m, k) => { const v = lignes.map(l => l.mat[k]).filter(x => x !== null); return `<td class="c">${v.length ? fm(v.reduce((s, x) => s + x, 0) / v.length) : ''}</td>`; }).join('')}
            <td></td><td class="c">${fm(moyCl)}</td><td></td><td></td></tr></tbody></table>
        <p class="note"><span class="prov">*</span> Résultat provisoire. Les colonnes « matière » reprennent les affectations de la classe (moyenne de la matière sur ${bareme}).</p>
        ${grCentral(cl, mats, lignes, bareme)}
        ${sign()}${pfoot('Fiche centralisatrice', annee, perLabel)}</div>`;
    }).join('');
    return { body: body + syntheseClasses(classes, annee, perLabel, 'Fiche centralisatrice'), csv, paysage: true };
  }

  /* ════════ 3 · RAPPORT STATISTIQUE ════════ */
  const tx = (a, b) => b ? Math.round(a / b * 100) + '%' : '';
  const pair = (arr, f) => ({ T: arr.filter(f).length, F: arr.filter(f).filter(e => e.eleve.sexe === 'F').length });
  const ordreApp = cat => (cat.appreciations || []).slice().sort((a, b) => b.min - a.min).map(x => x.label).filter((l, i, a) => a.indexOf(l) === i);
  const tableApp = (cat, elems, getApp, tot) => {
    const labels = ordreApp(cat), cnt = {}; elems.forEach(e => { const a = getApp(e); if (a) cnt[a] = (cnt[a] || 0) + 1; });
    return `<table class="grid" style="width:auto"><thead><tr><th>Appréciation</th><th>Effectif</th><th>%</th></tr></thead><tbody>
      ${labels.map(l => `<tr><td class="l">${esc(l)}</td><td class="c">${cnt[l] || 0}</td><td class="c">${tx(cnt[l] || 0, tot)}</td></tr>`).join('')}</tbody></table>`;
  };

  /* ── Tableaux statistiques de la promotion et de la répartition des moyennes (périodes ET année) ── */
  const pc1 = v => v === null || v === undefined ? '' : (Math.round(v * 1000) / 10).toString().replace('.', ',') + ' %';
  const nomPlage = (t, bareme) => '≥ ' + (Math.round(t.min * 100) / 100);

  /** Tableau de la promotion : Promotion | Effectifs | Ont composé | Ont la moyenne | N'ont pas la moyenne (T = total, F = filles) */
  function tablePromotion(items, cat) {
    const tot = { eff: { T: 0, F: 0 }, oc: { T: 0, F: 0 }, om: { T: 0, F: 0 }, pm: { T: 0, F: 0 } };
    const lignes = items.map(({ cl, st }) => { const g = st.global;
      ['T', 'F'].forEach(k => { tot.eff[k] += g.effectif[k]; tot.oc[k] += g.ont_compose[k]; tot.om[k] += g.ont_moyenne[k]; tot.pm[k] += g.pas_moyenne[k]; });
      return `<tr><td class="l"><b>${esc(lib(cl))}</b></td><td class="c">${g.effectif.T}</td><td class="c">${g.effectif.F}</td><td class="c">${g.ont_compose.T}</td><td class="c">${g.ont_compose.F}</td>
        <td class="c">${g.ont_moyenne.T}</td><td class="c">${g.ont_moyenne.F}</td><td class="c">${g.pas_moyenne.T}</td><td class="c">${g.pas_moyenne.F}</td>
        <td class="c">${pc1(g.taux.T)}</td><td class="c">${fm(st.moyenne_classe)}</td></tr>`; }).join('');
    return `<table class="grid"><thead>
      <tr><th rowspan="2">Promotion</th><th colspan="2">Effectifs</th><th colspan="2">Ont composé</th><th colspan="2">Ont la moyenne (≥ ${cat.seuil})</th><th colspan="2">N'ont pas la moyenne</th><th rowspan="2">% réussite</th><th rowspan="2">Moyenne (/${cat.bareme})</th></tr>
      <tr>${'<th>T</th><th>F</th>'.repeat(4)}</tr></thead><tbody>${lignes}
      ${items.length > 1 ? `<tr class="tot"><td class="l">TOTAL</td><td class="c">${tot.eff.T}</td><td class="c">${tot.eff.F}</td><td class="c">${tot.oc.T}</td><td class="c">${tot.oc.F}</td><td class="c">${tot.om.T}</td><td class="c">${tot.om.F}</td><td class="c">${tot.pm.T}</td><td class="c">${tot.pm.F}</td><td class="c">${pc1(tot.eff.T ? tot.om.T / tot.eff.T : null)}</td><td></td></tr>` : ''}</tbody></table>`;
  }

  /** Répartition par plages de moyennes (≥7 … ≥0 sur 10 · ≥14 … ≥0 sur 20) : T, F et % pour chaque promotion + total de la catégorie */
  function tableRepartition(items, cat) {
    const plages = items[0].st.tranches.map(t => nomPlage(t, cat.bareme));
    const tot = items[0].st.tranches.map(() => ({ T: 0, F: 0 })), effT = items.reduce((a, x) => a + x.st.global.effectif.T, 0);
    items.forEach(({ st }) => st.tranches.forEach((t, k) => { tot[k].T += t.T; tot[k].F += t.F; }));
    const cel = (T, F, eff) => `<td class="c">${T}</td><td class="c">${F}</td><td class="c">${eff ? pc1(T / eff) : ''}</td>`;
    return `<table class="grid"><thead>
      <tr><th rowspan="2">Moyenne</th>${items.map(x => `<th colspan="3">${esc(lib(x.cl))}</th>`).join('')}${items.length > 1 ? '<th colspan="3">TOTAL</th>' : ''}</tr>
      <tr>${items.map(() => '<th>T</th><th>F</th><th>%</th>').join('')}${items.length > 1 ? '<th>T</th><th>F</th><th>%</th>' : ''}</tr></thead><tbody>
      ${plages.map((p, k) => `<tr><td class="c"><b>${p}</b></td>${items.map(x => cel(x.st.tranches[k].T, x.st.tranches[k].F, x.st.global.effectif.T)).join('')}${items.length > 1 ? cel(tot[k].T, tot[k].F, effT) : ''}</tr>`).join('')}
      <tr class="tot"><td class="c">Effectif</td>${items.map(x => `<td class="c">${x.st.global.effectif.T}</td><td class="c">${x.st.global.effectif.F}</td><td class="c">100 %</td>`).join('')}${items.length > 1 ? `<td class="c">${effT}</td><td class="c">${items.reduce((a, x) => a + x.st.global.effectif.F, 0)}</td><td class="c">100 %</td>` : ''}</tr></tbody></table>`;
  }

  function rapportStat(classes, annee, perLabel) {
    const csv = [];
    { const avecEleves = classes.filter(cl => effectifF(cl, annee.id).length); if (avecEleves.length) classes = avecEleves; }   // les classes sans élève n'apportent rien aux statistiques
    const e1 = [], blocs = [], graphes = [];
    const S = classes.map(cl => ({ cl, cat: DB.getCategorieById(cl.id_categorie), st: annuel() ? DB.statistiquesAnnuelles(cl.id, annee.id, sf()) : DB.statistiquesClasse(cl.id, annee.id, periodeDe(cl, +_f.periode).id, sf()) }));
    const parCat = DB.getCategories(anneeId()).map(c => ({ c, items: S.filter(x => x.cat.id === c.id) })).filter(g => g.items.length);
    const nomPer = annuel() ? 'ANNÉE SCOLAIRE' : perLabel.toUpperCase();
    classes.forEach(cl => {
      const cat = DB.getCategorieById(cl.id_categorie);
      if (annuel()) {
        const d = donneesAnnuelles(cl);
        const notes = d.lignes.filter(l => l.a.moyenne !== null);
        const L = d.lignes.map(l => ({ eleve: l.a.eleve, v: l.a.moyenne, a: l.a }));
        const eff = pair(L, () => true), note = pair(L, x => x.v !== null), ok = pair(L, x => reussi(x.v, d.seuil));
        const dec = c => pair(L, x => x.a.complet && x.a.decision?.code === c);
        e1.push({ cl, eff, note, ok, moy: notes.length ? notes.reduce((s, l) => s + l.a.moyenne, 0) / notes.length : null, dec: { p: dec('passage'), r: dec('passage_revision'), d: dec('redoublement') }, incomplets: d.lignes.filter(l => !l.a.complet).length });
        csv.push({ classe: lib(cl), effectif: eff.T, filles: eff.F, ont_la_moyenne: ok.T, taux_reussite: tx(ok.T, note.T), taux_echec: tx(note.T - ok.T, note.T), moyenne_annuelle_classe: fm(e1[e1.length - 1].moy) });
        const evol = d.plist.map(p => { const per = d.calc.periodes[p.id], n = per.eleves.filter(x => x.moyenne_generale !== null);
          const o = pair(n, x => reussi(x.moyenne_generale, d.seuil)); return `<tr><td class="l">${esc(p.nom)}</td><td class="c">${n.length}</td><td class="c">${fm(per.moyenne_classe)}</td><td class="c">${o.T}</td><td class="c">${o.F}</td><td class="c">${tx(o.T, n.length)}</td><td class="c">${tx(n.length - o.T, n.length)}</td></tr>`; }).join('');
        const mat = d.dernier.matieres.map((cm, k) => { const v = d.lignes.map(l => l.mat[k].moy).filter(x => x !== null);
          const Lm = d.lignes.filter(l => l.mat[k].moy !== null).map(l => ({ eleve: l.a.eleve, v: l.mat[k].moy })); const o = pair(Lm, x => reussi(x.v, d.seuil));
          return `<tr><td class="l">${esc(cm.nom.toUpperCase())}</td><td class="c">${Lm.length}</td><td class="c">${fm(v.length ? v.reduce((s, x) => s + x, 0) / v.length : null)}</td><td class="c">${o.T}</td><td class="c">${o.F}</td><td class="c">${tx(o.T, Lm.length)}</td><td class="c">${tx(Lm.length - o.T, Lm.length)}</td></tr>`; }).join('');
        blocs.push(`<h2>ÉVOLUTION DES RÉSULTATS PAR PÉRIODE — ${esc(lib(cl).toUpperCase())}</h2>
          <table class="grid"><thead><tr><th>Période</th><th>Notés</th><th>Moyenne classe</th><th>Ont la moy. T</th><th>F</th><th>% réussite</th><th>% échec</th></tr></thead><tbody>${evol}
            <tr class="tot"><td class="l">ANNÉE (moyenne annuelle)</td><td class="c">${note.T}</td><td class="c">${fm(e1[e1.length - 1].moy)}</td><td class="c">${ok.T}</td><td class="c">${ok.F}</td><td class="c">${tx(ok.T, note.T)}</td><td class="c">${tx(note.T - ok.T, note.T)}</td></tr></tbody></table>
          <h2>PERFORMANCES ANNUELLES PAR MATIÈRE — ${esc(lib(cl).toUpperCase())}</h2>
          <table class="grid"><thead><tr><th>Matière</th><th>Notés</th><th>Moyenne annuelle</th><th>Ont la moy. T</th><th>F</th><th>% réussite</th><th>% échec</th></tr></thead><tbody>${mat}</tbody></table>
          <h2>APPRÉCIATIONS ANNUELLES — ${esc(lib(cl).toUpperCase())}</h2>${tableApp(cat, notes, l => l.a.appreciation, notes.length)}`);
        {
          const parMat = d.dernier.matieres.map((cm, k) => { const Lm = d.lignes.map(l => l.mat[k].moy).filter(x => x !== null); return { label: cm.nom, valeur: Lm.length ? Math.round(Lm.filter(x => reussi(x, d.seuil)).length / Lm.length * 100) : null }; });
          const apps = {}; notes.forEach(l => { apps[l.a.appreciation] = (apps[l.a.appreciation] || 0) + 1; });
          graphes.push(titreGr('Analyse graphique — ' + lib(cl)) + grille(
            Graph.ligne({ titre: 'Taux de réussite par période et sur l\'année (%)', labels: [...d.plist.map(p => p.nom), 'Année'], series: [{ nom: 'Réussite', valeurs: [...d.plist.map(p => { const n = d.calc.periodes[p.id].eleves.filter(x => x.moyenne_generale !== null); return n.length ? Math.round(n.filter(x => reussi(x.moyenne_generale, d.seuil)).length / n.length * 100) : null; }), note.T ? Math.round(ok.T / note.T * 100) : null], couleur: '#16a34a' }], max: 100, suffixe: '%' }),
            Graph.donut({ titre: 'Réussite et échec sur l\'année', parts: [{ label: 'Réussite', valeur: ok.T, couleur: '#16a34a' }, { label: 'Échec', valeur: note.T - ok.T, couleur: '#dc2626' }] }),
            Graph.barresH({ titre: 'Taux de réussite annuel par matière (%)', items: parMat, max: 100, suffixe: '%' }),
            Graph.donut({ titre: 'Appréciations annuelles', parts: ordreApp(cat).map((l, i) => ({ label: l, valeur: apps[l] || 0, couleur: Graph.PAL[i % Graph.PAL.length] })) })));
        }
        return;
      }
      const per = periodeF(cl.id, annee.id, periodeDe(cl, +_f.periode).id);
      const st = DB.statistiquesClasse(cl.id, annee.id, per.periode.id, sf());
      const notes = per.eleves.filter(x => x.moyenne_generale !== null);
      const g = st.global, echec = { T: notes.length - pair(notes, x => reussi(x.moyenne_generale, per.seuil)).T };
      e1.push({ cl, st, per, notes, echec });
      csv.push({ classe: lib(cl), effectif: g.effectif.T, filles: g.effectif.F, ont_compose: g.ont_compose.T, ont_la_moyenne: g.ont_moyenne.T, taux_reussite: pc(g.taux.T), taux_echec: tx(echec.T, notes.length), moyenne_classe: fm(per.moyenne_classe) });
      const tM = st.matieres.map(m => `<tr><td class="l">${esc(m.nom.toUpperCase())}</td><td class="c">${m.ont_compose.T}</td><td class="c">${m.ont_compose.F}</td><td class="c">${m.pas_compose.T}</td><td class="c">${m.pas_compose.F}</td>
        <td class="c">${m.ont_moyenne.T}</td><td class="c">${m.ont_moyenne.F}</td><td class="c">${m.pas_moyenne.T}</td><td class="c">${m.pas_moyenne.F}</td><td class="c">${pc(m.taux.T)}</td><td class="c">${pc(m.taux.F)}</td></tr>`).join('');
      blocs.push(`<h2>PERFORMANCES PAR MATIÈRE (COMPOSITIONS) — ${esc(lib(cl).toUpperCase())}</h2>
        <table class="grid"><thead><tr><th rowspan="2">Matière</th><th colspan="2">Ont composé</th><th colspan="2">N'ont pas composé</th><th colspan="2">Ont la moyenne (≥ ${st.seuil})</th><th colspan="2">N'ont pas la moyenne</th><th colspan="2">% réussite</th></tr>
          <tr>${'<th>T</th><th>F</th>'.repeat(5)}</tr></thead><tbody>${tM}</tbody></table>
        <h2>RÉPARTITION DES MOYENNES ET DES APPRÉCIATIONS — ${esc(lib(cl).toUpperCase())}</h2>
        <p class="note">Moyenne de la classe : <b>${fm(per.moyenne_classe)}</b> — meilleure : ${fm(st.max)} — plus faible : ${fm(st.min)} — taux de réussite : <b>${pc(g.taux.T)}</b> — taux d'échec : <b>${tx(echec.T, notes.length)}</b></p>
        ${tableApp(cat, notes, x => x.appreciation, notes.length)}`);
      {
        const apps = {}; notes.forEach(x => { apps[x.appreciation] = (apps[x.appreciation] || 0) + 1; });
        graphes.push(titreGr('Analyse graphique — ' + lib(cl)) + grille(
          Graph.barresH({ titre: 'Taux de réussite par matière — compositions (%)', items: st.matieres.map(m => ({ label: m.nom, valeur: m.taux.T === null ? null : Math.round(m.taux.T * 100) })), max: 100, suffixe: '%' }),
          Graph.donut({ titre: 'Réussite et échec à la période', parts: [{ label: 'Ont la moyenne', valeur: notes.length - echec.T, couleur: '#16a34a' }, { label: 'Sous la moyenne', valeur: echec.T, couleur: '#dc2626' }] }),
          Graph.donut({ titre: 'Répartition des appréciations', parts: ordreApp(cat).map((l, i) => ({ label: l, valeur: apps[l] || 0, couleur: Graph.PAL[i % Graph.PAL.length] })) }),
          Graph.histogramme({ titre: 'Répartition des moyennes générales', valeurs: notes.map(x => x.moyenne_generale), bareme: per.bareme })));
      }
    });

    let t1;
    if (annuel()) {
      const T = { eff: 0, F: 0, note: 0, ok: 0, okF: 0 };
      e1.forEach(r => { T.eff += r.eff.T; T.F += r.eff.F; T.note += r.note.T; T.ok += r.ok.T; T.okF += r.ok.F; });
      t1 = `<h2>SYNTHÈSE ANNUELLE PAR CLASSE</h2>
        <table class="grid"><thead><tr><th>Classe</th><th>Effectif</th><th>dont F</th><th>Notés</th><th>Moyenne annuelle</th><th>Ont la moyenne T</th><th>F</th><th>% réussite</th><th>% échec</th><th>Passage</th><th>Passage + révision</th><th>Redoublement</th><th>Incomplets</th></tr></thead><tbody>
        ${e1.map(r => `<tr><td class="l"><b>${esc(lib(r.cl))}</b></td><td class="c">${r.eff.T}</td><td class="c">${r.eff.F}</td><td class="c">${r.note.T}</td><td class="c">${fm(r.moy)}</td><td class="c">${r.ok.T}</td><td class="c">${r.ok.F}</td>
          <td class="c">${tx(r.ok.T, r.note.T)}</td><td class="c">${tx(r.note.T - r.ok.T, r.note.T)}</td><td class="c">${r.dec.p.T}</td><td class="c">${r.dec.r.T}</td><td class="c">${r.dec.d.T}</td><td class="c">${r.incomplets}</td></tr>`).join('')}
        <tr class="tot"><td>TOTAL</td><td class="c">${T.eff}</td><td class="c">${T.F}</td><td class="c">${T.note}</td><td></td><td class="c">${T.ok}</td><td class="c">${T.okF}</td><td class="c">${tx(T.ok, T.note)}</td><td class="c">${tx(T.note - T.ok, T.note)}</td><td colspan="4"></td></tr></tbody></table>
        <p class="note">Moyenne annuelle = moyenne des périodes distinctes de la catégorie ; les élèves aux résultats incomplets sont comptés « provisoires » et exclus des décisions.</p>`;
    } else {
      const T = { eff: { T: 0, F: 0 }, oc: { T: 0, F: 0 }, om: { T: 0, F: 0 }, n: 0 };
      e1.forEach(r => { const g = r.st.global; ['T', 'F'].forEach(k => { T.eff[k] += g.effectif[k]; T.oc[k] += g.ont_compose[k]; T.om[k] += g.ont_moyenne[k]; }); T.n += r.notes.length; });
      t1 = `<h2>STATISTIQUE DES ÉVALUATIONS</h2>
        <table class="grid"><thead><tr><th rowspan="2">Classe</th><th colspan="2">Effectif inscrits</th><th colspan="2">Ont composé</th><th colspan="2">Ont la moyenne</th><th colspan="2">% réussite</th><th rowspan="2">% échec</th><th rowspan="2">Moyenne classe</th></tr>
          <tr>${'<th>T</th><th>F</th>'.repeat(4)}</tr></thead><tbody>
        ${e1.map(r => { const g = r.st.global; return `<tr><td class="l"><b>${esc(lib(r.cl))}</b></td><td class="c">${g.effectif.T}</td><td class="c">${g.effectif.F}</td><td class="c">${g.ont_compose.T}</td><td class="c">${g.ont_compose.F}</td>
          <td class="c">${g.ont_moyenne.T}</td><td class="c">${g.ont_moyenne.F}</td><td class="c">${pc(g.taux.T)}</td><td class="c">${pc(g.taux.F)}</td><td class="c">${tx(r.echec.T, r.notes.length)}</td><td class="c">${fm(r.per.moyenne_classe)}</td></tr>`; }).join('')}
        <tr class="tot"><td>TOTAL</td><td class="c">${T.eff.T}</td><td class="c">${T.eff.F}</td><td class="c">${T.oc.T}</td><td class="c">${T.oc.F}</td><td class="c">${T.om.T}</td><td class="c">${T.om.F}</td><td class="c">${tx(T.om.T, T.eff.T)}</td><td class="c">${tx(T.om.F, T.eff.F)}</td><td class="c">${tx(T.n - T.om.T, T.n)}</td><td></td></tr></tbody></table>`;
    }
    const titre = annuel() ? 'Statistiques des résultats annuels' : `Statistiques des résultats — ${perLabel}`;
    const promo = parCat.map(g => `<h2>TABLEAU STATISTIQUE DE LA PROMOTION — ${esc(g.c.nom.toUpperCase())} (${esc(nomPer)})</h2>${tablePromotion(g.items, g.c)}
      <h2>RÉPARTITION DES RÉSULTATS PAR PLAGES DE MOYENNES — ${esc(g.c.nom.toUpperCase())} (notes sur ${g.c.bareme})</h2>${tableRepartition(g.items, g.c)}`).join('');
    const repClasse = i => { const x = S[i]; return `<h2>RÉPARTITION DES MOYENNES PAR PLAGES — ${esc(lib(x.cl).toUpperCase())} (${esc(nomPer)})</h2>${tableRepartition([x], x.cat)}`; };
    const pagesClasses = e1.map((r, i) => `<div class="page">${entete()}<h1>${esc(titre)} — ${esc(lib(r.cl))}</h1><p class="sub">Année scolaire ${annee.annee}</p>${S[i] ? tablePromotion([S[i]], S[i].cat) : ''}${S[i] ? repClasse(i) : ''}${blocs[i]}${graphes[i] || ''}${sign()}${pfoot('Rapport statistique', annee, perLabel)}</div>`).join('');
    const synthese = `<div class="page">${entete()}<h1>${esc(titre)}</h1><p class="sub">Année scolaire ${annee.annee}</p>${promo}${annuel() ? t1 : ''}${classes.length > 1 ? grille(Graph.barres({ titre: 'Réussite et échec par classe (%)', labels: e1.map(r => lib(r.cl)), series: [{ nom: 'Réussite', valeurs: e1.map(r => annuel() ? (r.note.T ? Math.round(r.ok.T / r.note.T * 100) : null) : (r.notes.length ? Math.round((r.notes.length - r.echec.T) / r.notes.length * 100) : null)), couleur: '#16a34a' }, { nom: 'Échec', valeurs: e1.map(r => annuel() ? (r.note.T ? Math.round((r.note.T - r.ok.T) / r.note.T * 100) : null) : (r.notes.length ? Math.round(r.echec.T / r.notes.length * 100) : null)), couleur: '#dc2626' }], max: 100, suffixe: '%' })) : ''}${sign()}${pfoot('Rapport statistique', annee, perLabel)}</div>`;
    const body = synthese + pagesClasses;
    return { body, csv, paysage: true };
  }

  /* ════════ assemblage ════════ */
  /* ════════ 5 · RETOURS ET INTERRUPTIONS DE SCOLARITÉ ════════
     Uniquement à partir des inscriptions réellement enregistrées (DB.analyseRetours) : un ancien élève non réinscrit est un « potentiel », jamais un retour confirmé. */
  function filtresRetours() {
    const ans = DB.getAnnees().slice().sort((a, b) => String(a.annee).localeCompare(String(b.annee)));
    const opt = (v, l, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`;
    return `<label><i class="fas fa-undo"></i> Année de retour
        <select class="filter-select" onchange="Rapports.set('rAnnee', this.value)">${opt('vue', 'Année sélectionnée', _f.rAnnee)}${opt('toutes', 'Toutes les années', _f.rAnnee)}${ans.map(a => opt(a.id, a.annee, _f.rAnnee)).join('')}</select></label>
      <label><i class="fas fa-history"></i> Dernière inscription
        <select class="filter-select" onchange="Rapports.set('rDerniere', this.value)">${opt('', 'Toutes', _f.rDerniere)}${ans.map(a => opt(a.id, a.annee, _f.rDerniere)).join('')}</select></label>
      <label><i class="fas fa-folder-open"></i> Statut du dossier
        <select class="filter-select" onchange="Rapports.set('rStatut', this.value)">${opt('', 'Tous', _f.rStatut)}${opt('complet', 'Déclaration complète', _f.rStatut)}${opt('incomplet', 'Dossier incomplet', _f.rStatut)}${opt('potentiel', 'Potentiel (non réinscrit)', _f.rStatut)}</select></label>
      <label><i class="fas fa-gavel"></i> Décision
        <select class="filter-select" onchange="Rapports.set('rDecision', this.value)">${opt('', 'Toutes', _f.rDecision)}${opt('passage', 'Passage (niveau supérieur)', _f.rDecision)}${opt('redoublement', 'Redoublement', _f.rDecision)}</select></label>`;
  }
  function filtresAnalyse() {
    const specifique = _f.rAnnee && !['vue', 'toutes'].includes(String(_f.rAnnee)) ? +_f.rAnnee : null;
    return { id_annee_retour: _f.rAnnee === 'toutes' ? '' : (specifique || anneeId()), id_annee_cible: specifique || anneeId(), id_annee_derniere: _f.rDerniere || '',
      id_categorie: _f.categorie || '', id_classe: _f.classe || '', id_salle: _f.salle && _f.salle !== 'aucune' ? +_f.salle : '', statut: _f.rStatut || '', decision: _f.rDecision || '' };
  }
  function rapportRetours(annee) {
    const fa = filtresAnalyse(), A = DB.analyseRetours(fa), I = A.indicateurs;
    const perLabel = _f.rAnnee === 'toutes' ? 'Toutes les années de retour' : 'Année de retour ' + (A.cible?.annee || annee.annee);
    const libCS = (c, s) => c ? c.nom + (s ? ' — ' + s.nom : '') : '—';
    const decLib = r => r.decision === 'passage' ? 'Passage' : r.decision === 'redoublement' ? 'Redoublement'
      : r.niveau === 'superieur' ? 'Niveau supérieur (d\'après les classes)' : r.niveau === 'meme' ? 'Même niveau (d\'après les classes)' : r.niveau === 'inferieur' ? 'Niveau inférieur' : '—';
    const portee = [fa.id_annee_derniere && 'dernière inscription ' + DB.getAnneeById(fa.id_annee_derniere)?.annee, _f.classe && 'classe ' + DB.getClasseById(_f.classe)?.nom,
      _f.categorie && !_f.classe && 'catégorie ' + DB.getCategorieById(_f.categorie)?.nom, fa.id_salle && 'salle ' + DB.getSalleById(fa.id_salle)?.nom,
      fa.statut && 'statut ' + ({ complet: 'déclaration complète', incomplet: 'dossier incomplet', potentiel: 'potentiel' })[fa.statut], fa.decision && 'décision ' + fa.decision].filter(Boolean).join(' · ');
    const ind = [
      ['Anciens élèves susceptibles d\'être de retour (non réinscrits en ' + esc(A.cible?.annee || '—') + ')', I.potentiels, 'potentiels : jamais comptés comme retours confirmés'],
      ['Reprises après interruption (inscriptions précédées d\'au moins une année enregistrée sans inscription)', I.reprises, ''],
      ['Retours effectivement enregistrés (Réinscrire — retour)', I.enregistres, ''],
      ['Déclarations de résultats complètes', I.completes, ''],
      ['Dossiers incomplets (reprise sans déclaration valide)', I.incompletes, ''],
      ['Redoublement après le retour', I.redoublements, ''],
      ['Orientation vers un niveau supérieur', I.superieurs, '']];
    const table = (titre, l, col = 'Nombre') => l.length ? `<h2>${esc(titre)}</h2><table class="grid"><thead><tr><th>${esc(titre.split(' par ')[1] || 'Libellé')}</th><th>${col}</th><th>%</th></tr></thead><tbody>
      ${l.map(x => `<tr><td class="l">${esc(x.libelle)}</td><td class="c">${x.n}</td><td class="c">${I.reprises ? Math.round(x.n / I.reprises * 100) : 0} %</td></tr>`).join('')}</tbody></table>` : '';
    const graphes = I.reprises ? grille(
      Graph.barres({ titre: 'Évolution annuelle des retours', labels: A.evolution.map(x => x.annee), series: [{ nom: 'Reprises', valeurs: A.evolution.map(x => x.reprises) }, { nom: 'Retours enregistrés', valeurs: A.evolution.map(x => x.enregistres), couleur: '#16a34a' }] }),
      Graph.donut({ titre: 'Durée de l\'interruption', parts: A.durees.map((x, i) => ({ label: x.libelle, valeur: x.n, couleur: Graph.PAL[i] })) }),
      Graph.barresH({ titre: 'Retours par classe', items: A.parClasse.slice(0, 12).map(x => ({ label: x.libelle, valeur: x.n })) }),
      Graph.donut({ titre: 'Statut des dossiers', parts: [{ label: 'Déclaration complète', valeur: I.completes, couleur: '#16a34a' }, { label: 'Incomplet', valeur: I.incompletes, couleur: '#dc2626' }] })) : '';
    const page1 = `<div class="page">${entete()}<h1>Analyse des réinscriptions de retour et des interruptions de scolarité</h1>
      <p class="sub">${esc(perLabel)}${portee ? ' — ' + esc(portee) : ''}</p>
      <table class="grid"><thead><tr><th>Indicateur</th><th>Nombre</th><th>Remarque</th></tr></thead><tbody>${ind.map(([l, v, r]) => `<tr><td class="l">${l}</td><td class="c"><b>${v}</b></td><td class="l">${esc(r)}</td></tr>`).join('')}</tbody></table>
      <p class="note">Calculs fondés uniquement sur les inscriptions enregistrées dans l'établissement. Durée d'interruption = nombre d'années scolaires enregistrées sans inscription entre deux inscriptions. Sans déclaration, la décision est estimée d'après l'ordre des classes (mention « d'après les classes »).</p>
      ${graphes}
      ${table('Répartition des retours par classe', A.parClasse)}${table('Répartition des retours par salle', A.parSalle)}${table('Répartition selon la durée d\'interruption', A.durees)}
      ${A.evolution.length ? `<h2>Évolution annuelle</h2><table class="grid"><thead><tr><th>Année de retour</th><th>Reprises</th><th>Retours enregistrés</th></tr></thead><tbody>${A.evolution.map(x => `<tr><td class="c">${esc(x.annee)}</td><td class="c">${x.reprises}</td><td class="c">${x.enregistres}</td></tr>`).join('')}</tbody></table>` : ''}
      ${sign()}${pfoot('Analyse des retours', annee, perLabel)}</div>`;
    const lignes = A.reprises.slice().sort((x, y) => String(y.annee?.annee).localeCompare(String(x.annee?.annee)) || (x.eleve.nom + x.eleve.prenom).localeCompare(y.eleve.nom + y.eleve.prenom, 'fr'));
    const page2 = `<div class="page">${entete()}<h1>Détail des élèves concernés</h1><p class="sub">${esc(perLabel)} — ${lignes.length} reprise(s), ${A.potentiels.length} ancien(s) élève(s) potentiel(s)</p>
      <table class="grid"><thead><tr><th>N°</th><th>Matricule</th><th>Nom et prénom</th><th>Dernière inscription</th><th>Années sans inscription</th><th>Retour</th><th>Durée</th><th>Décision</th><th>Dossier</th><th>Enregistré</th></tr></thead><tbody>
      ${lignes.map((r, k) => `<tr><td class="c">${k + 1}</td><td>${esc(r.eleve.matricule)}</td><td class="l">${esc(String(r.eleve.nom).toUpperCase())} ${esc(r.eleve.prenom)}</td>
        <td class="l">${esc(r.annee_precedente?.annee || '')} · ${esc(libCS(r.classe_precedente, r.salle_precedente))}</td><td class="c">${esc(r.annees_absence.join(', '))}</td>
        <td class="l">${esc(r.annee?.annee || '')} · ${esc(libCS(r.classe, r.salle))}</td><td class="c">${r.interruption} an${r.interruption > 1 ? 's' : ''}</td><td class="l">${esc(decLib(r))}</td>
        <td class="c">${r.statut === 'complet' ? 'Complet' : '<span class="prov">Incomplet</span>'}</td><td class="c">${r.enregistre ? 'Oui' : 'Non'}</td></tr>`).join('') || '<tr><td colspan="10" class="c">Aucune reprise pour ces filtres</td></tr>'}</tbody></table>
      ${A.potentiels.length ? `<h2>Anciens élèves potentiellement de retour — non réinscrits (non confirmés)</h2>
        <table class="grid"><thead><tr><th>N°</th><th>Matricule</th><th>Nom et prénom</th><th>Dernière année</th><th>Dernière classe</th><th>Années sans inscription</th></tr></thead><tbody>
        ${A.potentiels.map((x, k) => `<tr><td class="c">${k + 1}</td><td>${esc(x.eleve.matricule)}</td><td class="l">${esc(String(x.eleve.nom).toUpperCase())} ${esc(x.eleve.prenom)}</td><td class="c">${esc(x.annee?.annee || '')}</td>
          <td class="l">${esc(libCS(x.classe, x.salle))}</td><td class="c">${esc(x.annees_absence.map(a => a.annee).join(', '))}</td></tr>`).join('')}</tbody></table>` : ''}
      ${sign()}${pfoot('Analyse des retours', annee, perLabel)}</div>`;
    const csv = [...lignes.map(r => ({ type: 'reprise', matricule: r.eleve.matricule, nom: r.eleve.nom, prenom: r.eleve.prenom, derniere_annee: r.annee_precedente?.annee || '', derniere_classe: libCS(r.classe_precedente, r.salle_precedente),
        annees_sans_inscription: r.annees_absence.join(' / '), annee_retour: r.annee?.annee || '', classe_retour: libCS(r.classe, r.salle), duree_interruption: r.interruption, decision: decLib(r), dossier: r.statut, retour_enregistre: r.enregistre ? 'oui' : 'non' })),
      ...A.potentiels.map(x => ({ type: 'potentiel (non confirmé)', matricule: x.eleve.matricule, nom: x.eleve.nom, prenom: x.eleve.prenom, derniere_annee: x.annee?.annee || '', derniere_classe: libCS(x.classe, x.salle),
        annees_sans_inscription: x.annees_absence.map(a => a.annee).join(' / '), annee_retour: '', classe_retour: '', duree_interruption: x.annees_absence.length, decision: '', dossier: 'potentiel', retour_enregistre: 'non' }))];
    return { body: page1 + page2, csv, paysage: true, perLabel };
  }

  function construire() {
    const annee = DB.getAnneeById(anneeId());
    const avert = [];
    if (_f.type === 'retours') {
      _mention = '';
      const r = rapportRetours(annee), cls = classesFiltrees();
      if (!r.csv.length) avert.push('Aucune reprise ni aucun ancien élève potentiel pour ces filtres.');
      return { cover: pageGarde('retours', annee, cls, r.perLabel, true), body: r.body, csv: r.csv, paysage: true, avertissements: avert, titre: TYPES.find(t => t.id === 'retours').titre };
    }
    let classes = classesFiltrees();
    if (!annuel() && _f.type !== 'liste') {
      const sans = classes.filter(c => !periodeDe(c, +_f.periode));
      if (sans.length) avert.push(`${sans.length} classe(s) n'ont pas cette période (${sans.map(c => esc(lib(c))).slice(0, 4).join(', ')}${sans.length > 4 ? '…' : ''}) : elles sont exclues de ce rapport.`);
      classes = classes.filter(c => periodeDe(c, +_f.periode));
    }
    if (!classes.length && _f.type !== 'liste') return { cover: '', body: '<p style="padding:1rem">Aucune classe pour ces filtres.</p>', csv: [], paysage: false, avertissements: avert, titre: '' };
    const perLabel = _f.type === 'liste' ? 'Répertoire annuel des élèves' : periodeLabel(classes);
    _mention = _f.type === 'liste' ? '' : Statuts.libelleDocument(perimetre(classes));
    const fn = { liste: rapportListe, classement: rapportClassement, stat: rapportStat, central: rapportCentral }[_f.type];
    const r = fn(classes, annee, perLabel);
    if (annuel() && _f.type !== 'liste') {
      const inc = classes.reduce((n, c) => n + calcF(c.id, annee.id).annuel.filter(a => !a.complet).length, 0);
      if (inc) avert.push(`${inc} élève(s) ont des résultats annuels incomplets (période manquante, notes absentes) : leurs moyennes sont marquées « provisoire » (*) et aucune décision de passage n'est affichée pour eux.`);
    }
    return { cover: pageGarde(_f.type, annee, classes, perLabel, r.paysage), body: r.body, csv: r.csv, paysage: r.paysage, avertissements: avert, titre: TYPES.find(t => t.id === _f.type).titre };
  }

  const nomFichier = () => {
    const an = DB.getAnneeById(anneeId())?.annee || '';
    const cl = _f.classe ? lib(DB.getClasseById(_f.classe)) : (_f.categorie ? DB.getCategorieById(_f.categorie)?.nom : 'toutes_classes');
    const per = _f.type === 'retours' ? (_f.rAnnee === 'toutes' ? 'toutes_annees' : 'retours') : _f.type === 'liste' ? 'repertoire' : annuel() ? 'annuel' : (DB.getPeriodesParNumero(null, anneeId()).find(g => g.numero === +_f.periode)?.court || 'periode');
    return `rapport_${_f.type}_${cl}_${per}_${an}`.replace(/[^\w\-.]+/g, '_');
  };

  const imprimer = () => App.autoriser('rapports.imprimer') && App.busy('Préparation de l\'impression…', () => { const d = construire(); if (!d.body || !d.cover) return; Docs.imprimer(d.titre, `<div class="rep">${d.cover}${d.body}</div>`, Docs.REPORT_CSS + CSS, { landscape: d.paysage }); });
  async function exporter(format) {
    if (!App.autoriser('rapports.exporter')) return;
    const d = construire(); if (!d.cover) { App.toast('warning', 'Rien à exporter', 'Aucune classe pour ces filtres.'); return; }
    const nom = nomFichier();
    if (format === 'pdf') return Docs.exporterPDF(nom, d.cover + d.body, CSS, { landscape: d.paysage });
    if (format === 'xlsx') return Docs.exporterXLSX(nom, d.body);
    if (format === 'csv') { if (!d.csv.length) { App.toast('warning', 'Rien à exporter', 'Aucune donnée pour ces filtres.'); return; } DB.exportCSV(d.csv, nom); App.toast('success', 'CSV téléchargé', nom + '.csv'); return; }
    Docs.exporterWord(nom, d.cover + d.body, d.paysage); App.toast('success', 'Word téléchargé', nom + '.doc');
  }

  return { render, set, imprimer, exporter, construire, _f, CSS };
})();

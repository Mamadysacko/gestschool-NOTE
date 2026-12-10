/* ═══════════════════════════════════════════════════════════
   GEST SCHOOL — MOTEUR DE DONNÉES
   Stockage : database.txt (FileSystem API) + localStorage (fallback)

   MODÈLE PÉDAGOGIQUE
   ─ categories      : Primaire (/10, réussite ≥5) · Collège / Lycée (/20, ≥10)
   ─ periodes        : propres à chaque catégorie (primaire : T1-T3 · collège / lycée : S1-S2) via periode.categories
   ─ types_evaluation: par catégorie, avec un code (cours | compo) et un poids
   ─ classe_matieres : matières affectées à une classe + coefficient
   ─ evaluations     : UNE par (classe, année, période, type) — créée à la demande
   ─ notes           : UNE par (évaluation, matière de la classe, inscription)

   TOUS les calculs (moyennes, rangs, statistiques) sont faits ici, une seule
   fois, à partir des notes enregistrées. Les modules d'affichage ne calculent rien.

   DONNÉES ANNUELLES (schéma 2.4)
   ─ classes, matières, catégories, périodes et types d'évaluation portent un id_annee : chaque année a SA configuration
   ─ une nouvelle année peut reconduire la configuration d'une autre (copies indépendantes, jamais de partage entre années)
   ─ les élèves, inscriptions, notes, évaluations, bulletins et résultats ne sont jamais reconduits
═══════════════════════════════════════════════════════════ */

const DB = (() => {
  const LS_KEY         = 'ibkschool_db';
  const LS_BACKUP_KEY  = 'ibkschool_db_backup_v1';
  const FILE_NAME      = 'database.txt';
  const ECOLE_ID       = 1;
  const HANDLE_KEY     = 'main';
  const SCHEMA_VERSION = '2.5';
  let _fileHandle   = null;
  let _pendingWrite = false;
  let _writeTimer   = null;

  /* ══════════════════════════════════════════════════
     OUTILS INTERNES
  ══════════════════════════════════════════════════ */
  const round = (v, d = 2) => (v === null || v === undefined || isNaN(v)) ? null : Math.round(v * 10 ** d) / 10 ** d;
  const norm  = s => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');

  function defaultScale(bareme) {
    if (bareme <= 10) {
      return [
        { min: 9, label: 'Très Bien' }, { min: 8, label: 'Bien' }, { min: 6, label: 'Assez Bien' },
        { min: 5, label: 'Passable' },  { min: 4, label: 'Insuffisant' }, { min: 0, label: 'Médiocre' }
      ];
    }
    return [
      { min: 18, label: 'Excellent' }, { min: 16, label: 'Très Bien' }, { min: 14, label: 'Bien' },
      { min: 12, label: 'Assez Bien' }, { min: 10, label: 'Passable' }, { min: 8, label: 'Insuffisant' },
      { min: 0, label: 'Médiocre' }
    ];
  }
  const estPrimaire = cat => !!cat && (/prim/i.test(cat.nom) || +cat.bareme <= 10);
  /** Périodes par défaut : trimestres pour le primaire, semestres pour le collège / lycée */
  const defaultPeriodes = (cats = []) => {
    const prim = cats.filter(estPrimaire).map(c => c.id), sec = cats.filter(c => !estPrimaire(c)).map(c => c.id);
    return [
      { id: 1, nom: '1er Trimestre',  court: '1er',  numero: 1, categories: prim },
      { id: 2, nom: '2ème Trimestre', court: '2ème', numero: 2, categories: prim },
      { id: 3, nom: '3ème Trimestre', court: '3ème', numero: 3, categories: prim },
      { id: 4, nom: '1er Semestre',   court: '1er',  numero: 1, categories: sec },
      { id: 5, nom: '2ème Semestre',  court: '2ème', numero: 2, categories: sec }
    ].filter(p => p.categories.length);
  };

  /** Modèle des documents (bulletins, rapports, fiches) — personnalisable dans Paramétrage → Modèles de documents.
   *  Valeurs par défaut NEUTRES : aucune mention d'un pays ou d'une école. */
  const defaultModele = () => ({
    republique: '', devise_pays: '', pays_court: '',
    drapeau: ['#cccccc', '#999999', '#666666'], afficher_drapeau: false, couleur: '#1ea7d8',
    fonction_1: 'Le Directeur des Études', fonction_2: 'Le Directeur Général',
    mention_nb: 'Toute modification, rature ou falsification sur le bulletin la rend invalide.',
    ville_signature: '',
    couleur_entete: '#ffc000', couleur_alerte: '#c00000',            // en-têtes de tableaux · appréciations et avertissements
    entete_gauche: [], nom_ligne1: '', nom_ligne2: '', pied: '',        // vide = construit depuis Paramétrage → École
    initiales_colorees: true, filigrane: true, afficher_photo: true,
    couleur_titre: '#1a3a6b', couleur_bordure: '#1a3a6b',                // certificats et attestations : titre encadré · bordure décorative
    approbateur: 'les_deux',                                             // qui approuve les documents : 'etudes' | 'general' | 'les_deux'
    drapeau_image: ''                                                    // image (drapeau + nom du pays) : remplace les 3 bandes et le nom court
  });

  /** Décisions annuelles de référence (à confirmer par la direction) — modifiables dans Paramétrage → Catégories */
  const DECISIONS = {
    passage:          'Passage en classe supérieure',
    passage_revision: 'Passage avec cours de révision obligatoires',
    redoublement:     'Redoublement',
    transfert:        'Transfert',
    changement_classe:'Changement de classe',
    sortie:           'Fin de cycle',
    admis:            "Admis (classe d'examen)",
    retour:           "Réintégration d'un ancien élève",
    admission_externe:"Admission (venant d'un autre établissement)"
  };
  const defaultDecisions = bareme => bareme <= 10
    ? [{ min: 0, decision: 'redoublement' }, { min: 4, decision: 'redoublement' }, { min: 5, decision: 'passage_revision' }, { min: 6, decision: 'passage' }]
    : [{ min: 0, decision: 'redoublement' }, { min: 10, decision: 'passage' }];
  /** Barème de référence proposé pour le secondaire — appliqué uniquement après validation de la direction */
  const REFERENCE_SECONDAIRE = [
    { min: 16, label: 'Excellente' }, { min: 15, label: 'Très Bien' }, { min: 13, label: 'Bien' },
    { min: 11, label: 'Assez Bien' }, { min: 10, label: 'Passable' }, { min: 5, label: 'Insuffisant' }, { min: 0, label: 'Insuffisant' }
  ];
  const defaultTypes = (id_categorie, startId) => ([
    { id: startId,     id_categorie, nom: 'Moyenne de cours', code: 'cours', ordre: 1 },
    { id: startId + 1, id_categorie, nom: 'Composition',      code: 'compo', ordre: 2 }
  ]);

  /* ══════════════════════════════════════════════════
     DONNÉES INITIALES (SEED) — générées, déterministes
  ══════════════════════════════════════════════════ */
  /* ══════════════════════════════════════════════════
     BASE INITIALE COMMERCIALE — VIERGE
     Aucun établissement, aucune année, aucune classe, aucun élève, aucun compte ordinaire : seul le compte propriétaire (Super Administrateur)
     est créé par ensureRoles(). L'établissement se configure au premier démarrage (assistant de configuration).
     Les données de démonstration utilisées par les tests sont dans tests/donnees-demo.js (jamais chargé par l'application).
  ══════════════════════════════════════════════════ */
  const ECOLE_VIERGE = () => ({
    id: 1, nom: '', code_ecole: '', sigle: '', devise: '', logo: null, email: '', telephone: '', adresse: '', quartier: '', ville: '', pays: '', region: '', prefecture: '',
    type_etablissement: '', ministere: '', ire: '', dce: '', dsse: '', quartier_entete: '', directeur_etudes: '', directeur_general: '',
    passage_valideurs: ['superadmin', 'directeur'], modele: defaultModele(), configure: false
  });
  function _seedCommercial() {
    const now = new Date().toISOString();
    return {
      _version: SCHEMA_VERSION, _created: now, ecole: ECOLE_VIERGE(), admins: [], annees_scolaires: [],
      categories: [], periodes: [], types_evaluation: [], coef_snapshots: [], classes: [], salles: [], eleves: [], inscriptions: [], inscriptions_annulees: [],
      passages: [], declarations: [], matieres: [], classe_matieres: [], evaluations: [], notes: [], historique_notes: [], validations_resultats: [], reconductions: [],
      documents_delivres: [], journal: [], sauvegardes: [], _seq: {}
    };
  }
  /** Base de démonstration : uniquement si tests/donnees-demo.js a été chargé (bancs de test) */
  const _seedDemo = () => (typeof GS_DONNEES_DEMO === 'function')
    ? GS_DONNEES_DEMO({ defaultScale, defaultDecisions, defaultTypes, defaultPeriodes, defaultModele, estPrimaire, SCHEMA_VERSION }) : null;

  /* ══════════════════════════════════════════════════
     MIGRATION  v1 (semestres, notes_cours/compo) → v2
  ══════════════════════════════════════════════════ */
  function buildSeed() { const d = _seedDemo() || _seedCommercial(); ensureSnapshots(d); ensureRoles(d); migrate24(d); migrate25(d); return d; }

  /* ══════════════════════════════════════════════════
     MIGRATION v2.5 : progression des classes et SALLES
     • chaque classe reçoit un code, un numéro d'ordre (chiffre de son nom, sinon après le plus grand de l'année), un statut et une succession « automatique »
     • l'ancien champ texte « salle » d'une classe devient une vraie salle ; les élèves de la classe y sont rattachés (aucune donnée perdue)
     • nouvelles tables : salles, declarations (déclarations de résultats). Idempotente.
  ══════════════════════════════════════════════════ */
  function migrate25(db) {
    if (!Array.isArray(db.salles)) db.salles = [];
    if (!Array.isArray(db.declarations)) db.declarations = [];
    const now = new Date().toISOString();
    (db.classes || []).forEach(c => {
      if (!Number.isInteger(c.ordre) || c.ordre < 1) c.ordre = _niveau(c.nom) || null;
      if (!STATUTS_CLASSE.includes(c.statut)) c.statut = 'active';
      c.succession = _normaliserSuccession(c.succession);
      if (c.examen === undefined) c.examen = false;
    });
    db.classes.filter(c => !c.ordre).forEach(c => { c.ordre = Math.max(0, ...db.classes.filter(x => x.id_annee === c.id_annee && x.ordre).map(x => x.ordre)) + 1; });
    db.classes.forEach(c => { if (!c.code) c.code = _codeUnique(db, 'classes', c.id_annee, _codeDepuisNom(c.nom), c.id); else c.code = String(c.code).toUpperCase(); });
    let migrees = 0;
    db.classes.forEach(c => {
      const nom = String(c.salle || '').trim();
      if (nom) {
        let sa = db.salles.find(x => x.id_classe === c.id && norm(x.nom) === norm(nom));
        if (!sa) { sa = { id: nextId(db, 'salles'), id_annee: c.id_annee, id_classe: c.id, nom, code: _codeUnique(db, 'salles', c.id_annee, _codeDepuisNom(nom)), statut: 'active', capacite: null, date_creation: now, origine: { mode: 'migration' } }; db.salles.push(sa); migrees++; }
        db.inscriptions.forEach(i => { if (i.id_classe === c.id && (i.id_salle === undefined || i.id_salle === null)) i.id_salle = sa.id; });
      }
      delete c.salle;
    });
    if (migrees) (db._migration_log = db._migration_log || []).push({ date: now, msg: `${migrees} salle(s) créée(s) à partir de l'ancien champ « salle » des classes ; élèves rattachés.` });
  }

  /* ══════════════════════════════════════════════════
     MIGRATION v2.4 : configuration ANNUELLE
     Les catégories, périodes, types d'évaluation et matières, autrefois communs à toutes les années, sont rattachés à une année.
     • l'année de référence (active, sinon la plus récente) garde les enregistrements d'origine (aucun identifiant ne change pour elle)
     • chaque autre année reçoit sa propre copie ; ses classes, évaluations, validations et coefficients figés sont rattachés aux copies
     • les notes ne sont jamais touchées (elles référencent l'évaluation, l'affectation et l'inscription, qui ne changent pas)
     Idempotente : seuls les enregistrements sans année valide sont traités.
  ══════════════════════════════════════════════════ */
  const _copie = o => JSON.parse(JSON.stringify(o));
  const _libAnnee = a => String(a?.annee || '');
  function _anneeReference(db) {
    return db.annees_scolaires.find(a => a.statut === 'ouverte') || db.annees_scolaires.slice().sort((a, b) => _libAnnee(b).localeCompare(_libAnnee(a)))[0] || null;
  }
  function migrate24(db) {
    ['categories', 'periodes', 'types_evaluation', 'matieres', 'classes', 'classe_matieres', 'evaluations'].forEach(k => { if (!Array.isArray(db[k])) db[k] = []; });
    if (!Array.isArray(db.reconductions)) db.reconductions = [];
    const annees = db.annees_scolaires || [];
    if (!annees.length) return;
    const valides = new Set(annees.map(a => a.id));
    const sansAnnee = r => !valides.has(+r.id_annee);
    const ref = _anneeReference(db);
    const catsG = db.categories.filter(sansAnnee), persG = db.periodes.filter(sansAnnee);
    const typesG = db.types_evaluation.filter(t => sansAnnee(t) && catsG.some(c => c.id === t.id_categorie));
    const matsG = db.matieres.filter(sansAnnee);
    if (!catsG.length && !persG.length && !typesG.length && !matsG.length) return;
    const log = (db._migration_log = db._migration_log || []);
    const now = new Date().toISOString();

    // 1. catégories, périodes, types : originaux → année de référence ; copies → chaque autre année
    if (catsG.length || persG.length) {
      catsG.forEach(c => { c.id_annee = ref.id; });
      persG.forEach(p => { p.id_annee = ref.id; });
      typesG.forEach(t => { t.id_annee = ref.id; });
      annees.filter(a => a.id !== ref.id && !db.categories.some(c => c.id_annee === a.id)).forEach(a => {
        const mCat = new Map(), mPer = new Map(), mType = new Map();
        catsG.forEach(c => { const n = { ..._copie(c), id: nextId(db, 'categories'), id_annee: a.id, origine: { id: c.id, id_annee: ref.id, date: now, mode: 'migration' } }; db.categories.push(n); mCat.set(c.id, n.id); });
        persG.forEach(p => { const n = { ..._copie(p), id: nextId(db, 'periodes'), id_annee: a.id, categories: (p.categories || []).map(id => mCat.get(id) ?? id), origine: { id: p.id, id_annee: ref.id, date: now, mode: 'migration' } }; db.periodes.push(n); mPer.set(p.id, n.id); });
        typesG.forEach(t => { const n = { ..._copie(t), id: nextId(db, 'types_evaluation'), id_annee: a.id, id_categorie: mCat.get(t.id_categorie) ?? t.id_categorie, origine: { id: t.id, id_annee: ref.id, date: now, mode: 'migration' } }; db.types_evaluation.push(n); mType.set(t.id, n.id); });
        db.classes.forEach(cl => { if (cl.id_annee === a.id && mCat.has(cl.id_categorie)) cl.id_categorie = mCat.get(cl.id_categorie); });
        db.evaluations.forEach(e => { if (e.id_annee !== a.id) return; if (mPer.has(e.id_periode)) e.id_periode = mPer.get(e.id_periode); if (mType.has(e.id_type_evaluation)) e.id_type_evaluation = mType.get(e.id_type_evaluation); });
        (db.validations_resultats || []).forEach(v => { if (v.id_annee === a.id && mPer.has(v.id_periode)) v.id_periode = mPer.get(v.id_periode); });
        (db.coef_snapshots || []).forEach(s => { if (s.id_annee === a.id && mPer.has(s.id_periode)) s.id_periode = mPer.get(s.id_periode); });
      });
      // types orphelins (catégorie supprimée) : rattachés à l'année de référence
      db.types_evaluation.filter(sansAnnee).forEach(t => { t.id_annee = db.categories.find(c => c.id === t.id_categorie)?.id_annee ?? ref.id; });
    }

    // 2. matières : original → année de référence ; copie pour chaque autre année qui l'utilise dans ses affectations
    const anneeClasse = new Map(db.classes.map(c => [c.id, c.id_annee]));
    matsG.forEach(m => {
      m.id_annee = ref.id;
      const autres = new Set(db.classe_matieres.filter(cm => cm.id_matiere === m.id).map(cm => anneeClasse.get(cm.id_classe)).filter(y => y !== undefined && y !== ref.id && valides.has(y)));
      autres.forEach(y => {
        const n = { ..._copie(m), id: nextId(db, 'matieres'), id_annee: y, origine: { id: m.id, id_annee: ref.id, date: now, mode: 'migration' } };
        db.matieres.push(n);
        db.classe_matieres.forEach(cm => { if (cm.id_matiere === m.id && anneeClasse.get(cm.id_classe) === y) cm.id_matiere = n.id; });
      });
    });
    log.push({ date: now, msg: `Configuration annuelle : ${catsG.length} catégorie(s), ${persG.length} période(s), ${typesG.length} type(s) d'évaluation et ${matsG.length} matière(s) rattachés à ${ref.annee} ; chaque autre année a reçu sa propre copie.` });
  }

  /** Fige les coefficients des périodes dont les évaluations sont verrouillées (historique des résultats validés) */
  function ensureSnapshots(db) {
    db.coef_snapshots = db.coef_snapshots || [];
    db.evaluations.filter(e => e.statut === 'verrouillee').forEach(e => {
      if (db.coef_snapshots.some(x => x.id_classe === e.id_classe && x.id_annee === e.id_annee && x.id_periode === e.id_periode)) return;
      const coefs = {}; db.classe_matieres.filter(cm => cm.id_classe === e.id_classe).forEach(cm => { coefs[cm.id] = cm.coefficient; });
      db.coef_snapshots.push({ id_classe: e.id_classe, id_annee: e.id_annee, id_periode: e.id_periode, coefs, date: new Date().toISOString() });
    });
  }

  /** Migration v2.1 : périodes par catégorie, décisions annuelles, historique des coefficients, circuit des passages */
  /** Migration v2.2 : le coefficient appartient à l'AFFECTATION (classe_matieres) ; les matières et les types d'évaluation n'ont plus de coefficient / poids */
  function migrate22(db) {
    let n = 0;
    db.matieres.forEach(m => { if ('coefficient' in m) { delete m.coefficient; n++; } });
    db.types_evaluation.forEach(t => { if ('coefficient' in t) { delete t.coefficient; n++; } });
    if (n) (db._migration_log = db._migration_log || []).push({ date: new Date().toISOString(), msg: 'Coefficient des matières et poids des types d\'évaluation supprimés : seul le coefficient d\'affectation à la classe est utilisé.' });
  }
  function migrate21(db) {
    const cats = db.categories, log = (db._migration_log = db._migration_log || []);
    cats.forEach(c => {
      if (!Array.isArray(c.decisions) || !c.decisions.length) c.decisions = defaultDecisions(c.bareme);
      if (c.bareme_valide === undefined) c.bareme_valide = estPrimaire(c);
    });
    if (!db.periodes.some(p => Array.isArray(p.categories))) {
      const sec = cats.filter(c => !estPrimaire(c)), prim = cats.filter(estPrimaire);
      const trimestres = db.periodes.filter(p => /trimestre/i.test(p.nom));
      if (trimestres.length && sec.length && prim.length) {
        // primaire : trimestres existants ; secondaire : nouveaux semestres (S1, S2)
        trimestres.forEach(p => { p.categories = prim.map(c => c.id); });
        // semestres déjà créés par l'utilisateur : réutilisés (numérotés S1, S2) ; sinon créés
        const semestres = db.periodes.filter(p => !trimestres.includes(p) && /semestr/i.test(p.nom)).sort((x, y) => x.numero - y.numero).slice(0, 2);
        db.periodes.filter(p => !trimestres.includes(p) && !semestres.includes(p)).forEach(p => { p.categories = cats.map(c => c.id); });
        semestres.forEach((p, k) => { p.categories = sec.map(c => c.id); p.numero = k + 1; });
        const mk = (nom, court, numero) => { const p = { id: nextId(db, 'periodes'), nom, court, numero, categories: sec.map(c => c.id) }; db.periodes.push(p); return p; };
        const s1 = semestres[0] || mk('1er Semestre', '1er', 1);
        const s2 = semestres[1] || mk('2ème Semestre', '2ème', 2);
        const secClasses = new Set(db.classes.filter(c => sec.some(x => x.id === c.id_categorie)).map(c => c.id));
        const byNum = n => trimestres.find(p => p.numero === n)?.id;
        let moved = 0, orphan = 0;
        db.evaluations.forEach(e => {
          if (!secClasses.has(e.id_classe)) return;
          if (e.id_periode === byNum(1)) { e.id_periode = s1.id; moved++; }
          else if (e.id_periode === byNum(2)) { e.id_periode = s2.id; moved++; }
          else if (trimestres.some(p => p.id === e.id_periode)) orphan++;
        });
        log.push({ date: new Date().toISOString(), msg: `Périodes par catégorie : ${moved} évaluation(s) du collège/lycée rattachée(s) aux semestres${orphan ? `, ${orphan} évaluation(s) du 3ème trimestre non rattachée(s)` : ''}.` });
      } else db.periodes.forEach(p => { p.categories = cats.map(c => c.id); });   // périodes déjà personnalisées : applicables partout
    }
    db.classe_matieres.forEach(cm => {
      if (!cm.types_prevus) cm.types_prevus = { cours: true, compo: true };
      if (!Array.isArray(cm.historique)) cm.historique = [{ coefficient: cm.coefficient, date: new Date().toISOString(), motif: 'Initial' }];
    });
    ensureSnapshots(db);
    db.passages.forEach(p => { if (!p.statut) { p.statut = 'valide'; p.type = p.type || 'historique'; } });
    db.ecole = db.ecole || {};
    if (!Array.isArray(db.ecole.passage_valideurs)) db.ecole.passage_valideurs = ['superadmin', 'directeur'];
    db.ecole.modele = { ...defaultModele(), ...(db.ecole.modele || {}) };
  }

  function migrate(db) {
    if (!db || typeof db !== 'object') return buildSeed();
    if (db._version === SCHEMA_VERSION) return db;

    ['admins', 'annees_scolaires', 'categories', 'classes', 'eleves', 'inscriptions', 'passages', 'matieres',
      'classe_matieres', 'journal', 'sauvegardes', 'coef_snapshots'].forEach(k => { if (!Array.isArray(db[k])) db[k] = []; });

    db.categories = db.categories.map(c => {
      const bareme = c.bareme || (/prim/i.test(c.nom) ? 10 : 20);
      return { ...c, bareme, seuil: c.seuil || bareme / 2, appreciations: c.appreciations || defaultScale(bareme) };
    });
    db.periodes = db.periodes?.length ? db.periodes : defaultPeriodes(db.categories);

    const oldTypes = db.types_evaluation || [];
    const oldEvals = db.evaluations || [];
    const oldNotes = db.notes || [];
    let types = oldTypes.length && oldTypes[0].code ? oldTypes : [];
    if (!types.length) {
      db.categories.forEach(c => types.push(...defaultTypes(c.id, types.length + 1)));
    }
    db.types_evaluation = types;

    // Conversion des anciennes évaluations/notes (une évaluation par matière) en évaluations de classe + notes simples
    if (oldEvals.length && !oldEvals[0].id_periode) {
      const evals = [], newNotes = [], evMap = new Map(), noteMap = new Map();
      const oldEvById = new Map(oldEvals.map(e => [e.id, e]));
      const getEv = (id_classe, id_annee, id_periode, id_type, locked) => {
        const key = [id_classe, id_annee, id_periode, id_type].join('|');
        if (!evMap.has(key)) {
          const ev = { id: evals.length + 1, id_classe, id_annee, id_periode, id_type_evaluation: id_type, statut: locked ? 'verrouillee' : 'ouverte', date_creation: new Date().toISOString() };
          evals.push(ev); evMap.set(key, ev);
        } else if (!locked) evMap.get(key).statut = 'ouverte';
        return evMap.get(key);
      };
      oldNotes.forEach(n => {
        const oe = oldEvById.get(n.id_evaluation); if (!oe) return;
        const cl = db.classes.find(c => c.id === oe.id_classe); if (!cl) return;
        const cat = db.categories.find(c => c.id === cl.id_categorie); if (!cat) return;
        const ot = oldTypes.find(t => t.id === oe.id_type_evaluation);
        const p = /3/.test(ot?.nom || '') ? 3 : /2/.test(ot?.nom || '') ? 2 : 1;
        const cm = db.classe_matieres.find(x => x.id === oe.id_classe_matiere);
        const oldBareme = cm?.bareme || 20;
        [['cours', n.note_cours], ['compo', n.note_composition]].forEach(([code, v]) => {
          if (v === null || v === undefined || v === '') return;
          const t = types.find(x => x.id_categorie === cat.id && x.code === code); if (!t) return;
          const ev = getEv(cl.id, oe.id_annee, p, t.id, oe.statut === 'terminee');
          const key = [ev.id, oe.id_classe_matiere, n.id_inscription].join('|');
          if (noteMap.has(key)) return;
          const valeur = round(Math.min(cat.bareme, +v * cat.bareme / oldBareme));
          const rec = { id: newNotes.length + 1, id_evaluation: ev.id, id_classe_matiere: oe.id_classe_matiere, id_inscription: n.id_inscription,
            valeur, date_saisie: n.date_saisie || new Date().toISOString(), date_modification: n.date_modification || new Date().toISOString() };
          newNotes.push(rec); noteMap.set(key, rec);
        });
      });
      db.evaluations = evals; db.notes = newNotes;
    } else {
      db.evaluations = oldEvals; db.notes = oldNotes;
    }

    // Affectations : barème imposé par le niveau, pas de doublon classe/matière
    const seen = new Set();
    db.classe_matieres = db.classe_matieres.filter(cm => {
      const k = cm.id_classe + '|' + cm.id_matiere; if (seen.has(k)) return false; seen.add(k); return true;
    }).map(cm => {
      const cl = db.classes.find(c => c.id === cm.id_classe);
      const cat = cl && db.categories.find(c => c.id === cl.id_categorie);
      return { ...cm, bareme: cat ? cat.bareme : cm.bareme };
    });

    db.eleves.forEach(e => { if (e.photo === undefined) e.photo = null; });

    db.ecole = db.ecole || {};                                   // aucune valeur propre à un établissement n'est injectée

    migrate21(db);
    migrate22(db);
    ensureRoles(db);
    migrate24(db);
    migrate25(db);

    // Séquences : toujours au-delà du plus grand identifiant existant
    db._seq = db._seq || {};
    db._version = SCHEMA_VERSION;
    return db;
  }

  /* ══════════════════════════════════════════════════
     CACHE MÉMOIRE + ÉVÉNEMENTS + MÉMOÏSATION
  ══════════════════════════════════════════════════ */
  let _cache = null;
  let _rev = 0;                    // incrémenté à chaque modification
  let _memo = new Map();
  const _listeners = new Set();
  let _emitScheduled = false;
  let _storageFull = false;

  function memo(key, fn) {
    if (_memo.has(key)) return _memo.get(key);
    const v = fn(); _memo.set(key, v); return v;
  }
  function _touch() {
    _rev++; _memo = new Map();
  }
  let _emitExterne = false;
  function _emit(externe) {
    if (externe) _emitExterne = true;
    if (_emitScheduled) return;
    _emitScheduled = true;
    setTimeout(() => {
      _emitScheduled = false;
      const info = { externe: _emitExterne }; _emitExterne = false;
      _listeners.forEach(fn => { try { fn(info); } catch (e) { console.error('[GEST SCHOOL] listener', e); } });
    }, 0);
  }
  /** S'abonner aux modifications de données. Retourne la fonction de désabonnement. */
  function onChange(fn) { _listeners.add(fn); return () => _listeners.delete(fn); }

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('storage', e => {
      if (e.key === LS_KEY) { _cache = null; _touch(); _emit(true); }
    });
  }

  /**
   * Sérialisation : les notes (de loin la plus grosse table) sont stockées sous forme de tableaux [id, évaluation, matière de classe, inscription, valeur].
   * lisible = true → le reste du document est indenté (database.txt, exports). _unpack() relit les deux formats (anciennes bases comprises).
   */
  function _ser(db, lisible) {
    const { notes, notes_c, ...rest } = db;                     // notes_c : base encore au format compact (jamais perdue)
    const nc = Array.isArray(notes) ? JSON.stringify(notes.map(n => [n.id, n.id_evaluation, n.id_classe_matiere, n.id_inscription, n.valeur])) : JSON.stringify(Array.isArray(notes_c) ? notes_c : []);
    if (!lisible) return JSON.stringify({ ...rest, notes_c: JSON.parse('[]') }).replace('"notes_c":[]', '"notes_c":' + nc);
    return JSON.stringify(rest, null, 2).replace(/\n}$/, ',\n  "notes_c": ' + nc + '\n}');
  }
  function _unpack(db) {
    if (db && Array.isArray(db.notes_c)) {
      const now = new Date().toISOString();
      db.notes = db.notes_c.map(a => ({ id: a[0], id_evaluation: a[1], id_classe_matiere: a[2], id_inscription: a[3], valeur: a[4], date_saisie: now, date_modification: now }));
      delete db.notes_c;
    }
    return db;
  }

  /* ── Contrainte d'unicité (comme un index unique de base de données) : une seule inscription par élève et par année scolaire.
        Vérifiée à chaque enregistrement ; une violation annule l'opération (la base revient à son dernier état enregistré).
        Les doublons éventuellement présents dans une ancienne base sont signalés, jamais supprimés silencieusement. ── */
  let _doublonsConnus = new Set();
  function _clesDoublons(db) {
    const vu = new Set(), d = new Set();
    (db.inscriptions || []).forEach(i => { const k = i.id_eleve + '|' + i.id_annee; if (vu.has(k)) d.add(k); vu.add(k); });
    return d;
  }
  function _verifierContraintes(db) {
    for (const k of _clesDoublons(db)) if (!_doublonsConnus.has(k)) {
      _cache = null; _touch();
      const err = new Error('Contrainte d\'unicité : cet élève a déjà une inscription pour cette année scolaire. L\'opération a été annulée.'); err.code = 'UNICITE'; throw err;
    }
  }
  const getDoublonsInscriptions = () => [..._clesDoublons(load())].map(k => { const [e, a] = k.split('|').map(Number); return { id_eleve: e, id_annee: a }; });

  function load() {
    if (_cache) return _cache;
    const raw = localStorage.getItem(LS_KEY);
    let db;
    if (!raw) {
      db = buildSeed();
    } else {
      try {
        db = _unpack(JSON.parse(raw));
        ensureRoles(db);
        if (db.ecole && !db.ecole.modele) db.ecole.modele = defaultModele();
        if (db.ecole && !Array.isArray(db.ecole.passage_valideurs)) db.ecole.passage_valideurs = ['superadmin', 'directeur'];
        if (db._version !== SCHEMA_VERSION) {
          try { localStorage.setItem(LS_BACKUP_KEY, raw); } catch { /* quota */ }
          db = migrate(db);
        }
      } catch { db = buildSeed(); }
    }
    if (!Array.isArray(db.inscriptions_annulees)) db.inscriptions_annulees = [];
    if (db.ecole && db.ecole.configure === undefined) db.ecole.configure = !!String(db.ecole.nom || '').trim();
    if (!Array.isArray(db.historique_notes)) db.historique_notes = [];
    _fusionLicences(db);
    _idBase(db);
    if (!Array.isArray(db.declarations)) db.declarations = [];
    _cache = db;
    _doublonsConnus = _clesDoublons(db);
    _touch();
    try { localStorage.setItem(LS_KEY, _ser(db)); } catch { /* quota */ }
    if (!raw) _scheduleFileWrite();
    return _cache;
  }

  function save(db) {
    if (db && db !== _cache) { _cache = migrate(db); _doublonsConnus = _clesDoublons(_cache); _fusionLicences(_cache); }   // base remplacée (restauration, import) : état de référence
    _idBase(_cache);
    _verifierContraintes(_cache);
    _cache._saved_at = new Date().toISOString();
    _touch();
    try {
      localStorage.setItem(LS_KEY, _ser(_cache));
      _storageFull = false;
    } catch (e) {
      if (!_storageFull) {
        _storageFull = true;
        console.warn('[GEST SCHOOL] localStorage plein :', e.message);
        if (typeof App !== 'undefined' && App.toast)
          App.toast('warning', 'Stockage navigateur plein', 'Liez database.txt (badge en haut) ou exportez vos données.', 8000);
      }
    }
    _scheduleFileWrite();
    _emit();
  }

  function _scheduleFileWrite() {
    clearTimeout(_writeTimer);
    _pendingWrite = true;
    _writeTimer = setTimeout(() => _writeToFile(), 800);
  }

  async function _writeToFile() {
    if (!_fileHandle || !_cache) return;
    if (_conflitBase || _fichierBloque) return;   // fichier illisible ou choix en attente : il n'est jamais écrasé
    if (_ecritureEnCours) { _scheduleFileWrite(); return; }
    _ecritureEnCours = true;
    try {
      const texte = _ser(_cache, true);
      const writable = await _fileHandle.createWritable();
      await writable.write(texte);
      await writable.close();
      _noterSig(texte); _derniereCle = null;
      _pendingWrite = false;
      _updateSyncIndicator(true);
    } catch (e) {
      console.warn('[GEST SCHOOL] Écriture database.txt échouée:', e.message);
      _updateSyncIndicator(false, e.message);
    } finally { _ecritureEnCours = false; }
  }

  function _updateSyncIndicator(ok, msg) {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('db-sync-indicator');
    if (!el) return;
    el.innerHTML = ok
      ? '<i class="fas fa-database" style="color:var(--success)"></i> <span style="color:var(--success)">database.txt ✓</span>'
      : `<i class="fas fa-database" style="color:var(--warning)"></i> <span style="color:var(--warning)">localStorage</span>`;
    el.title = ok ? 'Synchronisé avec database.txt' : (msg || 'Stocké dans localStorage');
  }

  /* ── Mémorisation du fichier lié (IndexedDB) pour le reconnecter automatiquement au prochain démarrage ── */
  const _idb = () => new Promise((res, rej) => {
    const r = indexedDB.open('ibkschool_files', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('handles');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  async function _saveHandle(h) {
    try { const d = await _idb(); await new Promise((res, rej) => { const t = d.transaction('handles', 'readwrite'); t.objectStore('handles').put(h, HANDLE_KEY); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch (e) { console.warn('[GEST SCHOOL] mémorisation du fichier:', e.message); }
  }
  async function _loadHandle() {
    try { const d = await _idb(); return await new Promise((res, rej) => { const q = d.transaction('handles').objectStore('handles').get(HANDLE_KEY); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); } catch { return null; }
  }

  /* ══════════════════════════════════════════════════
     LIAISON AVEC UNE BASE EXTERNE (fichier database.txt, dossier portable)
     • chaque base porte un identifiant (_base_id) : on reconnaît « la même base » d'un poste à l'autre ;
     • même base → la version la plus récente l'emporte (fichier → poste ou poste → fichier) ;
     • poste vierge (aucun élève, aucune année, établissement non renseigné) → la base du fichier est reprise automatiquement ;
     • fichier vierge → les données du poste y sont écrites ;
     • deux bases DIFFÉRENTES et non vides → rien n'est écrit ni remplacé : l'utilisateur choisit (resoudreConflitBase) ;
     • à chaque reprise : licences fusionnées (une clé utilisée sur ce poste OU dans la base reste utilisée), photos et logo
       (stockés dans la base) repris tels quels, l'utilisateur connecté garde son accès.
  ══════════════════════════════════════════════════ */
  let _conflitBase = null;                                   // { fichier, poste, db } tant que l'utilisateur n'a pas choisi
  function _idBase(db) {
    if (db && !db._base_id) db._base_id = 'B' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    return db?._base_id;
  }
  const _estBaseGestSchool = db => !!db && typeof db === 'object' && !Array.isArray(db) && (Array.isArray(db.admins) || Array.isArray(db.eleves)) && ('ecole' in db || 'annees_scolaires' in db);
  const _estVierge = db => !db || (!(db.eleves || []).length && !(db.annees_scolaires || []).length && !String(db.ecole?.nom || '').trim());
  /** Aucune donnée scolaire (ni élève, ni année, ni classe, ni note) — ex. base réinitialisée : l'établissement peut être renseigné */
  const _sansDonnees = db => !db || (!(db.eleves || []).length && !(db.annees_scolaires || []).length && !(db.classes || []).length && !(db.notes || db.notes_c || []).length);
  function _resumeBase(db) {
    return {
      ecole: String(db?.ecole?.nom || '').trim() || '(établissement non renseigné)',
      eleves: (db?.eleves || []).length,
      notes: (db?.notes || db?.notes_c || []).length,
      annees: (db?.annees_scolaires || []).map(a => a.annee).join(', ') || '—',
      enregistre_le: db?._saved_at || ''
    };
  }
  /* Signature (empreinte) du dernier contenu du fichier lu ou écrit par l'application, conservée d'un démarrage à l'autre :
     contenu identique → le fichier n'a pas changé depuis, la base du poste (plus récente) y est écrite ;
     contenu différent → le fichier a été remplacé ou modifié en dehors de l'application : SA base est reprise intégralement. */
  const LS_SIG_FICHIER = 'ibkschool_fichier_signature';
  let _sigFichier = null, _derniereCle = null, _ecritureEnCours = false, _verifEnCours = false, _fichierBloque = '', _surveillance = null;
  const _sigMemorisee = () => { if (_sigFichier == null) { try { _sigFichier = localStorage.getItem(LS_SIG_FICHIER) || ''; } catch { _sigFichier = ''; } } return _sigFichier; };
  const _noterSig = t => { _sigFichier = _hash(t); try { localStorage.setItem(LS_SIG_FICHIER, _sigFichier); } catch { /* quota */ } };
  const _nettoyerTexte = t => String(t || '').replace(/^﻿/, '');              // BOM ajouté par le Bloc-notes de Windows
  function _parserBase(txt) {
    let db;
    try { db = _unpack(JSON.parse(txt)); } catch { throw new Error('Fichier illisible : ce n\'est pas une base GEST SCHOOL valide (JSON incorrect).'); }
    if (!_estBaseGestSchool(db)) throw new Error('Ce fichier n\'est pas une base de données GEST SCHOOL.');
    return db;
  }
  async function _texteFichier(h = _fileHandle) { return _nettoyerTexte(await (await h.getFile()).text()); }
  async function _lireFichierLie(h = _fileHandle) {
    const txt = await _texteFichier(h);
    if (!txt.trim()) return null;
    return _parserBase(txt);
  }
  /** Clé rapide (taille, date) pour savoir si le fichier a bougé sans le relire en entier */
  async function _cleFichier(h = _fileHandle) {
    try {
      if (h.portable) { const s = await _pontPortable()?.stat?.(); return s ? [s.nom, s.taille, s.modifie, s.cree].join('|') : null; }
      const f = await h.getFile(); return [f.name, f.size, f.lastModified].join('|');
    } catch { return null; }
  }
  /** Reprend INTÉGRALEMENT une base externe : établissement, années, classes, élèves, notes, comptes, rôles, licences, photos, logo */
  function _adopter(fileDb) {
    const db = ensureRoles(migrate(fileDb));
    if (!Array.isArray(db.inscriptions_annulees)) db.inscriptions_annulees = [];
    if (!Array.isArray(db.historique_notes)) db.historique_notes = [];
    if (!Array.isArray(db.declarations)) db.declarations = [];
    if (db.ecole && !db.ecole.modele) db.ecole.modele = defaultModele();
    if (db.ecole && db.ecole.configure === undefined) db.ecole.configure = !!String(db.ecole.nom || '').trim();
    _fusionLicences(db); _idBase(db);
    _cache = db; _doublonsConnus = _clesDoublons(db); _anneeVueId = undefined;
    try { localStorage.setItem(LS_KEY, _ser(_cache)); } catch { /* quota : le miroir durable prend le relais */ }
    try { _miroirPlanifier(); } catch { /* miroir indisponible */ }
    _touch(); _emit(true);
  }
  /** Reprise du fichier : sauvegarde durable de la base du poste d'abord (rien n'est perdu), puis remplacement complet */
  async function _reprendreFichier(fileDb, txt, raison) {
    clearTimeout(_writeTimer); _pendingWrite = false;
    if (!(_estVierge(_cache) && _sansDonnees(_cache)) && _hash(_ser(_cache, true)) !== _hash(txt)) {
      try { await _creerSauvegardeDurable(raison); } catch (e) { console.warn('[GEST SCHOOL] sauvegarde avant reprise :', e.message); }
    }
    _adopter(fileDb); _noterSig(txt);
    try { _tracer('SAUVEGARDE', 'UPDATE', `Base reprise depuis ${_fileHandle?.name || 'le fichier lié'} : ${_resumeBase(fileDb).eleves} élève(s), années ${_resumeBase(fileDb).annees}`); } catch { /* journal */ }
    await _writeToFile();
    if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('gs:base-reprise', { detail: _resumeBase(_cache) }));
  }

  /** Rapproche la base du poste et celle du fichier lié. Retour : 'file' | 'app' | 'erreur' */
  async function _syncFromFile() {
    load();
    _conflitBase = null; _fichierBloque = ''; _demarrerSurveillance();
    let txt = '';
    try { txt = await _texteFichier(); } catch (e) { console.warn('[GEST SCHOOL] lecture du fichier lié :', e.message); _fichierBloque = e.message; return 'erreur'; }
    if (!txt.trim()) { await _writeToFile(); return 'app'; }                       // fichier neuf : la base du poste y est écrite
    let fileDb;
    try { fileDb = _parserBase(txt); }
    catch (e) { _fichierBloque = e.message; console.warn('[GEST SCHOOL]', e.message); return 'erreur'; }   // jamais écrasé : l'utilisateur le corrige ou en choisit un autre
    _derniereCle = await _cleFichier();
    // fichier vierge ou sans données scolaires (base réinitialisée, fichier neuf) : il ne remplace JAMAIS une base qui en contient
    if ((_estVierge(fileDb) || _sansDonnees(fileDb)) && !_sansDonnees(_cache)) { await _writeToFile(); return 'app'; }
    // même contenu que la dernière fois : le fichier n'a pas été touché, la base du poste est la plus récente
    if (_hash(txt) === _sigMemorisee() && !((fileDb._saved_at || '') > (_cache._saved_at || ''))) { await _writeToFile(); return 'app'; }
    // fichier nouveau, remplacé ou modifié : tout son contenu est repris
    await _reprendreFichier(fileDb, txt, 'avant-reprise-fichier');
    return 'file';
  }

  /**
   * Surveillance du fichier lié : toute modification faite EN DEHORS de l'application (fichier remplacé, copié depuis une clé USB,
   * modifié sur un autre poste) est détectée et reprise automatiquement. L'événement « gs:base-reprise » prévient l'interface.
   */
  async function verifierFichier() {
    if (!_fileHandle || _ecritureEnCours || _verifEnCours || _conflitBase) return null;
    _verifEnCours = true;
    try {
      const cle = await _cleFichier();
      if (cle && cle === _derniereCle && !_fichierBloque) return null;
      const txt = await _texteFichier();
      _derniereCle = cle;
      if (!txt.trim() || _hash(txt) === _sigMemorisee()) { _fichierBloque = ''; return null; }
      let fileDb;
      try { fileDb = _parserBase(txt); } catch (e) { if (_fichierBloque !== e.message) console.warn('[GEST SCHOOL]', e.message); _fichierBloque = e.message; _updateSyncIndicator(false, e.message); return 'erreur'; }
      _fichierBloque = '';
      if (_estVierge(fileDb) && _estVierge(_cache)) return null;
      if (_sansDonnees(fileDb) && !_sansDonnees(_cache)) { await _writeToFile(); return null; }   // jamais d'effacement des élèves par un fichier vide
      await _reprendreFichier(fileDb, txt, 'avant-reprise-fichier');
      _updateSyncIndicator(true);
      return 'file';
    } catch (e) { console.warn('[GEST SCHOOL] surveillance du fichier :', e.message); return null; }
    finally { _verifEnCours = false; }
  }
  function _demarrerSurveillance() {
    if (_surveillance || typeof setInterval === 'undefined') return;
    _surveillance = setInterval(() => { verifierFichier(); }, 4000);
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('focus', () => { verifierFichier(); });
  }
  const etatFichierLie = () => ({ lie: !!_fileHandle, erreur: _fichierBloque || '' });

  /** Deux bases différentes : résumé des deux pour l'écran de choix (null s'il n'y a pas de conflit) */
  const getConflitBase = () => _conflitBase ? { fichier: { ..._conflitBase.fichier }, poste: { ..._conflitBase.poste }, nom_fichier: _fileHandle?.name || '' } : null;
  /**
   * Choix de l'utilisateur :
   *   'fichier' → la base du fichier devient la base de travail (sauvegarde permanente du poste d'abord) ;
   *   'poste'   → les données du poste sont écrites dans le fichier (le contenu précédent du fichier est d'abord téléchargé) ;
   *   'annuler' → le fichier est délié, rien n'est modifié.
   */
  async function resoudreConflitBase(choix) {
    const c = _conflitBase; if (!c) return null;
    if (choix === 'fichier') {
      await _creerSauvegardeDurable('avant-liaison');
      _conflitBase = null; _adopter(c.db);
      _tracer('SAUVEGARDE', 'UPDATE', `Base « ${c.fichier.ecole} » ouverte depuis ${_fileHandle?.name || 'le fichier lié'} (${c.fichier.eleves} élève(s)) — base précédente sauvegardée`);
    } else if (choix === 'poste') {
      _download(new Blob([_ser(c.db, true)], { type: 'text/plain;charset=utf-8' }), `database_remplacee_${_horodatage(new Date())}.txt`);
      _conflitBase = null;
      _tracer('SAUVEGARDE', 'UPDATE', `Fichier ${_fileHandle?.name || ''} remplacé par les données du poste (ancien contenu téléchargé)`);
    } else {
      _conflitBase = null;
      if (!_fileHandle?.portable) { _fileHandle = null; await _oublierHandle(); }
      _updateSyncIndicator(false, 'Liaison annulée');
      return 'annule';
    }
    await _writeToFile(); _updateSyncIndicator(true);
    return choix;
  }

  /** Ouvrir une AUTRE base existante (clé USB, autre poste, copie reçue) et la lier : elle est lue automatiquement */
  async function ouvrirAutreBase() {
    if (!window.showOpenFilePicker) return { etat: 'unsupported' };
    let h;
    try {
      [h] = await window.showOpenFilePicker({ multiple: false, excludeAcceptAllOption: false,
        types: [{ description: 'Base de données GEST SCHOOL', accept: { 'text/plain': ['.txt'], 'application/json': ['.json'] } }] });
    } catch (e) { if (e.name === 'AbortError') return { etat: 'annule' }; throw e; }
    const db = await _lireFichierLie(h).catch(e => { throw new Error(e instanceof SyntaxError ? 'Fichier illisible : ce n\'est pas une base GEST SCHOOL valide.' : e.message); });
    if (!db) throw new Error('Ce fichier est vide.');
    if ((await h.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Autorisation d\'écriture refusée : la base ne peut pas être liée.');
    if (_fileHandle && !_conflitBase) { try { await _writeToFile(); } catch { /* l'ancien fichier reste tel quel */ } }
    _conflitBase = null; _fileHandle = h; await _saveHandle(h);
    const r = await _syncFromFile();
    _updateSyncIndicator(r === 'file' || r === 'app', _fichierBloque);
    return { etat: r, resume: _resumeBase(r === 'conflit' ? _conflitBase.db : _cache) };
  }
  async function _oublierHandle() {
    try { const d = await _idb(); await new Promise(res => { const t = d.transaction('handles', 'readwrite'); t.objectStore('handles').delete(HANDLE_KEY); t.oncomplete = res; t.onerror = res; }); } catch { /* rien */ }
  }
  /** Poignées mémorisées supplémentaires (dossier des photos…) */
  async function memoriserPoignee(cle, h) {
    try { const d = await _idb(); await new Promise((res, rej) => { const t = d.transaction('handles', 'readwrite'); t.objectStore('handles').put(h, 'x:' + cle); t.oncomplete = res; t.onerror = () => rej(t.error); }); return true; } catch { return false; }
  }
  async function lirePoignee(cle) {
    try { const d = await _idb(); return await new Promise(res => { const q = d.transaction('handles').objectStore('handles').get('x:' + cle); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch { return null; }
  }

  /* ── Mode PORTABLE (application de bureau) : dossier « GEST-SCHOOL-DONNEES » à côté du programme ──
     Le processus principal y lit / écrit database.txt ; la page le voit comme un fichier lié ordinaire. */
  const _pontPortable = () => (typeof window !== 'undefined' && window.gestStockage) || null;
  function _poigneePortable(info) {
    const pont = _pontPortable();
    return {
      portable: true, name: info.fichier, dossier: info.dossier, kind: 'file',
      async getFile() { const t = await pont.lire(); return { text: async () => String(t || '') }; },
      async createWritable() {
        let tampon = '';
        return { write: async s => { tampon += s; }, close: async () => { const r = await pont.ecrire(tampon); if (!r?.ok) throw new Error(r?.erreur || 'écriture impossible'); } };
      },
      async queryPermission() { return 'granted'; }, async requestPermission() { return 'granted'; }
    };
  }
  async function _demarrerPortable() {
    const pont = _pontPortable(); if (!pont) return null;
    let info = null; try { info = await pont.info(); } catch { return null; }
    if (!info?.actif) return null;
    _fileHandle = _poigneePortable(info);
    const r = await _syncFromFile();
    _updateSyncIndicator(r === 'file' || r === 'app', _fichierBloque);
    return { ...info, etat: r };
  }
  const infoPortable = async () => { const p = _pontPortable(); if (!p) return null; try { return await p.info(); } catch { return null; } };

  async function openFileHandle() {
    if (!window.showSaveFilePicker) return false;
    try {
      _fileHandle = await window.showSaveFilePicker({
        suggestedName: FILE_NAME,
        types: [{ description: 'Base de données GEST SCHOOL', accept: { 'text/plain': ['.txt'] } }]
      });
      await _saveHandle(_fileHandle);
      await _syncFromFile();
      _updateSyncIndicator(true);
      return true;
    } catch (e) {
      if (e.name !== 'AbortError') console.warn('[GEST SCHOOL] FileHandle:', e.message);
      return false;
    }
  }

  /** Au démarrage : retrouve le fichier mémorisé. État : unsupported | none | linked | needs-permission */
  async function restoreFileHandle() {
    if (_fileHandle?.portable) { _updateSyncIndicator(!_fichierBloque, _fichierBloque); return 'linked'; }   // déjà relié au démarrage
    if (await _demarrerPortable()) return _conflitBase ? 'conflit' : 'linked';
    if (!window.showSaveFilePicker) return 'unsupported';
    const h = await _loadHandle();
    if (!h) return 'none';
    _fileHandle = h;
    try {
      if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') {
        const r = await _syncFromFile(); _updateSyncIndicator(r === 'file' || r === 'app', _fichierBloque); return r === 'conflit' ? 'conflit' : 'linked';
      }
    } catch { /* handle invalide */ }
    return 'needs-permission';
  }
  /** Après un clic de l'utilisateur : redemande l'autorisation d'écriture sur le fichier mémorisé */
  async function reconnectFile() {
    if (!_fileHandle) return openFileHandle();
    try {
      if ((await _fileHandle.requestPermission({ mode: 'readwrite' })) !== 'granted') return false;
      const r = await _syncFromFile(); _updateSyncIndicator(r === 'file' || r === 'app', _fichierBloque); return r === 'conflit' ? 'conflit' : true;
    } catch (e) { console.warn('[GEST SCHOOL] reconnexion:', e.message); return false; }
  }
  async function readFromFile() {
    if (!_fileHandle) return false;
    try {
      const txt = await _texteFichier();
      if (!txt.trim()) return false;
      const fdb = _parserBase(txt);
      if (_sansDonnees(fdb) && !_sansDonnees(_cache)) { console.warn('[GEST SCHOOL] Lecture refusée : le fichier ne contient aucune donnée scolaire.'); return false; }
      await _reprendreFichier(fdb, txt, 'avant-lecture-fichier');
      return true;
    } catch (e) { console.warn('[GEST SCHOOL] Lecture fichier:', e.message); return false; }
  }

  async function syncToFile() { load(); await _writeToFile(); }

  function _download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click();                    // l'ancre doit être dans la page pour que tous les navigateurs téléchargent
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
  }
  function exportToTxt() {
    _download(new Blob([_ser(load(), true)], { type: 'text/plain;charset=utf-8' }), FILE_NAME);
  }
  function importFromFile(file, callback) {
    const reader = new FileReader();
    reader.onload = e => {
      try { const parsed = _unpack(JSON.parse(e.target.result)); save(parsed); callback && callback(true, parsed); }
      catch (err) { callback && callback(false, err.message); }
    };
    reader.readAsText(file);
  }
  /**
   * Réinitialisation : TOUTES les données de l'établissement sont supprimées (années, classes, élèves, inscriptions, passages,
   * matières, affectations, évaluations, notes, journal, sauvegardes, historiques de coefficients).
   * Sont conservés : les comptes utilisateurs (administrateurs) et la configuration de l'établissement
   * (identité, modèles de documents, catégories, périodes, types d'évaluation). Aucune donnée de démonstration n'est rechargée.
   */
  function reset(user) {
    const cur = load();
    const fresh = buildSeed();
    ['annees_scolaires', 'classes', 'eleves', 'inscriptions', 'inscriptions_annulees', 'passages', 'declarations', 'salles', 'matieres',
      'classe_matieres', 'evaluations', 'notes', 'coef_snapshots', 'journal', 'sauvegardes', 'documents_delivres',
      'historique_notes', 'validations_resultats', 'reconductions'].forEach(k => { fresh[k] = []; });
    fresh.admins = cur.admins;
    fresh.ecole = { ...cur.ecole };
    // configuration de l'année affichée conservée comme modèle détaché : elle sera rattachée à la première année créée
    const vue = getAnneeVue()?.id ?? null;
    const garder = r => vue === null || r.id_annee === vue;
    const detacher = r => { const n = { ...r }; delete n.id_annee; delete n.origine; return n; };
    fresh.categories = cur.categories.filter(garder).map(detacher);
    fresh.periodes = cur.periodes.filter(garder).map(detacher);
    fresh.types_evaluation = cur.types_evaluation.filter(garder).map(detacher);
    fresh.roles = cur.roles;
    fresh.annees_scolaires = [];
    fresh._seq = {};
    try { localStorage.removeItem(LS_BACKUP_KEY); } catch { /* rien */ }
    _cache = null; save(fresh); return _cache;
  }

  /* ══════════════════════════════════════════════════
     RÔLES, PERMISSIONS, HIÉRARCHIE DES COMPTES ET SESSION
     • permissions DÉTAILLÉES par module et par action (consulter, créer, modifier, supprimer, valider, imprimer, exporter)
     • les rôles sont des DONNÉES (db.roles) ; les anciens identifiants (ex. « classes.gerer ») restent reconnus et sont migrés
     • chaque opération sensible est vérifiée ICI, dans la couche de données, et pas seulement dans l'interface
     • HIÉRARCHIE : chaque compte a un créateur (cree_par) ; on n'administre que ses SUBORDONNÉS (descendants), jamais un supérieur ni un pair ;
       le Super Administrateur racine (premier super administrateur) est au sommet : personne d'autre ne peut le voir en détail, le modifier ou le supprimer
     • ANTI-ÉLÉVATION : on ne peut attribuer un rôle, ni créer / modifier un rôle, qu'avec des permissions que l'on possède soi-même
     • mots de passe : jamais stockés en clair (SHA-256 salé et itéré), jamais renvoyés à l'interface
     • journal d'audit : création / modification / suppression de comptes et de rôles, mots de passe, connexions échouées, refus de permission
  ══════════════════════════════════════════════════ */
  const ACTIONS = { voir: 'Consulter', creer: 'Créer', modifier: 'Modifier', supprimer: 'Supprimer', valider: 'Valider', imprimer: 'Imprimer', exporter: 'Exporter' };
  const MODULES_PERM = [
    { module: 'Scolarité', icone: 'fa-school', ressources: [
      ['eleves', 'Élèves', ['voir', 'creer', 'modifier', 'supprimer', 'imprimer', 'exporter'], { supprimer: 'Archiver / restaurer' }],
      ['classes', 'Classes, niveaux et salles', ['voir', 'creer', 'modifier', 'supprimer']],
      ['inscriptions', 'Inscriptions et réinscriptions', ['voir', 'creer', 'modifier', 'supprimer'], { modifier: 'Modifier (classe, salle, statut — motif obligatoire)', supprimer: 'Annuler une inscription (motif obligatoire, tracé)' }],
      ['passages', 'Décisions de passage (réinscription)', ['voir', 'creer', 'modifier', 'valider'], { voir: 'Consulter l\'historique des décisions', creer: 'Proposer', modifier: 'Corriger une déclaration de résultats (motif obligatoire)', valider: 'Décider contre la proposition / sans moyenne (motif obligatoire)' }]] },
    { module: 'Pédagogie', icone: 'fa-book-open', ressources: [
      ['matieres', 'Matières', ['voir', 'creer', 'modifier', 'supprimer']],
      ['affectations', 'Affectations des matières', ['creer', 'modifier', 'supprimer']],
      ['evaluations', 'Évaluations', ['voir', 'modifier'], { modifier: 'Rouvrir une évaluation ou des résultats définitifs' }],
      ['notes', 'Notes', ['voir', 'creer', 'modifier', 'supprimer', 'valider', 'imprimer', 'exporter'], { creer: 'Saisir', valider: 'Verrouiller une évaluation', imprimer: 'Imprimer les fiches de notes', exporter: 'Exporter les fiches de notes' }]] },
    { module: 'Résultats', icone: 'fa-chart-bar', ressources: [
      ['bulletins', 'Bulletins', ['voir', 'imprimer', 'exporter'], { exporter: 'Exporter (PDF, CSV)' }],
      ['rapports', 'Rapports', ['voir', 'imprimer', 'exporter']],
      ['statistiques', 'Statistiques', ['voir', 'exporter']],
      ['palmares', 'Palmarès', ['voir', 'imprimer']],
      ['resultats', 'Résultats définitifs', ['valider'], { valider: 'Valider (verrouillage définitif)' }]] },
    { module: 'Documents scolaires', icone: 'fa-stamp', ressources: [
      ['documents', 'Certificats et attestations', ['voir', 'creer', 'imprimer'], { creer: 'Générer' }]] },
    { module: 'Paramétrage', icone: 'fa-cog', ressources: [
      ['ecole', 'Établissement, modèles, couleurs, bulletins', ['voir', 'modifier']],
      ['annees', 'Années scolaires et reconduction', ['voir', 'creer', 'modifier', 'supprimer']],
      ['configuration', 'Catégories, périodes, types d\'évaluation', ['voir', 'creer', 'modifier', 'supprimer']]] },
    { module: 'Administration', icone: 'fa-shield-alt', ressources: [
      ['utilisateurs', 'Utilisateurs (subordonnés)', ['voir', 'creer', 'modifier', 'supprimer'], { supprimer: 'Supprimer / désactiver' }],
      ['roles', 'Rôles et permissions', ['voir', 'creer', 'modifier', 'supprimer']],
      ['journal', 'Journal d\'audit', ['voir', 'exporter', 'supprimer'], { supprimer: 'Vider le journal' }],
      ['sauvegardes', 'Sauvegardes', ['voir', 'creer', 'modifier', 'exporter'], { modifier: 'Restaurer' }],
      ['systeme', 'Système', ['supprimer'], { supprimer: 'Réinitialiser les données' }]] }
  ];
  const PERMISSIONS = MODULES_PERM.map(m => ({ module: m.module, icone: m.icone,
    ressources: m.ressources.map(([cle, libelle, actions, precis = {}]) => ({ cle, libelle, actions, precis })),
    items: m.ressources.flatMap(([cle, lib, actions, precis = {}]) => actions.map(a => [`${cle}.${a}`, `${lib} — ${precis[a] || ACTIONS[a]}`])) }));
  const PERM_LIBELLES = Object.fromEntries(PERMISSIONS.flatMap(m => m.items));
  /** Anciens identifiants (avant les permissions détaillées) → permissions détaillées équivalentes (migration des rôles, compatibilité) */
  const PERM_MIGRATION = {
    'eleves.voir': ['eleves.voir', 'eleves.imprimer', 'eleves.exporter'], 'eleves.archiver': ['eleves.supprimer'],
    'classes.gerer': ['classes.creer', 'classes.modifier', 'classes.supprimer'],
    'inscriptions.voir': ['inscriptions.voir', 'passages.voir'], 'inscriptions.gerer': ['inscriptions.creer', 'inscriptions.modifier'],
    'passages.gerer': ['passages.voir', 'passages.creer', 'passages.modifier'],
    'matieres.gerer': ['matieres.creer', 'matieres.modifier', 'matieres.supprimer'], 'affectations.gerer': ['affectations.creer', 'affectations.modifier', 'affectations.supprimer'],
    'notes.voir': ['notes.voir', 'notes.imprimer', 'notes.exporter'], 'notes.saisir': ['notes.creer', 'notes.modifier', 'notes.supprimer'],
    'notes.verrouiller': ['notes.valider'], 'notes.rouvrir': ['evaluations.modifier'],
    'bulletins.imprimer': ['bulletins.imprimer', 'bulletins.exporter'], 'rapports.voir': ['rapports.voir', 'rapports.imprimer', 'rapports.exporter'],
    'statistiques.voir': ['statistiques.voir', 'statistiques.exporter'], 'palmares.voir': ['palmares.voir', 'palmares.imprimer'],
    'resultats.definitifs': ['resultats.valider'], 'documents.generer': ['documents.voir', 'documents.creer', 'documents.imprimer'],
    'parametrage.ecole': ['ecole.voir', 'ecole.modifier'], 'parametrage.annees': ['annees.voir', 'annees.creer', 'annees.modifier', 'annees.supprimer'],
    'parametrage.configuration': ['configuration.voir', 'configuration.creer', 'configuration.modifier', 'configuration.supprimer'],
    'administration.utilisateurs': ['utilisateurs.voir', 'utilisateurs.creer', 'utilisateurs.modifier', 'utilisateurs.supprimer'],
    'administration.roles': ['roles.voir', 'roles.creer', 'roles.modifier', 'roles.supprimer'],
    'administration.journal': ['journal.voir', 'journal.exporter'],
    'administration.sauvegardes': ['sauvegardes.voir', 'sauvegardes.creer', 'sauvegardes.modifier', 'sauvegardes.exporter'],
    'administration.reinitialiser': ['systeme.supprimer']
  };
  /** Anciens identifiants absents du catalogue : accordés si le rôle possède l'une des permissions détaillées équivalentes */
  const PERM_ALIAS = Object.fromEntries(Object.entries(PERM_MIGRATION).filter(([k]) => !PERM_LIBELLES[k]));
  /** Anciennes étiquettes de la matrice (centre d'aide, compatibilité) → identifiants de permissions */
  const PERM_ANCIENNES = { 'Voir élèves': 'eleves.voir', 'Créer élèves': 'eleves.creer', 'Modifier élèves': 'eleves.modifier', 'Archiver élèves': 'eleves.supprimer', 'Voir classes': 'classes.voir',
    'Créer classes': 'classes.creer', 'Gérer inscriptions': 'inscriptions.creer', 'Voir matières': 'matieres.voir', 'Créer matières': 'matieres.creer', 'Voir évaluations': 'evaluations.voir',
    'Créer évaluations': 'evaluations.voir', 'Saisir notes': 'notes.creer', 'Voir notes': 'notes.voir', 'Voir bulletins': 'bulletins.voir', 'Imprimer bulletins': 'bulletins.imprimer',
    'Voir statistiques': 'statistiques.voir', 'Voir palmarès': 'palmares.voir', 'Modifier école': 'ecole.modifier', 'Gérer années': 'annees.modifier', 'Gérer catégories': 'configuration.modifier',
    'Gérer utilisateurs': 'utilisateurs.modifier', 'Voir journal': 'journal.voir', 'Gérer sauvegardes': 'sauvegardes.creer', 'Réinitialiser données': 'systeme.supprimer',
    'Générer certificats et attestations': 'documents.creer' };
  const idPerm = p => PERM_LIBELLES[p] || PERM_ALIAS[p] ? p : (PERM_ANCIENNES[p] || p);
  const libPerm = p => PERM_LIBELLES[idPerm(p)] || (PERM_ALIAS[idPerm(p)] ? PERM_ALIAS[idPerm(p)].map(x => PERM_LIBELLES[x]).join(' / ') : p);

  function rolesParDefaut() {
    const tous = PERMISSIONS.flatMap(m => m.items.map(i => i[0]));
    const sans = (...pre) => tous.filter(p => !pre.some(x => p.startsWith(x)));
    const now = new Date().toISOString();
    return [
      { code: 'superadmin', nom: 'Super Administrateur', description: 'Sommet de la hiérarchie : accès complet à toutes les fonctionnalités.', couleur: 'red', icone: 'fa-crown', systeme: true, permissions: ['*'], date_creation: now },
      { code: 'directeur', nom: 'Directeur', description: 'Pilotage pédagogique : tout sauf l\'administration et la configuration des catégories.', couleur: 'purple', icone: 'fa-user-tie', systeme: false,
        permissions: sans('utilisateurs.', 'roles.', 'journal.', 'sauvegardes.', 'systeme.', 'configuration.'), date_creation: now },
      { code: 'enseignant', nom: 'Enseignant', description: 'Consultation des élèves, saisie des notes et impression des fiches de notes.', couleur: 'blue', icone: 'fa-chalkboard-teacher', systeme: false,
        permissions: ['eleves.voir', 'classes.voir', 'matieres.voir', 'evaluations.voir', 'notes.voir', 'notes.creer', 'notes.modifier', 'notes.supprimer', 'notes.imprimer', 'bulletins.voir', 'statistiques.voir', 'palmares.voir'], date_creation: now },
      { code: 'secretaire', nom: 'Secrétaire', description: 'Gestion administrative : élèves, inscriptions, documents et bulletins.', couleur: 'green', icone: 'fa-user-edit', systeme: false,
        permissions: ['eleves.voir', 'eleves.creer', 'eleves.modifier', 'eleves.imprimer', 'eleves.exporter', 'classes.voir', 'inscriptions.voir', 'inscriptions.creer', 'inscriptions.modifier', 'passages.voir',
          'matieres.voir', 'bulletins.voir', 'bulletins.imprimer', 'bulletins.exporter', 'rapports.voir', 'rapports.imprimer', 'rapports.exporter', 'statistiques.voir', 'statistiques.exporter',
          'documents.voir', 'documents.creer', 'documents.imprimer'], date_creation: now }
    ];
  }
  /** Rôles : défauts, super administrateur intouchable, migration vers les permissions détaillées (une seule fois) ; comptes : hiérarchie et mots de passe */
  function ensureRoles(db) {
    if (!Array.isArray(db.roles) || !db.roles.length) { db.roles = rolesParDefaut(); db._permissions_v2 = true; }
    if (!db.roles.some(r => r.code === 'superadmin')) db.roles.unshift(rolesParDefaut()[0]);
    if (db._role_comptable) { if (!(db.admins || []).some(a => a.role === 'comptable' && !a.supprime)) db.roles = db.roles.filter(r => r.code !== 'comptable'); delete db._role_comptable; }   // module Finances retiré
    db.roles.forEach(r => { if (Array.isArray(r.permissions)) r.permissions = r.permissions.filter(p => !String(p).startsWith('finances.')); });
    db.roles.forEach(r => { r.permissions = Array.isArray(r.permissions) ? r.permissions : []; if (r.code === 'superadmin') { r.permissions = ['*']; r.systeme = true; } });
    if (!db._permissions_v2) {
      db.roles.forEach(r => { if (r.permissions.includes('*')) return;
        r.permissions = [...new Set(r.permissions.flatMap(p => PERM_MIGRATION[p] || [p]))].filter(p => PERM_LIBELLES[p]); });
      db._permissions_v2 = true;
      (db._migration_log = db._migration_log || []).push({ date: new Date().toISOString(), msg: 'Rôles convertis en permissions détaillées (consulter, créer, modifier, supprimer, valider, imprimer, exporter) sans perte de droits.' });
    }
    if (!Array.isArray(db.validations_resultats)) db.validations_resultats = [];
    _ensureComptes(db);
    return db;
  }

  /* ── Mots de passe : SHA-256 salé et itéré (implémentation synchrone, sans dépendance) ── */
  function _sha256(texte) {
    const bin = unescape(encodeURIComponent(texte));                  // UTF-8
    const rr = (v, n) => (v >>> n) | (v << (32 - n)), max = 4294967296;
    const h = [], k = [], comp = {};
    for (let c = 2, n = 0; n < 64; c++) {
      if (comp[c]) continue;
      for (let i = 0; i < 313; i += c) comp[i] = c;
      h[n] = (Math.pow(c, .5) * max) | 0; k[n++] = (Math.pow(c, 1 / 3) * max) | 0;
    }
    let s = bin + '\x80'; while (s.length % 64 - 56) s += '\x00';
    const w = [];
    for (let i = 0; i < s.length; i++) w[i >> 2] |= s.charCodeAt(i) << ((3 - i) % 4) * 8;
    w[w.length] = (bin.length * 8 / max) | 0; w[w.length] = bin.length * 8;
    let hash = h.slice(0, 8);
    for (let j = 0; j < w.length;) {
      const m = w.slice(j, j += 16), old = hash; hash = hash.slice(0, 8);
      for (let i = 0; i < 64; i++) {
        const w15 = m[i - 15], w2 = m[i - 2], a = hash[0], e = hash[4];
        const t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i]
          + (m[i] = i < 16 ? m[i] : (m[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + m[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        const t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(t1 + t2) | 0].concat(hash); hash[4] = (hash[4] + t1) | 0;
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + old[i]) | 0;
    }
    return hash.slice(0, 8).map(v => [3, 2, 1, 0].map(b => ((v >> (b * 8)) & 255).toString(16).padStart(2, '0')).join('')).join('');
  }
  const ITERATIONS_MDP = 500;
  function _hashMdp(mdp, sel) { let h = _sha256(sel + ':' + mdp); for (let i = 1; i < ITERATIONS_MDP; i++) h = _sha256(sel + h); return h; }
  function _nouveauSel() {
    const b = new Uint8Array(16);
    try { (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto.getRandomValues(b) : b.forEach((_, i) => { b[i] = Math.random() * 256 | 0; }); } catch { b.forEach((_, i) => { b[i] = Math.random() * 256 | 0; }); }
    return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  function _definirMdp(compte, mdp) { compte.mdp_sel = _nouveauSel(); compte.mdp_hash = _hashMdp(String(mdp), compte.mdp_sel); delete compte.mot_de_passe; compte.mdp_modifie = new Date().toISOString(); }
  const _verifierMdp = (compte, mdp) => !!compte?.mdp_hash && _hashMdp(String(mdp ?? ''), compte.mdp_sel || '') === compte.mdp_hash;
  function _politiqueMdp(mdp) {
    const s = String(mdp || '');
    if (s.length < 8) throw new Error('Le mot de passe doit contenir au moins 8 caractères.');
    if (!/[a-zA-Z]/.test(s) || !/\d/.test(s)) throw new Error('Le mot de passe doit contenir au moins une lettre et un chiffre.');
  }

  /* ── Compte PROPRIÉTAIRE intégré : Super Administrateur au sommet de la hiérarchie, présent dans toute base, impossible à supprimer,
        désactiver ou rétrograder. Le mot de passe n'est jamais stocké en clair : seule son empreinte (SHA-256 salé, 500 itérations) figure ici. ── */
  const PROPRIO = { utilisateur: 'makossagestshool', sel: '2fedb48b54af5cd17991d00f6359432d', hash: 'a27eb6352d4cbf200070baf2eb5b2d24e3b376c0a6ebc5a3739484ed904bf1be', prenom: 'Makossa', nom: 'GestSchool' };
  function _ensureProprietaire(db) {
    if (!Array.isArray(db.admins)) return null;
    let p = db.admins.find(a => a.proprietaire) || db.admins.find(a => a.utilisateur === PROPRIO.utilisateur);
    if (!p) {
      p = { id: db.admins.reduce((m, a) => Math.max(m, a.id || 0), 0) + 1, prenom: PROPRIO.prenom, nom: PROPRIO.nom, tel: '', email: '', utilisateur: PROPRIO.utilisateur,
        mdp_sel: PROPRIO.sel, mdp_hash: PROPRIO.hash, role: 'superadmin', actif: 1, tentatives: 0, bloque_jusqu: null, date_creation: new Date().toISOString() };
      db.admins.push(p);
      if (db._seq) db._seq.admins = Math.max(db._seq.admins || 0, p.id);
    }
    Object.assign(p, { proprietaire: true, utilisateur: PROPRIO.utilisateur, role: 'superadmin', actif: 1, cree_par: null });
    delete p.supprime;
    if (!p.mdp_hash) { p.mdp_sel = PROPRIO.sel; p.mdp_hash = PROPRIO.hash; }
    return p;
  }

  /* ── Hiérarchie des comptes : le propriétaire est la racine ── */
  const _racine = db => (db.admins || []).find(a => a.proprietaire && !a.supprime) || (db.admins || []).filter(a => a.role === 'superadmin' && !a.supprime).sort((x, y) => x.id - y.id)[0] || null;
  /** Comptes : mots de passe en clair hachés ; créateur renseigné (comptes historiques rattachés au Super Administrateur racine), sans cycle */
  function _ensureComptes(db) {
    if (!Array.isArray(db.admins)) return;
    db.admins.forEach(a => { if (a.mot_de_passe !== undefined && a.mot_de_passe !== null) { if (!a.mdp_hash) _definirMdp(a, a.mot_de_passe); delete a.mot_de_passe; } });
    _ensureProprietaire(db);
    const racine = _racine(db); if (!racine) return;
    racine.cree_par = null;
    db.admins.forEach(a => {
      if (a === racine) return;
      let p = a.cree_par, n = 0, ok = false;
      while (p !== null && p !== undefined && n++ < 500) { if (p === racine.id) { ok = true; break; } const s = db.admins.find(x => x.id === p); if (!s || s === a) break; p = s.cree_par; }
      if (!ok) a.cree_par = racine.id;
    });
  }
  const _compteSession = db => (_session && _session.ecole_id === ECOLE_ID) ? (db.admins.find(x => x.id === _session.id && !x.supprime) || null) : null;
  /** cible est un subordonné (descendant direct ou indirect) de chef ? */
  function _estSubordonne(db, id_cible, id_chef) {
    let a = db.admins.find(x => x.id === +id_cible), n = 0;
    while (a && a.cree_par !== null && a.cree_par !== undefined && n++ < 500) { if (a.cree_par === +id_chef) return true; a = db.admins.find(x => x.id === a.cree_par); }
    return false;
  }
  /** Le compte connecté peut-il administrer ce compte ? (uniquement ses subordonnés ; jamais lui-même, un pair, un supérieur ni la racine) */
  function peutGererCompte(id) {
    if (_interne) return true;
    const db = load(), moi = _compteSession(db), c = db.admins.find(x => x.id === +id);
    if (!moi || !c || c.supprime || c.id === moi.id || c === _racine(db)) return false;
    return _estSubordonne(db, c.id, moi.id);
  }

  let _session = null, _interne = 0;
  /** Ouvre la session de l'utilisateur authentifié (appelée à la connexion et à la restauration de la session) */
  function setSession(user) { _session = user ? { id: user.id, role: user.role, ecole_id: user.ecole_id } : null; _touch(); _emit(); }
  const getSession = () => _session ? { ..._session } : null;
  /** Rôle ACTUEL du compte (relu dans la base : un changement de rôle s'applique immédiatement) */
  function _roleSession() {
    if (!_session || _session.ecole_id !== ECOLE_ID) return null;
    const a = load().admins.find(x => x.id === _session.id);
    if (!a || !a.actif || a.supprime) return null;
    return (load().roles || []).find(r => r.code === a.role) || null;
  }
  function _aPerm(role, perm) {
    if (!role) return false;
    if (role.permissions.includes('*')) return true;
    const id = idPerm(perm);
    return role.permissions.includes(id) || !!PERM_ALIAS[id]?.some(p => role.permissions.includes(p));
  }
  const peut = perm => _interne ? true : _aPerm(_roleSession(), perm);
  const peutRole = (code, perm) => _aPerm((load().roles || []).find(r => r.code === code), perm);
  function exiger(perm) {
    if (peut(perm)) return;
    _tracer('SECURITE', 'REFUS', `Permission refusée : ${libPerm(perm)}`);
    const err = new Error(`Permission refusée : « ${libPerm(perm)} ». Demandez à un responsable de vous l'accorder.`);
    err.code = 'PERMISSION'; throw err;
  }
  function _refus(message) { _tracer('SECURITE', 'REFUS', message); const err = new Error(message); err.code = 'PERMISSION'; throw err; }
  /** Le compte connecté est-il Super Administrateur ? (relu dans la base) */
  const estSuperAdmin = () => _interne ? true : _roleSession()?.code === 'superadmin';
  const estProprietaire = () => { const db = load(), moi = _compteSession(db); return !!moi?.proprietaire; };
  /** Comptes, rôles et droits : seul le Super Administrateur peut ajouter, modifier, supprimer ou attribuer */
  function _exigerSuperAdmin(action) { if (!estSuperAdmin()) _refus(`Seul le Super Administrateur peut ${action}.`); }
  /** Exécute une opération interne de l'application (initialisation) sans session utilisateur */
  const _faireInterne = fn => { _interne++; try { return fn(); } finally { _interne--; } };

  /* ── Rôles : anti-élévation de privilèges ── */
  const getRoles = () => (load().roles || []).map(r => ({ ...r, permissions: r.permissions.slice() }));
  const getRole = code => getRoles().find(r => r.code === code) || null;
  const getPermissions = () => PERMISSIONS;
  const _slugRole = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);
  function _permissionsValides(liste) {
    const l = [...new Set((liste || []).map(String))];
    const inconnues = l.filter(p => !PERM_LIBELLES[p]);
    if (inconnues.length) throw new Error('Permission inconnue : ' + inconnues[0]);
    return l;
  }
  /** Les permissions demandées sont-elles toutes détenues par le compte connecté ? */
  function _permsDetenues(perms) {
    if (_interne) return true;
    const mien = _roleSession(); if (!mien) return false;
    if (mien.permissions.includes('*')) return true;
    if (perms.includes('*')) return false;
    return perms.every(p => mien.permissions.includes(p));
  }
  /** Rôle que le compte connecté peut attribuer (sous-ensemble de ses propres permissions) */
  function _roleAttribuable(db, code) {
    const r = db.roles.find(x => x.code === code); if (!r) throw new Error('Rôle introuvable.');
    if (!_permsDetenues(r.permissions)) _refus(`Élévation de privilèges refusée : le rôle « ${r.nom} » comporte des permissions que vous ne possédez pas.`);
    return r;
  }
  const rolesAttribuables = () => getRoles().filter(r => _permsDetenues(r.permissions));
  /** Un rôle n'est modifiable que s'il ne dépasse pas vos droits et n'est porté que par vos subordonnés (ni vous, ni un supérieur) */
  function peutModifierRole(code) {
    const db = load(), r = db.roles.find(x => x.code === code);
    if (!r || r.code === 'superadmin' || !_permsDetenues(r.permissions)) return false;
    if (_interne) return true;
    return db.admins.filter(a => a.role === code && !a.supprime).every(a => peutGererCompte(a.id));
  }
  function _tracerRole(action, description) { _tracer('ROLES', action, description); }
  function _diffPermissions(avant, apres) {
    const a = new Set(avant), b = new Set(apres), lib = p => PERM_LIBELLES[p] || p;
    const ajoutees = [...b].filter(p => !a.has(p)).map(lib), retirees = [...a].filter(p => !b.has(p)).map(lib);
    return [ajoutees.length ? 'ajoutées : ' + ajoutees.join(', ') : '', retirees.length ? 'retirées : ' + retirees.join(', ') : ''].filter(Boolean).join(' — ') || 'aucune permission modifiée';
  }
  function createRole(data) {
    exiger('roles.creer'); _exigerSuperAdmin('créer un rôle ou attribuer des droits');
    const db = load(), nom = String(data.nom || '').trim();
    if (nom.length < 2) throw new Error('Le nom du rôle est obligatoire.');
    const code = _slugRole(data.code || nom); if (!code) throw new Error('Nom de rôle invalide.');
    if (db.roles.some(r => r.code === code || norm(r.nom) === norm(nom))) throw new Error('Un rôle porte déjà ce nom.');
    const perms = _permissionsValides(data.permissions);
    if (!_permsDetenues(perms)) _refus('Élévation de privilèges refusée : vous ne pouvez accorder que des permissions que vous possédez.');
    const rec = { code, nom, description: String(data.description || '').trim(), couleur: data.couleur || 'gray', icone: data.icone || 'fa-user-shield', systeme: false, permissions: perms,
      cree_par: _session?.id ?? null, date_creation: new Date().toISOString() };
    db.roles.push(rec); save(db);
    _tracerRole('CREATE', `Rôle « ${nom} » créé (${perms.length} permission(s))`);
    return rec;
  }
  function updateRole(code, data) {
    exiger('roles.modifier'); _exigerSuperAdmin('modifier un rôle ou ses droits');
    const db = load(), i = db.roles.findIndex(r => r.code === code); if (i < 0) throw new Error('Rôle introuvable.');
    const cur = db.roles[i];
    if (cur.code === 'superadmin') _refus('Le rôle Super Administrateur n\'est pas modifiable : il garantit l\'accès complet.');
    if (!peutModifierRole(code)) _refus(`Modification refusée : le rôle « ${cur.nom} » dépasse vos droits ou est porté par vous-même ou par un compte hors de votre responsabilité.`);
    const nom = data.nom !== undefined ? String(data.nom).trim() : cur.nom;
    if (nom.length < 2) throw new Error('Le nom du rôle est obligatoire.');
    if (db.roles.some(r => r.code !== code && norm(r.nom) === norm(nom))) throw new Error('Un rôle porte déjà ce nom.');
    const perms = data.permissions !== undefined ? _permissionsValides(data.permissions) : cur.permissions;
    if (!_permsDetenues(perms)) _refus('Élévation de privilèges refusée : vous ne pouvez accorder que des permissions que vous possédez.');
    const diff = _diffPermissions(cur.permissions, perms);
    db.roles[i] = { ...cur, nom, description: data.description !== undefined ? String(data.description).trim() : cur.description, couleur: data.couleur || cur.couleur, permissions: perms };
    save(db);
    const nb = db.admins.filter(a => a.role === code && !a.supprime).length;
    _tracerRole('UPDATE', `Rôle « ${nom} » modifié (${nb} compte(s) concerné(s)) : ${diff}`);
    return db.roles[i];
  }
  function deleteRole(code) {
    exiger('roles.supprimer'); _exigerSuperAdmin('supprimer un rôle');
    const db = load(), r = db.roles.find(x => x.code === code); if (!r) throw new Error('Rôle introuvable.');
    if (r.code === 'superadmin') _refus('Le rôle Super Administrateur ne peut pas être supprimé.');
    if (!_permsDetenues(r.permissions)) _refus(`Suppression refusée : le rôle « ${r.nom} » dépasse vos droits.`);
    const n = db.admins.filter(a => a.role === code && !a.supprime).length;
    if (n) throw new Error(`${n} compte(s) utilisent ce rôle : réassignez-les avant de le supprimer.`);
    db.roles = db.roles.filter(x => x.code !== code); save(db);
    _tracerRole('DELETE', `Rôle « ${r.nom} » supprimé`);
  }

  /* ══════════════════════════════════════════════════
     ÉTABLISSEMENT UNIQUE
  ══════════════════════════════════════════════════ */
  const ecoleId = () => ECOLE_ID;
  /** L'application gère un seul établissement et une seule base de données. */
  /** Session restaurable : même établissement ET compte toujours présent et actif dans la base en cours (la base a pu être remplacée par un fichier) */
  function accesAutorise(user) {
    if (!user || !(user.ecole_id == null || +user.ecole_id === ECOLE_ID)) return false;
    const a = (load().admins || []).find(x => x.id === user.id);
    return !!a && a.actif !== 0 && (!user.utilisateur || a.utilisateur === user.utilisateur);
  }

  /* ══════════════════════════════════════════════════
     SÉQUENCES  (toujours > max(id) existant)
  ══════════════════════════════════════════════════ */
  const SEQ_TABLE = { annees: 'annees_scolaires' };
  function nextId(db, table) {
    if (!db._seq) db._seq = {};
    const arr = db[SEQ_TABLE[table] || table] || [];
    const max = arr.reduce((m, r) => Math.max(m, r.id || 0), 0);
    db._seq[table] = Math.max(db._seq[table] || 0, max) + 1;
    return db._seq[table];
  }

  /* ══════════════════════════════════════════════════
     API : ÉCOLE / ANNÉES / CATÉGORIES / PÉRIODES
  ══════════════════════════════════════════════════ */
  function getEcole()        { return load().ecole; }
  /** Identité de l'établissement : champs contrôlés (longueurs, e-mail, logo), aucune valeur imposée */
  const CHAMPS_ECOLE_TEXTE = ['nom', 'code_ecole', 'sigle', 'email', 'telephone', 'adresse', 'quartier', 'ville', 'pays', 'region', 'prefecture', 'type_etablissement',
    'ministere', 'ire', 'dce', 'dsse', 'quartier_entete', 'directeur_etudes', 'directeur_general', 'devise', 'slogan', 'site_web'];
  function updateEcole(data) {
    const db = load(), d = { ...data };
    CHAMPS_ECOLE_TEXTE.forEach(k => { if (d[k] !== undefined) d[k] = String(d[k] ?? '').trim().slice(0, k === 'adresse' ? 200 : 120); });
    if (d.nom !== undefined && d.nom.length < 2 && (db.ecole?.configure || d.nom)) throw new Error('Le nom de l\'établissement est obligatoire (2 caractères minimum).');
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw new Error('Adresse e-mail de l\'établissement invalide.');
    if (d.devise !== undefined) d.devise = d.devise.toUpperCase().slice(0, 8);
    if (d.logo !== undefined && d.logo !== null) {
      if (!/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/.test(String(d.logo))) throw new Error('Logo invalide : choisissez une image (PNG, JPG, GIF, WEBP ou SVG).');
      if (String(d.logo).length > 3 * 1024 * 1024) throw new Error('Logo trop volumineux (3 Mo maximum) : réduisez l\'image.');
    }
    delete d.configure; delete d.id; delete d.finances;                                     // champs gérés par leurs propres fonctions
    db.ecole = { ...db.ecole, ...d }; save(db); return db.ecole;
  }
  /** Fin de l'assistant de configuration initiale : l'établissement doit avoir un nom */
  function terminerConfiguration() {
    const db = load(), e = db.ecole || {};
    if (String(e.nom || '').trim().length < 2) throw new Error('Renseignez le nom de l\'établissement avant de terminer.');
    e.configure = true; e.configure_le = new Date().toISOString(); save(db);
    _tracer('ECOLE', 'UPDATE', `Configuration initiale de l'établissement « ${e.nom} » terminée`);
    return e;
  }
  const etablissementConfigure = () => !!load().ecole?.configure;

  function getAnnees()      { return load().annees_scolaires; }
  function getAnneeActive() { return load().annees_scolaires.find(a => a.statut === 'ouverte') || null; }
  function getAnneeById(id) { return load().annees_scolaires.find(a => a.id === +id) || null; }
  /**
   * Crée une année scolaire. options.reconduction = { id_annee_source, elements } reconduit la configuration d'une autre année
   * (voir reconduireConfiguration). Création et reconduction forment UNE transaction : en cas d'erreur, rien n'est enregistré.
   * Une année créée sans catégories reçoit la configuration par défaut (Primaire, Collège, Lycée, leurs périodes et types).
   */
  function createAnnee(data, options = {}) {
    const avant = load().annees_scolaires.find(a => a.statut === 'ouverte')?.id;
    const db = load();
    const cleFournie = options.cle_licence ?? data.cle_licence;
    data = { annee: String(data.annee || '').trim(), date_debut: data.date_debut || null, date_fin: data.date_fin || null, statut: data.statut || 'preparation' };
    if (!/^\d{4}-\d{4}$/.test(data.annee)) throw new Error('Format attendu : 2025-2026.');
    const [y1, y2] = data.annee.split('-').map(Number);
    if (y2 !== y1 + 1) throw new Error('Le libellé doit couvrir deux années consécutives (ex. 2025-2026).');
    if (!['preparation', 'ouverte', 'cloturee'].includes(data.statut)) throw new Error('Statut invalide.');
    if (db.annees_scolaires.some(a => a.annee === data.annee)) throw new Error('Cette année scolaire existe déjà.');
    if (data.date_debut && data.date_fin && data.date_fin < data.date_debut) throw new Error('La date de fin précède la date de début.');
    const cle = cleFournie;
    let licence = null;
    const rec = _transaction(db, () => {
      licence = _consommerLicence(db, cle, data.annee);                // refus = aucune année créée, aucune clé consommée
      if (data.statut === 'ouverte') db.annees_scolaires.forEach(a => { if (a.statut === 'ouverte') a.statut = 'cloturee'; });
      const r = { id: nextId(db, 'annees'), ...data, date_creation: new Date().toISOString() };
      db.annees_scolaires.push(r);
      _adopterConfigDetachee(db, r.id);
      const rc = options.reconduction;
      if (rc && rc.id_annee_source) r.reconduction = _reconduire(db, +rc.id_annee_source, r.id, rc.elements || {});
      _completerConfig(db, r.id, options.structure);
      return r;
    });
    rec.licence = licence.n;
    save(db); _apresChangementAnnee(avant);
    _ecrireRegistreLicences([..._lireRegistreLicences().filter(u => u.n !== licence.n), licence]);
    _tracer('LICENCE', 'CREATE', `Clé de licence n° ${libN(licence.n)} utilisée pour l'année ${rec.annee} (${licencesRestantes()} clé(s) restante(s))`);
    _tracer('ANNEE', 'CREATE', `Année ${rec.annee} créée${rec.reconduction ? ` — configuration reconduite depuis ${getAnneeById(rec.reconduction.id_annee_source)?.annee} (${_resumeReconduction(rec.reconduction)})` : ''}`);
    return rec;
  }

  /* ══════════════════════════════════════════════════
     LICENCES GEST SCHOOL : chaque nouvelle année scolaire consomme une clé.
     • 10 clés d'origine ; seules leurs EMPREINTES (SHA-256 avec poivre, 500 itérations) figurent dans le code : une clé ne peut pas être retrouvée
     • le compte propriétaire gère le catalogue : ajout (clé saisie ou générée), modification, désactivation, révocation, suppression
     • une clé ne sert qu'UNE fois, pour toujours : utilisation, catalogue et archives sont enregistrés dans la base ET dans des registres globaux
       du navigateur (conservés après une réinitialisation ou la restauration d'une ancienne sauvegarde)
     • DÉSACTIVER = suspension réversible · RÉVOQUER = définitif, la clé reste visible · SUPPRIMER = retirée du catalogue, archivée (traçabilité)
       et placée en liste noire : l'ancienne clé n'est plus jamais acceptée
     • indépendant des données scolaires : supprimer une licence ne touche ni aux années, ni aux élèves, ni aux notes
  ══════════════════════════════════════════════════ */
  const LICENCE_POIVRE = 'LIC-601c0b7cf66c4c75ebe24ab2';
  const LICENCE_EMPREINTES = ['c4110a79fc5b130250200a15c90fd482795eca55c9f99c20f132ad64190c8a6e', '6c397f95c3cc1ac28d225fbd1bd4d9f300a77ac3d8d2ecc6b55a99b965f76ac4', 'b6fdb4ae394c0fe8b9b6a308694a29942dcced6a451dbbd817671bd28d7fe6db', '6d33ef77d9bf0f0c3f671bf4ebf76b33f44c16028822625ba466717da8b9c3b6', '8c6d50a62d118bb89fdbc83e12faa8bd57ba463f6035e6d0b19c40fee54fea2b',
    'ff5f45e95f29ba8423ed5f5ea67827c8652621948a155aebd40235b2901dcd51', '8e288c00804fd5f4ffe9285c86fc5b385da918253de8af6647c3401adb03a014', '0d62ef59103169c0b153a267816b75dd11b59dc6a773e71d031438db60850e71', 'eb8165a1553ed2f061636394cde133166b4a8011df4fffb3a8c29500148c8cc2', '0cf06fc9386e57150918af0711840f37d04cdb4658b985beef40cf1b8abcbfda'];
  const LICENCE_REGISTRE = 'ibkschool_licences_utilisees';
  const LICENCE_CATALOGUE = 'ibkschool_licences_catalogue';
  const LICENCE_ARCHIVES = 'ibkschool_licences_archives';
  /** Clés de démonstration acceptées UNIQUEMENT dans la page de tests isolée (stockage en mémoire) : TEST-0001 … TEST-0010 */
  const _modeTestIsole = () => typeof window !== 'undefined' && window.__isole === true;
  const _normCle = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const TEST_BASE = 1000;                                              // clés de démonstration de la page isolée : n° 1001 … 1010
  const libN = n => n > TEST_BASE ? 'test ' + (n - TEST_BASE) : String(n);
  const STATUTS_LICENCE = { disponible: 'Disponible', utilisee: 'Utilisée', suspendue: 'Désactivée', revoquee: 'Révoquée', expiree: 'Expirée' };
  const _aujourdhui = () => new Date().toISOString().slice(0, 10);

  /* ── registres globaux (survivent à une réinitialisation de la base) ── */
  const _lireReg = k => { try { const r = JSON.parse(localStorage.getItem(k)); return Array.isArray(r) ? r : []; } catch { return []; } };
  const _ecrireReg = (k, l) => { try { localStorage.setItem(k, JSON.stringify(l)); } catch { /* quota */ } };
  const _lireRegistreLicences = () => _lireReg(LICENCE_REGISTRE);
  const _ecrireRegistreLicences = l => _ecrireReg(LICENCE_REGISTRE, l);
  const _lireCatalogue = () => _lireReg(LICENCE_CATALOGUE);
  const _ecrireCatalogue = db => _ecrireReg(LICENCE_CATALOGUE, db.licences_cles || []);
  const _ecrireArchives = db => _ecrireReg(LICENCE_ARCHIVES, db.licences_archives || []);

  /** Catalogue opérationnel : 10 clés d'origine + clés ajoutées, sans les clés supprimées (archivées) */
  function _catalogue(db) {
    const arch = new Set((db.licences_archives || []).map(a => a.n));
    const ov = new Map((db.licences_cles || []).map(x => [x.n, x]));
    const base = LICENCE_EMPREINTES.map((h, i) => ({ n: i + 1, empreinte: h, origine: 'origine', statut: 'active', libelle: '', etablissement: '', expire_le: '', notes: '', ...(ov.get(i + 1) || {}) }));
    const ajoutees = (db.licences_cles || []).filter(x => x.n > LICENCE_EMPREINTES.length).map(x => ({ origine: 'ajoutee', statut: 'active', libelle: '', etablissement: '', expire_le: '', notes: '', ...x }));
    return [...base, ...ajoutees].filter(e => !arch.has(e.n)).sort((a, b) => a.n - b.n);
  }
  /** Fusion base ↔ registres : utilisations (jamais libérées), catalogue (version la plus récente) et archives (jamais oubliées) */
  function _fusionLicences(db) {
    db.licences = Array.isArray(db.licences) ? db.licences : [];
    db.licences_cles = Array.isArray(db.licences_cles) ? db.licences_cles : [];
    db.licences_archives = Array.isArray(db.licences_archives) ? db.licences_archives : [];
    const archives = _lireReg(LICENCE_ARCHIVES);
    archives.forEach(a => { if (!db.licences_archives.some(x => x.n === a.n)) db.licences_archives.push(a); });
    if (db.licences_archives.length !== archives.length) _ecrireArchives(db);
    const supprimees = new Set(db.licences_archives.map(a => a.n));
    const reg = _lireRegistreLicences().filter(u => !supprimees.has(u.n));
    db.licences = db.licences.filter(u => !supprimees.has(u.n));
    reg.forEach(u => { if (!db.licences.some(x => x.n === u.n)) db.licences.push({ ...u, restauree: true }); });
    if (db.licences.some(x => !reg.some(u => u.n === x.n)) || reg.length !== _lireRegistreLicences().length) _ecrireRegistreLicences(db.licences.map(({ restauree, ...u }) => u));
    const cat = _lireCatalogue(); let change = false;
    cat.forEach(r => { const i = db.licences_cles.findIndex(x => x.n === r.n);
      if (i < 0) { db.licences_cles.push(r); change = true; }
      else if (String(r.modifie_le || '') > String(db.licences_cles[i].modifie_le || '')) { db.licences_cles[i] = r; change = true; } });
    if (change || db.licences_cles.length !== cat.length || db.licences_cles.some(x => !cat.some(r => r.n === x.n && r.modifie_le === x.modifie_le))) _ecrireCatalogue(db);
  }
  const _utilisation = (db, n) => (db.licences || []).find(x => x.n === n) || null;
  const _cleUtilisee = (db, n) => !!_utilisation(db, n);
  function _etatCle(db, e) {
    if (_cleUtilisee(db, e.n)) return 'utilisee';
    if (e.statut === 'revoquee') return 'revoquee';
    if (e.expire_le && e.expire_le < _aujourdhui()) return 'expiree';
    if (e.statut === 'suspendue') return 'suspendue';
    return 'disponible';
  }
  /** Entrée correspondant à une clé saisie : catalogue, archives (clé supprimée) ou null */
  function _entreeCle(db, cle) {
    const k = _normCle(cle); if (k.length < 8 || k.length > 40) return null;
    if (_modeTestIsole()) { const m = /^TEST(\d{4})$/.exec(k); if (m && +m[1] >= 1 && +m[1] <= 10) return { n: TEST_BASE + +m[1], empreinte: 'TEST', origine: 'test', statut: 'active' }; }
    const h = _hashMdp(k, LICENCE_POIVRE);
    const a = (db.licences_archives || []).find(x => x.empreinte === h);
    if (a) return { ...a, supprimee: true };
    return _catalogue(db).find(e => e.empreinte === h) || null;
  }
  const _motifRefus = (db, e) => {
    if (e.supprimee) return 'Cette clé de licence a été supprimée : elle n\'est plus jamais acceptée.';
    const etat = _etatCle(db, e);
    if (etat === 'utilisee') return 'Cette clé de licence a déjà été utilisée : une clé ne sert qu\'une seule fois.';
    if (etat === 'revoquee') return 'Cette clé de licence a été révoquée : elle n\'est plus acceptée.';
    if (etat === 'expiree') return `Cette clé de licence a expiré le ${e.expire_le}.`;
    if (etat === 'suspendue') return 'Cette clé de licence est désactivée : elle doit être réactivée par le compte propriétaire.';
    return '';
  };

  /** Vérifie une clé sans la consommer (Super Administrateur) */
  function verifierCleLicence(cle) {
    _exigerSuperAdmin('vérifier une clé de licence');
    const db = load(), e = _entreeCle(db, cle);
    if (!e) return { valide: false, message: 'Clé de licence invalide.' };
    const refus = _motifRefus(db, e), u = _utilisation(db, e.n);
    if (refus) return { valide: false, n: e.n, utilisee: !!u, statut: e.supprimee ? 'supprimee' : _etatCle(db, e), message: `Clé n° ${libN(e.n)} : ${refus.replace(/^Cette clé de licence /, '')}${u?.annee ? ' (année ' + u.annee + ')' : ''}` };
    return { valide: true, n: e.n, message: `Clé valide (n° ${libN(e.n)}${e.etablissement ? ', ' + e.etablissement : ''}${e.expire_le ? ', valable jusqu\'au ' + e.expire_le : ''}) : elle sera consommée à la création de la prochaine année scolaire.` };
  }
  /** Catalogue opérationnel (Super Administrateur) : aucune clé n'est restituée, seulement son numéro, son empreinte et son état */
  function getLicences() {
    _exigerSuperAdmin('consulter les licences');
    const db = load();
    return _catalogue(db).map(e => { const u = _utilisation(db, e.n), etat = _etatCle(db, e);
      return { n: e.n, empreinte: e.empreinte.slice(0, 10).toUpperCase(), origine: e.origine, libelle: e.libelle || '', etablissement: e.etablissement || '', expire_le: e.expire_le || '', notes: e.notes || '',
        statut: etat, libelle_statut: STATUTS_LICENCE[etat], utilisee: etat === 'utilisee', annee: u?.annee || '', date: u?.date || '', par: u?.par || '', ecole_nom: u?.ecole_nom || '',
        cree_le: e.cree_le || '', modifie_le: e.modifie_le || '', modifie_par: e.par || '', revoquee_le: e.revoquee_le || '', motif_revocation: e.motif_revocation || '' }; });
  }
  /** Licences supprimées (archives de traçabilité) — l'ancienne clé reste en liste noire */
  function getArchivesLicences() {
    _exigerSuperAdmin('consulter les archives des licences');
    return (load().licences_archives || []).map(a => ({ ...a, empreinte: String(a.empreinte || '').slice(0, 10).toUpperCase() })).sort((x, y) => String(y.supprimee_le).localeCompare(String(x.supprimee_le)));
  }
  const licencesRestantes = () => { const db = load(); return _catalogue(db).filter(e => _etatCle(db, e) === 'disponible').length; };
  /** Contrôle et réservation d'une clé pour la création d'une année (appelé dans la transaction de createAnnee) */
  function _consommerLicence(db, cle, annee) {
    if (!String(cle || '').trim()) _refus('Clé de licence obligatoire : chaque nouvelle année scolaire nécessite une clé de licence valide (Administration → Licence).');
    const e = _entreeCle(db, cle);
    if (!e) _refus('Clé de licence invalide : vérifiez la saisie.');
    const refus = _motifRefus(db, e); if (refus) _refus(refus);
    const moi = _compteSession(db);
    const rec = { n: e.n, empreinte: e.empreinte === 'TEST' ? 'TEST' : e.empreinte.slice(0, 10).toUpperCase(), annee, ecole: ECOLE_ID, ecole_nom: db.ecole?.nom || '', date: new Date().toISOString(), par: moi ? [moi.prenom, moi.nom].filter(Boolean).join(' ') || moi.utilisateur : 'Système' };
    db.licences = db.licences || []; db.licences.push(rec);
    return rec;
  }

  /* ── Gestion du catalogue — réservée au COMPTE PROPRIÉTAIRE (un établissement ne peut pas se fabriquer ses propres licences) ── */
  function _exigerProprietaire(action) { if (!_interne && !estProprietaire()) _refus(`Seul le compte propriétaire (Super Administrateur principal) peut ${action}.`); }
  const ALPHABET_CLE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function _genererCle() {
    const b = new Uint8Array(20);
    try { crypto.getRandomValues(b); } catch { b.forEach((_, i) => { b[i] = Math.random() * 256 | 0; }); }
    const s = [...b].map(x => ALPHABET_CLE[x % 32]).join('');
    return 'MKS-' + s.slice(0, 5) + '-' + s.slice(5, 10) + '-' + s.slice(10, 15) + '-' + s.slice(15, 20);
  }
  function _empreinteNouvelle(db, cle) {
    const k = _normCle(cle);
    if (k.length < 12 || k.length > 40) throw new Error('Clé invalide : 12 à 40 lettres ou chiffres (les tirets et espaces sont ignorés).');
    if (/^TEST\d+$/.test(k)) throw new Error('Le préfixe « TEST » est réservé aux clés de démonstration.');
    const h = _hashMdp(k, LICENCE_POIVRE);
    if (_catalogue(db).some(e => e.empreinte === h) || (db.licences_archives || []).some(a => a.empreinte === h))
      throw new Error('Cette clé existe déjà (ou a été supprimée) : une clé ne peut jamais être réintroduite.');
    return h;
  }
  function _champsLicence(data, e = {}) {
    const c = {};
    if (data.libelle !== undefined) c.libelle = String(data.libelle || '').trim().slice(0, 80);
    if (data.etablissement !== undefined) c.etablissement = String(data.etablissement || '').trim().slice(0, 120);
    if (data.notes !== undefined) c.notes = String(data.notes || '').trim().slice(0, 300);
    if (data.expire_le !== undefined) {
      const d = String(data.expire_le || '').trim();
      if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('Date d\'expiration invalide (format AAAA-MM-JJ).');
      c.expire_le = d;
    }
    return Object.fromEntries(Object.entries(c).filter(([k, v]) => v !== (e[k] || '')));
  }
  const _quiNom = db => { const m = _compteSession(db); return m ? [m.prenom, m.nom].filter(Boolean).join(' ') || m.utilisateur : 'Système'; };
  function _majEntree(db, n, champs) {
    const i = db.licences_cles.findIndex(x => x.n === n), base = _catalogue(db).find(e => e.n === n);
    const rec = { ...(i >= 0 ? db.licences_cles[i] : { n, empreinte: base.empreinte, origine: base.origine, statut: base.statut, libelle: base.libelle || '' }), ...champs, modifie_le: new Date().toISOString(), par: _quiNom(db) };
    if (i >= 0) db.licences_cles[i] = rec; else db.licences_cles.push(rec);
    save(db); _ecrireCatalogue(db);
    return rec;
  }
  const _nouveauNumero = db => Math.max(LICENCE_EMPREINTES.length, ..._catalogue(db).map(e => e.n), ...(db.licences_cles || []).map(e => e.n), ..._lireCatalogue().map(e => e.n),
    ...(db.licences_archives || []).map(a => a.n), ..._lireReg(LICENCE_ARCHIVES).map(a => a.n), ...(db.licences || []).filter(u => u.n < TEST_BASE).map(u => u.n)) + 1;
  /**
   * Ajoute une clé au catalogue. data : { cle (facultative : générée si vide), libelle, etablissement, expire_le, notes }.
   * Retourne { n, cle } : la clé en clair n'est rendue QU'UNE FOIS (seule son empreinte est enregistrée).
   */
  function ajouterCleLicence(data = {}) {
    _exigerProprietaire('ajouter une clé de licence');
    const db = load(), cle = String(data.cle || '').trim() ? String(data.cle).trim().toUpperCase() : _genererCle();
    const empreinte = _empreinteNouvelle(db, cle), champs = _champsLicence(data);
    const n = _nouveauNumero(db), now = new Date().toISOString();
    db.licences_cles.push({ n, empreinte, origine: 'ajoutee', statut: 'active', libelle: '', etablissement: '', expire_le: '', notes: '', ...champs, cree_le: now, modifie_le: now, par: _quiNom(db) });
    save(db); _ecrireCatalogue(db);
    _tracer('LICENCE', 'CREATE', `Clé de licence n° ${n} ajoutée (empreinte ${empreinte.slice(0, 10).toUpperCase()})${champs.etablissement ? ' pour ' + champs.etablissement : ''}${champs.expire_le ? ', expire le ' + champs.expire_le : ''}`);
    const k = _normCle(cle);
    return { n, cle: k.length === 23 && /^MKS/.test(k) ? `MKS-${k.slice(3, 8)}-${k.slice(8, 13)}-${k.slice(13, 18)}-${k.slice(18, 23)}` : cle };
  }
  /**
   * Modifie une clé : data = { libelle, etablissement, expire_le, notes, statut: 'active' | 'suspendue', cle (remplacement de la valeur) }.
   * Clé utilisée : seuls libellé, établissement et notes restent modifiables. Clé révoquée : informations seulement.
   */
  function modifierCleLicence(n, data = {}) {
    _exigerProprietaire('modifier une clé de licence');
    const db = load(), e = _catalogue(db).find(x => x.n === +n); if (!e) throw new Error('Clé introuvable (ou supprimée).');
    const utilisee = _cleUtilisee(db, e.n), revoquee = e.statut === 'revoquee';
    const champs = _champsLicence(data, e), changes = Object.keys(champs).map(k => ({ libelle: 'libellé', etablissement: 'établissement', expire_le: 'expiration', notes: 'notes' })[k]);
    if ((utilisee || revoquee) && champs.expire_le !== undefined) throw new Error(`Cette clé est ${utilisee ? 'déjà utilisée' : 'révoquée'} : sa date d'expiration ne peut plus changer.`);
    if (data.statut !== undefined && data.statut !== e.statut) {
      if (!['active', 'suspendue'].includes(data.statut)) throw new Error('Statut invalide : utilisez « Révoquer » ou « Supprimer » pour les autres opérations.');
      if (utilisee) throw new Error('Cette clé est déjà utilisée : son statut ne peut plus changer.');
      if (revoquee) throw new Error('Cette clé est révoquée : la révocation est définitive.');
      champs.statut = data.statut; changes.push(data.statut === 'suspendue' ? 'désactivée' : 'réactivée');
    }
    if (data.cle !== undefined && String(data.cle).trim()) {
      if (utilisee || revoquee) throw new Error(`Cette clé est ${utilisee ? 'déjà utilisée' : 'révoquée'} : sa valeur ne peut plus être remplacée.`);
      champs.empreinte = _empreinteNouvelle(db, data.cle); changes.push('valeur remplacée');
    }
    if (!changes.length) return getLicences().find(x => x.n === e.n);
    _majEntree(db, e.n, champs);
    _tracer('LICENCE', 'UPDATE', `Clé de licence n° ${e.n} modifiée : ${changes.join(', ')}`);
    return getLicences().find(x => x.n === e.n);
  }
  const desactiverCleLicence = n => modifierCleLicence(n, { statut: 'suspendue' });
  const reactiverCleLicence = n => modifierCleLicence(n, { statut: 'active' });
  /** Révocation DÉFINITIVE d'une clé non utilisée : elle reste visible (traçabilité) mais n'est plus jamais acceptée */
  function revoquerCleLicence(n, motif) {
    _exigerProprietaire('révoquer une clé de licence');
    const db = load(), e = _catalogue(db).find(x => x.n === +n); if (!e) throw new Error('Clé introuvable (ou supprimée).');
    if (_cleUtilisee(db, e.n)) throw new Error('Cette clé a déjà été utilisée : elle ne peut plus être révoquée (vous pouvez la supprimer du catalogue).');
    if (e.statut === 'revoquee') throw new Error('Cette clé est déjà révoquée.');
    const m = String(motif || '').trim(); if (m.length < 3) throw new Error('Indiquez le motif de la révocation.');
    _majEntree(db, e.n, { statut: 'revoquee', revoquee_le: new Date().toISOString(), motif_revocation: m.slice(0, 200) });
    _tracer('LICENCE', 'UPDATE', `Clé de licence n° ${e.n} révoquée définitivement — ${m}`);
    return true;
  }
  /**
   * Suppression d'une licence : retirée du catalogue opérationnel (et de l'enregistrement de son utilisation), archivée pour la traçabilité,
   * et placée en liste noire. Les années scolaires créées avec cette clé et toutes les données scolaires sont conservées.
   */
  function supprimerCleLicence(n, motif) {
    _exigerProprietaire('supprimer une clé de licence');
    const db = load(), e = _catalogue(db).find(x => x.n === +n); if (!e) throw new Error('Clé introuvable ou déjà supprimée.');
    const u = _utilisation(db, e.n), now = new Date().toISOString();
    db.licences_archives.push({ n: e.n, empreinte: e.empreinte, origine: e.origine, libelle: e.libelle || '', etablissement: e.etablissement || '', expire_le: e.expire_le || '',
      statut_avant: _etatCle(db, e), utilisation: u ? { annee: u.annee, date: u.date, par: u.par, ecole_nom: u.ecole_nom } : null, supprimee_le: now, par: _quiNom(db), motif: String(motif || '').trim().slice(0, 200) });
    db.licences_cles = db.licences_cles.filter(x => x.n !== e.n);
    db.licences = db.licences.filter(x => x.n !== e.n);
    save(db); _ecrireCatalogue(db); _ecrireArchives(db);
    _ecrireRegistreLicences(_lireRegistreLicences().filter(x => x.n !== e.n));
    _tracer('LICENCE', 'DELETE', `Clé de licence n° ${e.n} supprimée${u ? ' (utilisée pour ' + u.annee + ' — année conservée)' : ''}${motif ? ' — ' + String(motif).trim() : ''}`);
    return true;
  }
  /** Résumé pour l'écran « À propos » et le tableau de bord (aucune clé, aucun détail sensible) */
  function etatLicence() {
    const db = load(), cat = _catalogue(db), etats = cat.map(e => _etatCle(db, e));
    return { total: cat.length, disponibles: etats.filter(x => x === 'disponible').length, utilisees: etats.filter(x => x === 'utilisee').length, annees_activees: (db.licences || []).length };
  }

  /* ── Transactions : les tables sont copiées avant l'opération et restaurées si une erreur survient (aucune écriture partielle) ── */
  const TABLES_TX = ['annees_scolaires', 'categories', 'periodes', 'types_evaluation', 'classes', 'matieres', 'classe_matieres', 'reconductions', 'eleves', 'inscriptions', 'passages', 'salles', 'declarations', 'inscriptions_annulees', 'licences', 'licences_cles', 'licences_archives'];
  function _transaction(db, fn) {
    const avant = {}; TABLES_TX.forEach(k => { avant[k] = _copie(db[k] || []); });
    const seq = { ...(db._seq || {}) };
    try { return fn(); }
    catch (e) { TABLES_TX.forEach(k => { db[k] = avant[k]; }); db._seq = seq; _touch(); throw e; }
  }

  /** Configuration détachée (après une réinitialisation) : rattachée à la première année créée */
  function _adopterConfigDetachee(db, id_annee) {
    const valides = new Set(db.annees_scolaires.map(a => a.id));
    if (db.categories.some(c => c.id_annee === id_annee)) return;
    ['categories', 'periodes', 'types_evaluation', 'matieres'].forEach(k => (db[k] || []).forEach(r => { if (!valides.has(+r.id_annee) || r.id_annee === undefined) r.id_annee = id_annee; }));
  }

  /** Garantit qu'une année est utilisable : au moins une catégorie, des périodes et les types « cours » / « composition » pour chaque catégorie */
  /**
   * Modèles de structure proposés à la création d'une année (choix explicite de l'utilisateur dans l'assistant) :
   * primaire (notes /10, trimestres), collège et lycée (notes /20, semestres). structure = [] : aucune catégorie créée (configuration manuelle).
   */
  const MODELES_STRUCTURE = { primaire: ['Primaire', 10, 5, true], college: ['Collège', 20, 10, false], lycee: ['Lycée', 20, 10, false] };
  function _completerConfig(db, id_annee, structure) {
    const now = new Date().toISOString();
    if (Array.isArray(structure)) {
      structure.filter(k => MODELES_STRUCTURE[k]).forEach(k => { const [nom, bareme, seuil, valide] = MODELES_STRUCTURE[k];
        if (!db.categories.some(c => c.id_annee === id_annee && norm(c.nom) === norm(nom))) db.categories.push({
          id: nextId(db, 'categories'), id_annee, nom, bareme, seuil, appreciations: defaultScale(bareme), decisions: defaultDecisions(bareme), bareme_valide: valide }); });
    } else if (!db.categories.some(c => c.id_annee === id_annee)) {
      Object.values(MODELES_STRUCTURE).forEach(([nom, bareme, seuil, valide]) => db.categories.push({
        id: nextId(db, 'categories'), id_annee, nom, bareme, seuil, appreciations: defaultScale(bareme), decisions: defaultDecisions(bareme), bareme_valide: valide }));
    }
    db.categories.filter(c => c.id_annee === id_annee).forEach(c => {
      const ps = db.periodes.filter(p => p.id_annee === id_annee && (!p.categories?.length || p.categories.includes(c.id)));
      if (!ps.length) {
        // périodes par défaut : on rejoint celles de même nom de l'année (même découpage) avant d'en créer
        const modeles = estPrimaire(c) ? [['1er Trimestre', '1er', 1], ['2ème Trimestre', '2ème', 2], ['3ème Trimestre', '3ème', 3]] : [['1er Semestre', '1er', 1], ['2ème Semestre', '2ème', 2]];
        modeles.forEach(([nom, court, numero]) => {
          const ex = db.periodes.find(p => p.id_annee === id_annee && norm(p.nom) === norm(nom) && p.categories?.length);
          if (ex) ex.categories.push(c.id);
          else db.periodes.push({ id: nextId(db, 'periodes'), id_annee, nom, court, numero, categories: [c.id] });
        });
      }
      ['cours', 'compo'].forEach((code, k) => {
        if (!db.types_evaluation.some(t => t.id_categorie === c.id && t.code === code))
          db.types_evaluation.push({ id: nextId(db, 'types_evaluation'), id_annee, id_categorie: c.id, nom: code === 'cours' ? 'Moyenne de cours' : 'Composition', code, ordre: k + 1, date_creation: now });
      });
    });
  }

  /**
   * RECONDUCTION de la configuration d'une année (source) vers une autre (cible).
   * elements : { categories, periodes, types, classes, matieres, affectations } (booléens)
   * • dépendances ajoutées automatiquement : classes / périodes / types → catégories ; affectations → classes + matières
   * • copies INDÉPENDANTES rattachées à l'année cible (noms, codes, paramètres et relations conservés, nouveaux identifiants)
   * • aucun doublon : un élément de même nom déjà présent dans l'année cible est réutilisé, jamais recréé (reconduction répétable)
   * • jamais reconduits : élèves, inscriptions, notes, évaluations, compositions, bulletins, résultats, passages
   */
  const ELEMENTS_RECONDUCTION = ['categories', 'periodes', 'types', 'classes', 'salles', 'matieres', 'affectations'];
  function elementsReconduction(el = {}) {
    const e = Object.fromEntries(ELEMENTS_RECONDUCTION.map(k => [k, !!el[k]]));
    if (e.affectations) { e.classes = true; e.matieres = true; }
    if (e.salles) e.classes = true;
    if (e.classes || e.periodes || e.types) e.categories = true;
    return e;
  }
  function _reconduire(db, id_source, id_cible, elements) {
    const src = db.annees_scolaires.find(a => a.id === +id_source), cible = db.annees_scolaires.find(a => a.id === +id_cible);
    if (!src) throw new Error('Année source introuvable.');
    if (!cible) throw new Error('Année cible introuvable.');
    if (src.id === cible.id) throw new Error('L\'année source doit être différente de la nouvelle année.');
    if (cible.statut === 'cloturee') throw new Error(`L'année ${cible.annee} est clôturée : reconduction impossible.`);
    const el = elementsReconduction(elements);
    if (!ELEMENTS_RECONDUCTION.some(k => el[k])) throw new Error('Choisissez au moins un élément à reconduire.');
    const now = new Date().toISOString();
    const origine = r => ({ id: r.id, id_annee: src.id, date: now, mode: 'reconduction' });
    const issuDe = (x, r) => x.origine?.id === r.id && x.origine?.id_annee === src.id;      // déjà reconduit (même s'il a été renommé depuis)
    const res = { id_annee_source: src.id, id_annee_cible: cible.id, elements: el, crees: {}, existants: {} };
    ELEMENTS_RECONDUCTION.forEach(k => { res.crees[k] = 0; res.existants[k] = 0; });
    const mCat = new Map(), mMat = new Map(), mCl = new Map();

    if (el.categories) db.categories.filter(c => c.id_annee === src.id).forEach(c => {
      const ex = db.categories.find(x => x.id_annee === cible.id && (issuDe(x, c) || norm(x.nom) === norm(c.nom)));
      if (ex) { mCat.set(c.id, ex.id); res.existants.categories++; return; }
      const n = { ..._copie(c), id: nextId(db, 'categories'), id_annee: cible.id, origine: origine(c) };
      db.categories.push(n); mCat.set(c.id, n.id); res.crees.categories++;
    });
    if (el.periodes) db.periodes.filter(p => p.id_annee === src.id).sort((a, b) => a.numero - b.numero || a.id - b.id).forEach(p => {
      const cats = (p.categories || []).map(id => mCat.get(id)).filter(Boolean);
      if (p.categories?.length && !cats.length) return;
      const ex = db.periodes.find(x => x.id_annee === cible.id && issuDe(x, p)) || db.periodes.find(x => x.id_annee === cible.id && norm(x.nom) === norm(p.nom) && (!cats.length || !x.categories?.length || x.categories.some(id => cats.includes(id))));
      if (ex) { if (ex.categories?.length) cats.forEach(id => { if (!ex.categories.includes(id)) ex.categories.push(id); }); res.existants.periodes++; return; }
      db.periodes.push({ ..._copie(p), id: nextId(db, 'periodes'), id_annee: cible.id, categories: cats, origine: origine(p) }); res.crees.periodes++;
    });
    if (el.types) db.types_evaluation.filter(t => t.id_annee === src.id).forEach(t => {
      const idc = mCat.get(t.id_categorie); if (!idc) return;
      const ex = db.types_evaluation.find(x => x.id_categorie === idc && (issuDe(x, t) || norm(x.nom) === norm(t.nom) || (t.code !== 'autre' && x.code === t.code)));
      if (ex) { res.existants.types++; return; }
      db.types_evaluation.push({ ..._copie(t), id: nextId(db, 'types_evaluation'), id_annee: cible.id, id_categorie: idc, origine: origine(t) }); res.crees.types++;
    });
    if (el.matieres) db.matieres.filter(m => m.id_annee === src.id).forEach(m => {
      const ex = db.matieres.find(x => x.id_annee === cible.id && (issuDe(x, m) || norm(x.nom) === norm(m.nom)));
      if (ex) { mMat.set(m.id, ex.id); res.existants.matieres++; return; }
      const n = { ..._copie(m), id: nextId(db, 'matieres'), id_annee: cible.id, origine: origine(m) };
      db.matieres.push(n); mMat.set(m.id, n.id); res.crees.matieres++;
    });
    if (el.classes) db.classes.filter(c => c.id_annee === src.id).forEach(c => {
      const idc = mCat.get(c.id_categorie); if (!idc) throw new Error(`Le niveau de la classe « ${c.nom} » est introuvable.`);
      const ex = db.classes.find(x => x.id_annee === cible.id && issuDe(x, c)) || db.classes.find(x => x.id_annee === cible.id && norm(x.nom) === norm(c.nom));
      if (ex) {
        if (ex.id_categorie !== idc) throw new Error(`La classe « ${c.nom} » existe déjà en ${cible.annee} avec un autre niveau : corrigez-la avant de reconduire.`);
        mCl.set(c.id, ex.id); res.existants.classes++; return;
      }
      const { capacite, ...params } = _copie(c);                         // la capacité manuelle n'existe plus : l'effectif est calculé
      const n = { ...params, id: nextId(db, 'classes'), id_annee: cible.id, id_categorie: idc, origine: origine(c) };
      db.classes.push(n); mCl.set(c.id, n.id); res.crees.classes++;
    });
    if (el.salles) (db.salles || []).filter(sa => mCl.has(sa.id_classe)).forEach(sa => {
      const idCl = mCl.get(sa.id_classe);
      const ex = db.salles.find(x => x.id_classe === idCl && (issuDe(x, sa) || norm(x.nom) === norm(sa.nom)));
      if (ex) { res.existants.salles++; return; }
      db.salles.push({ id: nextId(db, 'salles'), id_annee: cible.id, id_classe: idCl, nom: sa.nom, code: _codeUnique(db, 'salles', cible.id, sa.code || _codeDepuisNom(sa.nom)),
        statut: sa.statut || 'active', capacite: sa.capacite ?? null, date_creation: now, origine: origine(sa) });
      res.crees.salles++;
    });
    if (el.affectations) db.classe_matieres.filter(cm => mCl.has(cm.id_classe)).forEach(cm => {
      const idCl = mCl.get(cm.id_classe), idM = mMat.get(cm.id_matiere);
      if (!idM) return;                                                  // matière d'une autre année (incohérence ancienne) : ignorée
      if (db.classe_matieres.some(x => x.id_classe === idCl && x.id_matiere === idM)) { res.existants.affectations++; return; }
      const cl = db.classes.find(x => x.id === idCl), cat = db.categories.find(x => x.id === cl.id_categorie);
      db.classe_matieres.push({ id: nextId(db, 'classe_matieres'), id_classe: idCl, id_matiere: idM, coefficient: cm.coefficient, bareme: cat.bareme,
        types_prevus: _prevus(cm.types_prevus), historique: [{ coefficient: cm.coefficient, date: now, motif: `Reconduit depuis ${src.annee}`, par: _acteur() }], origine: origine(cm) });
      res.crees.affectations++;
    });
    _verifierCoherenceAnnee(db, cible.id);
    db.reconductions.push({ id: nextId(db, 'reconductions'), ...res, date: now, par: _acteur() });
    return res;
  }
  /** Contrôle d'intégrité : toutes les relations de l'année pointent vers des éléments de la même année */
  function _verifierCoherenceAnnee(db, id_annee) {
    const cats = new Set(db.categories.filter(c => c.id_annee === id_annee).map(c => c.id));
    const mats = new Set(db.matieres.filter(m => m.id_annee === id_annee).map(m => m.id));
    const classes = db.classes.filter(c => c.id_annee === id_annee), ids = new Set(classes.map(c => c.id));
    classes.forEach(c => { if (!cats.has(c.id_categorie)) throw new Error(`Incohérence : la classe « ${c.nom} » référence un niveau d'une autre année.`); });
    db.classe_matieres.filter(cm => ids.has(cm.id_classe)).forEach(cm => { if (!mats.has(cm.id_matiere)) throw new Error('Incohérence : une affectation référence une matière d\'une autre année.'); });
    db.periodes.filter(p => p.id_annee === id_annee).forEach(p => { if ((p.categories || []).some(id => !cats.has(id))) throw new Error(`Incohérence : la période « ${p.nom} » référence un niveau d'une autre année.`); });
    db.types_evaluation.filter(t => t.id_annee === id_annee).forEach(t => { if (!cats.has(t.id_categorie)) throw new Error(`Incohérence : le type « ${t.nom} » référence un niveau d'une autre année.`); });
    (db.salles || []).filter(sa => sa.id_annee === id_annee).forEach(sa => { if (!ids.has(sa.id_classe)) throw new Error(`Incohérence : la salle « ${sa.nom} » est rattachée à une classe d'une autre année.`); });
    const vus = new Set(); db.classe_matieres.filter(cm => ids.has(cm.id_classe)).forEach(cm => { const k = cm.id_classe + '|' + cm.id_matiere; if (vus.has(k)) throw new Error('Doublon d\'affectation détecté.'); vus.add(k); });
  }
  const LIB_ELEMENTS = { categories: 'catégorie(s)', periodes: 'période(s)', types: 'type(s) d\'évaluation', classes: 'classe(s)', salles: 'salle(s)', matieres: 'matière(s)', affectations: 'affectation(s)' };
  function _resumeReconduction(r) {
    return ELEMENTS_RECONDUCTION.filter(k => r.elements[k]).map(k => `${r.crees[k]} ${LIB_ELEMENTS[k]}${r.existants[k] ? ` (+${r.existants[k]} déjà présente(s))` : ''}`).join(', ');
  }
  /** Reconduit la configuration vers une année EXISTANTE (répétable sans doublon) — transaction complète */
  function reconduireConfiguration(id_source, id_cible, elements) {
    const db = load();
    const res = _transaction(db, () => { const r = _reconduire(db, id_source, id_cible, elements); _completerConfig(db, +id_cible); return r; });
    save(db);
    _tracer('ANNEE', 'CREATE', `Reconduction ${getAnneeById(id_source)?.annee} → ${getAnneeById(id_cible)?.annee} : ${_resumeReconduction(res)}`);
    return res;
  }
  /** Aperçu (lecture seule) de ce qui serait reconduit depuis une année */
  function apercuReconduction(id_source) {
    const db = load(), a = +id_source, classes = db.classes.filter(c => c.id_annee === a), ids = new Set(classes.map(c => c.id));
    return { categories: db.categories.filter(c => c.id_annee === a).length, periodes: db.periodes.filter(p => p.id_annee === a).length,
      types: db.types_evaluation.filter(t => t.id_annee === a).length, classes: classes.length, salles: (db.salles || []).filter(x => ids.has(x.id_classe)).length, matieres: db.matieres.filter(m => m.id_annee === a).length,
      affectations: db.classe_matieres.filter(cm => ids.has(cm.id_classe)).length };
  }
  const getReconductions = () => (load().reconductions || []).slice().reverse();
  function updateAnnee(id, data) {
    const avant = load().annees_scolaires.find(a => a.statut === 'ouverte')?.id;
    const db = load(); const i = db.annees_scolaires.findIndex(a => a.id === +id);
    if (i < 0) return null;
    if (data.annee && db.annees_scolaires.some(a => a.annee === data.annee && a.id !== +id)) throw new Error('Cette année scolaire existe déjà.');
    if (data.statut === 'ouverte') db.annees_scolaires.forEach(a => { if (a.statut === 'ouverte' && a.id !== +id) a.statut = 'cloturee'; });
    db.annees_scolaires[i] = { ...db.annees_scolaires[i], ...data }; save(db); _apresChangementAnnee(avant); return db.annees_scolaires[i];
  }
  function deleteAnnee(id) {
    const db = load();
    if (db.classes.some(c => c.id_annee === +id)) throw new Error('Cette année contient des classes : supprimez-les d\'abord.');
    if (db.inscriptions.some(i => i.id_annee === +id) || db.evaluations.some(e => e.id_annee === +id)) throw new Error('Cette année contient des inscriptions ou des évaluations : suppression impossible.');
    // la configuration propre à l'année (niveaux, périodes, types, matières) disparaît avec elle ; les autres années ne sont pas touchées
    db.annees_scolaires = db.annees_scolaires.filter(a => a.id !== +id);
    ['categories', 'periodes', 'types_evaluation', 'matieres'].forEach(k => { db[k] = db[k].filter(r => r.id_annee !== +id); });
    save(db);
  }

  /* ── Année de référence d'une lecture : celle demandée, sinon l'année affichée (sélecteur de la barre du haut) ── */
  function _anneeLue(id_annee) {
    if (id_annee !== undefined && id_annee !== null && id_annee !== '') return +id_annee;
    return getAnneeVue()?.id ?? null;
  }
  /** Lignes d'une table annuelle pour une année (null = configuration détachée, sans année valide) */
  function _deLAnnee(liste, id_annee) {
    if (id_annee !== null) return liste.filter(r => r.id_annee === id_annee);
    const valides = new Set(load().annees_scolaires.map(a => a.id));
    return liste.filter(r => !valides.has(+r.id_annee));
  }

  /** Catégories (niveaux) de l'année demandée, ou de l'année affichée par défaut */
  function getCategories(id_annee) { return _deLAnnee(load().categories, _anneeLue(id_annee)); }
  function getCategorieById(id){ return load().categories.find(c => c.id === +id) || null; }
  function _checkCategorie(db, data, id) {
    if (!data.nom || !data.nom.trim()) throw new Error('Le nom est obligatoire.');
    if (!db.annees_scolaires.some(a => a.id === +data.id_annee)) throw new Error('Année scolaire invalide : créez ou sélectionnez une année.');
    if (db.categories.some(c => c.id_annee === +data.id_annee && norm(c.nom) === norm(data.nom) && c.id !== id)) throw new Error('Cette catégorie existe déjà pour cette année scolaire.');
    if (!(+data.bareme > 0)) throw new Error('Le barème doit être supérieur à 0.');
    if (!(+data.seuil > 0 && +data.seuil <= +data.bareme)) throw new Error('Le seuil de réussite doit être compris entre 0 et le barème.');
    if (data.seuil_passage !== undefined && data.seuil_passage !== null && data.seuil_passage !== '' && !(+data.seuil_passage > 0 && +data.seuil_passage <= +data.bareme))
      throw new Error('Le seuil de passage doit être compris entre 0 et le barème.');
    const echelle = (liste, nom, champ) => {
      if (!Array.isArray(liste) || !liste.length) throw new Error(`${nom} : au moins une ligne est requise.`);
      const mins = liste.map(x => Number(x.min));
      if (mins.some(m => !isFinite(m) || m < 0 || m > +data.bareme)) throw new Error(`${nom} : chaque seuil doit être compris entre 0 et ${data.bareme}.`);
      if (new Set(mins).size !== mins.length) throw new Error(`${nom} : deux lignes ont le même seuil.`);
      if (!mins.includes(0)) throw new Error(`${nom} : une ligne doit commencer à 0 pour couvrir toutes les moyennes.`);
      if (liste.some(x => !String(x[champ] || '').trim())) throw new Error(`${nom} : une ligne est incomplète.`);
      if (champ === 'decision' && liste.some(x => !['passage', 'passage_revision', 'redoublement'].includes(x.decision))) throw new Error(`${nom} : décision invalide.`);
    };
    if (data.appreciations) echelle(data.appreciations, 'Appréciations', 'label');
    if (data.decisions) echelle(data.decisions, 'Décisions annuelles', 'decision');
  }
  function createCategorie(data) {
    const db = load(); data = { ...data, nom: data.nom?.trim(), bareme: +data.bareme || 20, id_annee: _anneeLue(data.id_annee) };
    data.seuil = +data.seuil || data.bareme / 2;
    _anneeModifiable(db, data.id_annee);
    _checkCategorie(db, data);
    const rec = { id: nextId(db, 'categories'), appreciations: defaultScale(data.bareme), decisions: defaultDecisions(data.bareme), bareme_valide: estPrimaire(data), ...data };
    db.categories.push(rec);
    defaultTypes(rec.id, 0).forEach(t => db.types_evaluation.push({ ...t, id: nextId(db, 'types_evaluation'), id_annee: rec.id_annee }));
    save(db); return rec;
  }
  function updateCategorie(id, data) {
    const db = load(); const i = db.categories.findIndex(c => c.id === +id); if (i < 0) return null;
    _anneeModifiable(db, db.categories[i].id_annee);
    const next = { ...db.categories[i], ...data, id_annee: db.categories[i].id_annee };      // une catégorie reste attachée à son année
    next.bareme = +next.bareme; next.seuil = +next.seuil;
    if (next.bareme !== db.categories[i].bareme) { if (!data.appreciations) next.appreciations = defaultScale(next.bareme); if (!data.decisions) next.decisions = defaultDecisions(next.bareme); }
    _checkCategorie(db, next, +id);
    if (next.bareme !== db.categories[i].bareme) {
      const used = db.classes.some(c => c.id_categorie === +id && db.evaluations.some(e => e.id_classe === c.id && db.notes.some(n => n.id_evaluation === e.id)));
      if (used) throw new Error('Des notes existent déjà pour ce niveau : le barème ne peut plus être modifié.');
      if (!data.appreciations) next.appreciations = defaultScale(next.bareme);
      if (!data.decisions) next.decisions = defaultDecisions(next.bareme);
      db.classe_matieres.forEach(cm => { const cl = db.classes.find(c => c.id === cm.id_classe); if (cl && cl.id_categorie === +id) cm.bareme = next.bareme; });
    }
    db.categories[i] = next; save(db); return next;
  }
  function deleteCategorie(id) {
    const db = load();
    const cat = db.categories.find(c => c.id === +id); if (!cat) return;
    _anneeModifiable(db, cat.id_annee);
    if (db.classes.some(c => c.id_categorie === +id)) throw new Error('Des classes utilisent cette catégorie.');
    const types = new Set(db.types_evaluation.filter(t => t.id_categorie === +id).map(t => t.id));
    if (db.evaluations.some(e => types.has(e.id_type_evaluation))) throw new Error('Des évaluations utilisent les types de cette catégorie.');
    db.categories = db.categories.filter(c => c.id !== +id);
    db.types_evaluation = db.types_evaluation.filter(t => t.id_categorie !== +id);
    // la catégorie est retirée de ses périodes ; une période qui ne concerne plus aucune catégorie (et sans évaluation) disparaît
    db.periodes = db.periodes.filter(p => {
      if (!p.categories?.includes(+id)) return true;
      p.categories = p.categories.filter(c => c !== +id);
      return p.categories.length > 0 || db.evaluations.some(e => e.id_periode === p.id);
    });
    save(db);
  }

  /**
   * Périodes triées. Avec id_categorie : celles applicables à cette catégorie (de SON année) ;
   * sinon : celles de l'année demandée (id_annee) ou de l'année affichée.
   */
  function getPeriodes(id_categorie, id_annee) {
    const db = load();
    let l;
    if (id_categorie) {
      const cat = db.categories.find(c => c.id === +id_categorie);
      l = db.periodes.filter(p => (!cat || p.id_annee === cat.id_annee) && (!p.categories?.length || p.categories.includes(+id_categorie)));
    } else l = _deLAnnee(db.periodes, _anneeLue(id_annee));
    return l.slice().sort((a, b) => a.numero - b.numero || a.id - b.id);
  }
  function getPeriodeById(id) { return load().periodes.find(p => p.id === +id) || null; }
  /** Période équivalente (même numéro) applicable à la catégorie de la classe. Repli : la dernière période applicable ≤ numéro demandé. */
  function periodeDeClasse(id_classe, id_periode) {
    const cl = getClasseById(id_classe), p = getPeriodeById(id_periode);
    if (!cl || !p) return p || null;
    const ps = getPeriodes(cl.id_categorie);
    if (ps.some(x => x.id === p.id)) return p;
    return ps.find(x => x.numero === p.numero) || [...ps].reverse().find(x => x.numero <= p.numero) || ps[0] || null;
  }
  /** Périodes regroupées par numéro (filtres communs à plusieurs catégories) : « 1er Trimestre / 1er Semestre » */
  function getPeriodesParNumero(id_categorie, id_annee) {
    const g = new Map();
    getPeriodes(id_categorie, id_annee).forEach(p => {
      const o = g.get(p.numero) || { numero: p.numero, ids: [], noms: [], courts: [] };
      o.ids.push(p.id); if (!o.noms.includes(p.nom)) o.noms.push(p.nom); if (!o.courts.includes(p.court)) o.courts.push(p.court); g.set(p.numero, o);
    });
    return [...g.values()].map(o => ({ numero: o.numero, id: o.ids[0], ids: o.ids, nom: o.noms.join(' / '), court: o.courts.join('/') }));
  }
  /** « Trimestrielle » / « Semestrielle » selon les périodes de la catégorie (intitulés du bulletin) */
  function situationLabel(id_categorie) {
    const l = getPeriodes(id_categorie);
    if (l.length && l.every(p => /trimestre/i.test(p.nom))) return 'Trimestrielle';
    if (l.length && l.every(p => /semestr/i.test(p.nom))) return 'Semestrielle';
    return 'Périodique';
  }
  function _checkPeriode(db, data, id) {
    if (!data.nom?.trim()) throw new Error('Le nom de la période est obligatoire.');
    if (!db.annees_scolaires.some(a => a.id === +data.id_annee)) throw new Error('Année scolaire invalide.');
    if (!Array.isArray(data.categories) || !data.categories.length) throw new Error('Choisissez au moins une catégorie pour cette période.');
    if (data.categories.some(c => !db.categories.some(x => x.id === c && x.id_annee === +data.id_annee))) throw new Error('Catégorie invalide pour cette année scolaire.');
    if (db.periodes.some(p => p.id !== id && p.id_annee === +data.id_annee && norm(p.nom) === norm(data.nom) && (!p.categories?.length || p.categories.some(c => data.categories.includes(c)))))
      throw new Error('Cette période existe déjà pour cette catégorie.');
  }
  function createPeriode(data) {
    const db = load(); const id_annee = _anneeLue(data.id_annee);
    data = { id_annee, nom: data.nom?.trim(), court: (data.court || '').trim(), categories: (data.categories || db.categories.filter(c => c.id_annee === id_annee).map(c => c.id)).map(Number) };
    _anneeModifiable(db, id_annee);
    _checkPeriode(db, data);
    const voisines = db.periodes.filter(p => p.id_annee === id_annee && (!p.categories?.length || p.categories.some(c => data.categories.includes(c))));
    if (voisines.length >= 6) throw new Error('6 périodes maximum par catégorie.');
    const numero = voisines.reduce((m, p) => Math.max(m, p.numero), 0) + 1;
    const rec = { id: nextId(db, 'periodes'), id_annee, nom: data.nom, court: data.court || data.nom.split(' ')[0], numero, categories: data.categories };
    db.periodes.push(rec); save(db); return rec;
  }
  function updatePeriode(id, data) {
    const db = load(); const i = db.periodes.findIndex(p => p.id === +id); if (i < 0) return null;
    const cur = db.periodes[i];
    _anneeModifiable(db, cur.id_annee);
    const next = { ...cur, id_annee: cur.id_annee, nom: (data.nom ?? cur.nom).trim(), court: (data.court ?? cur.court).trim(),
      categories: (data.categories ?? cur.categories ?? db.categories.filter(c => c.id_annee === cur.id_annee).map(c => c.id)).map(Number) };
    _checkPeriode(db, next, +id);
    const retirees = (cur.categories || []).filter(c => !next.categories.includes(c));
    if (retirees.length && db.evaluations.some(e => e.id_periode === cur.id && db.classes.some(c => c.id === e.id_classe && retirees.includes(c.id_categorie))))
      throw new Error('Des notes existent pour cette période dans une catégorie retirée.');
    db.periodes[i] = next; save(db); return next;
  }
  function deletePeriode(id) {
    const db = load();
    const p = db.periodes.find(x => x.id === +id); if (!p) return;
    _anneeModifiable(db, p.id_annee);
    if (db.periodes.filter(x => x.id_annee === p.id_annee).length <= 1) throw new Error('Il faut au moins une période par année scolaire.');
    if (db.evaluations.some(e => e.id_periode === +id)) throw new Error('Des notes existent pour cette période : suppression impossible.');
    db.periodes = db.periodes.filter(p => p.id !== +id); save(db);
  }

  /* ══════════════════════════════════════════════════
     API : CLASSES
  ══════════════════════════════════════════════════ */
  function getClasses(id_annee) { const db = load(); return id_annee ? db.classes.filter(c => c.id_annee === +id_annee) : db.classes; }
  function getClasseById(id)    { return load().classes.find(c => c.id === +id) || null; }
  function getCategorieDeClasse(id_classe) { const c = getClasseById(id_classe); return c ? getCategorieById(c.id_categorie) : null; }
  /* ── Classes : niveau scolaire (matières, coefficients, progression). Champs : nom, code, catégorie, ordre de progression, examen, statut, succession ──
     ordre      : niveau de progression (1ère année = 1 … 12ème année = 12) ; plusieurs classes peuvent partager le même ordre
     succession : { mode: 'auto' | 'liste' | 'fin', codes: [] }
                  auto  = classes actives de l'ordre supérieur le plus proche ; liste = classes choisies (codes, ordre supérieur obligatoire) ;
                  fin   = fin de cycle (aucune classe supérieure, ex. classe d'examen terminale) */
  const STATUTS_CLASSE = ['active', 'inactive'];
  const _codeDepuisNom = nom => norm(nom).toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 12) || 'C';
  function _codeUnique(db, table, id_annee, base, idSelf) {
    let code = String(base || 'C').toUpperCase().slice(0, 15), n = 1;
    while (db[table].some(r => r.id !== idSelf && r.id_annee === +id_annee && String(r.code || '').toUpperCase() === code)) code = `${String(base).toUpperCase().slice(0, 12)}-${++n}`;
    return code;
  }
  function _normaliserSuccession(s) {
    const mode = ['auto', 'liste', 'fin'].includes(s?.mode) ? s.mode : 'auto';
    const codes = mode === 'liste' ? [...new Set((s.codes || []).map(c => String(c).trim().toUpperCase()).filter(Boolean))] : [];
    return { mode, codes };
  }
  function _checkClasse(db, data, id) {
    if (!data.nom || !data.nom.trim()) throw new Error('Le nom de la classe est obligatoire.');
    if (!db.annees_scolaires.some(a => a.id === +data.id_annee)) throw new Error('Année scolaire invalide.');
    const cat = db.categories.find(c => c.id === +data.id_categorie);
    if (!cat) throw new Error('Catégorie invalide.');
    if (cat.id_annee !== +data.id_annee) throw new Error('Cette catégorie appartient à une autre année scolaire.');
    if (db.classes.some(c => c.id !== id && c.id_annee === +data.id_annee && norm(c.nom) === norm(data.nom)))
      throw new Error('Une classe portant ce nom existe déjà pour cette année scolaire.');
    if (!/^[A-Z0-9-]{1,15}$/.test(data.code)) throw new Error('Code de classe invalide : 1 à 15 caractères (lettres, chiffres, tiret).');
    if (db.classes.some(c => c.id !== id && c.id_annee === +data.id_annee && String(c.code || '').toUpperCase() === data.code)) throw new Error(`Le code « ${data.code} » est déjà utilisé par une autre classe de cette année.`);
    if (!Number.isInteger(data.ordre) || data.ordre < 1 || data.ordre > 99) throw new Error('Le numéro d\'ordre de progression doit être un entier entre 1 et 99.');
    if (!STATUTS_CLASSE.includes(data.statut)) throw new Error('Statut de classe invalide.');
    // succession : jamais vers une classe de même ordre ou inférieure
    if (data.succession.mode === 'liste') {
      if (!data.succession.codes.length) throw new Error('Choisissez au moins une classe de succession, ou le mode « fin de cycle ».');
      data.succession.codes.forEach(code => {
        const s = db.classes.find(c => c.id !== id && c.id_annee === +data.id_annee && String(c.code || '').toUpperCase() === code);
        if (!s) throw new Error(`Classe de succession « ${code} » introuvable dans cette année.`);
        if (!(s.ordre > data.ordre)) throw new Error(`Succession refusée : « ${s.nom} » (ordre ${s.ordre}) n'est pas d'un niveau supérieur à l'ordre ${data.ordre}.`);
      });
    }
    // les classes qui désignent celle-ci comme successeur doivent rester d'un ordre inférieur
    db.classes.filter(c => c.id !== id && c.id_annee === +data.id_annee && c.succession?.mode === 'liste' && c.succession.codes.includes(data.code) && !(c.ordre < data.ordre))
      .forEach(c => { throw new Error(`« ${c.nom} » (ordre ${c.ordre}) a cette classe comme successeur : son ordre doit rester inférieur à ${data.ordre}.`); });
  }
  function _champsClasse(db, src, cur) {
    const d = { ...src };
    d.nom = String(src.nom ?? cur?.nom ?? '').trim();
    d.id_categorie = +(src.id_categorie ?? cur?.id_categorie); d.id_annee = +(src.id_annee ?? cur?.id_annee);
    const codeSaisi = src.code !== undefined ? String(src.code).trim().toUpperCase() : (cur?.code || '');
    d.code = codeSaisi || _codeUnique(db, 'classes', d.id_annee, _codeDepuisNom(d.nom), cur?.id);
    d.ordre = src.ordre !== undefined && src.ordre !== '' ? Number(src.ordre) : (cur?.ordre ?? (_niveau(d.nom) || null));
    d.examen = src.examen !== undefined ? !!src.examen : !!cur?.examen;
    d.statut = src.statut ?? cur?.statut ?? 'active';
    d.succession = _normaliserSuccession(src.succession ?? cur?.succession);
    delete d.capacite; delete d.salle;
    return d;
  }
  /** L'effectif n'est pas saisi : il est calculé à partir des inscriptions actives (getEffectif). Les capacités éventuelles sont celles des SALLES. */
  function createClasse(data) {
    const db = load();
    const d = _champsClasse(db, data, null);
    _anneeModifiable(db, d.id_annee);
    _checkClasse(db, d);
    const rec = { id: nextId(db, 'classes'), ...d }; db.classes.push(rec); save(db); return rec;
  }
  function updateClasse(id, data) {
    const db = load(); const i = db.classes.findIndex(c => c.id === +id); if (i < 0) return null;
    const cur = db.classes[i];
    const next = { ...cur, ..._champsClasse(db, data, cur) };
    _anneeModifiable(db, cur.id_annee);
    _checkClasse(db, next, +id);
    const hasNotes = db.evaluations.some(e => e.id_classe === +id && db.notes.some(n => n.id_evaluation === e.id));
    if ((next.id_categorie !== cur.id_categorie || next.id_annee !== cur.id_annee) && (hasNotes || db.inscriptions.some(x => x.id_classe === +id)))
      throw new Error('Le niveau et l\'année ne peuvent plus changer : la classe contient des élèves ou des notes.');
    if (next.statut === 'inactive' && cur.statut !== 'inactive' && db.inscriptions.some(x => x.id_classe === +id && _inscActive(x, db)))
      throw new Error('Cette classe contient des élèves inscrits : elle ne peut pas être désactivée.');
    if (next.code !== cur.code) db.classes.forEach(c => { if (c.id_annee === cur.id_annee && c.succession?.mode === 'liste') c.succession.codes = c.succession.codes.map(k => k === cur.code ? next.code : k); });
    if (next.id_categorie !== cur.id_categorie) {
      const cat = db.categories.find(c => c.id === next.id_categorie);
      db.classe_matieres.forEach(cm => { if (cm.id_classe === +id) cm.bareme = cat.bareme; });
    }
    db.classes[i] = next; save(db); return next;
  }
  function deleteClasse(id) {
    const db = load();
    const cl = db.classes.find(c => c.id === +id);
    _anneeModifiable(db, cl?.id_annee);
    if (db.inscriptions.some(i => i.id_classe === +id)) throw new Error('Cette classe contient des inscriptions : transférez ou supprimez-les d\'abord.');
    if (db.evaluations.some(e => e.id_classe === +id && db.notes.some(n => n.id_evaluation === e.id))) throw new Error('Cette classe contient des notes.');
    const pred = db.classes.find(c => c.id !== +id && c.id_annee === cl?.id_annee && c.succession?.mode === 'liste' && c.succession.codes.includes(cl.code));
    if (pred) throw new Error(`« ${pred.nom} » utilise cette classe comme successeur : modifiez sa succession d'abord.`);
    const evIds = new Set(db.evaluations.filter(e => e.id_classe === +id).map(e => e.id));
    db.evaluations = db.evaluations.filter(e => !evIds.has(e.id));
    db.classe_matieres = db.classe_matieres.filter(cm => cm.id_classe !== +id);
    db.salles = db.salles.filter(s => s.id_classe !== +id);
    db.classes = db.classes.filter(c => c.id !== +id); save(db);
  }

  /* ── Succession : classes autorisées dans l'année cible ── */
  const _trierClasses = (db, l) => l.slice().sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
  /** Classes supérieures autorisées pour cl dans l'année cible : { mode, fin_cycle, classes, message } — jamais une classe de même ordre ou inférieure */
  function _successeurs(db, cl, id_annee_cible) {
    const an = db.annees_scolaires.find(a => a.id === +id_annee_cible), lib = an?.annee || '';
    const cand = db.classes.filter(c => c.id_annee === +id_annee_cible && c.statut !== 'inactive' && (c.ordre || 0) > (cl.ordre || 0));
    const s = _normaliserSuccession(cl.succession);
    if (s.mode === 'fin') return { mode: 'fin', fin_cycle: true, classes: [], message: `${cl.nom} est configurée comme fin de cycle : aucune classe supérieure.` };
    if (s.mode === 'liste') {
      const l = _trierClasses(db, cand.filter(c => s.codes.includes(String(c.code).toUpperCase())));
      return { mode: 'liste', fin_cycle: false, classes: l, message: l.length ? '' : `Les classes de succession de ${cl.nom} (${s.codes.join(', ')}) n'existent pas (ou sont inactives) en ${lib}. Un administrateur doit configurer la succession (Paramétrage → Classes et niveaux).` };
    }
    if (!cand.length) return { mode: 'auto', fin_cycle: false, classes: [], message: `Aucune classe d'ordre supérieur à ${cl.ordre} n'existe en ${lib}. Un administrateur doit configurer la succession de ${cl.nom} (classe suivante ou fin de cycle) dans Paramétrage → Classes et niveaux.` };
    const min = Math.min(...cand.map(c => c.ordre));
    return { mode: 'auto', fin_cycle: false, classes: _trierClasses(db, cand.filter(c => c.ordre === min)), message: '' };
  }
  /** Classes autorisées pour un redoublement : la même classe (même code), puis les classes actives de même ordre et de même catégorie */
  function _memeNiveau(db, cl, id_annee_cible) {
    const nomCat = c => norm(db.categories.find(x => x.id === c.id_categorie)?.nom);
    const cand = db.classes.filter(c => c.id_annee === +id_annee_cible && c.statut !== 'inactive');
    const exact = cand.filter(c => String(c.code || '').toUpperCase() === String(cl.code || '').toUpperCase() || (!c.code && norm(c.nom) === norm(cl.nom)));
    return [...exact, ..._trierClasses(db, cand.filter(c => !exact.includes(c) && c.ordre === cl.ordre && nomCat(c) === nomCat(cl)))];
  }
  function classesSuivantes(id_classe, id_annee_cible) { const db = load(), cl = db.classes.find(c => c.id === +id_classe); return cl ? _successeurs(db, cl, id_annee_cible ?? cl.id_annee) : null; }
  function classesMemeNiveau(id_classe, id_annee_cible) { const db = load(), cl = db.classes.find(c => c.id === +id_classe); return cl ? _memeNiveau(db, cl, id_annee_cible ?? cl.id_annee) : []; }

  /* ══════════════════════════════════════════════════
     API : SALLES — subdivisions d'une classe (niveau) pour répartir les élèves
     • matières, coefficients, évaluations et notes restent attachés à la CLASSE (aucune duplication par salle)
     • une inscription peut être rattachée à une salle (id_salle) ; si la classe a des salles actives, le choix est obligatoire
     • capacité facultative : si elle est définie, elle est vérifiée à chaque inscription / changement de salle
     • changements de salle conservés dans l'historique de l'inscription
  ══════════════════════════════════════════════════ */
  function getSalles(f = {}) {
    let l = load().salles || [];
    if (f.id_annee)  l = l.filter(s => s.id_annee === +f.id_annee);
    if (f.id_classe) l = l.filter(s => s.id_classe === +f.id_classe);
    if (f.actives)   l = l.filter(s => s.statut !== 'inactive');
    return l.slice().sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
  }
  function getSalleById(id) { return (load().salles || []).find(s => s.id === +id) || null; }
  const _occupation = (db, id_salle, sauf) => db.inscriptions.filter(i => i.id_salle === +id_salle && i.id !== sauf && _inscActive(i, db)).length;
  function getEffectifSalle(id_salle) { const db = load(); return _occupation(db, id_salle); }
  function _checkSalle(db, d, id) {
    if (!d.nom) throw new Error('Le nom de la salle est obligatoire.');
    const cl = db.classes.find(c => c.id === +d.id_classe); if (!cl) throw new Error('Classe introuvable.');
    if (cl.id_annee !== +d.id_annee) throw new Error('La salle doit appartenir à une classe de la même année scolaire.');
    if (db.salles.some(s => s.id !== id && s.id_classe === cl.id && norm(s.nom) === norm(d.nom))) throw new Error(`La salle « ${d.nom} » existe déjà pour ${cl.nom}.`);
    if (!/^[A-Z0-9-]{1,15}$/.test(d.code)) throw new Error('Code de salle invalide : 1 à 15 caractères (lettres, chiffres, tiret).');
    if (db.salles.some(s => s.id !== id && s.id_annee === +d.id_annee && String(s.code).toUpperCase() === d.code)) throw new Error(`Le code de salle « ${d.code} » est déjà utilisé cette année.`);
    if (!STATUTS_CLASSE.includes(d.statut)) throw new Error('Statut de salle invalide.');
    if (d.capacite !== null && !(Number.isInteger(d.capacite) && d.capacite >= 1 && d.capacite <= 500)) throw new Error('Capacité invalide (entier de 1 à 500, ou vide).');
    return cl;
  }
  function _champsSalle(db, src, cur) {
    const id_classe = +(src.id_classe ?? cur?.id_classe), cl = db.classes.find(c => c.id === id_classe);
    const nom = String(src.nom ?? cur?.nom ?? '').trim();
    const cap = src.capacite !== undefined ? (src.capacite === '' || src.capacite === null ? null : Number(src.capacite)) : (cur?.capacite ?? null);
    const codeSaisi = src.code !== undefined ? String(src.code).trim().toUpperCase() : (cur?.code || '');
    return { id_classe, id_annee: cl?.id_annee, nom, code: codeSaisi || _codeUnique(db, 'salles', cl?.id_annee, _codeDepuisNom(nom), cur?.id), statut: src.statut ?? cur?.statut ?? 'active', capacite: cap };
  }
  function createSalle(data) {
    const db = load(), d = _champsSalle(db, data, null);
    _anneeModifiable(db, d.id_annee); _checkSalle(db, d);
    const rec = { id: nextId(db, 'salles'), ...d, date_creation: new Date().toISOString() };
    db.salles.push(rec); save(db);
    _tracer('SALLES', 'CREATE', `Salle « ${rec.nom} » créée (${db.classes.find(c => c.id === rec.id_classe)?.nom})`);
    return rec;
  }
  function updateSalle(id, data) {
    const db = load(), cur = db.salles.find(s => s.id === +id); if (!cur) throw new Error('Salle introuvable.');
    const d = _champsSalle(db, data, cur);
    _anneeModifiable(db, cur.id_annee); _checkSalle(db, d, cur.id);
    if (d.id_classe !== cur.id_classe && db.inscriptions.some(i => i.id_salle === cur.id)) throw new Error('Des élèves sont (ou ont été) affectés à cette salle : elle ne peut pas changer de classe.');
    const occ = _occupation(db, cur.id);
    if (d.statut === 'inactive' && cur.statut !== 'inactive' && occ) throw new Error(`La salle contient ${occ} élève(s) : changez-les de salle avant de la désactiver.`);
    if (d.capacite !== null && occ > d.capacite) throw new Error(`La salle contient déjà ${occ} élève(s) : capacité insuffisante.`);
    Object.assign(cur, d); save(db);
    _tracer('SALLES', 'UPDATE', `Salle « ${cur.nom} » modifiée${d.statut === 'inactive' ? ' (désactivée)' : ''}`);
    return cur;
  }
  function supprimerSalle(id) {
    const db = load(), s = db.salles.find(x => x.id === +id); if (!s) throw new Error('Salle introuvable.');
    _anneeModifiable(db, s.id_annee);
    if (db.inscriptions.some(i => i.id_salle === s.id || (i.historique_salles || []).some(h => h.id_salle_avant === s.id || h.id_salle_apres === s.id)))
      throw new Error('Cette salle figure dans l\'historique d\'élèves : désactivez-la plutôt que de la supprimer.');
    db.salles = db.salles.filter(x => x.id !== s.id); save(db);
    _tracer('SALLES', 'DELETE', `Salle « ${s.nom} » supprimée`);
  }
  /** Contrôle du choix de salle pour une inscription dans une classe (obligatoire si la classe a des salles actives ; capacité) */
  function _verifierSalle(db, classe, id_salle, id_inscription) {
    const actives = db.salles.filter(s => s.id_classe === classe.id && s.statut !== 'inactive');
    if (id_salle === undefined || id_salle === null || id_salle === '') {
      if (actives.length) throw new Error(`Choisissez la salle de ${classe.nom} (${actives.map(s => s.nom).join(', ')}).`);
      return null;
    }
    const s = db.salles.find(x => x.id === +id_salle);
    if (!s || s.id_classe !== classe.id) throw new Error('Cette salle n\'appartient pas à la classe choisie.');
    if (s.statut === 'inactive') throw new Error(`La salle « ${s.nom} » est désactivée.`);
    if (s.capacite && _occupation(db, s.id, id_inscription) >= s.capacite) throw new Error(`La salle « ${s.nom} » est complète (capacité ${s.capacite}).`);
    return s.id;
  }
  /** Change un élève de salle dans sa classe (même année) ; l'ancienne salle est conservée dans l'historique de l'inscription */
  function changerSalle(id_inscription, id_salle, motif) {
    const db = load(), ins = db.inscriptions.find(i => i.id === +id_inscription); if (!ins) throw new Error('Inscription introuvable.');
    _anneeModifiable(db, ins.id_annee);
    const cl = db.classes.find(c => c.id === ins.id_classe);
    const nouv = _verifierSalle(db, cl, id_salle, ins.id);
    if (nouv === (ins.id_salle ?? null)) return ins;
    (ins.historique_salles = ins.historique_salles || []).push({ id_salle_avant: ins.id_salle ?? null, id_salle_apres: nouv, date: new Date().toISOString(), par: _acteur(), motif: String(motif || '').trim().slice(0, 200) });
    ins.id_salle = nouv; save(db);
    const e = db.eleves.find(x => x.id === ins.id_eleve);
    _tracer('SALLES', 'UPDATE', `${e?.prenom} ${e?.nom} : salle ${db.salles.find(s => s.id === nouv)?.nom || '—'} (${cl.nom})`);
    return ins;
  }

  /* ══════════════════════════════════════════════════
     API : ÉLÈVES
  ══════════════════════════════════════════════════ */
  function getEleves(actif = null) { const db = load(); return actif === null ? db.eleves : db.eleves.filter(e => e.actif === actif); }
  function getEleveById(id)        { return load().eleves.find(e => e.id === +id) || null; }
  function getEleveByMatricule(m)  { return load().eleves.find(e => norm(e.matricule) === norm(m)) || null; }
  function _checkEleve(db, data, id) {
    if (!data.prenom?.trim() || !data.nom?.trim()) throw new Error('Le prénom et le nom sont obligatoires.');
    if (!['M', 'F'].includes(data.sexe)) throw new Error('Le sexe est obligatoire (M ou F).');
    if (data.matricule && db.eleves.some(e => e.id !== id && norm(e.matricule) === norm(data.matricule)))
      throw new Error(`Le matricule « ${data.matricule} » est déjà attribué à un autre élève.`);
    if (db.eleves.some(e => e.id !== id && norm(e.prenom) === norm(data.prenom) && norm(e.nom) === norm(data.nom)
        && (e.date_naissance || '') === (data.date_naissance || '') && (e.sexe === data.sexe)))
      throw new Error('Un élève identique (même nom, prénom, sexe et date de naissance) existe déjà.');
    if (data.date_naissance && data.date_naissance > new Date().toISOString().slice(0, 10)) throw new Error('La date de naissance est dans le futur.');
  }
  function createEleve(data) { const db = load(); const rec = _creerEleve(db, data); save(db); return rec; }
  /** Crée le dossier élève sans enregistrer (utilisable dans une transaction) */
  function _creerEleve(db, data) {
    data = { ...data, prenom: data.prenom?.trim(), nom: data.nom?.trim() };
    const annee = getAnneeActive();
    const yr = annee ? annee.annee.split('-')[0] : new Date().getFullYear();
    let seq = nextId(db, 'eleves');
    let matricule = (data.matricule || '').trim();
    if (!matricule) { const pref = String(db.ecole?.sigle || 'ECO').replace(/\s+/g, ''); do { matricule = `${pref}-${yr}-${String(seq).padStart(3, '0')}`; seq++; } while (db.eleves.some(e => norm(e.matricule) === norm(matricule))); }
    _checkEleve(db, { ...data, matricule });
    const rec = { id: nextId(db, 'eleves'), photo: null, ...data, matricule, actif: 1, date_creation: new Date().toISOString() };
    db.eleves.push(rec); return rec;
  }
  function updateEleve(id, data) {
    const db = load(); const i = db.eleves.findIndex(e => e.id === +id); if (i < 0) return null;
    const next = { ...db.eleves[i], ...data };
    if (data.matricule !== undefined && !String(data.matricule || '').trim()) next.matricule = db.eleves[i].matricule;
    _checkEleve(db, next, +id);
    db.eleves[i] = next; save(db); return next;
  }
  /**
   * Photos trouvées sur la machine (dossier photos/) : liste [{ id_eleve, photo }] et logo facultatif, enregistrés en UNE fois
   * (une seule écriture, quel que soit le nombre de photos). Le logo n'est repris qu'avec la permission « établissement ».
   */
  function associerPhotos(liste, logo) {
    const db = load(); let n = 0, l = false;
    (liste || []).forEach(({ id_eleve, photo }) => {
      const e = db.eleves.find(x => x.id === +id_eleve);
      if (e && typeof photo === 'string' && photo.startsWith('data:image/')) { e.photo = photo; n++; }
    });
    if (logo && typeof logo === 'string' && logo.startsWith('data:image/') && peut('ecole.modifier')) { db.ecole.logo = logo; l = true; }
    if (!n && !l) return { photos: 0, logo: false };
    save(db);
    _tracer('ELEVES', 'UPDATE', `${n} photo(s) d'élève${l ? ' et le logo' : ''} repris depuis le dossier des images`);
    return { photos: n, logo: l };
  }
  function archiverEleve(id)  { return updateEleve(id, { actif: 0 }); }
  function restaurerEleve(id) { return updateEleve(id, { actif: 1 }); }

  /* ══════════════════════════════════════════════════
     API : INSCRIPTIONS
  ══════════════════════════════════════════════════ */
  function getInscriptions(f = {}) {
    let l = load().inscriptions;
    if (f.id_annee)  l = l.filter(i => i.id_annee === +f.id_annee);
    if (f.id_classe) l = l.filter(i => i.id_classe === +f.id_classe);
    if (f.id_salle !== undefined && f.id_salle !== null && f.id_salle !== '') l = l.filter(i => f.id_salle === 'aucune' ? !i.id_salle : i.id_salle === +f.id_salle);
    if (f.id_eleve)  l = l.filter(i => i.id_eleve === +f.id_eleve);
    if (f.statut)    l = l.filter(i => i.statut === f.statut);
    return l;
  }
  function getInscriptionById(id)         { return load().inscriptions.find(i => i.id === +id) || null; }
  function getInscriptionEleve(id_e, id_a){ return load().inscriptions.find(i => i.id_eleve === +id_e && i.id_annee === +id_a) || null; }
  const _inscActive = (i, db) => i.statut !== 'abandon' && i.statut !== 'transfere' && db.eleves.find(e => e.id === i.id_eleve)?.actif === 1;

  /** Nombre d'élèves effectivement inscrits (inscriptions actives, un élève compté une seule fois) — remplace la capacité manuelle */
  function getNbInscrits(id_classe, id_annee, id_salle) {
    const cl = getClasseById(id_classe); if (!cl) return 0;
    return new Set(getEffectif(cl.id, id_annee ?? cl.id_annee, id_salle).map(x => x.eleve?.id)).size;
  }
  /** Élèves d'une classe (inscriptions actives), triés par nom — source unique pour notes, bulletins, rapports */
  /** id_salle (facultatif) : uniquement les élèves de cette salle (« aucune » : élèves sans salle) */
  function getEffectif(id_classe, id_annee, id_salle) {
    const tous = memo(`effectif|${id_classe}|${id_annee}`, () => {
      const db = load();
      const idx = new Map(db.eleves.map(e => [e.id, e])), salles = new Map((db.salles || []).map(x => [x.id, x]));
      return db.inscriptions
        .filter(i => i.id_classe === +id_classe && i.id_annee === +id_annee && _inscActive(i, db))
        .map(i => ({ inscription: i, eleve: idx.get(i.id_eleve), salle: salles.get(i.id_salle) || null }))
        .sort((a, b) => (a.eleve.nom + ' ' + a.eleve.prenom).localeCompare(b.eleve.nom + ' ' + b.eleve.prenom, 'fr'));
    });
    if (id_salle === undefined || id_salle === null || id_salle === '') return tous;
    return tous.filter(x => id_salle === 'aucune' ? !x.inscription.id_salle : x.inscription.id_salle === +id_salle);
  }

  /**
   * PREMIÈRE inscription d'un élève dans l'établissement (Scolarité → Inscriptions, fiche élève, import).
   * Un élève déjà scolarisé ici une année précédente doit passer par Scolarité → Réinscription (règles de succession,
   * décision, déclaration obligatoire en cas de retour) : cette voie ne permet pas de les contourner.
   */
  function createInscription(data) {
    const db = load();
    const eleve = db.eleves.find(e => e.id === +data.id_eleve);
    const classe = db.classes.find(c => c.id === +data.id_classe);
    if (!eleve) throw new Error('Élève introuvable.');
    if (!classe) throw new Error('Classe introuvable.');
    if (classe.id_annee !== +data.id_annee) throw new Error('Cette classe n\'appartient pas à l\'année scolaire choisie.');
    const cible = db.annees_scolaires.find(a => a.id === +data.id_annee);
    const anterieure = db.inscriptions.find(i => i.id_eleve === eleve.id && _millesime(db.annees_scolaires.find(a => a.id === i.id_annee)) < _millesime(cible));
    if (anterieure) _refus(`${eleve.prenom} ${eleve.nom} a déjà été scolarisé(e) dans l'établissement (${db.annees_scolaires.find(a => a.id === anterieure.id_annee)?.annee}) : utilisez Scolarité → Réinscription.`);
    const rec = _nouvelleInscription(db, eleve.id, +data.id_annee, classe.id, data.id_salle);
    if (data.statut) rec.statut = data.statut;
    save(db); return rec;
  }
  const STATUTS_INSCRIPTION = ['inscrit', 'transfere', 'termine', 'abandon'];
  function updateInscription(id, data) {
    const db = load(); const i = db.inscriptions.findIndex(x => x.id === +id); if (i < 0) return null;
    const cur = db.inscriptions[i];
    _anneeModifiable(db, cur.id_annee);
    if (data.statut !== undefined && !STATUTS_INSCRIPTION.includes(data.statut)) throw new Error('Statut d\'inscription invalide.');
    if (data.id_eleve !== undefined && +data.id_eleve !== cur.id_eleve) throw new Error('L\'élève d\'une inscription ne peut pas changer.');
    const motif = String(data.motif ?? data.motif_salle ?? '').trim();
    const changeClasse = data.id_classe && +data.id_classe !== cur.id_classe, changeStatut = data.statut !== undefined && data.statut !== cur.statut;
    if ((changeClasse || changeStatut) && motif.length < 3) throw new Error('Indiquez le motif de la modification (classe ou statut) : il est conservé dans l\'historique de l\'inscription.');
    const { motif: _m, ...donnees } = data;
    const next = { ...cur, ...donnees };
    if (data.id_classe && +data.id_classe !== cur.id_classe) {
      const cl = db.classes.find(c => c.id === +data.id_classe);
      if (!cl || cl.id_annee !== cur.id_annee) throw new Error('Classe invalide pour cette année.');
      if (db.notes.some(n => n.id_inscription === cur.id)) throw new Error('Cet élève a déjà des notes dans sa classe : changement de classe impossible.');
      next.id_classe = cl.id; next.id_salle = _verifierSalle(db, cl, data.id_salle, cur.id);
    } else if (data.id_salle !== undefined && (data.id_salle || null) !== (cur.id_salle ?? null)) {
      next.id_salle = _verifierSalle(db, db.classes.find(c => c.id === cur.id_classe), data.id_salle, cur.id);
    }
    if (data.id_annee !== undefined && +data.id_annee !== cur.id_annee) throw new Error('L\'année d\'une inscription ne peut pas changer : créez une inscription pour l\'autre année.');
    if ((next.id_salle ?? null) !== (cur.id_salle ?? null))             // l'ancienne salle reste dans l'historique de l'inscription
      next.historique_salles = [...(cur.historique_salles || []), { id_salle_avant: cur.id_salle ?? null, id_salle_apres: next.id_salle ?? null, date: new Date().toISOString(), par: _acteur(), motif: motif.slice(0, 200) }];
    delete next.motif_salle;
    const avant = { id_classe: cur.id_classe, id_salle: cur.id_salle ?? null, statut: cur.statut }, apres = { id_classe: next.id_classe, id_salle: next.id_salle ?? null, statut: next.statut };
    const change = Object.keys(avant).some(k => avant[k] !== apres[k]);
    if (change) next.historique_modifications = [...(cur.historique_modifications || []), { date: new Date().toISOString(), par: _acteur(), avant, apres, motif: motif.slice(0, 300) }];
    db.inscriptions[i] = next; save(db);
    if (change) {
      const nom = id => db.classes.find(c => c.id === id)?.nom || '?', sal = id => id ? ' — ' + (db.salles.find(x => x.id === id)?.nom || '?') : '';
      const e = db.eleves.find(x => x.id === cur.id_eleve);
      _tracer('INSCRIPTION', 'UPDATE', `${e?.prenom || ''} ${e?.nom || ''} : ${nom(avant.id_classe)}${sal(avant.id_salle)} (${avant.statut}) → ${nom(apres.id_classe)}${sal(apres.id_salle)} (${apres.statut})${motif ? ' — motif : ' + motif : ''}`);
    }
    return db.inscriptions[i];
  }

  /**
   * Annulation d'une inscription saisie par erreur : jamais une suppression silencieuse.
   * L'inscription est archivée (inscriptions_annulees, avec motif, date et auteur) ; la décision de réinscription qui l'avait créée est marquée
   * « annulée » et l'inscription d'origine retrouve son statut. Refusée si des notes, des absences ou une décision ultérieure en dépendent.
   */
  function annulerInscription(id, motif) {
    const db = load(), ins = db.inscriptions.find(x => x.id === +id);
    if (!ins) throw new Error('Inscription introuvable.');
    _anneeModifiable(db, ins.id_annee);
    const m = String(motif || '').trim(); if (m.length < 5) throw new Error('Le motif de l\'annulation est obligatoire (5 caractères minimum).');
    if (db.notes.some(n => n.id_inscription === ins.id)) throw new Error('Des notes sont enregistrées pour cette inscription : annulation impossible (utilisez le statut « abandon » ou « transféré »).');
    if (ins.absences && Object.keys(ins.absences).length) throw new Error('Des absences sont enregistrées pour cette inscription : annulation impossible.');
    if (db.passages.some(p => p.statut === 'valide' && p.id_inscription_precedente === ins.id)) throw new Error('Une décision de passage a déjà été prise à partir de cette inscription : annulez d\'abord la réinscription suivante.');
    const qui = _acteur(), now = new Date().toISOString();
    _transaction(db, () => {
      db.passages.filter(p => p.statut === 'valide' && p.id_inscription_suivante === ins.id).forEach(p => {
        Object.assign(p, { statut: 'annule', motif_refus: 'Inscription annulée : ' + m, annule_par: qui, date_annulation: now });
        (db.declarations || []).filter(d => d.id_passage === p.id && d.statut === 'valide').forEach(d => Object.assign(d, { statut: 'annulee', annulee_le: now, motif_annulation: m }));
        const src = db.inscriptions.find(x => x.id === p.id_inscription_precedente);
        if (src && src.statut === 'termine' && !src.sortie) src.statut = 'inscrit';
      });
      db.inscriptions_annulees.push({ ...ins, annulee_le: now, annulee_par: qui, motif_annulation: m });
      db.inscriptions = db.inscriptions.filter(x => x.id !== ins.id);
    });
    save(db);
    const e = db.eleves.find(x => x.id === ins.id_eleve), an = db.annees_scolaires.find(a => a.id === ins.id_annee);
    _tracer('INSCRIPTION', 'DELETE', `Annulation de l'inscription ${e?.prenom || ''} ${e?.nom || ''} (${an?.annee || ''}, ${db.classes.find(c => c.id === ins.id_classe)?.nom || '?'}) — motif : ${m}`);
    return true;
  }
  const getInscriptionsAnnulees = id_eleve => (load().inscriptions_annulees || []).filter(x => !id_eleve || x.id_eleve === +id_eleve);

  /* ══════════════════════════════════════════════════
     API : PASSAGES (propositions automatiques → approbation → inscription de destination)
     Statuts : en_attente → valide | refuse. Une inscription ne peut avoir qu'un passage en attente ou validé.
  ══════════════════════════════════════════════════ */
  function getPassages(f = {}) {
    let l = load().passages;
    if (f.statut)   l = l.filter(p => p.statut === f.statut);
    if (f.id_eleve) l = l.filter(p => p.id_eleve === +f.id_eleve);
    if (f.id_annee_origine) l = l.filter(p => p.id_annee_origine === +f.id_annee_origine);
    return l;
  }
  function getPassageById(id) { return load().passages.find(p => p.id === +id) || null; }

  /** Qui peut valider ? (configurable : ecole.passage_valideurs) */
  function peutValiderPassage(user) { return !!user && peutRole(user.role, 'passages.valider'); }
  const _exigerValideur = user => { if (!peutValiderPassage(user)) throw new Error('Vous n\'êtes pas autorisé(e) à valider ou refuser un passage (permission « passages.valider »).'); };
  const _qui = u => u ? { id: u.id, nom: [u.prenom, u.nom].filter(Boolean).join(' ') || u.utilisateur || '—', role: u.role } : null;

  /** Année suivante : celle dont le premier millésime suit celui de l'année d'origine (repli : l'année non clôturée suivante) */
  function getAnneeSuivante(id_annee) {
    const db = load(), a = db.annees_scolaires.find(x => x.id === +id_annee); if (!a) return null;
    const y = +(/\d{4}/.exec(a.annee) || [])[0];
    const byYear = y ? db.annees_scolaires.find(x => x.id !== a.id && +(/\d{4}/.exec(x.annee) || [])[0] === y + 1) : null;
    return byYear || db.annees_scolaires.filter(x => x.id > a.id && x.statut !== 'cloturee').sort((p, q) => p.id - q.id)[0] || null;
  }
  const _niveau = nom => { const m = /(\d+)/.exec(nom || ''); return m ? +m[1] : null; };
  const _gabarit = nom => String(nom || '').replace(/\d+/, '#').trim();

  /**
   * Classe de destination dans l'année cible : même niveau (redoublement) ou niveau + 1 (passage).
   * Retourne { classe, fin_cycle } — classe = null si introuvable (à choisir manuellement).
   */
  /** Classe de destination (compatibilité) : déterminée par les règles de succession — { classe, fin_cycle } */
  function classeSuivante(classe, id_annee_dest, redoublement = false) {
    const db = load();
    if (redoublement) return { classe: _memeNiveau(db, classe, id_annee_dest)[0] || null, fin_cycle: false };
    const s = _successeurs(db, classe, id_annee_dest);
    return { classe: s.classes[0] || null, fin_cycle: s.fin_cycle };
  }
  /**
   * L'ancien onglet « Passages » est supprimé : les décisions de passage se prennent dans Scolarité → Réinscription
   * (proposition par la moyenne annuelle, règles de succession, déclaration de résultat, salle, traçabilité).
   * Ces fonctions sont conservées pour la compatibilité mais refusent toute opération : l'historique (db.passages) reste consultable.
   */
  const _passagesRemplaces = () => { throw new Error('Les passages se décident désormais dans Scolarité → Réinscription.'); };
  function preparerPassages() { _passagesRemplaces(); }
  function creerPassageManuel() { _passagesRemplaces(); }
  function modifierPassage() { _passagesRemplaces(); }
  function validerPassage() { _passagesRemplaces(); }
  function refuserPassage() { _passagesRemplaces(); }
  /** Parcours scolaire d'un élève : une ligne par année (classe, moyenne annuelle, décision) — jamais supprimé */
  function getParcoursEleve(id_eleve) {
    return getInscriptions({ id_eleve }).map(i => {
      const a = calculerClasse(i.id_classe, i.id_annee)?.annuel.find(x => x.id_inscription === i.id);
      const p = load().passages.find(x => x.id_inscription_precedente === i.id && x.statut === 'valide');
      return { inscription: i, annee: getAnneeById(i.id_annee), classe: getClasseById(i.id_classe), moyenne: a?.moyenne ?? null, rang: a?.rang ?? null, decision: p ? (DECISIONS[p.decision] || p.decision) : null };
    }).sort((x, y) => x.inscription.id_annee - y.inscription.id_annee);
  }

  /* ══════════════════════════════════════════════════
     RÉINSCRIPTION (Scolarité → Réinscription) — remplace l'ancien onglet « Passages »
     Deux procédures distinctes, contrôlées ICI (aucun autre bouton, page ou appel direct ne permet de les contourner) :
     A. RÉINSCRIRE : l'élève était inscrit l'année scolaire PRÉCÉDENTE (selon les années réellement enregistrées).
        Moyenne annuelle (moteur existant) → décision PROPOSÉE ; décision explicite « Passer » ou « Redoubler » ;
        s'écarter de la proposition (ou décider sans moyenne) exige la permission « Passages — Valider » et un motif.
     B. RÉINSCRIRE (RETOUR) : au moins une année scolaire enregistrée s'est écoulée sans inscription depuis la dernière.
        DÉCLARATION DE RÉSULTAT COMPLÈTE OBLIGATOIRE avant toute validation.
     • classe de destination : règles de succession des classes (ordre + succession) ; redoublement = même classe autorisée
     • salle de destination : obligatoire si la classe a des salles actives (capacité vérifiée)
     • classes d'examen : décision officielle (jamais déduite de la seule moyenne annuelle) + PV, école d'origine, moyenne et rang à l'examen national
     • déclarations conservées (db.declarations) : jamais écrasées, une nouvelle déclaration remplace la précédente sans l'effacer
     • traçabilité : db.passages (type « reinscription ») + déclaration + journal ; une seule inscription par élève et par année
  ══════════════════════════════════════════════════ */
  const _millesime = a => +((/\d{4}/.exec(a?.annee || '') || [])[0] || 0);
  /** Seuil de passage annuel d'une catégorie : configurable (Paramétrage → Catégories), à défaut le seuil de réussite (5/10 au primaire, 10/20 sinon) */
  function seuilPassage(cat) {
    const v = cat?.seuil_passage;
    return v !== undefined && v !== null && v !== '' ? +v : +(cat?.seuil ?? ((cat?.bareme || 20) <= 10 ? 5 : 10));
  }
  const DECISIONS_OFFICIELLES = ['passage', 'passage_revision', 'redoublement', 'admis', 'sortie'];
  const _anneesTriees = db => db.annees_scolaires.slice().sort((a, b) => _millesime(a) - _millesime(b) || a.id - b.id);
  /** Année scolaire enregistrée immédiatement avant celle-ci (null s'il n'y en a pas) */
  function getAnneePrecedente(id_annee) { const l = _anneesTriees(load()), k = l.findIndex(a => a.id === +id_annee); return k > 0 ? l[k - 1] : null; }
  /** Options de l'établissement pour la réinscription */
  const optionsReinscription = () => ({ examen_obligatoire: true, ...(load().ecole?.reinscription || {}) });

  /** Résultats officiels d'une inscription (périodes de SA catégorie, moyenne annuelle, décisions) — rien n'est inventé */
  function _resultatInscription(db, insc) {
    const cl = db.classes.find(c => c.id === insc.id_classe);
    const cat = cl && db.categories.find(c => c.id === cl.id_categorie);
    const annee = db.annees_scolaires.find(a => a.id === insc.id_annee) || null;
    const salle = insc.id_salle ? db.salles.find(s => s.id === insc.id_salle) || null : null;
    const r = { inscription: insc, annee, classe: cl || null, salle, categorie: cat || null, periodes: [], annuel: null, utilisable: false, manque: '', decisions: [], decision: null };
    r.decisions = db.passages.filter(p => p.id_inscription_precedente === insc.id && p.statut === 'valide').sort((x, y) => String(x.date_decision || '').localeCompare(String(y.date_decision || '')));
    r.decision = r.decisions.filter(p => DECISIONS_OFFICIELLES.includes(p.decision)).pop() || null;
    if (!cl || !cat) { r.manque = 'Classe ou niveau introuvable.'; return r; }
    if (cl.id_annee !== insc.id_annee) { r.manque = 'Incohérence : la classe n\'appartient pas à l\'année de l\'inscription.'; return r; }
    const calc = calculerClasse(cl.id, insc.id_annee);
    r.periodes = getPeriodes(cl.id_categorie).map(p => {
      const per = calc?.periodes[p.id], row = per?.eleves.find(e => e.id_inscription === insc.id);
      return { periode: p, moyenne: row?.moyenne_generale ?? null, rang: row?.rang ?? null, effectif: row?.effectif_rang ?? per?.effectif ?? 0, complet: !!row?.complet, manquantes: row ? row.manquantes : null,
        matieres: row ? per.matieres.map(cm => ({ nom: cm.nom, coefficient: cm.coefficient, moyenne: row.matieres[cm.id]?.moyenne ?? null })) : [] };
    });
    const a = calc?.annuel.find(x => x.id_inscription === insc.id) || null;
    if (!a) r.manque = ['transfere', 'abandon'].includes(insc.statut) ? 'Élève sorti en cours d\'année : aucun résultat annuel calculé.' : 'Aucun résultat enregistré pour cette année.';
    else {
      r.annuel = { moyenne: a.moyenne, rang: a.rang, nb_periodes: a.nb_periodes, nb_attendu: a.nb_attendu, complet: a.complet, statut: a.statut, effectif: a.effectif_rang ?? calc.effectif, bareme: cat.bareme };
      if (a.moyenne === null) r.manque = 'Aucune moyenne enregistrée pour cette année.';
      else if (!a.complet) r.manque = `Résultats incomplets : ${a.nb_periodes}/${a.nb_attendu} période(s) avec moyenne${a.nb_periodes === a.nb_attendu ? ', notes manquantes' : ''}. La moyenne annuelle ne peut pas fonder la proposition.`;
      else r.utilisable = true;
    }
    return r;
  }

  /**
   * Dossier de réinscription d'un élève pour l'année cible (par défaut : année sélectionnée).
   * mode : bloque | deja_inscrit | nouveau | normal (A. Réinscrire) | retour (B. Réinscrire (retour))
   */
  function dossierReinscription(id_eleve, id_annee) {
    const db = load();
    const eleve = db.eleves.find(e => e.id === +id_eleve); if (!eleve) return null;
    const cible = db.annees_scolaires.find(a => a.id === +(id_annee ?? getAnneeVue()?.id)) || null;
    const anneeDe = i => db.annees_scolaires.find(a => a.id === i.id_annee);
    const historique = db.inscriptions.filter(i => i.id_eleve === eleve.id).sort((a, b) => _millesime(anneeDe(a)) - _millesime(anneeDe(b)) || a.id - b.id).map(i => _resultatInscription(db, i));
    const d = { eleve, cible, historique, mouvements: db.passages.filter(p => p.id_eleve === eleve.id && p.statut === 'valide').sort((x, y) => String(x.date_decision || '').localeCompare(String(y.date_decision || ''))),
      declarations: (db.declarations || []).filter(x => x.id_eleve === eleve.id).sort((x, y) => String(y.date).localeCompare(String(x.date))),
      antecedents: (eleve.antecedents || []).slice(), mode: 'bloque', actions: [], messages: [], source: null, examen: false, seuil: null, atteint: null, proposition: null,
      successeurs: { mode: null, fin_cycle: false, classes: [], message: '' }, meme: [], annees_absence: [], classes_cible: [], equivalente: null, inscriptionCible: null, options: optionsReinscription() };
    const msg = (type, texte) => d.messages.push({ type, texte });
    if (!cible) { msg('warning', 'Aucune année scolaire sélectionnée.'); return d; }
    d.classes_cible = _trierClasses(db, db.classes.filter(c => c.id_annee === cible.id && c.statut !== 'inactive'));
    if (cible.statut === 'cloturee') { msg('warning', `L'année ${cible.annee} est clôturée : aucune réinscription possible. Sélectionnez l'année à préparer.`); return d; }
    if (!eleve.actif) msg('info', 'Dossier archivé : il sera réactivé par la réinscription.');

    const ic = historique.find(h => h.inscription.id_annee === cible.id);
    if (ic) {
      d.inscriptionCible = ic.inscription; d.mode = 'deja_inscrit';
      if (['transfere', 'abandon'].includes(ic.inscription.statut)) msg('warning', `Inscription ${cible.annee} déjà close (${ic.inscription.statut === 'transfere' ? 'transfert' : 'abandon'}) : un élève n'a qu'une inscription par année.`);
      else { msg('info', `Déjà inscrit(e) en ${cible.annee} — ${ic.classe?.nom || '?'}${ic.salle ? ' · salle ' + ic.salle.nom : ''}. Une seule inscription par année scolaire : seul un transfert reste possible.`); if (_inscActive(ic.inscription, db)) d.actions = ['transfert']; }
      return d;
    }
    const avant = historique.filter(h => _millesime(h.annee) < _millesime(cible)), apres = historique.filter(h => _millesime(h.annee) > _millesime(cible));
    if (!avant.length) {
      if (apres.length) { msg('warning', `L'élève est déjà inscrit dans une année ultérieure (${apres[0].annee?.annee}).`); return d; }
      d.mode = 'nouveau'; d.actions = ['externe'];
      msg('info', 'Aucune inscription antérieure dans l\'établissement : il s\'agit d\'une première inscription (Scolarité → Inscriptions) ou d\'une admission depuis un autre établissement.');
      return d;
    }
    const src = avant[avant.length - 1], si = src.inscription; d.source = src;
    if (!src.classe || !src.categorie) { msg('danger', src.manque || 'Dernière classe introuvable.'); return d; }
    d.examen = !!src.classe.examen; d.seuil = seuilPassage(src.categorie);
    if (src.utilisable) d.atteint = round(src.annuel.moyenne, 6) >= d.seuil;
    if (src.decision?.decision === 'sortie' && src.decision.id_annee_destination === cible.id) { msg('info', `Parcours clôturé pour ${cible.annee} (fin de cycle, décision du ${String(src.decision.date_decision).slice(0, 10)}).`); return d; }
    if (!d.classes_cible.length) msg('warning', `Aucune classe active n'existe en ${cible.annee} : créez-les (Paramétrage → Classes et niveaux) ou reconduisez la configuration.`);

    // années scolaires ENREGISTRÉES entre la dernière inscription et l'année cible, sans inscription : critère du RETOUR
    d.annees_absence = _anneesTriees(db).filter(a => _millesime(a) > _millesime(src.annee) && _millesime(a) < _millesime(cible));
    if (d.annees_absence.length) {
      d.mode = 'retour'; d.actions = d.classes_cible.length ? ['retour'] : [];
      d.equivalente = db.classes.find(c => c.id_annee === cible.id && c.statut !== 'inactive' && String(c.code).toUpperCase() === String(src.classe.code).toUpperCase())
        || d.classes_cible.find(c => c.ordre === src.classe.ordre) || null;
      msg('info', `Ancien élève : dernière inscription en ${src.annee?.annee} (${src.classe.nom}), non réinscrit en ${d.annees_absence.map(a => a.annee).join(', ')}.`);
      msg('warning', 'Réinscription de retour : une déclaration de résultat complète est obligatoire avant la validation.');
      return d;
    }

    d.mode = 'normal';
    if (si.statut === 'transfere' || si.sortie?.type === 'transfert') msg('info', `L'élève a été transféré en ${src.annee?.annee}${si.sortie?.etablissement ? ' vers ' + si.sortie.etablissement : ''}.`);
    d.successeurs = _successeurs(db, src.classe, cible.id);
    d.meme = _memeNiveau(db, src.classe, cible.id);
    if (d.examen) {
      msg('info', `${src.classe.nom} est une classe d'examen : la décision officielle (passage ou redoublement) doit être choisie explicitement${src.utilisable ? ` — moyenne annuelle interne ${round(src.annuel.moyenne, 2)}/${src.categorie.bareme}, à titre indicatif seulement` : ''}. Résultat de l'examen national à déclarer (PV, école d'origine, moyenne, rang).`);
    } else if (src.utilisable) {
      d.proposition = d.atteint ? 'passage' : 'redoublement';
      msg(d.atteint ? 'success' : 'warning', `Moyenne annuelle ${round(src.annuel.moyenne, 2)}/${src.categorie.bareme} — seuil de passage ${d.seuil} : ${d.atteint ? 'atteint' : 'non atteint'}. Situation proposée : ${d.atteint ? 'passage en classe supérieure' : 'redoublement'}.`);
    } else msg('warning', `${src.manque} Aucune situation n'est proposée : la décision doit être prise et motivée par un responsable autorisé.`);
    d.actions = ['passage', 'redoublement', 'transfert'];
    if (!d.successeurs.classes.length && !d.successeurs.fin_cycle) { d.actions = d.actions.filter(a => a !== 'passage'); msg('warning', d.successeurs.message); }
    if (d.successeurs.fin_cycle) msg('info', d.successeurs.message + ' « Passer » clôture le parcours de l\'élève dans l\'établissement.');
    if (!d.meme.length) { d.actions = d.actions.filter(a => a !== 'redoublement'); msg('warning', `Aucune classe ${src.classe.nom} (code ${src.classe.code}) active en ${cible.annee} : redoublement impossible tant qu'elle n'existe pas.`); }
    return d;
  }

  /** Élèves de l'année précédente à réinscrire dans l'année cible (A) — avec leur état */
  function elevesAReinscrire(id_annee_cible) {
    const db = load(), cible = db.annees_scolaires.find(a => a.id === +id_annee_cible); if (!cible) return [];
    const prec = getAnneePrecedente(cible.id); if (!prec) return [];
    const dejaCible = new Set(db.inscriptions.filter(i => i.id_annee === cible.id).map(i => i.id_eleve));
    return db.inscriptions.filter(i => i.id_annee === prec.id).map(i => {
      const e = db.eleves.find(x => x.id === i.id_eleve), cl = db.classes.find(c => c.id === i.id_classe);
      const fin = db.passages.some(p => p.id_inscription_precedente === i.id && p.statut === 'valide' && ['sortie', 'transfert'].includes(p.decision));
      return { eleve: e, inscription: i, classe: cl, salle: db.salles.find(s => s.id === i.id_salle) || null, etat: dejaCible.has(i.id_eleve) ? 'reinscrit' : fin ? 'parti' : 'a_faire' };
    }).filter(x => x.eleve).sort((a, b) => (a.classe?.ordre || 0) - (b.classe?.ordre || 0) || (a.eleve.nom + a.eleve.prenom).localeCompare(b.eleve.nom + b.eleve.prenom, 'fr'));
  }
  /** Anciens élèves de RETOUR possibles pour l'année cible (B) : non inscrits pendant au moins une année enregistrée intermédiaire */
  function elevesRetour(id_annee_cible) {
    const db = load(), cible = db.annees_scolaires.find(a => a.id === +id_annee_cible); if (!cible) return [];
    const mc = _millesime(cible), annees = _anneesTriees(db);
    const parEleve = new Map();
    db.inscriptions.forEach(i => { const a = db.annees_scolaires.find(x => x.id === i.id_annee); (parEleve.get(i.id_eleve) || parEleve.set(i.id_eleve, []).get(i.id_eleve)).push({ i, a }); });
    const out = [];
    parEleve.forEach((l, id_eleve) => {
      if (l.some(x => _millesime(x.a) >= mc)) return;                                  // déjà inscrit cette année ou plus tard
      const der = l.sort((x, y) => _millesime(x.a) - _millesime(y.a)).pop();
      const absences = annees.filter(a => _millesime(a) > _millesime(der.a) && _millesime(a) < mc);
      if (!absences.length) return;                                                     // inscrit l'année précédente : réinscription ordinaire
      const e = db.eleves.find(x => x.id === id_eleve); if (!e) return;
      out.push({ eleve: e, inscription: der.i, annee: der.a, classe: db.classes.find(c => c.id === der.i.id_classe), salle: db.salles.find(s => s.id === der.i.id_salle) || null, annees_absence: absences });
    });
    return out.sort((a, b) => (a.eleve.nom + a.eleve.prenom).localeCompare(b.eleve.nom + b.eleve.prenom, 'fr'));
  }

  /** Inscription annuelle (sans enregistrement, pour les transactions) — un élève, une seule inscription par année ; salle contrôlée */
  function _nouvelleInscription(db, id_eleve, id_annee, id_classe, id_salle) {
    const eleve = db.eleves.find(e => e.id === +id_eleve), classe = db.classes.find(c => c.id === +id_classe);
    if (!eleve) throw new Error('Élève introuvable.');
    if (!classe) throw new Error('Classe introuvable.');
    if (classe.id_annee !== +id_annee) throw new Error('Cette classe n\'appartient pas à l\'année scolaire choisie.');
    if (classe.statut === 'inactive') throw new Error(`La classe ${classe.nom} est désactivée.`);
    _anneeModifiable(db, id_annee);
    if (db.inscriptions.some(i => i.id_eleve === eleve.id && i.id_annee === +id_annee)) throw new Error('Cet élève est déjà inscrit pour cette année scolaire.');
    const salle = _verifierSalle(db, classe, id_salle, null);
    if (!eleve.actif) eleve.actif = 1;                                 // retour d'un dossier archivé
    const rec = { id: nextId(db, 'inscriptions'), id_eleve: eleve.id, id_annee: +id_annee, id_classe: classe.id, id_salle: salle, date_inscription: new Date().toISOString(), statut: 'inscrit' };
    db.inscriptions.push(rec); return rec;
  }
  /** Trace d'une opération (élève, années, classes, salle, moyenne, décision, date, utilisateur, motif) */
  function _tracerReinscription(db, o, user) {
    const now = new Date().toISOString(), qui = _qui(user) || _acteur();
    const rec = { id: nextId(db, 'passages'), type: 'reinscription', statut: 'valide', id_eleve: o.id_eleve,
      id_inscription_precedente: o.src?.id ?? null, id_annee_origine: o.src?.id_annee ?? null, id_classe_origine: o.src?.id_classe ?? null, id_salle_origine: o.src?.id_salle ?? null,
      id_annee_destination: o.id_annee, id_classe_destination: o.id_classe ?? null, id_salle_destination: o.nouvelle?.id_salle ?? null, id_inscription_suivante: o.nouvelle?.id ?? null,
      moyenne_annuelle: o.moyenne ?? null, rang_annuel: o.rang ?? null, seuil: o.seuil ?? null, source_resultat: o.source_resultat || (o.moyenne !== null && o.moyenne !== undefined ? 'officiel' : null),
      decision: o.decision, decision_calculee: o.decision_calculee ?? null, motif: String(o.motif || '').trim().slice(0, 300), commentaire: String(o.observations || '').trim().slice(0, 600),
      reference: String(o.reference || '').trim().slice(0, 120), transfert: o.transfert || null, antecedent: o.antecedent || null, id_declaration: o.id_declaration ?? null,
      propose_par: qui, valide_par: qui, date_proposition: now, date_decision: now, motif_refus: '' };
    db.passages.push(rec); return rec;
  }
  /** Anciennes propositions en attente (ancien onglet Passages) de l'inscription source : closes, remplacées par la réinscription */
  function _annulerPropositions(db, id_inscription, user) {
    db.passages.filter(p => p.id_inscription_precedente === id_inscription && p.statut === 'en_attente')
      .forEach(p => Object.assign(p, { statut: 'annule', motif_refus: 'Remplacée par une décision de réinscription', valide_par: _qui(user), date_decision: new Date().toISOString() }));
  }

  /* ── DÉCLARATION DES RÉSULTATS ── */
  const RESULTATS_DECLARES = ['admis', 'passage', 'redoublement', 'echec', 'autre'];
  const LIB_RESULTATS = { admis: 'Admis(e)', passage: 'Passage', redoublement: 'Redoublement', echec: 'Échec', autre: 'Autre' };
  const _num = v => (v === undefined || v === null || String(v).trim() === '') ? null : Number(String(v).replace(',', '.'));
  /**
   * Contrôle et normalise une déclaration. ctx : { retour, examen, bareme, classePrecedente, id_annee_reference }
   * Retour : déclaration COMPLÈTE obligatoire (année, classe, résultat, décision proposée). Examen : PV, école d'origine, moyenne et rang nationaux.
   */
  function _validerDeclaration(db, decl, ctx) {
    const d = decl || {}, err = m => { throw new Error('Déclaration des résultats incomplète : ' + m); };
    const out = { annee_reference: String(d.annee_reference || '').trim(), id_annee_reference: ctx.id_annee_reference ?? null,
      id_classe_precedente: ctx.classePrecedente?.id ?? null, classe_precedente: String(d.classe_precedente || ctx.classePrecedente?.nom || '').trim(),
      etablissement: String(d.etablissement || '').trim().slice(0, 120), resultat: String(d.resultat || '').trim(), resultat_detail: String(d.resultat_detail || '').trim().slice(0, 200),
      decision_proposee: d.decision_proposee || '', observations: String(d.observations || '').trim().slice(0, 600), moyenne_annuelle: null, bareme: +(d.bareme || ctx.bareme || 20), examen: null };
    if (!/^\d{4}-\d{4}$/.test(out.annee_reference)) err('année scolaire de référence au format 2024-2025.');
    const [y1, y2] = out.annee_reference.split('-').map(Number); if (y2 !== y1 + 1) err('l\'année de référence doit couvrir deux années consécutives.');
    if (!out.classe_precedente) err('classe précédemment fréquentée.');
    if (!RESULTATS_DECLARES.includes(out.resultat)) err('résultat ou décision de fin d\'année.');
    if (!['passage', 'redoublement'].includes(out.decision_proposee)) err('décision proposée (redoublement ou passage).');
    const m = _num(d.moyenne_annuelle);
    if (m !== null) { if (!isFinite(m) || m < 0 || m > out.bareme) throw new Error(`Moyenne annuelle déclarée invalide (0 à ${out.bareme}).`); out.moyenne_annuelle = round(m, 2); }
    if (ctx.examen) {
      const x = d.examen || {}, obligatoire = optionsReinscription().examen_obligatoire;
      const ex = { pv: String(x.pv || '').trim(), ecole_origine: String(x.ecole_origine || '').trim(), moyenne_nationale: _num(x.moyenne_nationale), rang_national: _num(x.rang_national) };
      const vide = !ex.pv && !ex.ecole_origine && ex.moyenne_nationale === null && ex.rang_national === null;
      if (obligatoire && (!ex.pv || !ex.ecole_origine || ex.moyenne_nationale === null || ex.rang_national === null))
        err('pour une classe d\'examen, le PV, l\'école d\'origine, la moyenne et le rang à l\'examen national sont obligatoires.');
      if (ex.pv && !/^[A-Za-z0-9][A-Za-z0-9 /.\-_°]{1,39}$/.test(ex.pv)) throw new Error('Référence PV invalide (2 à 40 caractères : lettres, chiffres, espace, / . - _).');
      if (ex.ecole_origine && ex.ecole_origine.length < 2) throw new Error('École d\'origine invalide.');
      if (ex.moyenne_nationale !== null && (!isFinite(ex.moyenne_nationale) || ex.moyenne_nationale < 0 || ex.moyenne_nationale > 20)) throw new Error('Moyenne de l\'examen national invalide (0 à 20).');
      if (ex.rang_national !== null && !(Number.isInteger(ex.rang_national) && ex.rang_national >= 1 && ex.rang_national <= 1000000)) throw new Error('Rang à l\'examen national invalide (entier positif).');
      if (!vide) out.examen = { ...ex, moyenne_nationale: ex.moyenne_nationale === null ? null : round(ex.moyenne_nationale, 2) };
    }
    return out;
  }
  /** Enregistre une déclaration ; une déclaration antérieure pour la même année de référence est conservée (statut « remplacée ») */
  function _enregistrerDeclaration(db, o, user) {
    db.declarations = db.declarations || [];
    db.declarations.filter(x => x.id_eleve === o.id_eleve && x.annee_reference === o.annee_reference && x.statut === 'valide').forEach(x => { x.statut = 'remplacee'; x.remplacee_le = new Date().toISOString(); });
    const rec = { id: nextId(db, 'declarations'), statut: 'valide', ...o, par: _qui(user) || _acteur(), date: new Date().toISOString() };
    db.declarations.push(rec); return rec;
  }
  /**
   * Correction d'une déclaration de résultats : une NOUVELLE version est créée (motif, date, auteur), l'ancienne est conservée « remplacée ».
   * La décision déjà appliquée (passage / redoublement) ne peut pas être changée par une correction.
   */
  function corrigerDeclaration(id, data, motif) {
    const db = load(), old = (db.declarations || []).find(x => x.id === +id);
    if (!old || old.statut !== 'valide') throw new Error('Déclaration introuvable ou déjà remplacée.');
    const m = String(motif || '').trim(); if (m.length < 5) throw new Error('Le motif de la correction est obligatoire (5 caractères minimum).');
    const d = data || {};
    if (d.decision_proposee && d.decision_proposee !== old.decision_proposee) throw new Error('La décision déjà appliquée ne peut pas être modifiée par une correction : annulez l\'inscription puis refaites la réinscription.');
    const base = { annee_reference: old.annee_reference, classe_precedente: old.classe_precedente, etablissement: old.etablissement, resultat: old.resultat, resultat_detail: old.resultat_detail,
      decision_proposee: old.decision_proposee, observations: old.observations, moyenne_annuelle: old.moyenne_annuelle, bareme: old.bareme, examen: old.examen || undefined };
    const decl = _validerDeclaration(db, { ...base, ...d, decision_proposee: old.decision_proposee },
      { examen: !!old.examen || !!d.examen, bareme: old.bareme, classePrecedente: { id: old.id_classe_precedente, nom: d.classe_precedente || old.classe_precedente }, id_annee_reference: old.id_annee_reference });
    if (old.examen && decl.resultat === 'echec' && ['passage', 'admis', 'sortie'].includes(old.decision)) throw new Error('Résultat « Échec » incompatible avec la décision de passage déjà appliquée.');
    const now = new Date().toISOString();
    const rec = { ...old, ...decl, id: nextId(db, 'declarations'), statut: 'valide', remplace: old.id, motif_correction: m, par: _qui() || _acteur(), date: now, corrections: (old.corrections || 0) + 1 };
    Object.assign(old, { statut: 'remplacee', remplacee_le: now, remplacee_par: rec.id });
    db.declarations.push(rec);
    const p = db.passages.find(x => x.id === old.id_passage);
    if (p) { p.historique_declarations = [...(p.historique_declarations || []), old.id]; p.id_declaration = rec.id; }
    save(db);
    const e = db.eleves.find(x => x.id === old.id_eleve);
    _tracer('REINSCRIPTION', 'UPDATE', `Correction de la déclaration ${old.annee_reference} de ${e?.prenom || ''} ${e?.nom || ''} — motif : ${m}`);
    return rec;
  }

  /**
   * ANALYSE DES RÉINSCRIPTIONS DE RETOUR ET DES INTERRUPTIONS DE SCOLARITÉ — uniquement à partir des inscriptions réellement enregistrées.
   * • reprise : inscription précédée d'au moins une année scolaire ENREGISTRÉE sans inscription de l'élève ;
   * • retour enregistré : reprise passée par « Réinscrire (retour) » (trace de décision « retour ») ;
   * • dossier complet : reprise associée à une déclaration de résultats valide ; sinon incomplet (ex. réintégration antérieure à la v2.8) ;
   * • potentiel : ancien élève non encore réinscrit dans l'année de retour visée — jamais compté comme retour confirmé.
   * f : { id_annee_retour ('' = toutes), id_annee_cible (potentiels), id_annee_derniere, id_categorie, id_classe, id_salle, statut, decision }
   */
  function analyseRetours(f = {}) {
    const db = load(), annees = _anneesTriees(db), M = a => _millesime(a);
    const anneeDe = id => db.annees_scolaires.find(a => a.id === id) || null, classeDe = id => db.classes.find(c => c.id === id) || null, salleDe = id => id ? db.salles.find(x => x.id === id) || null : null;
    const parEleve = new Map();
    db.inscriptions.forEach(i => { (parEleve.get(i.id_eleve) || parEleve.set(i.id_eleve, []).get(i.id_eleve)).push(i); });
    const reprises = [];
    parEleve.forEach((l, id_eleve) => {
      const tri = l.slice().sort((x, y) => M(anneeDe(x.id_annee)) - M(anneeDe(y.id_annee)));
      for (let k = 1; k < tri.length; k++) {
        const prev = tri[k - 1], cur = tri[k], ap = anneeDe(prev.id_annee), ac = anneeDe(cur.id_annee);
        const trou = annees.filter(a => M(a) > M(ap) && M(a) < M(ac));
        if (!trou.length) continue;
        const p = db.passages.find(x => x.statut === 'valide' && x.id_inscription_suivante === cur.id);
        const decl = (db.declarations || []).find(d => d.statut === 'valide' && d.id_eleve === id_eleve && d.id_annee_cible === cur.id_annee);
        const cl = classeDe(cur.id_classe), cp = classeDe(prev.id_classe);
        const niveau = cl && cp ? (cl.ordre > cp.ordre ? 'superieur' : cl.ordre === cp.ordre ? 'meme' : 'inferieur') : null;
        reprises.push({ eleve: db.eleves.find(e => e.id === id_eleve), inscription: cur, annee: ac, classe: cl, salle: salleDe(cur.id_salle),
          precedente: prev, annee_precedente: ap, classe_precedente: cp, salle_precedente: salleDe(prev.id_salle), interruption: trou.length, annees_absence: trou.map(a => a.annee),
          enregistre: p?.decision === 'retour', passage: p || null, declaration: decl || null, statut: decl ? 'complet' : 'incomplet',
          decision: decl?.decision === 'passage' || decl?.decision === 'redoublement' ? decl.decision : null, niveau });
      }
    });
    const cible = anneeDe(+(f.id_annee_cible || f.id_annee_retour || getAnneeVue()?.id));
    const selClasse = f.id_classe ? classeDe(+f.id_classe) : null;
    const okClasse = c => (!f.id_categorie || c?.id_categorie === +f.id_categorie) && (!selClasse || (c && (c.id === selClasse.id || String(c.code).toUpperCase() === String(selClasse.code).toUpperCase())));
    // salle : la salle choisie appartient à une année ; dans les autres années, la salle équivalente (même code de salle et même code de classe, reprise à la reconduction) est retenue
    const selSalle = f.id_salle ? salleDe(+f.id_salle) : null, clSalle = selSalle ? classeDe(selSalle.id_classe) : null;
    const memeSalle = s => !selSalle || (!!s && (s.id === selSalle.id || ((String(s.code || '').toUpperCase() === String(selSalle.code || '').toUpperCase() || norm(s.nom) === norm(selSalle.nom))
      && String(classeDe(s.id_classe)?.code || '').toUpperCase() === String(clSalle?.code || '').toUpperCase())));
    const R = reprises.filter(r => (!f.id_annee_retour || r.annee?.id === +f.id_annee_retour) && (!f.id_annee_derniere || r.annee_precedente?.id === +f.id_annee_derniere)
      && okClasse(r.classe) && memeSalle(r.salle) && (!f.statut || r.statut === f.statut)
      && (!f.decision || (r.decision || (r.niveau === 'meme' ? 'redoublement' : r.niveau === 'superieur' ? 'passage' : null)) === f.decision));
    const P = !cible || f.id_salle || (f.statut && f.statut !== 'potentiel') || f.decision ? [] : elevesRetour(cible.id)
      .filter(x => (!f.id_annee_derniere || x.annee?.id === +f.id_annee_derniere) && (!f.id_categorie || DB_nomCat(db, x.classe) === DB_nomCat(db, db.classes.find(c => c.id_categorie === +f.id_categorie)))
        && (!selClasse || String(x.classe?.code).toUpperCase() === String(selClasse.code).toUpperCase()));
    const RR = f.statut === 'potentiel' ? [] : R;
    const grouper = (l, cle) => { const m = new Map(); l.forEach(r => { const k = cle(r); if (k) m.set(k, (m.get(k) || 0) + 1); }); return [...m.entries()].map(([libelle, n]) => ({ libelle, n })).sort((a, b) => b.n - a.n || a.libelle.localeCompare(b.libelle, 'fr', { numeric: true })); };
    const evolution = annees.map(a => ({ annee: a.annee, reprises: RR.filter(r => r.annee?.id === a.id).length, enregistres: RR.filter(r => r.annee?.id === a.id && r.enregistre).length })).filter(x => x.reprises || annees.length <= 6);
    return {
      cible, reprises: RR, potentiels: P,
      indicateurs: {
        potentiels: P.length, reprises: RR.length, enregistres: RR.filter(r => r.enregistre).length,
        completes: RR.filter(r => r.statut === 'complet').length, incompletes: RR.filter(r => r.statut === 'incomplet').length,
        redoublements: RR.filter(r => r.decision === 'redoublement' || (!r.decision && r.niveau === 'meme')).length,
        superieurs: RR.filter(r => r.decision === 'passage' || (!r.decision && r.niveau === 'superieur')).length
      },
      parClasse: grouper(RR, r => r.classe?.nom), parSalle: grouper(RR, r => r.classe ? r.classe.nom + (r.salle ? ' — ' + r.salle.nom : ' (sans salle)') : null),
      evolution, durees: grouper(RR, r => r.interruption >= 3 ? '3 ans et plus' : r.interruption + (r.interruption > 1 ? ' ans' : ' an'))
    };
  }
  const DB_nomCat = (db, cl) => norm(db.categories.find(c => c.id === cl?.id_categorie)?.nom || '');

  const getDeclarations = id_eleve => (load().declarations || []).filter(x => !id_eleve || x.id_eleve === +id_eleve).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));

  /**
   * A. RÉINSCRIRE (élève inscrit l'année précédente).
   * data : { id_eleve, id_annee, decision: 'passage' | 'redoublement', id_classe, id_salle, motif, declaration: { resultat, observations, examen: {…} } }
   */
  function reinscrire(data, user) {
    const db = load(), dec = data.decision;
    if (!['passage', 'redoublement'].includes(dec)) throw new Error('Décision invalide : choisissez « Passer en classe supérieure » ou « Redoubler ».');
    const d = dossierReinscription(data.id_eleve, data.id_annee);
    if (!d) throw new Error('Élève introuvable.');
    if (d.mode === 'retour') _refus('Cet élève n\'a pas été inscrit pendant au moins une année : utilisez « Réinscrire (retour) », avec une déclaration de résultat complète.');
    if (d.mode !== 'normal' || !d.actions.includes(dec)) throw new Error(`Décision non autorisée pour cet élève. ${d.messages.filter(m => m.type !== 'info' && m.type !== 'success').map(m => m.texte).join(' ')}`.trim());
    _anneeModifiable(db, d.cible.id);
    const conforme = !!d.proposition && d.proposition === dec;
    const motif = String(data.motif || '').trim();
    if (!conforme) {
      exiger('passages.valider');                                       // décision sans proposition (examen, moyenne absente) ou contraire à la proposition
      if (motif.length < 5) throw new Error(d.proposition ? 'Décision différente de la situation proposée : indiquez le motif (5 caractères minimum).' : 'Aucune situation proposée par le système : indiquez le motif de la décision (5 caractères minimum).');
    }
    const fin = dec === 'passage' && d.successeurs.fin_cycle;
    let classe = null;
    if (!fin) {
      const permises = dec === 'passage' ? d.successeurs.classes : d.meme;
      classe = permises.find(c => c.id === +data.id_classe);
      if (!classe) throw new Error(dec === 'passage' ? 'Choisissez une classe supérieure autorisée par les règles de succession.' : 'Choisissez la classe de redoublement (même classe ou classe de même niveau).');
    }
    const src = d.source;
    const decl = _validerDeclaration(db, { annee_reference: src.annee?.annee, classe_precedente: src.classe.nom, resultat: data.declaration?.resultat || (d.examen ? '' : dec), decision_proposee: dec,
      moyenne_annuelle: src.utilisable ? src.annuel.moyenne : null, bareme: src.categorie.bareme, ...(data.declaration || {}) }, { examen: d.examen, bareme: src.categorie.bareme, classePrecedente: src.classe, id_annee_reference: src.annee?.id });
    if (d.examen && decl.resultat === 'echec' && dec === 'passage') throw new Error('Résultat d\'examen déclaré « Échec » : le passage n\'est pas possible.');
    const res = _transaction(db, () => {
      const si = db.inscriptions.find(i => i.id === src.inscription.id);
      _annulerPropositions(db, si.id, user);
      const nouvelle = classe ? _nouvelleInscription(db, d.eleve.id, d.cible.id, classe.id, data.id_salle) : null;
      if (si.statut === 'inscrit') si.statut = 'termine';                // l'inscription d'origine est close, jamais supprimée ni modifiée autrement
      if (fin) si.sortie = { type: 'fin_parcours', date: new Date().toISOString().slice(0, 10), motif: motif || 'Passage — fin de cycle dans l\'établissement' };
      const decision = fin ? 'sortie' : (d.examen && dec === 'passage' ? 'admis' : dec);
      const declaration = _enregistrerDeclaration(db, { id_eleve: d.eleve.id, type: 'reinscription', id_annee_cible: d.cible.id, ...decl, source_moyenne: src.utilisable ? 'officielle' : null,
        id_classe_destination: classe?.id ?? null, id_salle_destination: nouvelle?.id_salle ?? null, decision }, user);
      const trace = _tracerReinscription(db, { id_eleve: d.eleve.id, src: si, id_annee: d.cible.id, id_classe: classe?.id, nouvelle, decision,
        moyenne: src.utilisable ? round(src.annuel.moyenne, 4) : null, rang: src.utilisable ? src.annuel.rang : null, seuil: d.seuil,
        decision_calculee: d.proposition, motif, observations: decl.observations, reference: decl.examen?.pv, id_declaration: declaration.id }, user);
      declaration.id_passage = trace.id;
      return trace;
    });
    save(db);
    _tracer('REINSCRIPTION', 'CREATE', `${d.eleve.prenom} ${d.eleve.nom} (${d.eleve.matricule}) — ${DECISIONS[res.decision]} : ${src.classe.nom} ${src.annee?.annee} → ${classe ? classe.nom + ' ' + d.cible.annee : 'fin de parcours'}${!conforme ? ' (décision motivée : ' + motif + ')' : ''}`);
    return res;
  }

  /**
   * B. RÉINSCRIRE (RETOUR) — déclaration de résultat COMPLÈTE obligatoire.
   * data : { id_eleve, id_annee, id_classe_equivalente, decision, id_classe, id_salle, motif,
   *          declaration: { annee_reference, classe_precedente, etablissement, moyenne_annuelle, bareme, resultat, resultat_detail, decision_proposee, observations, examen } }
   */
  function reinscrireRetour(data, user) {
    const db = load(), dec = data.decision;
    const d = dossierReinscription(data.id_eleve, data.id_annee);
    if (!d) throw new Error('Élève introuvable.');
    if (d.mode !== 'retour') throw new Error(d.mode === 'normal' ? 'Cet élève était inscrit l\'année précédente : utilisez « Réinscrire ».' : `Réinscription de retour impossible. ${d.messages.map(m => m.texte).join(' ')}`.trim());
    _anneeModifiable(db, d.cible.id);
    if (!data.declaration) _refus('Réinscription de retour refusée : la déclaration de résultat est obligatoire.');
    const eq = d.classes_cible.find(c => c.id === +data.id_classe_equivalente);
    if (!eq) throw new Error('Déclaration des résultats incomplète : indiquez à quelle classe de l\'établissement correspond la classe précédemment fréquentée.');
    const examen = !!eq.examen || !!data.declaration.classe_examen;
    const cat = db.categories.find(c => c.id === eq.id_categorie);
    const decl = _validerDeclaration(db, data.declaration, { retour: true, examen, bareme: cat?.bareme || 20, classePrecedente: { id: null, nom: data.declaration.classe_precedente || eq.nom } });
    if (!['passage', 'redoublement'].includes(dec)) throw new Error('Choisissez la décision : redoublement ou passage.');
    if (dec !== decl.decision_proposee) throw new Error('La décision doit correspondre à la décision proposée dans la déclaration des résultats.');
    if (examen && decl.resultat === 'echec' && dec === 'passage') throw new Error('Résultat d\'examen déclaré « Échec » : le passage n\'est pas possible.');
    const succ = _successeurs(db, eq, d.cible.id);
    if (dec === 'passage' && succ.fin_cycle) throw new Error(`${eq.nom} est une fin de cycle : aucune classe supérieure dans l'établissement.`);
    const permises = dec === 'passage' ? succ.classes : _memeNiveau(db, eq, d.cible.id);
    const classe = permises.find(c => c.id === +data.id_classe);
    if (!classe) throw new Error(dec === 'passage' ? (succ.message || 'Choisissez une classe supérieure autorisée par les règles de succession.') : 'Choisissez une classe du même niveau que la classe déclarée.');
    const src = d.source;
    const res = _transaction(db, () => {
      _annulerPropositions(db, src.inscription.id, user);
      const nouvelle = _nouvelleInscription(db, d.eleve.id, d.cible.id, classe.id, data.id_salle);
      const declaration = _enregistrerDeclaration(db, { id_eleve: d.eleve.id, type: 'retour', id_annee_cible: d.cible.id, ...decl, id_classe_equivalente: eq.id, source_moyenne: decl.moyenne_annuelle === null ? null : 'declaree',
        id_classe_destination: classe.id, id_salle_destination: nouvelle.id_salle, decision: dec, annees_absence: d.annees_absence.map(a => a.annee) }, user);
      const trace = _tracerReinscription(db, { id_eleve: d.eleve.id, src: src.inscription, id_annee: d.cible.id, id_classe: classe.id, nouvelle, decision: 'retour',
        moyenne: null, source_resultat: 'declare', decision_calculee: dec, motif: data.motif || `Retour — ${LIB_RESULTATS[decl.resultat]}, ${dec === 'passage' ? 'passage' : 'redoublement'} déclaré`,
        observations: decl.observations, reference: decl.examen?.pv, id_declaration: declaration.id }, user);
      declaration.id_passage = trace.id;
      return trace;
    });
    save(db);
    _tracer('REINSCRIPTION', 'CREATE', `${d.eleve.prenom} ${d.eleve.nom} (${d.eleve.matricule}) — retour en ${classe.nom} ${d.cible.annee} (${dec}, résultat déclaré : ${LIB_RESULTATS[decl.resultat]})`);
    return res;
  }

  /** Transfert vers un autre établissement : départ enregistré, aucune inscription créée, dossier et historique conservés */
  function transfererEleve(data, user) {
    const db = load();
    const motif = String(data.motif || '').trim(), date = data.date || new Date().toISOString().slice(0, 10);
    if (motif.length < 3) throw new Error('Le motif du transfert est obligatoire.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Date de transfert invalide.');
    const d = dossierReinscription(data.id_eleve, data.id_annee);
    if (!d) throw new Error('Élève introuvable.');
    if (!d.actions.includes('transfert')) throw new Error('Transfert non autorisé pour cet élève. ' + d.messages.filter(m => m.type !== 'info').map(m => m.texte).join(' '));
    const sortie = { type: 'transfert', date, motif, etablissement: String(data.etablissement || '').trim(), observations: String(data.observations || '').trim() };
    const res = _transaction(db, () => {
      let si;
      if (d.inscriptionCible) {                                          // transfert en cours d'année : l'inscription de l'année sort des effectifs actifs
        si = db.inscriptions.find(i => i.id === d.inscriptionCible.id);
        _anneeModifiable(db, si.id_annee);
        si.statut = 'transfere';
      } else {                                                           // transfert au lieu d'une réinscription : aucune inscription dans l'année cible
        si = db.inscriptions.find(i => i.id === d.source.inscription.id);
        if (si.statut === 'inscrit') si.statut = 'termine';
      }
      si.sortie = sortie;
      _annulerPropositions(db, si.id, user);
      const src = d.inscriptionCible ? null : d.source;
      return _tracerReinscription(db, { id_eleve: d.eleve.id, src: si, id_annee: d.cible.id, decision: 'transfert', moyenne: src?.utilisable ? round(src.annuel.moyenne, 4) : null,
        rang: src?.utilisable ? src.annuel.rang : null, seuil: d.seuil, motif, observations: sortie.observations, transfert: { date, etablissement: sortie.etablissement } }, user);
    });
    save(db);
    _tracer('REINSCRIPTION', 'UPDATE', `${d.eleve.prenom} ${d.eleve.nom} (${d.eleve.matricule}) — transfert le ${date}${sortie.etablissement ? ' vers ' + sortie.etablissement : ''} : ${motif}`);
    return res;
  }

  /** Résultats DÉCLARÉS (autre établissement) : stockés à part, marqués « déclaré », jamais utilisés comme résultats officiels */
  function _antecedent(data) {
    const a = data || {};
    const etab = String(a.etablissement || '').trim(); if (etab.length < 2) throw new Error('L\'ancien établissement est obligatoire.');
    if (a.annee && !/^\d{4}-\d{4}$/.test(String(a.annee).trim())) throw new Error('Dernière année scolaire : format attendu 2024-2025.');
    const bareme = +a.bareme || 20;
    let moyenne = null;
    if (a.moyenne !== undefined && a.moyenne !== null && String(a.moyenne).trim() !== '') {
      moyenne = Number(String(a.moyenne).replace(',', '.'));
      if (!isFinite(moyenne) || moyenne < 0 || moyenne > bareme) throw new Error(`Moyenne annuelle déclarée invalide (0 à ${bareme}).`);
    }
    if (a.decision && !['passage', 'redoublement', 'admis', 'autre'].includes(a.decision)) throw new Error('Décision antérieure invalide.');
    return { etablissement: etab, annee: String(a.annee || '').trim(), classe: String(a.classe || '').trim(), moyenne, bareme, decision: a.decision || '', observations: String(a.observations || '').trim().slice(0, 600), source: 'declare' };
  }
  function ajouterAntecedent(id_eleve, data) {
    const db = load(), e = db.eleves.find(x => x.id === +id_eleve); if (!e) throw new Error('Élève introuvable.');
    const a = { id: (e.antecedents || []).reduce((m, x) => Math.max(m, x.id || 0), 0) + 1, ..._antecedent(data), date_saisie: new Date().toISOString(), par: _acteur() };
    (e.antecedents = e.antecedents || []).push(a); save(db); return a;
  }
  /**
   * Admission d'un élève venant d'un autre établissement (dossier existant sans historique ici, ou nouveau dossier).
   * data : { id_eleve | eleve: {…identité}, antecedent: {…déclaré}, id_annee, id_classe, id_salle, observations }
   */
  function inscrireEleveExterne(data, user) {
    const db = load(), id_annee = +(data.id_annee ?? getAnneeVue()?.id);
    const cible = db.annees_scolaires.find(a => a.id === id_annee); if (!cible) throw new Error('Année scolaire introuvable.');
    _anneeModifiable(db, id_annee);
    if (data.id_eleve) { const d = dossierReinscription(data.id_eleve, id_annee); if (!d || d.mode !== 'nouveau') throw new Error('Cet élève a déjà un historique dans l\'établissement : utilisez la réinscription.'); }
    else exiger('eleves.creer');
    const ant = data.antecedent ? _antecedent(data.antecedent) : null;
    const classe = db.classes.find(c => c.id === +data.id_classe && c.id_annee === id_annee);
    if (!classe) throw new Error('Choisissez une classe de l\'année ' + cible.annee + '.');
    const res = _transaction(db, () => {
      const eleve = data.id_eleve ? db.eleves.find(e => e.id === +data.id_eleve) : _creerEleve(db, data.eleve || {});
      if (ant) (eleve.antecedents = eleve.antecedents || []).push({ id: (eleve.antecedents || []).reduce((m, x) => Math.max(m, x.id || 0), 0) + 1, ...ant, date_saisie: new Date().toISOString(), par: _qui(user) || _acteur() });
      const nouvelle = _nouvelleInscription(db, eleve.id, id_annee, classe.id, data.id_salle);
      const p = _tracerReinscription(db, { id_eleve: eleve.id, src: null, id_annee, id_classe: classe.id, nouvelle, decision: 'admission_externe', moyenne: null, source_resultat: ant ? 'declare' : null,
        antecedent: ant, motif: ant ? `Venant de ${ant.etablissement}` : 'Première inscription', observations: data.observations }, user);
      return { eleve, inscription: nouvelle, trace: p };
    });
    save(db);
    _tracer('REINSCRIPTION', 'CREATE', `${res.eleve.prenom} ${res.eleve.nom} (${res.eleve.matricule}) — admission en ${classe.nom} ${cible.annee}${ant ? ' (venant de ' + ant.etablissement + ', résultats déclarés)' : ''}`);
    return res;
  }

  /** Options de l'établissement : rang_par ('classe' | 'salle'), examen_obligatoire (champs d'examen national obligatoires dans la déclaration) */
  function setOptionsEtablissement(o = {}) {
    const db = load(), e = db.ecole;
    if (o.rang_par !== undefined) { if (!['classe', 'salle'].includes(o.rang_par)) throw new Error('Option de rang invalide.'); e.rang_par = o.rang_par; }
    if (o.examen_obligatoire !== undefined) e.reinscription = { ...(e.reinscription || {}), examen_obligatoire: !!o.examen_obligatoire };
    save(db);
    _tracer('ECOLE', 'UPDATE', `Options : rang par ${e.rang_par === 'salle' ? 'salle' : 'classe (niveau)'} ; champs d'examen ${optionsReinscription().examen_obligatoire ? 'obligatoires' : 'facultatifs'}`);
    return { rang_par: e.rang_par || 'classe', ...optionsReinscription() };
  }
  /** Classes d'examen de l'année : les classes non cochées sont des classes intermédiaires. Conservé à la reconduction. */
  function setClassesExamen(id_annee, ids) {
    const db = load(); _anneeModifiable(db, id_annee);
    const classes = db.classes.filter(c => c.id_annee === +id_annee), set = new Set((ids || []).map(Number));
    set.forEach(id => { if (!classes.some(c => c.id === id)) throw new Error('Classe d\'une autre année scolaire.'); });
    classes.forEach(c => { c.examen = set.has(c.id); });
    save(db); return classes.filter(c => c.examen).length;
  }
  /** Recherche d'élèves (matricule exact d'abord, puis matricule / nom / prénom partiels) */
  function rechercherEleves(q) {
    const s = norm(q); if (!s) return [];
    const l = load().eleves, exact = l.filter(e => norm(e.matricule) === s);
    return [...exact, ...l.filter(e => !exact.includes(e) && (norm(e.matricule).includes(s) || norm(e.nom + ' ' + e.prenom).includes(s) || norm(e.prenom + ' ' + e.nom).includes(s)))].slice(0, 20);
  }

  /* ══════════════════════════════════════════════════
     ANNÉE SCOLAIRE CONSULTÉE · lecture seule des années clôturées
     • par défaut, l'année ACTIVE est affichée partout ; on peut consulter une autre année sans toucher aux données de l'année en cours
     • activer une nouvelle année ramène automatiquement la consultation sur elle et prévient les écrans (onAnneeChange)
     • une année clôturée est en lecture seule : notes, inscriptions, classes et affectations n'y sont plus modifiables
  ══════════════════════════════════════════════════ */
  const _ecouteursAnnee = new Set();
  let _anneeVueId;                                   // undefined = non lue ; null = année active
  const _cleVue = () => 'ibkschool_annee_vue_' + ECOLE_ID;
  function getAnneeVue() {
    const db = load();
    if (_anneeVueId === undefined) { try { _anneeVueId = +sessionStorage.getItem(_cleVue()) || null; } catch { _anneeVueId = null; } }
    return (_anneeVueId && db.annees_scolaires.find(a => a.id === _anneeVueId)) || getAnneeActive() || _anneeReference(db);
  }
  function setAnneeVue(id) {
    _anneeVueId = id ? +id : null;
    try { if (_anneeVueId) sessionStorage.setItem(_cleVue(), String(_anneeVueId)); else sessionStorage.removeItem(_cleVue()); } catch { /* stockage indisponible */ }
    _touch(); _emitAnnee('vue');
  }
  /** Lecture seule : l'année affichée est clôturée (une année « en préparation » reste modifiable pour être configurée) */
  function consultationSeule() { const v = getAnneeVue(); return !!v && v.statut === 'cloturee'; }
  function onAnneeChange(fn) { _ecouteursAnnee.add(fn); return () => _ecouteursAnnee.delete(fn); }
  function _emitAnnee(type) { _ecouteursAnnee.forEach(fn => { try { fn(type, getAnneeVue()); } catch (e) { console.error('[GEST SCHOOL] année', e); } }); }
  function _apresChangementAnnee(avant) {
    const apres = getAnneeActive()?.id;
    if (apres !== avant) { _anneeVueId = null; try { sessionStorage.removeItem(_cleVue()); } catch { /* rien */ } _touch(); _emitAnnee('activation'); }
  }
  function _anneeModifiable(db, id_annee) {
    const a = db.annees_scolaires.find(x => x.id === +id_annee);
    if (a && a.statut === 'cloturee') throw new Error(`L\'année scolaire ${a.annee} est clôturée : consultation seule. Rouvrez-la dans Paramétrage → Années scolaires pour la modifier.`);
  }

  /* ══════════════════════════════════════════════════
     RÉSULTATS PROVISOIRES / DÉFINITIFS
     • provisoire : consultation libre, les notes restent modifiables
     • définitif  : validation explicite → les deux évaluations (cours et composition) de la classe et de la période sont VERROUILLÉES,
                    la date, l'heure et le responsable sont enregistrés ; seule la réouverture motivée (permission « notes.rouvrir ») peut les débloquer
  ══════════════════════════════════════════════════ */
  const _validationActive = (db, id_classe, id_annee, id_periode) =>
    (db.validations_resultats || []).find(v => v.id_classe === +id_classe && v.id_annee === +id_annee && v.id_periode === +id_periode && !v.rouvert) || null;
  const _periodesDe = (cl, id_periode) => +id_periode === 0 ? getPeriodes(cl.id_categorie) : [periodeDeClasse(cl.id, id_periode)].filter(Boolean);
  const _acteur = () => { const a = _session && load().admins.find(x => x.id === _session.id); return a ? { id: a.id, nom: [a.prenom, a.nom].filter(Boolean).join(' ') || a.utilisateur, role: a.role } : { id: 0, nom: 'Système', role: '—' }; };
  function _tracer(module, action, description) { try { addJournal({ id_admin: _session?.id ?? 0, action, module, description, ip: '—' }); } catch { /* journal indisponible */ } }

  function getValidationsResultats(f = {}) {
    return (load().validations_resultats || []).filter(v => (!f.id_annee || v.id_annee === +f.id_annee) && (!f.id_classe || v.id_classe === +f.id_classe)).map(v => ({ ...v }));
  }
  /** Validation définitive en vigueur pour (classe, année, période) ; période 0 = année entière (la plus récente des périodes) */
  function getValidationResultats(id_classe, id_annee, id_periode) {
    const cl = getClasseById(id_classe); if (!cl) return null;
    const l = _periodesDe(cl, id_periode).map(p => _validationActive(load(), id_classe, id_annee, p.id));
    if (!l.length || l.some(v => !v)) return null;
    return { ...l.sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] };
  }
  const statutResultats = (id_classe, id_annee, id_periode) => getValidationResultats(id_classe, id_annee, id_periode) ? 'definitif' : 'provisoire';

  /** Valide les résultats comme DÉFINITIFS (verrouille cours + composition). Retourne { periodes, evaluations, deja, incomplets } */
  function validerResultatsDefinitifs({ id_classe, id_annee, id_periode }) {
    exiger('resultats.valider');
    const db = load(), cl = db.classes.find(c => c.id === +id_classe);
    if (!cl) throw new Error('Classe introuvable.');
    if (cl.id_annee !== +id_annee) throw new Error('Cette classe n\'appartient pas à l\'année scolaire demandée.');
    _anneeModifiable(db, cl.id_annee);
    const periodes = _periodesDe(cl, id_periode); if (!periodes.length) throw new Error('Aucune période applicable à cette classe.');
    const types = db.types_evaluation.filter(t => t.id_categorie === cl.id_categorie && (t.code === 'cours' || t.code === 'compo'));
    if (!types.length) throw new Error('Aucun type d\'évaluation « cours » ou « composition » pour ce niveau.');
    let evaluations = 0, deja = 0, incomplets = 0;
    periodes.forEach(p => {
      if (_validationActive(db, cl.id, +id_annee, p.id)) { deja++; return; }
      incomplets = Math.max(incomplets, calculerPeriode(cl.id, +id_annee, p.id).eleves.filter(e => e.manquantes > 0).length);
      types.forEach(t => { const ev = getOrCreateEvaluation(cl.id, +id_annee, p.id, t.id); if (ev.statut !== 'verrouillee') { setEvaluationStatut(ev.id, 'verrouillee'); evaluations++; } });
      db.validations_resultats = db.validations_resultats || [];
      db.validations_resultats.push({ id: nextId(db, 'validations_resultats'), id_classe: cl.id, id_annee: +id_annee, id_periode: p.id, statut: 'definitif', date: new Date().toISOString(), par: _acteur(), incomplets, rouvert: null });
    });
    save(db);
    _tracer('RESULTATS', 'UPDATE', `Résultats DÉFINITIFS validés : ${cl.nom} — ${+id_periode === 0 ? 'année entière' : periodes[0].nom} (${evaluations} évaluation(s) verrouillée(s)${incomplets ? `, ${incomplets} élève(s) incomplet(s)` : ''})`);
    return { periodes: periodes.length, evaluations, deja, incomplets };
  }
  /** Rouvre des résultats définitifs (déverrouille les évaluations) — réservé aux responsables autorisés, motif obligatoire, tracé */
  function rouvrirResultats({ id_classe, id_annee, id_periode, motif }) {
    exiger('evaluations.modifier');
    const db = load(), cl = db.classes.find(c => c.id === +id_classe); if (!cl) throw new Error('Classe introuvable.');
    if (String(motif || '').trim().length < 5) throw new Error('Indiquez le motif de la réouverture (5 caractères minimum).');
    _anneeModifiable(db, cl.id_annee);
    const actifs = _periodesDe(cl, id_periode).map(p => _validationActive(db, cl.id, +id_annee, p.id)).filter(Boolean);
    if (!actifs.length) throw new Error('Aucun résultat définitif à rouvrir pour cette sélection.');
    actifs.forEach(v => { v.rouvert = { date: new Date().toISOString(), par: _acteur(), motif: String(motif).trim() }; });
    db.evaluations.filter(e => e.id_classe === cl.id && e.id_annee === +id_annee && actifs.some(v => v.id_periode === e.id_periode) && e.statut === 'verrouillee')
      .forEach(e => setEvaluationStatut(e.id, 'ouverte'));
    save(db);
    _tracer('RESULTATS', 'UPDATE', `Résultats rouverts : ${cl.nom} — ${actifs.length} période(s) — motif : ${String(motif).trim()}`);
    return { periodes: actifs.length };
  }

  /* ══════════════════════════════════════════════════
     CLASSEMENT : LES TROIS PREMIERS DE CHAQUE CLASSE
     • calculé à partir des moyennes réelles (période ou année) ; jamais de mélange entre classes
     • rang « compétition » : les ex æquo partagent le même rang (1, 1, 3) et sont tous retenus
     • ordre d'affichage entre ex æquo : moyenne des compositions décroissante, puis ordre alphabétique
  ══════════════════════════════════════════════════ */
  function classementTop({ id_annee, id_periode, id_categorie = null, id_classe = null, n = 3 }) {
    return getClasses(id_annee).filter(c => (!id_categorie || c.id_categorie === +id_categorie) && (!id_classe || c.id === +id_classe))
      .sort((a, b) => a.id_categorie - b.id_categorie || a.nom.localeCompare(b.nom, 'fr', { numeric: true }))
      .map(cl => {
        let lignes, periode;
        if (+id_periode === 0) {
          const calc = calculerClasse(cl.id, id_annee); if (!calc) return null;
          periode = { nom: 'Année scolaire' };
          lignes = calc.annuel.map(a => { const cs = calc.liste_periodes.map(p => calc.periodes[p.id].eleves.find(x => x.id_inscription === a.id_inscription)?.moy_compo).filter(v => v !== null && v !== undefined);
            return { id_inscription: a.id_inscription, eleve: a.eleve, moyenne: a.moyenne, rang: a.rang, appreciation: a.appreciation, moy_compo: cs.length ? cs.reduce((x, y) => x + y, 0) / cs.length : null, complet: a.complet }; });
        } else {
          const per = calculerPeriode(cl.id, id_annee, id_periode); if (!per) return null;
          periode = per.periode;
          lignes = per.eleves.map(e => ({ id_inscription: e.id_inscription, eleve: e.eleve, moyenne: e.moyenne_generale, rang: e.rang, appreciation: e.appreciation, moy_compo: e.moy_compo, complet: e.complet }));
        }
        if (!lignes.length) return null;
        const premiers = lignes.filter(l => l.moyenne !== null && l.rang && l.rang <= n)
          .sort((a, b) => a.rang - b.rang || ((b.moy_compo ?? -1) - (a.moy_compo ?? -1)) || (a.eleve.nom + a.eleve.prenom).localeCompare(b.eleve.nom + b.eleve.prenom, 'fr'));
        premiers.forEach(p => { p.ex_aequo = lignes.filter(l => l.rang === p.rang).length > 1; });
        return { classe: cl, categorie: getCategorieById(cl.id_categorie), bareme: getCategorieById(cl.id_categorie).bareme, periode, effectif: lignes.length, notes: lignes.filter(l => l.moyenne !== null).length,
          statut: statutResultats(cl.id, id_annee, id_periode), validation: getValidationResultats(cl.id, id_annee, id_periode), premiers };
      }).filter(Boolean);
  }

  /* ══════════════════════════════════════════════════
     STOCKAGE DURABLE (IndexedDB) ET SAUVEGARDES PERMANENTES
     • miroir automatique de la base dans IndexedDB à chaque enregistrement (aucune action de l'utilisateur) : les données survivent à
       l'effacement du stockage « léger » (localStorage), à un redémarrage et à une réinitialisation de l'interface
     • sauvegardes : conservées dans IndexedDB (jamais supprimées par une réinitialisation), nom unique daté, vérifiées après écriture, jamais écrasées
     • le fichier lié (database.txt) reste lié après une réinitialisation : seule sa référence est conservée par le navigateur
  ══════════════════════════════════════════════════ */
  const STORE_DB = 'ibkschool_store';
  let _miroirTimer = null, _miroirOk = null;
  function _idbStore() {
    return new Promise((res, rej) => {
      if (typeof indexedDB === 'undefined') { rej(new Error('IndexedDB indisponible')); return; }
      const r = indexedDB.open(STORE_DB, 1);
      r.onupgradeneeded = () => { const d = r.result; ['db', 'meta'].forEach(n => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); }); if (!d.objectStoreNames.contains('backups')) d.createObjectStore('backups', { keyPath: 'id' }); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function _idbTx(store, mode, fn) {
    const d = await _idbStore();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode); let out; const req = fn(t.objectStore(store));
      if (req) req.onsuccess = () => { out = req.result; };
      t.oncomplete = () => { d.close(); res(out); }; t.onerror = () => { d.close(); rej(t.error); }; t.onabort = () => { d.close(); rej(t.error || new Error('transaction annulée')); };
    });
  }
  const _idbPut = (store, val, key) => _idbTx(store, 'readwrite', st => key !== undefined ? st.put(val, key) : st.put(val));
  const _idbGet = (store, key) => _idbTx(store, 'readonly', st => st.get(key));
  const _idbAll = store => _idbTx(store, 'readonly', st => st.getAll());

  function _miroirPlanifier() {
    if (typeof indexedDB === 'undefined') return;
    clearTimeout(_miroirTimer);
    _miroirTimer = setTimeout(async () => {
      try { if (!_cache) return; await _idbPut('db', { texte: _ser(_cache), saved_at: _cache._saved_at || '', nom: _cache.ecole?.nom || '', date: new Date().toISOString() }, LS_KEY); _miroirOk = true; }
      catch (e) { _miroirOk = false; console.warn('[GEST SCHOOL] miroir IndexedDB :', e.message); }
    }, 500);
  }
  /** Au démarrage : demande le stockage persistant, restaure depuis le miroir si le stockage léger est vide ou plus ancien */
  async function initStockage() {
    const info = { source: 'localStorage', restaure: false, persistant: false, miroir: false };
    try { if (navigator.storage?.persist) info.persistant = await navigator.storage.persist(); } catch { /* non supporté */ }
    try {
      const m = await _idbGet('db', LS_KEY); info.miroir = true;
      const raw = localStorage.getItem(LS_KEY); let local = '';
      if (raw) { try { local = JSON.parse(raw)._saved_at || ''; } catch { local = ''; } }
      if (m?.texte && (!raw || (m.saved_at || '') > local)) {
        _cache = migrate(_unpack(JSON.parse(m.texte)));
        try { localStorage.setItem(LS_KEY, _ser(_cache)); } catch { /* quota : le miroir reste la référence */ }
        _touch(); _emit(); info.source = 'indexedDB'; info.restaure = true;
      } else if (raw) _miroirPlanifier();
    } catch (e) { info.erreur = e.message; }
    // application portable : la base du dossier « GEST-SCHOOL-DONNEES » est lue AVANT l'écran de connexion (comptes de cette base)
    try { const p = await _demarrerPortable(); if (p) { info.portable = p; info.source = 'portable'; } } catch (e) { console.warn('[GEST SCHOOL] dossier portable :', e.message); }
    return info;
  }

  const _hash = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16) + ':' + t.length; };
  const _p2 = n => String(n).padStart(2, '0');
  const _horodatage = d => `${d.getFullYear()}${_p2(d.getMonth() + 1)}${_p2(d.getDate())}_${_p2(d.getHours())}${_p2(d.getMinutes())}${_p2(d.getSeconds())}`;
  const _clesLS = () => { const l = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('ibkschool_backup_')) l.push(k); } } catch { /* rien */ } return l; };
  function texteSauvegarde() { const { sauvegardes, ...contenu } = load(); return _ser(contenu, true); }

  async function _ecrireSauvegarde(rec) {
    try { await _idbPut('backups', rec); }
    catch { localStorage.setItem('ibkschool_backup_' + rec.id, JSON.stringify(rec)); }          // repli si IndexedDB est indisponible
  }
  async function _lireSauvegarde(id) {
    try { const r = await _idbGet('backups', id); if (r) return r; } catch { /* repli */ }
    try { const t = localStorage.getItem('ibkschool_backup_' + id); return t ? JSON.parse(t) : null; } catch { return null; }
  }
  async function _toutesSauvegardes() {
    let l = []; try { l = await _idbAll('backups'); } catch { /* repli */ }
    _clesLS().forEach(k => { try { const r = JSON.parse(localStorage.getItem(k)); if (r && !l.some(x => x.id === r.id)) l.push(r); } catch { /* ignorée */ } });
    return l;
  }
  /** Crée une sauvegarde PERMANENTE complète, la relit et la vérifie. Lève une erreur (donc interrompt l'appelant) si elle n'est pas certaine. */
  async function _creerSauvegardeDurable(raison) {
    const texte = texteSauvegarde(), maintenant = new Date();
    const slug = _slugRole(load().ecole?.nom) || 'ecole';
    const base = `GESTSCHOOL_sauvegarde_${slug}_${_horodatage(maintenant)}_${_slugRole(raison) || 'manuelle'}`;
    const existants = new Set((await _toutesSauvegardes()).map(x => x.id));
    let id = base, n = 1; while (existants.has(id)) id = `${base}_${++n}`;                 // nom unique : jamais d'écrasement
    const rec = { id, nom: id + '.txt', ecole_id: ECOLE_ID, raison, date: maintenant.toISOString(), taille: texte.length, empreinte: _hash(texte), notes: (load().notes || []).length, eleves: (load().eleves || []).length, texte };
    try { await _ecrireSauvegarde(rec); } catch (e) { throw new Error('Écriture de la sauvegarde impossible (' + e.message + ').'); }
    const lu = await _lireSauvegarde(id);
    if (!lu || lu.empreinte !== rec.empreinte || _hash(lu.texte) !== rec.empreinte) throw new Error('La sauvegarde n\'a pas pu être vérifiée après écriture.');
    return rec;
  }
  async function creerSauvegardeDurable(raison = 'manuelle') { exiger('sauvegardes.creer'); const r = await _creerSauvegardeDurable(raison); _tracer('SAUVEGARDE', 'CREATE', `Sauvegarde ${r.nom} (${r.eleves} élève(s), ${r.notes} note(s))`); return r; }
  async function getSauvegardesDurables() {
    return (await _toutesSauvegardes()).filter(r => r.ecole_id === ECOLE_ID).map(({ texte, ...m }) => m).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }
  /** Restaure une sauvegarde permanente ; l'état courant est d'abord sauvegardé (rien n'est jamais perdu) */
  async function restaurerSauvegardeDurable(id) {
    exiger('sauvegardes.modifier');
    const lu = await _lireSauvegarde(id);
    if (!lu || lu.ecole_id !== ECOLE_ID) throw new Error('Sauvegarde introuvable pour cet établissement.');
    if (_hash(lu.texte) !== lu.empreinte) throw new Error('Cette sauvegarde est altérée : restauration refusée.');
    await _creerSauvegardeDurable('avant-restauration');
    const restored = ensureRoles(migrate(_unpack(JSON.parse(lu.texte))));
    const moi = _session && load().admins.find(a => a.id === _session.id);
    if (moi && !restored.admins.some(a => a.id === moi.id || a.utilisateur === moi.utilisateur)) restored.admins.push(moi);   // l'utilisateur qui restaure garde son accès
    restored.sauvegardes = load().sauvegardes;
    _cache = null; save(restored);
    _tracer('SAUVEGARDE', 'UPDATE', `Restauration de ${lu.nom}`);
    return { eleves: (restored.eleves || []).length, notes: (restored.notes || []).length };
  }
  async function lireSauvegardeDurable(id) { exiger("sauvegardes.exporter"); const r = await _lireSauvegarde(id); if (!r || r.ecole_id !== ECOLE_ID) throw new Error("Sauvegarde introuvable."); return r; }
  /** Réinitialisation SÛRE : sauvegarde permanente vérifiée d'abord ; en cas d'échec, rien n'est supprimé */
  /**
   * REMISE EN ÉTAT COMMERCIALE (compte propriétaire uniquement) : l'installation redevient vierge, comme à la livraison.
   * Supprimé : établissement (identité, logo, modèles), années, configuration, élèves, notes, comptes (sauf le propriétaire), journal.
   * Conservé : compte propriétaire (avec son mot de passe actuel), catalogue / utilisations / archives des licences, sauvegardes durables.
   * Une sauvegarde permanente vérifiée est créée AVANT : en cas d'échec, rien n'est supprimé. Jamais exécutée automatiquement.
   */
  async function reinitialiserCommercial(confirmation) {
    if (!_interne && !estProprietaire()) _refus('Seul le compte propriétaire peut remettre l\'application en état commercial.');
    if (confirmation !== 'REMISE A ZERO') throw new Error('Confirmation invalide : saisissez exactement REMISE A ZERO.');
    let sauvegarde;
    try { sauvegarde = await _creerSauvegardeDurable('remise-etat-commercial'); }
    catch (e) { throw new Error('Remise à zéro interrompue : la sauvegarde préalable a échoué (' + e.message + '). Aucune donnée n\'a été supprimée.'); }
    const cur = load(), proprio = (cur.admins || []).find(a => a.proprietaire);
    const fresh = _seedCommercial();
    fresh.admins = proprio ? [{ ...proprio, cree_par: null }] : [];
    ['licences', 'licences_cles', 'licences_archives'].forEach(k => { fresh[k] = cur[k] || []; });
    ensureSnapshots(fresh); ensureRoles(fresh); migrate24(fresh); migrate25(fresh);
    try { localStorage.removeItem(LS_BACKUP_KEY); } catch { /* rien */ }
    _cache = null; _anneeVueId = undefined; save(fresh);
    _tracer('SYSTEME', 'DELETE', `Remise en état commerciale (sauvegarde préalable : ${sauvegarde.nom})`);
    return sauvegarde;
  }
  async function reinitialiser() {
    exiger('systeme.supprimer');
    let sauvegarde;
    try { sauvegarde = await _creerSauvegardeDurable('reinitialisation'); }
    catch (e) { throw new Error('Réinitialisation interrompue : la sauvegarde préalable a échoué (' + e.message + '). Aucune donnée n\'a été supprimée.'); }
    reset();
    _tracer('SYSTEME', 'DELETE', `Réinitialisation (sauvegarde préalable : ${sauvegarde.nom})`);
    return sauvegarde;
  }
  function infoStockage() {
    return { fichier: _fileHandle?.name || null, lie: !!_fileHandle && !_conflitBase, miroir: _miroirOk, indexedDB: typeof indexedDB !== 'undefined',
      portable: !!_fileHandle?.portable, dossier: _fileHandle?.dossier || null, conflit: !!_conflitBase, id_base: _cache?._base_id || null };
  }

  /* ══════════════════════════════════════════════════
     CONFIGURATION DES BULLETINS (Paramétrage → Configuration des bulletins)
     • niveaux : établissement (ecole.bulletin) → catégorie (categorie.config_bulletin) → classe (classe.config_bulletin) ; le plus précis l'emporte
     • ne fait que masquer des éléments à l'impression : aucune donnée n'est supprimée ni modifiée
     • les réglages de catégorie et de classe sont reconduits avec elles d'une année à l'autre
  ══════════════════════════════════════════════════ */
  const ELEMENTS_BULLETIN = [
    ['photo', 'Photo de l\'élève'], ['matricule', 'Matricule'], ['nom', 'Prénom et nom'], ['classe', 'Classe'],
    ['matieres', 'Tableau des matières'], ['notes', 'Notes (cours, compositions)'], ['coefficients', 'Coefficients'], ['moyennes', 'Moyennes par matière'],
    ['rang', 'Rangs'], ['appreciations', 'Appréciations'], ['moyenne_generale', 'Moyenne générale'], ['absences', 'Absences'],
    ['decision', 'Décision de fin d\'année'], ['signatures', 'Signatures']
  ];
  const bulletinDefaut = () => Object.fromEntries(ELEMENTS_BULLETIN.map(([k]) => [k, k !== 'absences']));
  const _optionsBulletin = o => Object.fromEntries(ELEMENTS_BULLETIN.filter(([k]) => o && typeof o[k] === 'boolean').map(([k]) => [k, o[k]]));
  /** Réglage enregistré à un niveau (null = hérité) */
  function getConfigBulletinNiveau(niveau, id) {
    const db = load();
    if (niveau === 'etablissement') return db.ecole?.bulletin ? { ...db.ecole.bulletin } : null;
    const src = niveau === 'categorie' ? db.categories.find(c => c.id === +id) : niveau === 'classe' ? db.classes.find(c => c.id === +id) : null;
    return src?.config_bulletin ? { ...src.config_bulletin } : null;
  }
  /** Réglage EFFECTIF pour une classe (ou l'établissement si id_classe est vide) + provenance de chaque option */
  function getConfigBulletin(id_classe) {
    const db = load(), md = db.ecole?.modele || {};
    const cfg = { ...bulletinDefaut(), photo: md.afficher_photo !== false }, source = Object.fromEntries(ELEMENTS_BULLETIN.map(([k]) => [k, 'defaut']));
    const appliquer = (o, niv) => { if (!o) return; Object.entries(_optionsBulletin(o)).forEach(([k, v]) => { cfg[k] = v; source[k] = niv; }); };
    appliquer(db.ecole?.bulletin, 'etablissement');
    const cl = id_classe ? db.classes.find(c => c.id === +id_classe) : null;
    if (cl) { appliquer(db.categories.find(c => c.id === cl.id_categorie)?.config_bulletin, 'categorie'); appliquer(cl.config_bulletin, 'classe'); }
    return { ...cfg, _source: source };
  }
  /** Enregistre (options) ou supprime (null → retour à l'héritage) le réglage d'un niveau */
  function setConfigBulletin(niveau, id, options) {
    const db = load(), opts = options ? { ...bulletinDefaut(), ..._optionsBulletin(options) } : null;
    let cible, lib;
    if (niveau === 'etablissement') {
      if (!opts) delete db.ecole.bulletin; else { db.ecole.bulletin = opts; db.ecole.modele = { ...(db.ecole.modele || {}), afficher_photo: opts.photo }; }
      lib = 'établissement';
    } else {
      cible = niveau === 'categorie' ? db.categories.find(c => c.id === +id) : niveau === 'classe' ? db.classes.find(c => c.id === +id) : null;
      if (!cible) throw new Error(niveau === 'categorie' || niveau === 'classe' ? 'Élément introuvable.' : 'Niveau de configuration invalide.');
      _anneeModifiable(db, cible.id_annee);
      if (opts) cible.config_bulletin = opts; else delete cible.config_bulletin;
      lib = `${niveau === 'categorie' ? 'catégorie' : 'classe'} « ${cible.nom} »`;
    }
    save(db);
    _tracer('BULLETINS', 'UPDATE', `Configuration des bulletins (${lib}) : ${opts ? 'masqués : ' + (ELEMENTS_BULLETIN.filter(([k]) => !opts[k]).map(([, l]) => l).join(', ') || 'aucun') : 'retour à l\'héritage'}`);
    return getConfigBulletinNiveau(niveau, id);
  }

  /* ── Absences (heures) par inscription et par période : affichées sur le bulletin si la colonne est activée ── */
  const getAbsences = (id_inscription, id_periode) => { const i = getInscriptionById(id_inscription); const a = i?.absences?.[id_periode]; return a ? { ...a } : null; };
  function setAbsences(id_classe, id_periode, lignes) {
    const db = load(), cl = db.classes.find(c => c.id === +id_classe); if (!cl) throw new Error('Classe introuvable.');
    _anneeModifiable(db, cl.id_annee);
    const p = periodeDeClasse(cl.id, id_periode); if (!p) throw new Error('Période invalide.');
    const num = v => { if (v === '' || v === null || v === undefined) return 0; const n = Number(String(v).replace(',', '.')); if (!isFinite(n) || n < 0 || n > 2000) throw new Error('Nombre d\'heures d\'absence invalide.'); return n; };
    const ops = (lignes || []).map(l => {
      const i = db.inscriptions.find(x => x.id === +l.id_inscription);
      if (!i || i.id_classe !== cl.id) throw new Error('Élève hors de cette classe.');
      return { i, j: num(l.justifiees), n: num(l.non_justifiees) };
    });
    ops.forEach(({ i, j, n }) => { i.absences = i.absences || {}; if (!j && !n) delete i.absences[p.id]; else i.absences[p.id] = { justifiees: j, non_justifiees: n }; });
    save(db); _tracer('BULLETINS', 'UPDATE', `Absences saisies : ${cl.nom} — ${p.nom} (${ops.length} élève(s))`);
    return ops.length;
  }

  /* ══════════════════════════════════════════════════
     API : DOCUMENTS SCOLAIRES DÉLIVRÉS (certificats de scolarité, attestations de niveau) — pour les régénérer
  ══════════════════════════════════════════════════ */
  const getDocumentsDelivres = () => load().documents_delivres || [];
  const _PREFIXE_DOC = { certificat: 'CS', attestation: 'AN' };
  function ajouterDocumentDelivre(data) {
    if (!_PREFIXE_DOC[data.type]) throw new Error('Type de document inconnu.');
    const db = load(); db.documents_delivres = db.documents_delivres || [];
    const an = String(data.donnees?.date_delivrance || new Date().toISOString()).slice(0, 4);
    const n = db.documents_delivres.filter(x => x.type === data.type && String(x.ref).includes('-' + an + '-')).length + 1;
    const rec = { id: nextId(db, 'documents_delivres'), ref: `${_PREFIXE_DOC[data.type]}-${an}-${String(n).padStart(4, '0')}`, date: new Date().toISOString(), ...data };
    db.documents_delivres.push(rec);
    if (db.documents_delivres.length > 1000) db.documents_delivres = db.documents_delivres.slice(-1000);
    save(db); return rec;
  }

  /* ══════════════════════════════════════════════════
     API : MATIÈRES / AFFECTATIONS
  ══════════════════════════════════════════════════ */
  /** Matières de l'année demandée, ou de l'année affichée par défaut */
  function getMatieres(id_annee) { return _deLAnnee(load().matieres, _anneeLue(id_annee)); }
  function getMatiereById(id) { return load().matieres.find(m => m.id === +id) || null; }
  function _checkMatiere(db, data, id) {
    if (!data.nom?.trim()) throw new Error('Le nom de la matière est obligatoire.');
    if (!db.annees_scolaires.some(a => a.id === +data.id_annee)) throw new Error('Année scolaire invalide : créez ou sélectionnez une année.');
    if (db.matieres.some(m => m.id !== id && m.id_annee === +data.id_annee && norm(m.nom) === norm(data.nom))) throw new Error('Cette matière existe déjà pour cette année scolaire.');
    if (data.code && db.matieres.some(m => m.id !== id && m.id_annee === +data.id_annee && m.code && norm(m.code) === norm(data.code))) throw new Error('Ce code de matière est déjà utilisé cette année.');
  }
  function createMatiere(data) {
    const db = load(); data = { nom: data.nom?.trim(), id_annee: _anneeLue(data.id_annee), ...(data.code ? { code: String(data.code).trim() } : {}) };   // aucun coefficient ici : il est défini à l'affectation à une classe
    _anneeModifiable(db, data.id_annee);
    _checkMatiere(db, data);
    const rec = { id: nextId(db, 'matieres'), bareme: 20, ...data }; db.matieres.push(rec); save(db); return rec;
  }
  function updateMatiere(id, data) {
    const db = load(); const i = db.matieres.findIndex(m => m.id === +id); if (i < 0) return null;
    _anneeModifiable(db, db.matieres[i].id_annee);
    const next = { ...db.matieres[i], ...data, id_annee: db.matieres[i].id_annee, nom: (data.nom ?? db.matieres[i].nom).trim() }; delete next.coefficient;
    _checkMatiere(db, next, +id);
    db.matieres[i] = next; save(db); return next;
  }
  function _cmHasNotes(db, cmId) { return db.notes.some(n => n.id_classe_matiere === cmId); }
  /** Une matière ne peut être affectée qu'aux classes de SA propre année */
  function _matiereDeLAnnee(db, id_matiere, cl) {
    const m = db.matieres.find(x => x.id === +id_matiere); if (!m) throw new Error('Matière introuvable.');
    if (m.id_annee !== undefined && m.id_annee !== cl.id_annee) throw new Error(`La matière « ${m.nom} » appartient à une autre année scolaire.`);
    return m;
  }
  function deleteMatiere(id) {
    const db = load();
    _anneeModifiable(db, db.matieres.find(m => m.id === +id)?.id_annee);
    const cms = db.classe_matieres.filter(cm => cm.id_matiere === +id);
    if (cms.some(cm => _cmHasNotes(db, cm.id))) throw new Error('Cette matière contient des notes : elle ne peut pas être supprimée.');
    db.classe_matieres = db.classe_matieres.filter(cm => cm.id_matiere !== +id);
    db.matieres = db.matieres.filter(m => m.id !== +id); save(db);
  }

  function getClasseMatieres(id_c) { const db = load(); return id_c ? db.classe_matieres.filter(cm => cm.id_classe === +id_c) : db.classe_matieres; }
  function getClasseMatiereById(id){ return load().classe_matieres.find(cm => cm.id === +id) || null; }
  function getHistoriqueCoefficients(id) { return (getClasseMatiereById(id)?.historique || []).slice().reverse(); }

  const _prevus = t => ({ cours: t?.cours !== false, compo: t?.compo !== false });
  const _histo = (cm, motif, par) => { (cm.historique = cm.historique || []).push({ coefficient: cm.coefficient, date: new Date().toISOString(), motif, par: par || null }); };
  const _coef = v => { const c = Number(String(v).replace(',', '.')); if (!(c > 0) || !isFinite(c)) throw new Error('Le coefficient doit être un nombre supérieur à 0.'); if (c > 20) throw new Error('Coefficient trop élevé (20 maximum).'); return c; };
  /** Une note existe-t-elle pour ce type (cours / compo) sur cette affectation ? */
  function _cmTypeHasNotes(db, cm, code) {
    const evs = new Set(db.evaluations.filter(e => e.id_classe === cm.id_classe && db.types_evaluation.find(t => t.id === e.id_type_evaluation)?.code === code).map(e => e.id));
    return db.notes.some(n => n.id_classe_matiere === cm.id && evs.has(n.id_evaluation));
  }

  function createClasseMatiere(data, par) {
    const db = load();
    const cl = db.classes.find(c => c.id === +data.id_classe); if (!cl) throw new Error('Classe introuvable.');
    _anneeModifiable(db, cl.id_annee);
    _matiereDeLAnnee(db, data.id_matiere, cl);
    if (db.classe_matieres.some(cm => cm.id_classe === cl.id && cm.id_matiere === +data.id_matiere)) throw new Error('Cette matière est déjà affectée à cette classe.');
    const coefficient = _coef(data.coefficient);
    const bareme = db.categories.find(c => c.id === cl.id_categorie).bareme;
    const rec = { id: nextId(db, 'classe_matieres'), id_classe: cl.id, id_matiere: +data.id_matiere, coefficient, bareme, types_prevus: _prevus(data.types_prevus), historique: [] };
    _histo(rec, 'Affectation initiale', par);
    db.classe_matieres.push(rec); save(db); return rec;
  }
  /**
   * Affecte UNE matière à plusieurs classes en une seule écriture : items = [{ id_classe, coefficient, types_prevus }].
   * Toutes les validations passent avant toute écriture (aucun doublon, aucun coefficient invalide).
   */
  function affecterMatiere(id_matiere, items, par) {
    const db = load();
    if (!db.matieres.some(m => m.id === +id_matiere)) throw new Error('Matière introuvable.');
    if (!items?.length) throw new Error('Choisissez au moins une classe.');
    const vus = new Set(), recs = [];
    items.forEach(it => {
      const cl = db.classes.find(c => c.id === +it.id_classe); if (!cl) throw new Error('Classe introuvable.');
      _anneeModifiable(db, cl.id_annee);
      _matiereDeLAnnee(db, id_matiere, cl);
      if (vus.has(cl.id)) throw new Error('Classe sélectionnée en double.'); vus.add(cl.id);
      if (db.classe_matieres.some(cm => cm.id_classe === cl.id && cm.id_matiere === +id_matiere)) throw new Error(`Cette matière est déjà affectée à « ${cl.nom} ».`);
      let coefficient; try { coefficient = _coef(it.coefficient); } catch (e) { throw new Error(`${cl.nom} : ${e.message}`); }
      recs.push({ cl, coefficient, types_prevus: _prevus(it.types_prevus) });
    });
    recs.forEach(r => {
      const bareme = db.categories.find(c => c.id === r.cl.id_categorie).bareme;
      const rec = { id: nextId(db, 'classe_matieres'), id_classe: r.cl.id, id_matiere: +id_matiere, coefficient: r.coefficient, bareme, types_prevus: r.types_prevus, historique: [] };
      _histo(rec, 'Affectation initiale', par); db.classe_matieres.push(rec);
    });
    save(db); return recs.length;
  }
  function updateClasseMatiere(id, data, par) {
    const db = load(); const i = db.classe_matieres.findIndex(cm => cm.id === +id); if (i < 0) return null;
    const cur = db.classe_matieres[i], next = { ...cur };
    _anneeModifiable(db, db.classes.find(c => c.id === cur.id_classe)?.id_annee);
    if (data.coefficient !== undefined) next.coefficient = _coef(data.coefficient);
    if (data.types_prevus) {
      next.types_prevus = _prevus(data.types_prevus);
      ['cours', 'compo'].forEach(code => { if (!next.types_prevus[code] && cur.types_prevus?.[code] !== false && _cmTypeHasNotes(db, cur, code))
        throw new Error(`Des notes de ${code === 'cours' ? 'cours' : 'composition'} existent déjà : impossible de retirer ce type d'évaluation.`); });
      if (!next.types_prevus.cours && !next.types_prevus.compo) throw new Error('Au moins un type de note (cours ou composition) doit rester prévu.');
    }
    next.historique = cur.historique || [];
    if (next.coefficient !== cur.coefficient) _histo(next, data.motif || `Coefficient ${cur.coefficient} → ${next.coefficient}`, par);
    db.classe_matieres[i] = next; save(db); return next;
  }
  function deleteClasseMatiere(id) {
    const db = load();
    { const cm0 = db.classe_matieres.find(x => x.id === +id); if (cm0) _anneeModifiable(db, db.classes.find(c => c.id === cm0.id_classe)?.id_annee); }
    if (_cmHasNotes(db, +id)) throw new Error('Des notes existent pour cette matière dans cette classe : retrait impossible.');
    db.classe_matieres = db.classe_matieres.filter(cm => cm.id !== +id); save(db);
  }
  /** Affectation en une seule écriture : [{id_matiere, coefficient}] — retire les matières décochées */
  function setAffectationsClasse(id_classe, liste, par) {
    const db = load();
    const cl = db.classes.find(c => c.id === +id_classe); if (!cl) throw new Error('Classe introuvable.');
    _anneeModifiable(db, cl.id_annee);
    const bareme = db.categories.find(c => c.id === cl.id_categorie).bareme;
    liste.forEach(x => _matiereDeLAnnee(db, x.id_matiere, cl));
    const wanted = new Map(liste.map(x => [+x.id_matiere, _coef(x.coefficient)]));
    const current = db.classe_matieres.filter(cm => cm.id_classe === cl.id);
    current.forEach(cm => { if (!wanted.has(cm.id_matiere) && _cmHasNotes(db, cm.id)) {
      const m = db.matieres.find(x => x.id === cm.id_matiere);
      throw new Error(`« ${m?.nom} » contient déjà des notes : impossible de la retirer.`); } });
    db.classe_matieres = db.classe_matieres.filter(cm => cm.id_classe !== cl.id || wanted.has(cm.id_matiere));
    wanted.forEach((coefficient, id_matiere) => {
      const ex = db.classe_matieres.find(cm => cm.id_classe === cl.id && cm.id_matiere === id_matiere);
      if (ex) { if (ex.coefficient !== coefficient) { ex.coefficient = coefficient; _histo(ex, 'Modification', par); } ex.bareme = bareme; }
      else { const rec = { id: nextId(db, 'classe_matieres'), id_classe: cl.id, id_matiere, coefficient, bareme, types_prevus: _prevus(), historique: [] }; _histo(rec, 'Affectation initiale', par); db.classe_matieres.push(rec); }
    });
    save(db);
  }

  /* ══════════════════════════════════════════════════
     API : TYPES D'ÉVALUATION
  ══════════════════════════════════════════════════ */
  /** Types d'une catégorie (id_cat), sinon de l'année demandée ou de l'année affichée */
  function getTypesEval(id_cat, id_annee) {
    const l = load().types_evaluation.slice().sort((a, b) => a.id_categorie - b.id_categorie || a.ordre - b.ordre);
    return id_cat ? l.filter(t => t.id_categorie === +id_cat) : _deLAnnee(l, _anneeLue(id_annee));
  }
  function getTypeEvalById(id) { return load().types_evaluation.find(t => t.id === +id) || null; }
  function _checkType(db, data, id) {
    if (!data.nom?.trim()) throw new Error('Le nom est obligatoire.');
    if (!db.categories.some(c => c.id === +data.id_categorie)) throw new Error('Catégorie invalide.');
    if (db.types_evaluation.some(t => t.id !== id && t.id_categorie === +data.id_categorie && norm(t.nom) === norm(data.nom)))
      throw new Error('Ce type d\'évaluation existe déjà pour ce niveau.');
  }
  function createTypeEval(data) {
    const db = load();
    data = { ...data, nom: data.nom?.trim(), id_categorie: +data.id_categorie, code: data.code || 'autre' }; delete data.coefficient;
    data.id_annee = db.categories.find(c => c.id === data.id_categorie)?.id_annee;            // le type appartient à l'année de sa catégorie
    _anneeModifiable(db, data.id_annee);
    _checkType(db, data);
    const ordre = db.types_evaluation.filter(t => t.id_categorie === data.id_categorie).reduce((m, t) => Math.max(m, t.ordre || 0), 0) + 1;
    const rec = { id: nextId(db, 'types_evaluation'), ordre, ...data }; db.types_evaluation.push(rec); save(db); return rec;
  }
  function updateTypeEval(id, data) {
    const db = load(); const i = db.types_evaluation.findIndex(t => t.id === +id); if (i < 0) return null;
    _anneeModifiable(db, db.types_evaluation[i].id_annee);
    const next = { ...db.types_evaluation[i], ...data, nom: (data.nom ?? db.types_evaluation[i].nom).trim() };
    next.id_categorie = db.types_evaluation[i].id_categorie; next.id_annee = db.types_evaluation[i].id_annee; delete next.coefficient;   // le niveau d'un type ne change pas ; aucun poids
    _checkType(db, next, +id);
    db.types_evaluation[i] = next; save(db); return next;
  }
  function deleteTypeEval(id) {
    const db = load();
    _anneeModifiable(db, db.types_evaluation.find(t => t.id === +id)?.id_annee);
    if (db.evaluations.some(e => e.id_type_evaluation === +id)) throw new Error('Des évaluations utilisent ce type : suppression impossible.');
    db.types_evaluation = db.types_evaluation.filter(t => t.id !== +id); save(db);
  }

  /* ══════════════════════════════════════════════════
     API : ÉVALUATIONS (une par classe / année / période / type)
  ══════════════════════════════════════════════════ */
  function getEvaluations(f = {}) {
    let l = load().evaluations;
    if (f.id_annee)   l = l.filter(e => e.id_annee === +f.id_annee);
    if (f.id_classe)  l = l.filter(e => e.id_classe === +f.id_classe);
    if (f.id_periode) l = l.filter(e => e.id_periode === +f.id_periode);
    if (f.id_type_evaluation) l = l.filter(e => e.id_type_evaluation === +f.id_type_evaluation);
    if (f.statut)     l = l.filter(e => e.statut === f.statut);
    return l;
  }
  function getEvaluationById(id) { return load().evaluations.find(e => e.id === +id) || null; }
  function findEvaluation(id_classe, id_annee, id_periode, id_type) {
    return load().evaluations.find(e => e.id_classe === +id_classe && e.id_annee === +id_annee && e.id_periode === +id_periode && e.id_type_evaluation === +id_type) || null;
  }
  function getOrCreateEvaluation(id_classe, id_annee, id_periode, id_type) {
    const ex = findEvaluation(id_classe, id_annee, id_periode, id_type); if (ex) return ex;
    const db = load();
    const cl = db.classes.find(c => c.id === +id_classe); const t = db.types_evaluation.find(x => x.id === +id_type);
    if (!cl || !t) throw new Error('Classe ou type d\'évaluation introuvable.');
    if (t.id_categorie !== cl.id_categorie) throw new Error('Ce type d\'évaluation n\'appartient pas au niveau de la classe.');
    if (cl.id_annee !== +id_annee) throw new Error('Cette classe n\'appartient pas à cette année scolaire.');
    _anneeModifiable(db, +id_annee);
    const per = db.periodes.find(p => p.id === +id_periode);
    if (!per) throw new Error('Période invalide.');
    if (per.id_annee !== undefined && per.id_annee !== cl.id_annee) throw new Error('Cette période appartient à une autre année scolaire.');
    if (per.categories?.length && !per.categories.includes(cl.id_categorie)) throw new Error('Cette période ne s\'applique pas au niveau de la classe.');
    const rec = { id: nextId(db, 'evaluations'), id_classe: cl.id, id_annee: +id_annee, id_periode: +id_periode, id_type_evaluation: t.id, statut: 'ouverte', date_creation: new Date().toISOString() };
    db.evaluations.push(rec); save(db); return rec;
  }
  function setEvaluationStatut(id, statut) {
    const db = load(); const ev = db.evaluations.find(e => e.id === +id);
    if (!ev) throw new Error('Évaluation introuvable.');
    if (!['ouverte', 'verrouillee'].includes(statut)) throw new Error('Statut invalide.');
    if (statut === 'ouverte') {
      _anneeModifiable(db, ev.id_annee);
      if (_validationActive(db, ev.id_classe, ev.id_annee, ev.id_periode)) throw new Error('Ces résultats ont été validés comme DÉFINITIFS : utilisez « Rouvrir les résultats » (motif obligatoire, réservé aux responsables autorisés).');
    }
    ev.statut = statut;
    // Historique : à la validation, les coefficients de la période sont figés ; au déverrouillage complet, le gel est levé
    db.coef_snapshots = db.coef_snapshots || [];
    const meme = x => x.id_classe === ev.id_classe && x.id_annee === ev.id_annee && x.id_periode === ev.id_periode;
    if (statut === 'verrouillee') {
      if (!db.coef_snapshots.some(meme)) {
        const coefs = {}; db.classe_matieres.filter(cm => cm.id_classe === ev.id_classe).forEach(cm => { coefs[cm.id] = cm.coefficient; });
        db.coef_snapshots.push({ id_classe: ev.id_classe, id_annee: ev.id_annee, id_periode: ev.id_periode, coefs, date: new Date().toISOString() });
      }
    } else if (!db.evaluations.some(x => x.id !== ev.id && meme(x) && x.statut === 'verrouillee')) {
      db.coef_snapshots = db.coef_snapshots.filter(x => !meme(x));
    }
    save(db); return ev;
  }
  function deleteEvaluation(id) {
    const db = load();
    { const e0 = db.evaluations.find(e => e.id === +id); if (e0) { _anneeModifiable(db, e0.id_annee); if (_validationActive(db, e0.id_classe, e0.id_annee, e0.id_periode)) throw new Error('Résultats définitifs validés : suppression impossible.'); } }
    db.notes = db.notes.filter(n => n.id_evaluation !== +id);
    db.evaluations = db.evaluations.filter(e => e.id !== +id); save(db);
  }

  /* ══════════════════════════════════════════════════
     API : NOTES  (une valeur par évaluation × matière × inscription)
  ══════════════════════════════════════════════════ */
  function getNotes(f = {}) {
    let l = load().notes;
    if (f.id_evaluation)  l = l.filter(n => n.id_evaluation === +f.id_evaluation);
    if (f.id_inscription) l = l.filter(n => n.id_inscription === +f.id_inscription);
    if (f.id_classe_matiere) l = l.filter(n => n.id_classe_matiere === +f.id_classe_matiere);
    return l;
  }
  /** Notes d'une évaluation indexées « id_classe_matiere|id_inscription » → valeur */
  function getNotesMap(id_evaluation) {
    return memo('nmap|' + id_evaluation, () => {
      const m = new Map();
      load().notes.forEach(n => { if (n.id_evaluation === +id_evaluation) m.set(n.id_classe_matiere + '|' + n.id_inscription, n.valeur); });
      return m;
    });
  }
  function _noteIndex() {
    return memo('noteIndex', () => {
      const idx = new Map();
      load().notes.forEach(n => {
        let m = idx.get(n.id_evaluation); if (!m) idx.set(n.id_evaluation, m = new Map());
        m.set(n.id_classe_matiere + '|' + n.id_inscription, n.valeur);
      });
      return idx;
    });
  }

  /**
   * Enregistre un lot de notes en une seule écriture. Toutes les validations passent avant toute modification.
   * entries : [{ id_classe_matiere, id_inscription, valeur }]  (valeur vide/null = suppression de la note)
   */
  function saveNotes(id_evaluation, entries, motif) {
    const db = load();
    const ev = db.evaluations.find(e => e.id === +id_evaluation);
    if (!ev) throw new Error('Évaluation introuvable.');
    _anneeModifiable(db, ev.id_annee);
    if (ev.statut === 'verrouillee') throw new Error('Cette évaluation est verrouillée : les notes ne peuvent plus être modifiées.');
    const cl = db.classes.find(c => c.id === ev.id_classe);
    const cat = db.categories.find(c => c.id === cl.id_categorie);
    const cmIds = new Set(db.classe_matieres.filter(cm => cm.id_classe === cl.id).map(cm => cm.id));
    const inscIds = new Set(db.inscriptions.filter(i => i.id_classe === cl.id && i.id_annee === ev.id_annee).map(i => i.id));
    const ops = [];
    entries.forEach(en => {
      if (!cmIds.has(+en.id_classe_matiere)) throw new Error('Cette matière n\'est pas affectée à la classe.');
      const cmRec = db.classe_matieres.find(c => c.id === +en.id_classe_matiere), tEv = db.types_evaluation.find(t => t.id === ev.id_type_evaluation);
      if (tEv && cmRec?.types_prevus?.[tEv.code] === false && !(en.valeur === null || en.valeur === undefined || String(en.valeur).trim() === ''))
        throw new Error(`Aucune note de ${tEv.nom.toLowerCase()} n'est prévue pour cette matière dans cette classe.`);
      if (!inscIds.has(+en.id_inscription)) throw new Error('Cet élève n\'est pas inscrit dans cette classe.');
      const raw = en.valeur;
      if (raw === null || raw === undefined || String(raw).trim() === '') { ops.push({ cm: +en.id_classe_matiere, insc: +en.id_inscription, v: null }); return; }
      const v = Number(String(raw).replace(',', '.'));
      if (!isFinite(v)) throw new Error(`Valeur invalide : « ${raw} ».`);
      if (v < 0 || v > cat.bareme) throw new Error(`La note ${v} est hors barème (0 à ${cat.bareme}).`);
      ops.push({ cm: +en.id_classe_matiere, insc: +en.id_inscription, v: round(v) });
    });
    const index = new Map();
    db.notes.forEach((n, k) => { if (n.id_evaluation === ev.id) index.set(n.id_classe_matiere + '|' + n.id_inscription, k); });
    // permissions détaillées : saisir une nouvelle note, modifier une note existante, supprimer une note
    ops.forEach(o => { const k = index.get(o.cm + '|' + o.insc);
      if (o.v === null) { if (k !== undefined) exiger('notes.supprimer'); }
      else if (k === undefined) exiger('notes.creer');
      else if (db.notes[k].valeur !== o.v) exiger('notes.modifier'); });
    const now = new Date().toISOString(); const removed = new Set(); let saved = 0, deleted = 0;
    const histo = [], qui = _compteSession(db)?.id ?? null, m = String(motif || '').trim().slice(0, 200);
    const tracer = (n, av, ap) => histo.push({ n: n.id, e: ev.id, cm: n.id_classe_matiere, i: n.id_inscription, av, ap, d: now, p: qui, ...(m ? { m } : {}) });
    ops.forEach(o => {
      const key = o.cm + '|' + o.insc; const k = index.get(key);
      if (o.v === null) { if (k !== undefined) { removed.add(k); deleted++; tracer(db.notes[k], db.notes[k].valeur, null); } return; }
      if (k !== undefined) { if (db.notes[k].valeur !== o.v) { tracer(db.notes[k], db.notes[k].valeur, o.v); db.notes[k] = { ...db.notes[k], valeur: o.v, date_modification: now }; saved++; } }
      else { index.set(key, db.notes.length); const nn = { id: nextId(db, 'notes'), id_evaluation: ev.id, id_classe_matiere: o.cm, id_inscription: o.insc, valeur: o.v, date_saisie: now, date_modification: now }; db.notes.push(nn); tracer(nn, null, o.v); saved++; }
    });
    if (removed.size) db.notes = db.notes.filter((_, k) => !removed.has(k));
    if (histo.length) { db.historique_notes = [...(db.historique_notes || []), ...histo]; if (db.historique_notes.length > 50000) db.historique_notes = db.historique_notes.slice(-50000); }
    if (saved || deleted) save(db);
    return { saved, deleted };
  }
  function deleteNote(id, motif) {
    const db = load(), n = db.notes.find(x => x.id === +id); if (!n) return;
    const ev = db.evaluations.find(e => e.id === n.id_evaluation); if (ev) { _anneeModifiable(db, ev.id_annee); if (ev.statut === 'verrouillee') throw new Error('Cette évaluation est verrouillée.'); }
    db.historique_notes = [...(db.historique_notes || []), { n: n.id, e: n.id_evaluation, cm: n.id_classe_matiere, i: n.id_inscription, av: n.valeur, ap: null, d: new Date().toISOString(), p: _compteSession(db)?.id ?? null, ...(motif ? { m: String(motif).slice(0, 200) } : {}) }];
    db.notes = db.notes.filter(x => x.id !== +id); save(db);
  }
  /**
   * Historique des notes, note par note : création, modification (ancienne → nouvelle valeur) et suppression, avec date et auteur.
   * f : { id_classe, id_periode, id_inscription, id_evaluation, id_annee, limite }
   */
  function getHistoriqueNotes(f = {}) {
    const db = load(), evs = new Map(db.evaluations.map(e => [e.id, e]));
    const types = new Map(db.types_evaluation.map(t => [t.id, t])), cms = new Map(db.classe_matieres.map(c => [c.id, c])), mats = new Map(db.matieres.map(x => [x.id, x]));
    const ins = new Map([...db.inscriptions, ...(db.inscriptions_annulees || [])].map(i => [i.id, i])), els = new Map(db.eleves.map(e => [e.id, e]));
    const l = (db.historique_notes || []).filter(h => { const ev = evs.get(h.e);
      return (!f.id_evaluation || h.e === +f.id_evaluation) && (!f.id_inscription || h.i === +f.id_inscription)
        && (!f.id_classe || ev?.id_classe === +f.id_classe) && (!f.id_periode || ev?.id_periode === +f.id_periode) && (!f.id_annee || ev?.id_annee === +f.id_annee); });
    const out = l.slice().reverse().slice(0, f.limite || 2000).map(h => { const ev = evs.get(h.e), cm = cms.get(h.cm), e = els.get(ins.get(h.i)?.id_eleve);
      return { id_note: h.n, id_evaluation: h.e, id_inscription: h.i, eleve: e || null, matiere: mats.get(cm?.id_matiere)?.nom || '?', type: types.get(ev?.id_type_evaluation)?.nom || '?', id_periode: ev?.id_periode ?? null,
        avant: h.av, apres: h.ap, action: h.av === null ? 'creation' : h.ap === null ? 'suppression' : 'modification', date: h.d, par: h.p ? nomCompte(h.p) : 'Système', motif: h.m || '' }; });
    return out;
  }

  /* ══════════════════════════════════════════════════
     API : UTILISATEURS / JOURNAL / SAUVEGARDES
  ══════════════════════════════════════════════════ */
  /* ── Comptes : vues filtrées selon la hiérarchie (les informations privées d'un supérieur ou d'un pair ne sortent jamais de la couche de données) ── */
  const CHAMPS_SECRETS = ['mdp_hash', 'mdp_sel', 'mot_de_passe'];
  function _vueCompte(db, a) {
    const moi = _compteSession(db), soi = !!moi && moi.id === a.id, gerable = _interne || (!!moi && peutGererCompte(a.id));
    if (soi || gerable) {
      const v = { ...a }; CHAMPS_SECRETS.forEach(k => delete v[k]);
      return { ...v, soi, gerable, cree_par_nom: nomCompte(a.cree_par) };
    }
    return { id: a.id, prenom: a.prenom, nom: a.nom, role: a.role, actif: a.actif, prive: true, soi: false, gerable: false };   // informations publiques uniquement
  }
  /** Comptes de l'établissement (sans les comptes supprimés), filtrés : détails complets pour soi et ses subordonnés, nom et rôle seulement pour les autres */
  function getAdmins(actif = null) { const db = load(); return db.admins.filter(a => !a.supprime && (actif === null || a.actif === actif)).map(a => _vueCompte(db, a)); }
  function getAdminById(id)  { const db = load(), a = db.admins.find(x => x.id === +id); return a ? _vueCompte(db, a) : null; }
  function getAdminByUser(u) { const db = load(), a = db.admins.find(x => x.utilisateur === u && !x.supprime); return a ? _vueCompte(db, a) : null; }
  /** Nom affichable d'un compte (journal, traçabilité) — y compris les comptes supprimés */
  function nomCompte(id) { if (id === null || id === undefined) return ''; const a = load().admins.find(x => x.id === +id); return a ? [a.prenom, a.nom].filter(Boolean).join(' ') || a.utilisateur : 'Système'; }

  const _champsCompte = d => ({
    prenom: String(d.prenom ?? '').trim(), nom: String(d.nom ?? '').trim(), email: String(d.email ?? '').trim(), tel: String(d.tel ?? '').trim()
  });
  function _verifierChamps(db, c, id) {
    if (!c.prenom || !c.nom) throw new Error('Le prénom et le nom sont obligatoires.');
    if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) throw new Error('Adresse e-mail invalide.');
    if (c.email && db.admins.some(a => a.id !== id && !a.supprime && norm(a.email) === norm(c.email))) throw new Error('Cet e-mail est déjà utilisé.');
  }
  /** Création d'un compte : le nouveau compte est SUBORDONNÉ à son créateur ; le rôle attribué ne peut pas dépasser les droits du créateur */
  function createAdmin(data) {
    exiger('utilisateurs.creer'); _exigerSuperAdmin('créer un compte utilisateur');
    const db = load(), c = _champsCompte(data), utilisateur = String(data.utilisateur || '').trim();
    _verifierChamps(db, c);
    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(utilisateur)) throw new Error('Identifiant invalide (3 à 30 caractères : lettres, chiffres, point, tiret).');
    if (db.admins.some(a => norm(a.utilisateur) === norm(utilisateur))) throw new Error('Cet identifiant existe déjà.');
    const role = _roleAttribuable(db, data.role);
    _politiqueMdp(data.mot_de_passe);
    const moi = _compteSession(db);
    const rec = { id: nextId(db, 'admins'), ...c, utilisateur, role: role.code, actif: 1, tentatives: 0, bloque_jusqu: null,
      cree_par: moi?.id ?? _racine(db)?.id ?? null, date_creation: new Date().toISOString() };
    _definirMdp(rec, data.mot_de_passe);
    db.admins.push(rec); save(db);
    _tracer('UTILISATEURS', 'CREATE', `Compte « ${utilisateur} » (${c.prenom} ${c.nom}) créé avec le rôle « ${role.nom} »`);
    return _vueCompte(db, rec);
  }
  /**
   * Modification d'un compte.
   * • son propre compte : prénom, nom, e-mail, téléphone (jamais son rôle ni son activation ; mot de passe via changerMonMotDePasse)
   * • un subordonné : profil, rôle (dans la limite de ses propres droits), mot de passe (réinitialisation), activation
   * • tout autre compte (supérieur, pair, Super Administrateur racine) : refusé
   */
  function updateAdmin(id, data) {
    const db = load(), a = db.admins.find(x => x.id === +id && !x.supprime); if (!a) throw new Error('Compte introuvable.');
    const moi = _compteSession(db), soi = !!moi && moi.id === a.id;
    if (!soi && !_interne) {
      exiger('utilisateurs.modifier'); _exigerSuperAdmin('modifier un compte utilisateur ou ses droits');
      if (!peutGererCompte(a.id)) _refus(`Accès refusé : le compte « ${a.utilisateur} » n'est pas sous votre responsabilité (vous n'administrez que vos subordonnés).`);
    }
    if (soi && ((data.role !== undefined && data.role !== a.role) || data.actif !== undefined)) _refus('Vous ne pouvez pas modifier votre propre rôle ni désactiver votre propre compte.');
    if (soi && data.mot_de_passe !== undefined) throw new Error('Utilisez « Changer mon mot de passe » (l\'ancien mot de passe est demandé).');
    const avant = { ...a }, changes = [];
    const c = _champsCompte({ ...a, ...data }); _verifierChamps(db, c, a.id);
    ['prenom', 'nom', 'email', 'tel'].forEach(k => { if (data[k] !== undefined && c[k] !== a[k]) { a[k] = c[k]; changes.push(k); } });
    if (data.role !== undefined && data.role !== a.role) { const r = _roleAttribuable(db, data.role); a.role = r.code; changes.push(`rôle → ${r.nom}`); }
    if (data.actif !== undefined && !!data.actif !== !!a.actif) {
      if (!_interne) exiger('utilisateurs.supprimer');
      a.actif = data.actif ? 1 : 0; changes.push(a.actif ? 'réactivé' : 'désactivé');
    }
    if (data.mot_de_passe !== undefined) { _politiqueMdp(data.mot_de_passe); _definirMdp(a, data.mot_de_passe); a.tentatives = 0; a.bloque_jusqu = null; changes.push('mot de passe réinitialisé'); }
    if (!changes.length) return _vueCompte(db, a);
    try { save(db); } catch (e) { Object.assign(a, avant); throw e; }
    _tracer('UTILISATEURS', 'UPDATE', `Compte « ${a.utilisateur} » modifié : ${changes.join(', ')}`);
    return _vueCompte(db, a);
  }
  /** Suppression (logique) d'un subordonné : le compte est désactivé et masqué, ses propres subordonnés passent sous votre responsabilité ; rien n'est effacé */
  function supprimerAdmin(id) {
    exiger('utilisateurs.supprimer'); _exigerSuperAdmin('supprimer un compte utilisateur');
    const db = load(), a = db.admins.find(x => x.id === +id && !x.supprime); if (!a) throw new Error('Compte introuvable.');
    const moi = _compteSession(db);
    if (moi && moi.id === a.id) _refus('Vous ne pouvez pas supprimer votre propre compte.');
    if (!peutGererCompte(a.id)) _refus(`Suppression refusée : le compte « ${a.utilisateur} » n'est pas sous votre responsabilité.`);
    db.admins.forEach(x => { if (x.cree_par === a.id) x.cree_par = moi?.id ?? a.cree_par; });
    Object.assign(a, { supprime: true, actif: 0, date_suppression: new Date().toISOString(), supprime_par: moi?.id ?? null });
    save(db);
    _tracer('UTILISATEURS', 'DELETE', `Compte « ${a.utilisateur} » (${a.prenom} ${a.nom}) supprimé`);
  }
  /** Changement de SON mot de passe (ancien mot de passe obligatoire) */
  function changerMonMotDePasse(ancien, nouveau) {
    const db = load(), moi = _compteSession(db); if (!moi) throw new Error('Session expirée : reconnectez-vous.');
    if (!_verifierMdp(moi, ancien)) { _tracer('SECURITE', 'REFUS', 'Changement de mot de passe : ancien mot de passe incorrect'); throw new Error('Ancien mot de passe incorrect.'); }
    _politiqueMdp(nouveau);
    if (_verifierMdp(moi, nouveau)) throw new Error('Le nouveau mot de passe doit être différent de l\'ancien.');
    _definirMdp(moi, nouveau); save(db);
    _tracer('UTILISATEURS', 'UPDATE', `Compte « ${moi.utilisateur} » : mot de passe changé par son titulaire`);
  }
  function loginAttempt(utilisateur, motDePasse) {
    const db = load();
    const i = db.admins.findIndex(a => a.utilisateur === utilisateur && !a.supprime);
    const echec = msg => { _tracer('AUTH', 'LOGIN_ECHEC', `Connexion refusée pour « ${String(utilisateur).slice(0, 40)} » : ${msg}`); return { ok: false, msg }; };
    if (i < 0) return echec('Identifiant ou mot de passe incorrect.');
    const admin = db.admins[i];
    if (!admin.actif) return echec('Ce compte est désactivé.');
    if (admin.bloque_jusqu && new Date() < new Date(admin.bloque_jusqu)) {
      const mins = Math.ceil((new Date(admin.bloque_jusqu) - new Date()) / 60000);
      return echec(`Compte bloqué. Réessayez dans ${mins} min.`);
    }
    if (!_verifierMdp(admin, motDePasse)) {
      const t = (admin.tentatives || 0) + 1;
      if (t >= 5) { Object.assign(admin, { tentatives: 0, bloque_jusqu: new Date(Date.now() + 15 * 60 * 1000).toISOString() }); save(db); return echec('Compte bloqué après 5 tentatives. Réessayez dans 15 min.'); }
      admin.tentatives = t; save(db); return echec(`Mot de passe incorrect. ${5 - t} tentative(s) restante(s).`);
    }
    Object.assign(admin, { tentatives: 0, bloque_jusqu: null, derniere_connexion: new Date().toISOString() }); save(db);
    const { mdp_hash, mdp_sel, mot_de_passe, ...pub } = admin;
    const connecte = { ...pub, ecole_id: ECOLE_ID };
    setSession(connecte);                                  // la session est ouverte par la couche de données : toutes les opérations sont ensuite contrôlées
    return { ok: true, admin: connecte };
  }

  function getJournal(f = {}) { let l = load().journal; if (f.module) l = l.filter(j => j.module === f.module); if (f.action) l = l.filter(j => j.action === f.action); return l.slice().reverse(); }
  function addJournal(data) {
    const db = load(); const rec = { id: nextId(db, 'journal'), ...data, date: new Date().toISOString() };
    db.journal.push(rec);
    db._saved_at = new Date().toISOString();
    if (db.journal.length > 2000) db.journal = db.journal.slice(-2000);
    // le journal ne déclenche pas de rafraîchissement d'écran : écriture directe
    try { localStorage.setItem(LS_KEY, _ser(db)); } catch { /* quota */ }
    _scheduleFileWrite();
    return rec;
  }

  /**
   * Réservé à la page de tests (TEST-APPLICATION.html) : repart d'une base de démonstration neuve.
   * Refusé partout ailleurs : la page doit avoir remplacé le stockage du navigateur par une mémoire temporaire (window.__isole).
   */
  function _reinitialiserPourTests() {
    if (typeof window === 'undefined' || window.__isole !== true) throw new Error('Réservé à la page de tests isolée.');
    localStorage.clear(); sessionStorage.clear();
    _cache = null; _session = null; _anneeVueId = undefined; _touch();
    return load();
  }
  /** Vide le journal d'audit (permission « Journal — Vider ») : l'opération elle-même reste tracée */
  function viderJournal() {
    exiger('journal.supprimer');
    const db = load(), n = db.journal.length;
    db.journal = []; save(db);
    _tracer('SECURITE', 'DELETE', `Journal d'audit vidé (${n} entrée(s) supprimée(s))`);
    return n;
  }
  function getSauvegardes() { return load().sauvegardes; }
  function creerSauvegarde(type = 'manuelle') {
    const db = load();
    const { sauvegardes, ...contenu } = db;               // une sauvegarde ne contient pas les sauvegardes
    const snapshot = _ser(contenu);
    const rec = { id: nextId(db, 'sauvegardes'), type, date: new Date().toISOString(), taille: snapshot.length, data: snapshot };
    db.sauvegardes.push(rec);
    if (db.sauvegardes.length > 5) db.sauvegardes = db.sauvegardes.slice(-5);
    save(db); return rec;
  }
  function restaurerSauvegarde(id) {
    const db = load(); const sv = db.sauvegardes.find(s => s.id === +id);
    if (!sv) throw new Error('Sauvegarde introuvable.');
    const restored = _unpack(JSON.parse(sv.data)); restored.sauvegardes = db.sauvegardes; save(restored); return true;
  }

  /* ══════════════════════════════════════════════════
     CALCULS PÉDAGOGIQUES  (source unique de vérité)
  ══════════════════════════════════════════════════ */

  /** Appréciation selon l'échelle du niveau (catégorie) */
  function appreciation(moy, id_categorie) {
    if (moy === null || moy === undefined || isNaN(moy)) return '—';
    const cat = getCategorieById(id_categorie);
    const scale = (cat?.appreciations || defaultScale(cat?.bareme || 20)).slice().sort((a, b) => b.min - a.min);
    const v = round(moy, 6);
    return (scale.find(s => v >= s.min) || scale[scale.length - 1]).label;
  }

  /** Rang « compétition » : les ex æquo partagent le même rang. map : [{id, v}] */
  function _rangs(list) {
    const valid = list.filter(x => x.v !== null && x.v !== undefined).map(x => ({ id: x.id, k: Math.round(x.v * 1e6) }));
    valid.sort((a, b) => b.k - a.k);
    const out = new Map(); let rank = 0, prev = null;
    valid.forEach((x, i) => { if (x.k !== prev) { rank = i + 1; prev = x.k; } out.set(x.id, rank); });
    return out;
  }
  const rangLabel = r => r ? (r === 1 ? '1er(e)' : r + 'ème') : '—';

  /** Décision annuelle proposée selon les seuils configurés de la catégorie */
  function decisionAnnuelle(moy, id_categorie) {
    if (moy === null || moy === undefined || isNaN(moy)) return null;
    const cat = getCategorieById(id_categorie);
    const regles = (cat?.decisions?.length ? cat.decisions : defaultDecisions(cat?.bareme || 20)).slice().sort((a, b) => b.min - a.min);
    const v = round(moy, 6);
    const r = regles.find(x => v >= x.min) || regles[regles.length - 1];
    return { code: r.decision, libelle: DECISIONS[r.decision] || r.decision };
  }

  /**
   * FORMULES DE CALCUL — source unique, utilisée par les bulletins, fiches, rapports et la grille de saisie.
   * Le coefficient est TOUJOURS celui de l'affectation de la matière à la classe (classe_matieres.coefficient).
   *   3.1  moyenne de composition pondérée d'une matière = (compo × coef) / coef
   *   3.2  moyenne des cours            = Σ notes de cours / nombre de matières notées
   *        moyenne des compositions     = Σ (compo × coef) / Σ coef
   *   3.3  moyenne d'une matière        = (cours + compo × coef) / (coef + 1)
   *   3.4  moyenne trimestrielle / semestrielle = (moyenne cours + 2 × moyenne compositions) / 3
   *   3.5  moyenne annuelle (trimestres) = (T1 + T2 + T3) / 3 · 3.6 (semestres) = (S1 + S2) / 2
   * Une note absente n'est JAMAIS comptée comme 0 : si une des deux notes manque, la valeur disponible est utilisée et le résultat reste « provisoire ».
   */
  const FORMULES = {
    compoPonderee: (compo, coef) => (compo === null || compo === undefined) ? null : (compo * coef) / coef,
    moyenneMatiere(cours, compo, coef) {
      const c = cours === undefined ? null : cours, p = compo === undefined ? null : compo;
      if (c !== null && p !== null) return (c + p * coef) / (coef + 1);
      return c !== null ? c : p;
    },
    moyenneGenerale(moyCours, moyCompo) {
      const c = moyCours === undefined ? null : moyCours, p = moyCompo === undefined ? null : moyCompo;
      if (c !== null && p !== null) return (c + 2 * p) / 3;
      return c !== null ? c : p;
    }
  };

  /**
   * Résultats d'une classe pour UNE période (la période est ramenée à celle de la catégorie de la classe).
   * Applique FORMULES. Statut : vide | provisoire (notes manquantes ou évaluation ouverte) | definitif.
   * Les coefficients figés à la validation de la période (coef_snapshots) priment sur les coefficients actuels.
   */
  function calculerPeriode(id_classe, id_annee, id_periode_demandee) {
    const classe0 = getClasseById(id_classe); if (!classe0) return null;
    const periode = periodeDeClasse(id_classe, id_periode_demandee); if (!periode) return null;
    const id_periode = periode.id;
    return memo(`periode|${id_classe}|${id_annee}|${id_periode}`, () => {
      const db = load();
      const classe = classe0;
      const cat = db.categories.find(c => c.id === classe.id_categorie);
      // seuls les types « cours » et « composition » entrent dans les calculs
      const types = db.types_evaluation.filter(t => t.id_categorie === cat.id && (t.code === 'cours' || t.code === 'compo')).sort((a, b) => a.ordre - b.ordre);
      const tCours = types.find(t => t.code === 'cours') || null, tCompo = types.find(t => t.code === 'compo') || null;
      const matIdx = new Map(db.matieres.map(m => [m.id, m]));
      const snap = (db.coef_snapshots || []).find(x => x.id_classe === classe.id && x.id_annee === +id_annee && x.id_periode === id_periode);
      const cms = db.classe_matieres.filter(cm => cm.id_classe === classe.id)
        .map(cm => ({ id: cm.id, id_matiere: cm.id_matiere, nom: matIdx.get(cm.id_matiere)?.nom || '?',
          coefficient: snap?.coefs?.[cm.id] ?? cm.coefficient, prevus: cm.types_prevus || {}, fige: snap?.coefs?.[cm.id] !== undefined }));
      const prevu = (cm, t) => cm.prevus[t.code] !== false;
      const noteIdx = _noteIndex();
      const evByType = new Map(types.map(t => [t.id, db.evaluations.find(e => e.id_classe === classe.id && e.id_annee === +id_annee && e.id_periode === id_periode && e.id_type_evaluation === t.id)]));
      const verrou = types.length > 0 && types.every(t => evByType.get(t.id)?.statut === 'verrouillee');
      const effectif = getEffectif(classe.id, id_annee);

      const eleves = effectif.map(({ inscription, eleve }) => {
        const matieres = {};
        let total_points = 0, total_coef = 0, nb_saisies = 0, attendu = 0;
        let sCours = 0, nCours = 0, sCompo = 0, cCompo = 0;
        cms.forEach(cm => {
          const values = {}; let cours = null, compo = null;
          types.forEach(t => {
            values[t.id] = null;
            if (!prevu(cm, t)) return;
            attendu++;
            const ev = evByType.get(t.id);
            const v = ev ? noteIdx.get(ev.id)?.get(cm.id + '|' + inscription.id) : undefined;
            if (v === undefined || v === null) return;
            values[t.id] = v; nb_saisies++;
            if (t === tCours) cours = v; else if (t === tCompo) compo = v;
          });
          if (cours !== null) { sCours += cours; nCours++; }
          if (compo !== null) { sCompo += FORMULES.compoPonderee(compo, cm.coefficient) * cm.coefficient; cCompo += cm.coefficient; }   // (compo × coef) puis ÷ Σ coef
          const moyenne = FORMULES.moyenneMatiere(cours, compo, cm.coefficient);
          matieres[cm.id] = { values, cours, compo, moyenne, rang: null, appreciation: moyenne === null ? '—' : appreciation(moyenne, cat.id) };
          if (moyenne !== null) { total_points += moyenne * cm.coefficient; total_coef += cm.coefficient; }
        });
        const moyCours = nCours ? sCours / nCours : null;                        // 3.2
        const moyCompo = cCompo ? sCompo / cCompo : null;                        // 3.1 / 3.2
        const moy_types = {}, totaux_types = {};
        types.forEach(t => { moy_types[t.id] = null; totaux_types[t.id] = 0; });
        if (tCours) { moy_types[tCours.id] = moyCours; totaux_types[tCours.id] = sCours; }              // total des notes de cours
        if (tCompo) { moy_types[tCompo.id] = moyCompo; totaux_types[tCompo.id] = sCompo; }              // total des (compo × coef)
        const moyenne_generale = FORMULES.moyenneGenerale(moyCours, moyCompo);   // 3.4
        const manquantes = attendu - nb_saisies;
        const statut = nb_saisies === 0 ? 'vide' : (manquantes === 0 && verrou ? 'definitif' : 'provisoire');
        return { id_inscription: inscription.id, inscription, eleve, matieres, total_points, total_coef, pts_types: totaux_types, totaux_types, moy_types, moy_cours: moyCours, moy_compo: moyCompo,
          moyenne_generale, rang: null, appreciation: appreciation(moyenne_generale, cat.id), nb_saisies, attendu, manquantes, complet: manquantes === 0 && nb_saisies > 0, statut };
      });

      // rangs : dans le niveau (classe) par défaut, ou dans chaque salle (Paramétrage → Configuration des bulletins)
      const parSalle = db.ecole?.rang_par === 'salle', cleGroupe = e => parSalle ? (e.inscription.id_salle || 0) : 0, groupes = new Map();
      eleves.forEach(e => { const g = cleGroupe(e); (groupes.get(g) || groupes.set(g, []).get(g)).push(e); });
      const rangs = getV => { const m = new Map(); groupes.forEach(l => _rangs(l.map(e => ({ id: e.id_inscription, v: getV(e) }))).forEach((r, id) => m.set(id, r))); return m; };
      cms.forEach(cm => {
        const r = rangs(e => e.matieres[cm.id].moyenne);
        eleves.forEach(e => { e.matieres[cm.id].rang = r.get(e.id_inscription) || null; });
      });
      const rg = rangs(e => e.moyenne_generale);
      eleves.forEach(e => { e.rang = rg.get(e.id_inscription) || null; e.id_salle = e.inscription.id_salle || null; e.effectif_rang = groupes.get(cleGroupe(e)).length; });

      const classes_notes = eleves.filter(e => e.moyenne_generale !== null);
      const moys = classes_notes.map(e => e.moyenne_generale);
      const moyenne_classe = moys.length ? moys.reduce((a, b) => a + b, 0) / moys.length : null;
      const parMatiere = cms.map(cm => {
        const vs = eleves.map(e => e.matieres[cm.id].moyenne).filter(v => v !== null);
        return { ...cm, moyenne_classe: vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null, nb_notes: vs.length };
      });
      const attendu = eleves.reduce((s, e) => s + e.attendu, 0);
      const saisi = eleves.reduce((s, e) => s + e.nb_saisies, 0);
      return { classe, categorie: cat, bareme: cat.bareme, seuil: cat.seuil, periode, types, matieres: cms, evaluations: Object.fromEntries([...evByType].map(([k, v]) => [k, v || null])),
        eleves, effectif: eleves.length, avec_resultat: classes_notes.length, verrouillee: verrou,
        incompletes: eleves.filter(e => e.manquantes > 0).length,
        moyenne_classe, max: moys.length ? Math.max(...moys) : null, min: moys.length ? Math.min(...moys) : null,
        admis: classes_notes.filter(e => round(e.moyenne_generale, 6) >= cat.seuil).length,
        parMatiere, saisie: { attendu, saisi, pct: attendu ? Math.round(saisi / attendu * 100) : 0 } };
    });
  }

  /**
   * Toutes les périodes de la catégorie + situation annuelle d'une classe.
   *   Primaire : (T1 + T2 + T3) / 3 · Secondaire : (S1 + S2) / 2  → moyenne des périodes de la catégorie.
   * Statut annuel « definitif » uniquement si TOUTES les périodes sont valides (complètes et verrouillées).
   */
  function calculerClasse(id_classe, id_annee) {
    return memo(`classe|${id_classe}|${id_annee}`, () => {
      const cl = getClasseById(id_classe); if (!cl) return null;
      const plist = getPeriodes(cl.id_categorie);
      const periodes = {};
      plist.forEach(p => { periodes[p.id] = calculerPeriode(id_classe, id_annee, p.id); });
      const first = Object.values(periodes)[0];
      if (!first) return null;
      const annuel = first.eleves.map(e => {
        const rows = plist.map(p => periodes[p.id].eleves.find(x => x.id_inscription === e.id_inscription));
        const moys = rows.map(r => r?.moyenne_generale).filter(v => v !== null && v !== undefined);
        const moyenne = moys.length ? moys.reduce((a, b) => a + b, 0) / moys.length : null;
        const complet = moys.length === plist.length && rows.every(r => r?.complet);
        const statut = !moys.length ? 'vide' : (complet && rows.every(r => r?.statut === 'definitif') ? 'definitif' : 'provisoire');
        return { id_inscription: e.id_inscription, eleve: e.eleve, moyenne, nb_periodes: moys.length, nb_attendu: plist.length, complet, statut, rang: null,
          appreciation: appreciation(moyenne, first.categorie.id), decision: decisionAnnuelle(moyenne, first.categorie.id) };
      });
      const parSalle = load().ecole?.rang_par === 'salle', groupes = new Map();
      annuel.forEach(a => { a.id_salle = first.eleves.find(x => x.id_inscription === a.id_inscription)?.inscription.id_salle || null; const g = parSalle ? (a.id_salle || 0) : 0; (groupes.get(g) || groupes.set(g, []).get(g)).push(a); });
      groupes.forEach(l => { const r = _rangs(l.map(a => ({ id: a.id_inscription, v: a.moyenne }))); l.forEach(a => { a.rang = r.get(a.id_inscription) || null; a.effectif_rang = l.length; }); });
      return { periodes, liste_periodes: plist, annuel, categorie: first.categorie, effectif: first.effectif };
    });
  }

  /** Situation d'un élève (bulletin) : période demandée + toutes les périodes de sa catégorie + situation annuelle */
  function getSituationEleve(id_inscription, id_periode) {
    const insc = getInscriptionById(id_inscription); if (!insc) return null;
    const res = calculerClasse(insc.id_classe, insc.id_annee); if (!res) return null;
    const pr = periodeDeClasse(insc.id_classe, id_periode); if (!pr) return null;
    const per = res.periodes[pr.id];
    const row = per.eleves.find(e => e.id_inscription === +id_inscription);
    if (!row) return null;
    const trimestres = res.liste_periodes.map(p => {
      const r = res.periodes[p.id].eleves.find(e => e.id_inscription === +id_inscription);
      return { periode: p, moyenne: r?.moyenne_generale ?? null, rang: r?.rang ?? null, appreciation: r?.appreciation ?? '—', effectif: r?.effectif_rang ?? res.periodes[p.id].effectif, statut: r?.statut || 'vide' };
    });
    const ann = res.annuel.find(a => a.id_inscription === +id_inscription);
    return { periode: pr, per, row, trimestres, annuel: ann, effectif: row.effectif_rang ?? per.effectif, categorie: res.categorie, salle: row.id_salle ? getSalleById(row.id_salle) : null };
  }

  /**
   * Répartition des moyennes par plages « ≥ x » (x = k × barème / 10) : Primaire (/10) ≥7, ≥6 … ≥0 · Collège / Lycée (/20) ≥14, ≥12 … ≥0.
   * items : [{ v: moyenne | null, sexe }] — retourne par plage : T (total), F (filles), pctT et pctF (en % de l'effectif / des filles).
   */
  function repartitionMoyennes(items, bareme) {
    const pas = bareme / 10, eff = { T: items.length, F: items.filter(x => x.sexe === 'F').length };
    const tx = (a, b) => (b ? a / b : null);
    const bornes = []; for (let b = 7; b >= 0; b--) bornes.push(b * pas);
    const tranches = bornes.map((min, k) => {
      const max = k === 0 ? Infinity : bornes[k - 1];
      const dans = items.filter(x => x.v !== null && x.v !== undefined && round(x.v, 6) >= min && round(x.v, 6) < max);
      const F = dans.filter(x => x.sexe === 'F').length;
      return { min, max: k === 0 ? null : max, label: '≥ ' + (Math.round(min * 100) / 100), T: dans.length, F, pctT: tx(dans.length, eff.T), pctF: tx(F, eff.F) };
    });
    return { tranches, effectif: eff };
  }

  /**
   * Statistiques d'une classe pour une période (reproduit « statistique » du classeur Excel) :
   * - par matière, sur les COMPOSITIONS : ont composé (note > 0), ont la moyenne (≥ seuil), taux
   * - globales : effectif, ont composé, ont la moyenne (moyenne générale ≥ seuil), taux de réussite
   * T = total, F = filles
   */
  function statistiquesClasse(id_classe, id_annee, id_periode, id_salle) {
    return memo(`stats|${id_classe}|${id_annee}|${id_periode}|${id_salle || ''}`, () => {
      const per = calculerPeriode(id_classe, id_annee, id_periode); if (!per) return null;
      const compo = per.types.find(t => t.code === 'compo') || per.types[per.types.length - 1];
      const seuil = per.seuil;
      const pair = (arr, f) => ({ T: arr.filter(f).length, F: arr.filter(f).filter(e => e.eleve.sexe === 'F').length });
      const base = id_salle ? per.eleves.filter(e => id_salle === 'aucune' ? !e.id_salle : e.id_salle === +id_salle) : per.eleves;
      const eff = pair(base, () => true);
      const tx = (a, b) => (b ? a / b : null);
      const aCompose = e => compo && e.pts_types[compo.id] > 0;
      const aMoy = e => e.moyenne_generale !== null && round(e.moyenne_generale, 6) >= seuil;
      const g = {
        effectif: eff,
        ont_compose: pair(base, aCompose),
        ont_moyenne: pair(base, aMoy)
      };
      g.pas_compose = { T: eff.T - g.ont_compose.T, F: eff.F - g.ont_compose.F };
      g.pas_moyenne = { T: eff.T - g.ont_moyenne.T, F: eff.F - g.ont_moyenne.F };
      g.taux = { T: tx(g.ont_moyenne.T, eff.T), F: tx(g.ont_moyenne.F, eff.F) };

      const matieres = per.matieres.map(cm => {
        const comp = e => { const v = compo ? e.matieres[cm.id].values[compo.id] : null; return v !== null && v !== undefined ? v : null; };
        const oc = pair(base, e => (comp(e) || 0) > 0);
        const om = pair(base, e => comp(e) !== null && round(comp(e), 6) >= seuil);
        return { id: cm.id, nom: cm.nom, ont_compose: oc, pas_compose: { T: eff.T - oc.T, F: eff.F - oc.F }, ont_moyenne: om,
          pas_moyenne: { T: eff.T - om.T, F: eff.F - om.F }, taux: { T: tx(om.T, eff.T), F: tx(om.F, eff.F) } };
      });

      // Répartition des moyennes générales par plages (≥ 7 … ≥ 0 sur 10 · ≥ 14 … ≥ 0 sur 20)
      const tranches = repartitionMoyennes(base.map(e => ({ v: e.moyenne_generale, sexe: e.eleve.sexe })), per.bareme).tranches;
      const vals = base.map(e => e.moyenne_generale).filter(v => v !== null);
      return { classe: per.classe, categorie: per.categorie, bareme: per.bareme, seuil, global: g, matieres, tranches, id_salle: id_salle || null,
        moyenne_classe: id_salle ? (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null) : per.moyenne_classe,
        max: id_salle ? (vals.length ? Math.max(...vals) : null) : per.max, min: id_salle ? (vals.length ? Math.min(...vals) : null) : per.min };
    });
  }

  /**
   * Statistiques de l'ANNÉE d'une classe (moyennes annuelles = moyenne des périodes de la catégorie) : même structure que statistiquesClasse
   * (effectif, ont composé, ont / n'ont pas la moyenne, tranches). « Ont composé » = au moins une composition > 0 sur l'année.
   */
  function statistiquesAnnuelles(id_classe, id_annee, id_salle) {
    return memo(`statsAn|${id_classe}|${id_annee}|${id_salle || ''}`, () => {
      const calc = calculerClasse(id_classe, id_annee); if (!calc) return null;
      const cat = calc.categorie, seuil = cat.seuil;
      const tCompo = Object.values(calc.periodes)[0].types.find(t => t.code === 'compo');
      const L = calc.annuel.filter(a => !id_salle || (id_salle === 'aucune' ? !a.id_salle : a.id_salle === +id_salle)).map(a => ({ eleve: a.eleve, v: a.moyenne,
        compose: !!tCompo && calc.liste_periodes.some(p => (calc.periodes[p.id].eleves.find(x => x.id_inscription === a.id_inscription)?.totaux_types[tCompo.id] || 0) > 0) }));
      const pair = f => ({ T: L.filter(f).length, F: L.filter(f).filter(x => x.eleve.sexe === 'F').length });
      const eff = pair(() => true), oc = pair(x => x.compose), om = pair(x => x.v !== null && round(x.v, 6) >= seuil);
      const global = { effectif: eff, ont_compose: oc, ont_moyenne: om, pas_compose: { T: eff.T - oc.T, F: eff.F - oc.F }, pas_moyenne: { T: eff.T - om.T, F: eff.F - om.F },
        taux: { T: eff.T ? om.T / eff.T : null, F: eff.F ? om.F / eff.F : null } };
      const vals = L.map(x => x.v).filter(v => v !== null);
      return { classe: calc.periodes[calc.liste_periodes[0].id].classe, categorie: cat, bareme: cat.bareme, seuil, global,
        tranches: repartitionMoyennes(L.map(x => ({ v: x.v, sexe: x.eleve.sexe })), cat.bareme).tranches,
        moyenne_classe: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, max: vals.length ? Math.max(...vals) : null, min: vals.length ? Math.min(...vals) : null };
    });
  }

  /** Vue d'ensemble de l'année : toutes les classes, filtrable par catégorie */
  function resumeAnnee(id_annee, id_periode, id_categorie = null) {
    return memo(`resume|${id_annee}|${id_periode}|${id_categorie}`, () => {
      const classes = getClasses(id_annee).filter(c => !id_categorie || c.id_categorie === +id_categorie);
      return classes.map(cl => {
        const per = calculerPeriode(cl.id, id_annee, id_periode);
        const st = statistiquesClasse(cl.id, id_annee, id_periode);
        return { classe: cl, categorie: per.categorie, per, stats: st };
      });
    });
  }

  /** Indicateurs du tableau de bord (valeurs normalisées en % du barème pour comparer les niveaux) */
  function indicateursDashboard(id_annee, id_periode, id_categorie = null) {
    return memo(`dash|${id_annee}|${id_periode}|${id_categorie}`, () => {
      const db = load();
      const classes = getClasses(id_annee).filter(c => !id_categorie || c.id_categorie === +id_categorie);
      const pct = (v, b) => v === null || v === undefined ? null : v / b * 100;
      const rows = classes.map(cl => {
        const res = calculerClasse(cl.id, id_annee);
        const per = res.periodes[periodeDeClasse(cl.id, id_periode).id];
        return { classe: cl, categorie: res.categorie, res, per };
      });
      const eff = { total: 0, M: 0, F: 0, parCategorie: {} };
      rows.forEach(r => r.per.eleves.forEach(e => {
        eff.total++; eff[e.eleve.sexe === 'F' ? 'F' : 'M']++;
        eff.parCategorie[r.categorie.nom] = (eff.parCategorie[r.categorie.nom] || 0) + 1;
      }));
      const classesStats = rows.map(r => ({
        id: r.classe.id, nom: r.classe.nom, categorie: r.categorie.nom, bareme: r.per.bareme, effectif: r.per.effectif, avec_resultat: r.per.avec_resultat,
        moyenne: r.per.moyenne_classe, pct: pct(r.per.moyenne_classe, r.per.bareme),
        admis: r.per.admis, taux: r.per.avec_resultat ? r.per.admis / r.per.avec_resultat * 100 : null, saisie: r.per.saisie.pct
      }));
      // performance par matière (nom de matière, % du barème, toutes classes confondues)
      const mat = new Map();
      rows.forEach(r => r.per.parMatiere.forEach(m => {
        if (m.moyenne_classe === null) return;
        const o = mat.get(m.nom) || { nom: m.nom, somme: 0, n: 0 };
        o.somme += pct(m.moyenne_classe, r.per.bareme) * m.nb_notes; o.n += m.nb_notes; mat.set(m.nom, o);
      }));
      const matieres = [...mat.values()].map(o => ({ nom: o.nom, pct: o.somme / o.n })).sort((a, b) => b.pct - a.pct);
      // évolution par période
      const evolution = getPeriodesParNumero(id_categorie, id_annee).map(p => {
        let s = 0, n = 0, adm = 0, tot = 0;
        rows.forEach(r => { const pp = Object.values(r.res.periodes).find(x => x.periode.numero === p.numero); if (!pp) return; pp.eleves.forEach(e => {
          if (e.moyenne_generale === null) return; s += pct(e.moyenne_generale, pp.bareme); n++; tot++; if (round(e.moyenne_generale, 6) >= pp.seuil) adm++; }); });
        return { periode: p, pct: n ? s / n : null, taux: tot ? adm / tot * 100 : null, n };
      });
      // meilleurs élèves (en % du barème)
      const tops = [];
      rows.forEach(r => r.per.eleves.forEach(e => { if (e.moyenne_generale !== null && e.rang === 1) tops.push({ eleve: e.eleve, classe: r.classe.nom, id_inscription: e.id_inscription, moyenne: e.moyenne_generale, bareme: r.per.bareme, pct: pct(e.moyenne_generale, r.per.bareme) }); }));
      tops.sort((a, b) => a.classe.localeCompare(b.classe, "fr", { numeric: true }));
      // mentions
      const mentions = {};
      rows.forEach(r => r.per.eleves.forEach(e => { if (e.moyenne_generale !== null) mentions[e.appreciation] = (mentions[e.appreciation] || 0) + 1; }));
      const tot = classesStats.reduce((a, c) => a + c.avec_resultat, 0), adm = classesStats.reduce((a, c) => a + c.admis, 0);
      const moyPct = (() => { const v = classesStats.filter(c => c.pct !== null); return v.length ? v.reduce((a, c) => a + c.pct * c.avec_resultat, 0) / (v.reduce((a, c) => a + c.avec_resultat, 0) || 1) : null; })();
      const saisieAtt = rows.reduce((a, r) => a + r.per.saisie.attendu, 0), saisieOk = rows.reduce((a, r) => a + r.per.saisie.saisi, 0);
      return { effectifs: eff, classes: classesStats, matieres, evolution, tops, mentions,
        taux: tot ? adm / tot * 100 : null, moyennePct: moyPct, avec_resultat: tot, admis: adm,
        saisie: saisieAtt ? Math.round(saisieOk / saisieAtt * 100) : 0 };
    });
  }

  /* ══════════════════════════════════════════════════
     EXPORTS
  ══════════════════════════════════════════════════ */
  function exportJSON() { _download(new Blob([_ser(load(), true)], { type: 'application/json' }), `ibkschool_${new Date().toISOString().slice(0, 10)}.json`); }
  function exportCSV(data, filename) {
    if (!data || !data.length) return;
    const keys = Object.keys(data[0]);
    const cell = v => { const s = String(v ?? ''); return /[";\n,]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = [keys.join(';'), ...data.map(row => keys.map(k => cell(row[k])).join(';'))].join('\r\n');
    _download(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }), filename + '.csv');
  }
  /** Téléchargement générique (Excel .xls / Word .doc en HTML, etc.) */
  function download(content, filename, mime) { _download(new Blob([content], { type: mime || 'application/octet-stream' }), filename); }

  const API = {
    /* Persistance */
    load, save, reset, exportJSON,
    /** Base complète sérialisée (sauvegarde avant mise à jour de l’application de bureau) */
    serialiser: () => _ser(load(), true), exportCSV, exportToTxt, importFromFile, download, migrate,
    openFileHandle, restoreFileHandle, reconnectFile, readFromFile, syncToFile, onChange,
    ouvrirAutreBase, getConflitBase, resoudreConflitBase, verifierFichier, etatFichierLie, memoriserPoignee, lirePoignee, infoPortable,
    get linked() { return !!_fileHandle; },
    get fileHandle() { return _fileHandle; },
    get pendingWrite() { return _pendingWrite; },
    get version() { return SCHEMA_VERSION; },
    get revision() { return _rev; },
    /* École / Années / Catégories / Périodes */
    getDocumentsDelivres, ajouterDocumentDelivre,
    getEcole, updateEcole, ecoleId, accesAutorise, defaultModele,
    getAnnees, getAnneeActive, getAnneeById, createAnnee, updateAnnee, deleteAnnee,
    reconduireConfiguration, apercuReconduction, getReconductions, elementsReconduction, ELEMENTS_RECONDUCTION,
    getCategories, getCategorieById, getCategorieDeClasse, createCategorie, updateCategorie, deleteCategorie,
    getPeriodes, getPeriodeById, periodeDeClasse, getPeriodesParNumero, situationLabel, createPeriode, updatePeriode, deletePeriode,
    /* Classes */
    getClasses, getClasseById, createClasse, updateClasse, deleteClasse,
    /* Élèves & inscriptions */
    getEleves, getEleveById, getEleveByMatricule, createEleve, updateEleve, archiverEleve, restaurerEleve, associerPhotos,
    getInscriptions, getInscriptionById, getInscriptionEleve, getEffectif, getNbInscrits, createInscription, updateInscription,
    terminerConfiguration, etablissementConfigure, MODELES_STRUCTURE, reinitialiserCommercial,
    estSuperAdmin, estProprietaire, verifierCleLicence, getLicences, getArchivesLicences, licencesRestantes, ajouterCleLicence, modifierCleLicence, supprimerCleLicence,
    desactiverCleLicence, reactiverCleLicence, revoquerCleLicence, etatLicence, STATUTS_LICENCE, getHistoriqueNotes,
    annulerInscription, getInscriptionsAnnulees, corrigerDeclaration, analyseRetours, getDoublonsInscriptions, STATUTS_INSCRIPTION,
    dossierReinscription, reinscrire, reinscrireRetour, transfererEleve, elevesAReinscrire, elevesRetour, getDeclarations, getAnneePrecedente, optionsReinscription, setOptionsEtablissement,
    RESULTATS_DECLARES, LIB_RESULTATS, classesSuivantes, classesMemeNiveau,
    getSalles, getSalleById, getEffectifSalle, createSalle, updateSalle, supprimerSalle, changerSalle, inscrireEleveExterne, ajouterAntecedent, setClassesExamen, rechercherEleves, seuilPassage,
    getPassages, getPassageById, peutValiderPassage, getAnneeSuivante, classeSuivante, preparerPassages, creerPassageManuel, modifierPassage, validerPassage, refuserPassage, getParcoursEleve,
    /* Matières */
    getMatieres, getMatiereById, createMatiere, updateMatiere, deleteMatiere,
    getClasseMatieres, getClasseMatiereById, getHistoriqueCoefficients, createClasseMatiere, affecterMatiere, updateClasseMatiere, deleteClasseMatiere, setAffectationsClasse,
    /* Types éval, évaluations, notes */
    getTypesEval, getTypeEvalById, createTypeEval, updateTypeEval, deleteTypeEval,
    getEvaluations, getEvaluationById, findEvaluation, getOrCreateEvaluation, setEvaluationStatut, deleteEvaluation,
    getNotes, getNotesMap, saveNotes, deleteNote,
    /* Admins, journal, sauvegardes */
    getAdmins, getAdminById, getAdminByUser, createAdmin, updateAdmin, supprimerAdmin, changerMonMotDePasse, loginAttempt, nomCompte, peutGererCompte,
    rolesAttribuables, peutModifierRole, ACTIONS_PERM: ACTIONS,
    getConfigBulletin, getConfigBulletinNiveau, setConfigBulletin, ELEMENTS_BULLETIN, getAbsences, setAbsences,
    getJournal, addJournal, viderJournal, _reinitialiserPourTests,
    getSauvegardes, creerSauvegarde, restaurerSauvegarde,
    /* Calculs */
    appreciation, decisionAnnuelle, FORMULES, rangLabel, round, DECISIONS, REFERENCE_SECONDAIRE, defaultDecisions, estPrimaire,
    calculerPeriode, calculerClasse, getSituationEleve, statistiquesClasse, statistiquesAnnuelles, repartitionMoyennes, resumeAnnee, indicateursDashboard
  };
  API.setSession = setSession; API.getSession = getSession; API.peut = peut; API.peutRole = peutRole; API.exiger = exiger;
  API.getRoles = getRoles; API.getRole = getRole; API.getPermissions = getPermissions; API.createRole = createRole; API.updateRole = updateRole; API.deleteRole = deleteRole;
  API.PERM_LIBELLES = PERM_LIBELLES; API.idPerm = idPerm;
  Object.assign(API, { getAnneeVue, setAnneeVue, consultationSeule, onAnneeChange, getValidationResultats, statutResultats, getValidationsResultats, validerResultatsDefinitifs, rouvrirResultats, classementTop,
    initStockage, creerSauvegardeDurable, getSauvegardesDurables, lireSauvegardeDurable, restaurerSauvegardeDurable, reinitialiser, texteSauvegarde, infoStockage });

  /* ── CONTRÔLE D'ACCÈS : chaque opération qui modifie des données exige la permission correspondante (voir PERMISSIONS) ── */
  const GARDES = {
    createEleve: 'eleves.creer', updateEleve: 'eleves.modifier', archiverEleve: 'eleves.supprimer', restaurerEleve: 'eleves.supprimer', associerPhotos: 'eleves.modifier',
    ouvrirAutreBase: 'sauvegardes.modifier', resoudreConflitBase: 'sauvegardes.modifier',
    createClasse: 'classes.creer', updateClasse: 'classes.modifier', deleteClasse: 'classes.supprimer', setClassesExamen: 'classes.modifier',
    createSalle: 'classes.creer', updateSalle: 'classes.modifier', supprimerSalle: 'classes.supprimer', changerSalle: 'inscriptions.modifier',
    reinscrireRetour: 'inscriptions.creer', setOptionsEtablissement: 'ecole.modifier',
    getHistoriqueNotes: 'notes.voir',
    annulerInscription: 'inscriptions.supprimer', corrigerDeclaration: 'passages.modifier', analyseRetours: 'rapports.voir',
    reinscrire: 'inscriptions.creer', transfererEleve: 'inscriptions.modifier', inscrireEleveExterne: 'inscriptions.creer', ajouterAntecedent: 'eleves.modifier',
    createInscription: 'inscriptions.creer', updateInscription: 'inscriptions.modifier',
    preparerPassages: 'passages.creer', creerPassageManuel: 'passages.creer', modifierPassage: 'passages.modifier', validerPassage: 'passages.valider', refuserPassage: 'passages.valider',
    createMatiere: 'matieres.creer', updateMatiere: 'matieres.modifier', deleteMatiere: 'matieres.supprimer',
    createClasseMatiere: 'affectations.creer', affecterMatiere: 'affectations.creer', updateClasseMatiere: 'affectations.modifier', deleteClasseMatiere: 'affectations.supprimer', setAffectationsClasse: 'affectations.modifier',
    createTypeEval: 'configuration.creer', updateTypeEval: 'configuration.modifier', deleteTypeEval: 'configuration.supprimer',
    createCategorie: 'configuration.creer', updateCategorie: 'configuration.modifier', deleteCategorie: 'configuration.supprimer',
    createPeriode: 'configuration.creer', updatePeriode: 'configuration.modifier', deletePeriode: 'configuration.supprimer',
    updateEcole: 'ecole.modifier', setConfigBulletin: 'ecole.modifier', terminerConfiguration: 'ecole.modifier',
    createAnnee: 'annees.creer', updateAnnee: 'annees.modifier', deleteAnnee: 'annees.supprimer', reconduireConfiguration: 'annees.creer',
    getOrCreateEvaluation: 'notes.creer', deleteNote: 'notes.supprimer', deleteEvaluation: 'evaluations.modifier', setAbsences: 'notes.creer',
    creerSauvegarde: 'sauvegardes.creer', restaurerSauvegarde: 'sauvegardes.modifier', importFromFile: 'sauvegardes.modifier',
    ajouterDocumentDelivre: 'documents.creer', getJournal: 'journal.voir'
    // createAdmin, updateAdmin, supprimerAdmin, rôles et saveNotes : contrôles détaillés (hiérarchie, anti-élévation, créer / modifier / supprimer) dans leur code
  };
  Object.entries(GARDES).forEach(([nom, perm]) => { const f = API[nom]; if (typeof f !== 'function') throw new Error('Garde sur une fonction absente : ' + nom); API[nom] = (...a) => { exiger(perm); return f(...a); }; });
  { const f = API.setEvaluationStatut; API.setEvaluationStatut = (id, statut, ...r) => { exiger(statut === 'verrouillee' ? 'notes.valider' : 'evaluations.modifier'); return f(id, statut, ...r); }; }
  { const f = API.reset; API.reset = (...a) => { exiger('systeme.supprimer'); return f(...a); }; }
  return API;
})();
/* ═══════════════════════════════════════════════════════════
   IBK SCHOOL — MOTEUR DE DONNÉES  (schéma v2.0)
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
═══════════════════════════════════════════════════════════ */

const DB = (() => {
  const REGISTRE_KEY   = 'ibkschool_registry';       // liste des établissements (id, nom, clé de stockage)
  const ECOLE_KEY      = 'ibkschool_ecole';          // établissement actif de l'onglet (sessionStorage) / dernier utilisé (localStorage)
  let LS_KEY           = 'ibkschool_db';             // base de l'établissement actif — chaque établissement a SA clé : aucune donnée partagée
  let LS_BACKUP_KEY    = 'ibkschool_db_backup_v1';
  let FILE_NAME        = 'database.txt';
  let ECOLE_ID         = 1;
  let HANDLE_KEY       = 'main';
  const SCHEMA_VERSION = '2.3';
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

  /** Modèle des documents (bulletins, rapports, fiches) — personnalisable par établissement dans Paramétrage → Modèles de documents.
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
  /** Profil de l'établissement historique de l'application (République de Guinée) — appliqué UNIQUEMENT à sa base d'origine */
  const profilHistorique = () => ({
    ...defaultModele(), republique: 'RÉPUBLIQUE DE GUINÉE', devise_pays: 'Travail - Justice - Solidarité', pays_court: 'Guinée',
    drapeau: ['#ce1126', '#fcd116', '#009460'], afficher_drapeau: true,
    mention_nb: 'Toute modification, rature ou falsification sur le bulletin la rend invalide et entraîne des sanctions disciplinaires.'
  });

  /** Décisions annuelles de référence (à confirmer par la direction) — modifiables dans Paramétrage → Catégories */
  const DECISIONS = {
    passage:          'Passage en classe supérieure',
    passage_revision: 'Passage avec cours de révision obligatoires',
    redoublement:     'Redoublement',
    transfert:        'Transfert',
    changement_classe:'Changement de classe',
    sortie:           'Fin de cycle'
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
  function _buildSeed() {
    const now = new Date().toISOString();
    const rng = (seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; })(20252026);

    const categories = [
      { id: 1, nom: 'Primaire', bareme: 10, seuil: 5,  appreciations: defaultScale(10), decisions: defaultDecisions(10), bareme_valide: true },
      { id: 2, nom: 'Collège',  bareme: 20, seuil: 10, appreciations: defaultScale(20), decisions: defaultDecisions(20), bareme_valide: false },
      { id: 3, nom: 'Lycée',    bareme: 20, seuil: 10, appreciations: defaultScale(20), decisions: defaultDecisions(20), bareme_valide: false }
    ];
    const types = [...defaultTypes(1, 1), ...defaultTypes(2, 3), ...defaultTypes(3, 5)];

    const classes = [
      { id: 1,  id_annee: 2, id_categorie: 1, nom: '1ère Année',  capacite: 40 },
      { id: 2,  id_annee: 2, id_categorie: 1, nom: '2ème Année',  capacite: 40 },
      { id: 3,  id_annee: 2, id_categorie: 1, nom: '3ème Année',  capacite: 40 },
      { id: 4,  id_annee: 2, id_categorie: 1, nom: '4ème Année',  capacite: 40 },
      { id: 5,  id_annee: 2, id_categorie: 1, nom: '5ème Année',  capacite: 40 },
      { id: 6,  id_annee: 2, id_categorie: 1, nom: '6ème Année',  capacite: 50 },
      { id: 7,  id_annee: 2, id_categorie: 2, nom: '7ème Année',  capacite: 45 },
      { id: 8,  id_annee: 2, id_categorie: 2, nom: '8ème Année',  capacite: 45 },
      { id: 9,  id_annee: 2, id_categorie: 2, nom: '9ème Année',  capacite: 45 },
      { id: 10, id_annee: 2, id_categorie: 2, nom: '10ème Année', capacite: 45 },
      { id: 11, id_annee: 2, id_categorie: 3, nom: '11ème Année', capacite: 50 },
      { id: 12, id_annee: 2, id_categorie: 3, nom: '12ème Année', capacite: 50 }
    ];

    const matNames = ['Dictée et Questions', 'Lecture', 'Expression Écrite', 'Calcul Écrit', 'Science', 'Chant', 'Dessin', 'ECM',
      'Histoire', 'Géographie', 'Mathématiques', 'Français', 'Anglais', 'Physique', 'Chimie', 'Biologie', 'Éducation Physique', 'Informatique'];
    const matieres = matNames.map((nom, i) => ({ id: i + 1, nom, bareme: i < 10 ? 10 : 20 }));
    const M = nom => matieres.find(m => m.nom === nom).id;

    // Primaire : 10 matières coef 1 (total coef = 10, comme la fiche de notes IBK)
    const primaire = ['Dictée et Questions', 'Lecture', 'Expression Écrite', 'Calcul Écrit', 'Science', 'Chant', 'Dessin', 'ECM', 'Histoire', 'Géographie']
      .map(n => [n, 1]);
    const college = [['Mathématiques', 3], ['Français', 3], ['Anglais', 2], ['Physique', 2], ['Chimie', 1], ['Biologie', 2],
      ['Histoire', 2], ['Géographie', 2], ['ECM', 1], ['Éducation Physique', 1]];
    const lycee = [['Mathématiques', 4], ['Français', 3], ['Physique', 3], ['Chimie', 2], ['Biologie', 2], ['Anglais', 2],
      ['Histoire', 2], ['Géographie', 2], ['ECM', 1], ['Informatique', 1]];
    const classe_matieres = [];
    classes.forEach(cl => {
      const list = cl.id_categorie === 1 ? primaire : cl.id_categorie === 2 ? college : lycee;
      const bareme = categories.find(c => c.id === cl.id_categorie).bareme;
      list.forEach(([nom, coefficient]) => classe_matieres.push({ id: classe_matieres.length + 1, id_classe: cl.id, id_matiere: M(nom), coefficient, bareme,
        types_prevus: { cours: true, compo: true }, historique: [{ coefficient, date: now, motif: 'Initial' }] }));
    });

    const mk = (id, prenom, nom, sexe, ddn, lieu, parent, adresse) => ({
      id, matricule: `IBK-2025-${String(id).padStart(3, '0')}`, prenom, nom, sexe, date_naissance: ddn, lieu_naissance: lieu,
      photo: null, nom_parent: parent, telephone_parent: `+224 621 100 ${String(id).padStart(3, '0')}`, adresse, actif: 1, date_creation: '2025-10-01T00:00:00Z'
    });
    const eleves = [
      mk(1, 'Aïcha', 'Diane', 'F', '2010-03-15', 'Conakry', 'Mamadou Diane', 'Dixinn'),
      mk(2, 'Mamadou', 'Barry', 'M', '2010-07-22', 'Kindia', 'Ibrahima Barry', 'Ratoma'),
      mk(3, 'Fatoumata', 'Diallo', 'F', '2009-11-08', 'Labé', 'Oumar Diallo', 'Matam'),
      mk(4, 'Oumar', 'Sylla', 'M', '2009-05-30', 'Conakry', 'Abdoulaye Sylla', 'Kaloum'),
      mk(5, 'Mariama', 'Condé', 'F', '2011-01-14', 'Kankan', 'Sekou Condé', 'Ratoma'),
      mk(6, 'Ibrahima', 'Kouyaté', 'M', '2008-09-19', 'Conakry', 'Lamine Kouyaté', 'Dixinn'),
      mk(7, 'Kadiatou', 'Touré', 'F', '2008-12-03', 'Forécariah', 'Alpha Touré', 'Matam'),
      mk(8, 'Souleymane', 'Camara', 'M', '2007-06-25', 'Boké', 'Ibrahima Camara', 'Kaloum')
    ];
    const inscriptions = [
      { id_eleve: 1, id_classe: 8 }, { id_eleve: 2, id_classe: 8 }, { id_eleve: 3, id_classe: 8 }, { id_eleve: 4, id_classe: 9 },
      { id_eleve: 5, id_classe: 7 }, { id_eleve: 6, id_classe: 10 }, { id_eleve: 7, id_classe: 10 }, { id_eleve: 8, id_classe: 11 }
    ];
    // Élèves du primaire (démonstration)
    const prim = [
      ['Aminata', 'Soumah', 'F'], ['Ousmane', 'Camara', 'M'], ['Fanta', 'Kaba', 'F'], ['Mamadou', 'Bah', 'M'],
      ['Mariame', 'Bangoura', 'F'], ['Sekou', 'Traoré', 'M'], ['Hawa', 'Cissé', 'F'], ['Ibrahima', 'Fofana', 'M']
    ];
    [4, 6].forEach(cid => prim.forEach(([p, n, s], k) => {
      const id = eleves.length + 1;
      eleves.push(mk(id, p, n, s, `${cid === 4 ? 2015 : 2013}-0${1 + k}-1${k}`, 'Conakry', `Parent ${n}`, 'Dixinn-Centre I'));
      inscriptions.push({ id_eleve: id, id_classe: cid });
    }));
    inscriptions.forEach((i, k) => Object.assign(i, { id: k + 1, id_annee: 2, date_inscription: '2025-10-01T00:00:00Z', statut: 'inscrit' }));

    // Évaluations + notes (T1 verrouillé, T2 ouvert) — niveau de chaque élève fixé pour rester cohérent
    const evaluations = [], notes = [];
    const niveau = {}; eleves.forEach(e => niveau[e.id] = 0.38 + rng() * 0.5);
    const classesAvecEleves = [...new Set(inscriptions.map(i => i.id_classe))];
    [1, 2].forEach(p => classesAvecEleves.forEach(cid => {
      const cl = classes.find(c => c.id === cid); const cat = categories.find(c => c.id === cl.id_categorie);
      const pid = estPrimaire(cat) ? p : p + 3;      // collège / lycée : semestres (ids 4-5)
      types.filter(t => t.id_categorie === cat.id).forEach(t => {
        const ev = { id: evaluations.length + 1, id_classe: cid, id_annee: 2, id_periode: pid, id_type_evaluation: t.id,
          statut: p === 1 ? 'verrouillee' : 'ouverte', date_creation: now };
        evaluations.push(ev);
        const step = cat.bareme === 10 ? 0.25 : 0.5;
        inscriptions.filter(i => i.id_classe === cid).forEach(i => classe_matieres.filter(cm => cm.id_classe === cid).forEach(cm => {
          let v = (niveau[i.id_eleve] + (rng() - 0.5) * 0.35) * cat.bareme;
          v = Math.max(0, Math.min(cat.bareme, Math.round(v / step) * step));
          notes.push({ id: notes.length + 1, id_evaluation: ev.id, id_classe_matiere: cm.id, id_inscription: i.id, valeur: v, date_saisie: now, date_modification: now });
        }));
      });
    }));

    return {
      _version: SCHEMA_VERSION,
      _created: now,
      ecole: {
        id: 1, nom: 'Groupe Scolaire Ibrahima Baba Kake', code_ecole: 'IBK-DIXINN-001', sigle: 'IBK', devise: 'GNF', logo: null,
        email: 'gsibrahimababakake@gmail.com', telephone: '(+224) 624-24-56-24 / 624-39-68-84',
        adresse: 'Dixinn-Centre I', quartier: 'Dixinn', ville: 'Conakry', pays: 'Guinée', region: 'Conakry', prefecture: 'Dixinn',
        type_etablissement: 'Primaire-Collège-Lycée',
        ministere: 'MEPU-A', ire: 'IRE/CONAKRY', dce: 'DCE/ DIXINN', dsse: 'DSSE : DIXINN', quartier_entete: 'QUARTIER : DIXINN-CENTRE 1',
        directeur_etudes: 'M. Souleymane SOUMAH', directeur_general: 'M. Leonard SOUMAH', passage_valideurs: ['superadmin', 'directeur'], modele: profilHistorique()
      },
      admins: [
        { id: 1, nom: 'Soumah', prenom: 'Souleymane', tel: '+224 620 000 001', email: 'admin@ibkschool.gn', utilisateur: 'admin', mot_de_passe: 'admin123', role: 'superadmin', actif: 1, tentatives: 0, bloque_jusqu: null, date_creation: now },
        { id: 2, nom: 'Soumah', prenom: 'Leonard', tel: '+224 624 396 384', email: 'directeur@ibkschool.gn', utilisateur: 'directeur', mot_de_passe: 'dir123', role: 'directeur', actif: 1, tentatives: 0, bloque_jusqu: null, date_creation: now }
      ],
      annees_scolaires: [
        { id: 1, annee: '2024-2025', date_debut: '2024-10-01', date_fin: '2025-07-31', statut: 'cloturee', date_creation: '2024-09-01T00:00:00.000Z' },
        { id: 2, annee: '2025-2026', date_debut: '2025-10-01', date_fin: '2026-07-31', statut: 'ouverte',  date_creation: '2025-09-01T00:00:00.000Z' }
      ],
      categories, periodes: defaultPeriodes(categories), types_evaluation: types, coef_snapshots: [],
      classes, eleves, inscriptions, passages: [],
      matieres, classe_matieres, evaluations, notes,
      journal: [
        { id: 1, id_admin: 1, action: 'LOGIN',  module: 'AUTH',  description: 'Connexion réussie', ip: '—', date: now },
        { id: 2, id_admin: 1, action: 'CREATE', module: 'ELEVE', description: 'Données initiales chargées', ip: '—', date: now }
      ],
      sauvegardes: [],
      _seq: {}
    };
  }

  /* ══════════════════════════════════════════════════
     MIGRATION  v1 (semestres, notes_cours/compo) → v2
  ══════════════════════════════════════════════════ */
  function buildSeed() { const d = _buildSeed(); ensureSnapshots(d); ensureRoles(d); return d; }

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
    db.ecole.modele = { ...(db.ecole.modele ? defaultModele() : profilHistorique()), ...(db.ecole.modele || {}) };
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

    // En-tête officiel de l'école (valeurs par défaut sans écraser les personnalisations)
    const e = db.ecole = db.ecole || {};
    if (!e.ire) e.ire = 'IRE/CONAKRY';
    if (!e.dce) e.dce = 'DCE/ DIXINN';
    if (!e.dsse) e.dsse = 'DSSE : DIXINN';
    if (!e.quartier_entete) e.quartier_entete = 'QUARTIER : DIXINN-CENTRE 1';
    if (!e.ministere || /MEFU/.test(e.ministere)) e.ministere = 'MEPU-A';
    if (e.email === 'g.ibrahimababakake@gmail.com') e.email = 'gsibrahimababakake@gmail.com';
    if (e.telephone === '(+224) 624-24-56-24 / 624-39-63-84') e.telephone = '(+224) 624-24-56-24 / 624-39-68-84';

    migrate21(db);
    migrate22(db);
    ensureRoles(db);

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
  function _emit() {
    if (_emitScheduled) return;
    _emitScheduled = true;
    setTimeout(() => {
      _emitScheduled = false;
      _listeners.forEach(fn => { try { fn(); } catch (e) { console.error('[IBK] listener', e); } });
    }, 0);
  }
  /** S'abonner aux modifications de données. Retourne la fonction de désabonnement. */
  function onChange(fn) { _listeners.add(fn); return () => _listeners.delete(fn); }

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('storage', e => {
      if (e.key === LS_KEY) { _cache = null; _touch(); _emit(); }
    });
  }

  /**
   * Sérialisation : les notes (de loin la plus grosse table) sont stockées sous forme de tableaux [id, évaluation, matière de classe, inscription, valeur].
   * lisible = true → le reste du document est indenté (database.txt, exports). _unpack() relit les deux formats (anciennes bases comprises).
   */
  function _ser(db, lisible) {
    const { notes, ...rest } = db;
    const nc = JSON.stringify((notes || []).map(n => [n.id, n.id_evaluation, n.id_classe_matiere, n.id_inscription, n.valeur]));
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
        if (db.ecole && !db.ecole.modele) db.ecole.modele = ECOLE_ID === 1 ? profilHistorique() : defaultModele();
        if (db.ecole && !Array.isArray(db.ecole.passage_valideurs)) db.ecole.passage_valideurs = ['superadmin', 'directeur'];
        if (db._version !== SCHEMA_VERSION) {
          try { localStorage.setItem(LS_BACKUP_KEY, raw); } catch { /* quota */ }
          db = migrate(db);
        }
      } catch { db = buildSeed(); }
    }
    _cache = db;
    _touch();
    try { localStorage.setItem(LS_KEY, _ser(db)); } catch { /* quota */ }
    _syncNomRegistre();
    if (!raw) _scheduleFileWrite();
    return _cache;
  }

  function save(db) {
    if (db && db !== _cache) _cache = migrate(db);
    _cache._saved_at = new Date().toISOString();
    _touch();
    try {
      localStorage.setItem(LS_KEY, _ser(_cache));
      _storageFull = false;
    } catch (e) {
      if (!_storageFull) {
        _storageFull = true;
        console.warn('[IBK] localStorage plein :', e.message);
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
    try {
      const writable = await _fileHandle.createWritable();
      await writable.write(_ser(_cache, true));
      await writable.close();
      _pendingWrite = false;
      _updateSyncIndicator(true);
    } catch (e) {
      console.warn('[IBK] Écriture database.txt échouée:', e.message);
      _updateSyncIndicator(false, e.message);
    }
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
    try { const d = await _idb(); await new Promise((res, rej) => { const t = d.transaction('handles', 'readwrite'); t.objectStore('handles').put(h, HANDLE_KEY); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch (e) { console.warn('[IBK] mémorisation du fichier:', e.message); }
  }
  async function _loadHandle() {
    try { const d = await _idb(); return await new Promise((res, rej) => { const q = d.transaction('handles').objectStore('handles').get(HANDLE_KEY); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); } catch { return null; }
  }

  /** Le plus récent gagne : fichier → application, ou application → fichier. */
  async function _syncFromFile() {
    load();
    let fileDb = null;
    try {
      const txt = await (await _fileHandle.getFile()).text();
      if (txt && txt.trim().startsWith('{')) fileDb = _unpack(JSON.parse(txt));
    } catch { /* fichier vide ou illisible */ }
    if (fileDb && (fileDb._saved_at || '') > (_cache._saved_at || '')) {
      _cache = migrate(fileDb);
      try { localStorage.setItem(LS_KEY, _ser(_cache)); } catch { /* quota */ }
      _touch(); _emit();
      return 'file';
    }
    await _writeToFile();
    return 'app';
  }

  async function openFileHandle() {
    if (!window.showSaveFilePicker) return false;
    try {
      _fileHandle = await window.showSaveFilePicker({
        suggestedName: FILE_NAME,
        types: [{ description: 'Base de données IBK School', accept: { 'text/plain': ['.txt'] } }]
      });
      await _saveHandle(_fileHandle);
      await _syncFromFile();
      _updateSyncIndicator(true);
      return true;
    } catch (e) {
      if (e.name !== 'AbortError') console.warn('[IBK] FileHandle:', e.message);
      return false;
    }
  }

  /** Au démarrage : retrouve le fichier mémorisé. État : unsupported | none | linked | needs-permission */
  async function restoreFileHandle() {
    if (!window.showSaveFilePicker) return 'unsupported';
    const h = await _loadHandle();
    if (!h) return 'none';
    _fileHandle = h;
    try {
      if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') { await _syncFromFile(); _updateSyncIndicator(true); return 'linked'; }
    } catch { /* handle invalide */ }
    return 'needs-permission';
  }
  /** Après un clic de l'utilisateur : redemande l'autorisation d'écriture sur le fichier mémorisé */
  async function reconnectFile() {
    if (!_fileHandle) return openFileHandle();
    try {
      if ((await _fileHandle.requestPermission({ mode: 'readwrite' })) !== 'granted') return false;
      await _syncFromFile(); _updateSyncIndicator(true); return true;
    } catch (e) { console.warn('[IBK] reconnexion:', e.message); return false; }
  }
  async function readFromFile() {
    if (!_fileHandle) return false;
    try {
      const content = await (await _fileHandle.getFile()).text();
      if (!content.trim()) return false;
      _cache = migrate(_unpack(JSON.parse(content)));
      localStorage.setItem(LS_KEY, _ser(_cache));
      _touch(); _emit();
      return true;
    } catch (e) { console.warn('[IBK] Lecture fichier:', e.message); return false; }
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
   * Réinitialisation : TOUTES les données de l'établissement actif sont supprimées (années, classes, élèves, inscriptions, passages,
   * matières, affectations, évaluations, notes, journal, sauvegardes, historiques de coefficients).
   * Sont conservés : les comptes utilisateurs (administrateurs) et la configuration de l'établissement
   * (identité, modèles de documents, catégories, périodes, types d'évaluation). Aucune donnée de démonstration n'est rechargée.
   */
  function reset(user) {
    const cur = load();
    const fresh = _seedVierge(cur.ecole?.nom || 'Établissement', cur.admins[0] || { nom: 'Admin', prenom: 'Admin', utilisateur: 'admin', mot_de_passe: 'changeme1' });
    fresh.admins = cur.admins;
    fresh.ecole = { ...cur.ecole };
    fresh.categories = cur.categories; fresh.periodes = cur.periodes; fresh.types_evaluation = cur.types_evaluation; fresh.roles = cur.roles;
    fresh.annees_scolaires = [];
    fresh._seq = {};
    try { localStorage.removeItem(LS_BACKUP_KEY); } catch { /* rien */ }
    _cache = null; save(fresh); return _cache;
  }

  /* ══════════════════════════════════════════════════
     RÔLES, PERMISSIONS ET SESSION
     • les rôles et leurs permissions sont des DONNÉES (db.roles) modifiables par l'administrateur, sans toucher au code
     • chaque opération sensible est vérifiée ICI, dans la couche de données (« côté serveur » de l'application), et pas seulement dans l'interface
     • les droits sont relus à chaque appel : un changement de rôle ou de permission s'applique immédiatement aux comptes concernés
  ══════════════════════════════════════════════════ */
  const PERMISSIONS = [
    { module: 'Scolarité', icone: 'fa-school', items: [
      ['eleves.voir', 'Consulter les élèves'], ['eleves.creer', 'Créer des élèves'], ['eleves.modifier', 'Modifier les élèves'], ['eleves.archiver', 'Archiver / restaurer des élèves'],
      ['classes.voir', 'Consulter les classes'], ['classes.gerer', 'Créer, modifier, supprimer des classes'],
      ['inscriptions.voir', 'Consulter les inscriptions'], ['inscriptions.gerer', 'Gérer les inscriptions'],
      ['passages.gerer', 'Préparer et ajuster les passages'], ['passages.valider', 'Valider / refuser les passages']] },
    { module: 'Pédagogie', icone: 'fa-book-open', items: [
      ['matieres.voir', 'Consulter les matières et affectations'], ['matieres.gerer', 'Créer, modifier, supprimer des matières'], ['affectations.gerer', 'Affecter les matières aux classes (coefficients)'],
      ['evaluations.voir', 'Consulter le suivi des évaluations'], ['notes.voir', 'Consulter les notes et fiches de notes'], ['notes.saisir', 'Saisir et modifier les notes'],
      ['notes.verrouiller', 'Verrouiller une évaluation'], ['notes.rouvrir', 'Rouvrir une évaluation ou des résultats définitifs']] },
    { module: 'Résultats', icone: 'fa-chart-bar', items: [
      ['bulletins.voir', 'Consulter les bulletins'], ['bulletins.imprimer', 'Imprimer / exporter les bulletins'], ['rapports.voir', 'Générer les rapports'],
      ['statistiques.voir', 'Consulter les statistiques'], ['palmares.voir', 'Consulter le palmarès'], ['resultats.definitifs', 'Valider des résultats définitifs (verrouillage)']] },
    { module: 'Documents scolaires', icone: 'fa-stamp', items: [['documents.generer', 'Générer certificats et attestations']] },
    { module: 'Paramétrage', icone: 'fa-cog', items: [
      ['parametrage.ecole', 'Modifier l\'établissement et les modèles de documents'], ['parametrage.annees', 'Gérer les années scolaires'],
      ['parametrage.configuration', 'Gérer catégories, périodes et types d\'évaluation']] },
    { module: 'Administration', icone: 'fa-shield-alt', items: [
      ['administration.utilisateurs', 'Gérer les utilisateurs'], ['administration.roles', 'Gérer les rôles et permissions'], ['administration.journal', 'Consulter le journal d\'activité'],
      ['administration.sauvegardes', 'Gérer les sauvegardes et restaurations'], ['administration.reinitialiser', 'Réinitialiser les données']] }
  ];
  const PERM_LIBELLES = Object.fromEntries(PERMISSIONS.flatMap(m => m.items));
  /** Anciennes étiquettes de la matrice (centre d'aide, compatibilité) → identifiants de permissions */
  const PERM_ANCIENNES = { 'Voir élèves': 'eleves.voir', 'Créer élèves': 'eleves.creer', 'Modifier élèves': 'eleves.modifier', 'Archiver élèves': 'eleves.archiver', 'Voir classes': 'classes.voir',
    'Créer classes': 'classes.gerer', 'Gérer inscriptions': 'inscriptions.gerer', 'Voir matières': 'matieres.voir', 'Créer matières': 'matieres.gerer', 'Voir évaluations': 'evaluations.voir',
    'Créer évaluations': 'evaluations.voir', 'Saisir notes': 'notes.saisir', 'Voir notes': 'notes.voir', 'Voir bulletins': 'bulletins.voir', 'Imprimer bulletins': 'bulletins.imprimer',
    'Voir statistiques': 'statistiques.voir', 'Voir palmarès': 'palmares.voir', 'Modifier école': 'parametrage.ecole', 'Gérer années': 'parametrage.annees', 'Gérer catégories': 'parametrage.configuration',
    'Gérer utilisateurs': 'administration.utilisateurs', 'Voir journal': 'administration.journal', 'Gérer sauvegardes': 'administration.sauvegardes', 'Réinitialiser données': 'administration.reinitialiser',
    'Générer certificats et attestations': 'documents.generer' };
  const idPerm = p => PERM_LIBELLES[p] ? p : (PERM_ANCIENNES[p] || p);

  function rolesParDefaut() {
    const tous = PERMISSIONS.flatMap(m => m.items.map(i => i[0]));
    const sans = (...pre) => tous.filter(p => !pre.some(x => p.startsWith(x)));
    const now = new Date().toISOString();
    return [
      { code: 'superadmin', nom: 'Super Administrateur', description: 'Accès complet à toutes les fonctionnalités.', couleur: 'red', icone: 'fa-crown', systeme: true, permissions: ['*'], date_creation: now },
      { code: 'directeur', nom: 'Directeur', description: 'Pilotage pédagogique : tout sauf l\'administration et la configuration des catégories.', couleur: 'purple', icone: 'fa-user-tie', systeme: false,
        permissions: sans('administration.', 'parametrage.configuration'), date_creation: now },
      { code: 'enseignant', nom: 'Enseignant', description: 'Consultation des élèves et saisie des notes.', couleur: 'blue', icone: 'fa-chalkboard-teacher', systeme: false,
        permissions: ['eleves.voir', 'classes.voir', 'matieres.voir', 'evaluations.voir', 'notes.voir', 'notes.saisir', 'bulletins.voir', 'statistiques.voir', 'palmares.voir'], date_creation: now },
      { code: 'secretaire', nom: 'Secrétaire', description: 'Gestion administrative : élèves, inscriptions, documents et bulletins.', couleur: 'green', icone: 'fa-user-edit', systeme: false,
        permissions: ['eleves.voir', 'eleves.creer', 'eleves.modifier', 'classes.voir', 'inscriptions.voir', 'inscriptions.gerer', 'matieres.voir', 'bulletins.voir', 'bulletins.imprimer', 'rapports.voir', 'statistiques.voir', 'documents.generer'], date_creation: now }
    ];
  }
  function ensureRoles(db) {
    if (!Array.isArray(db.roles) || !db.roles.length) db.roles = rolesParDefaut();
    if (!db.roles.some(r => r.code === 'superadmin')) db.roles.unshift(rolesParDefaut()[0]);
    db.roles.forEach(r => { r.permissions = Array.isArray(r.permissions) ? r.permissions : []; if (r.code === 'superadmin') { r.permissions = ['*']; r.systeme = true; } });
    if (!Array.isArray(db.validations_resultats)) db.validations_resultats = [];
    return db;
  }

  let _session = null, _interne = 0;
  /** Ouvre la session de l'utilisateur authentifié (appelée à la connexion et à la restauration de la session) */
  function setSession(user) { _session = user ? { id: user.id, role: user.role, ecole_id: user.ecole_id } : null; _touch(); _emit(); }
  const getSession = () => _session ? { ..._session } : null;
  /** Rôle ACTUEL du compte (relu dans la base : un changement de rôle s'applique immédiatement) */
  function _roleSession() {
    if (!_session || _session.ecole_id !== ECOLE_ID) return null;
    const a = load().admins.find(x => x.id === _session.id);
    if (!a || !a.actif) return null;
    return (load().roles || []).find(r => r.code === a.role) || null;
  }
  const _aPerm = (role, perm) => !!role && (role.permissions.includes('*') || role.permissions.includes(idPerm(perm)));
  const peut = perm => _interne ? true : _aPerm(_roleSession(), perm);
  const peutRole = (code, perm) => _aPerm((load().roles || []).find(r => r.code === code), perm);
  function exiger(perm) {
    if (peut(perm)) return;
    const err = new Error(`Permission refusée : « ${PERM_LIBELLES[idPerm(perm)] || perm} ». Demandez à un administrateur de vous l'accorder.`);
    err.code = 'PERMISSION'; throw err;
  }
  /** Exécute une opération interne de l'application (initialisation) sans session utilisateur */
  const _faireInterne = fn => { _interne++; try { return fn(); } finally { _interne--; } };
  function initialiserEtablissement({ logo, drapeau } = {}) {
    return _faireInterne(() => {
      const e = load().ecole || {}, m = e.modele || {};
      if (logo && !e.logo && ECOLE_ID === 1) updateEcole({ logo });
      if (drapeau && !m.drapeau_image && !m.drapeau_image_init && ECOLE_ID === 1) updateEcole({ modele: { ...m, drapeau_image: drapeau, drapeau_image_init: true } });
    });
  }

  /* ── gestion des rôles (administrateur) ── */
  const getRoles = () => (load().roles || []).map(r => ({ ...r, permissions: r.permissions.slice() }));
  const getRole = code => getRoles().find(r => r.code === code) || null;
  const getPermissions = () => PERMISSIONS;
  const _slugRole = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);
  function _permissionsValides(liste) {
    const l = [...new Set((liste || []).map(String))];
    const inconnues = l.filter(p => !PERM_LIBELLES[p]);
    if (inconnues.length) throw new Error('Permission inconnue : ' + inconnues[0]);
    return l;
  }
  function _tracerRole(action, description) {
    try { addJournal({ id_admin: _session?.id ?? 0, action, module: 'ROLES', description, ip: '—' }); } catch { /* journal indisponible */ }
  }
  function _diffPermissions(avant, apres) {
    const a = new Set(avant), b = new Set(apres), lib = p => PERM_LIBELLES[p] || p;
    const ajoutees = [...b].filter(p => !a.has(p)).map(lib), retirees = [...a].filter(p => !b.has(p)).map(lib);
    return [ajoutees.length ? 'ajoutées : ' + ajoutees.join(', ') : '', retirees.length ? 'retirées : ' + retirees.join(', ') : ''].filter(Boolean).join(' — ') || 'aucune permission modifiée';
  }
  function createRole(data) {
    exiger('administration.roles');
    const db = load(), nom = String(data.nom || '').trim();
    if (nom.length < 2) throw new Error('Le nom du rôle est obligatoire.');
    const code = _slugRole(data.code || nom); if (!code) throw new Error('Nom de rôle invalide.');
    if (db.roles.some(r => r.code === code || norm(r.nom) === norm(nom))) throw new Error('Un rôle porte déjà ce nom.');
    const perms = _permissionsValides(data.permissions);
    const rec = { code, nom, description: String(data.description || '').trim(), couleur: data.couleur || 'gray', icone: data.icone || 'fa-user-shield', systeme: false, permissions: perms, date_creation: new Date().toISOString() };
    db.roles.push(rec); save(db);
    _tracerRole('CREATE', `Rôle « ${nom} » créé (${perms.length} permission(s))`);
    return rec;
  }
  function updateRole(code, data) {
    exiger('administration.roles');
    const db = load(), i = db.roles.findIndex(r => r.code === code); if (i < 0) throw new Error('Rôle introuvable.');
    const cur = db.roles[i];
    if (cur.code === 'superadmin') throw new Error('Le rôle Super Administrateur n\'est pas modifiable : il garantit l\'accès complet.');
    const nom = data.nom !== undefined ? String(data.nom).trim() : cur.nom;
    if (nom.length < 2) throw new Error('Le nom du rôle est obligatoire.');
    if (db.roles.some(r => r.code !== code && norm(r.nom) === norm(nom))) throw new Error('Un rôle porte déjà ce nom.');
    const perms = data.permissions !== undefined ? _permissionsValides(data.permissions) : cur.permissions;
    const diff = _diffPermissions(cur.permissions, perms);
    db.roles[i] = { ...cur, nom, description: data.description !== undefined ? String(data.description).trim() : cur.description, couleur: data.couleur || cur.couleur, permissions: perms };
    save(db);
    const nb = db.admins.filter(a => a.role === code).length;
    _tracerRole('UPDATE', `Rôle « ${nom} » modifié (${nb} compte(s) concerné(s)) : ${diff}`);
    return db.roles[i];
  }
  function deleteRole(code) {
    exiger('administration.roles');
    const db = load(), r = db.roles.find(x => x.code === code); if (!r) throw new Error('Rôle introuvable.');
    if (r.code === 'superadmin') throw new Error('Le rôle Super Administrateur ne peut pas être supprimé.');
    const n = db.admins.filter(a => a.role === code).length;
    if (n) throw new Error(`${n} compte(s) utilisent ce rôle : réassignez-les avant de le supprimer.`);
    db.roles = db.roles.filter(x => x.code !== code); save(db);
    _tracerRole('DELETE', `Rôle « ${r.nom} » supprimé`);
  }

  /* ══════════════════════════════════════════════════
     MULTI-ÉTABLISSEMENTS : registre, sélection, création
     • chaque établissement possède sa propre base (clé de stockage distincte) et ses propres comptes
     • l'établissement 1 (historique) est l'établissement « plateforme » : lui seul peut créer d'autres établissements
     • une session n'est valable que pour l'établissement dans lequel l'utilisateur s'est authentifié (voir accesAutorise)
  ══════════════════════════════════════════════════ */
  function _lireRegistre() {
    try { const r = JSON.parse(localStorage.getItem(REGISTRE_KEY)); if (Array.isArray(r) && r.length) return r; } catch { /* absent */ }
    let nom = 'Mon établissement';
    try { const d = JSON.parse(localStorage.getItem('ibkschool_db')); if (d?.ecole?.nom) nom = d.ecole.nom; } catch { /* base absente */ }
    const r = [{ id: 1, nom, cle: 'ibkschool_db', cree: new Date().toISOString() }];
    try { localStorage.setItem(REGISTRE_KEY, JSON.stringify(r)); } catch { /* quota */ }
    return r;
  }
  const getEtablissements = () => _lireRegistre().map(e => ({ id: e.id, nom: e.nom }));
  const ecoleId = () => ECOLE_ID;

  /** Sélectionne l'établissement actif : recharge sa base. Aucune donnée d'un autre établissement n'est conservée en mémoire. */
  function useEcole(id) {
    const e = _lireRegistre().find(x => x.id === +id);
    if (!e) throw new Error('Établissement introuvable.');
    if (e.id === ECOLE_ID && _cache) return e.id;
    ECOLE_ID = e.id; LS_KEY = e.cle; LS_BACKUP_KEY = e.cle + '_backup_v1';
    FILE_NAME = e.id === 1 ? 'database.txt' : `database_${e.id}.txt`; HANDLE_KEY = e.id === 1 ? 'main' : 'main_' + e.id;
    _cache = null; _fileHandle = null; _pendingWrite = false; clearTimeout(_writeTimer); _touch();
    if (_session && _session.ecole_id !== e.id) _session = null;
    try { sessionStorage.setItem(ECOLE_KEY, String(e.id)); localStorage.setItem(ECOLE_KEY, String(e.id)); } catch { /* stockage indisponible */ }
    _emit();
    return e.id;
  }
  function ecolePreferee() {
    let id = 1; try { id = +(sessionStorage.getItem(ECOLE_KEY) || localStorage.getItem(ECOLE_KEY)) || 1; } catch { /* défaut */ }
    return _lireRegistre().some(e => e.id === id) ? id : _lireRegistre()[0].id;
  }
  /** Contrôle d'accès : l'utilisateur de la session doit appartenir à l'établissement actif */
  function accesAutorise(user) { return !!user && user.ecole_id === ECOLE_ID; }

  const _slug = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 8) || 'ecole';

  /** Base vierge d'un nouvel établissement : catégories, périodes, types et règles par défaut — aucune donnée d'un autre établissement */
  function _seedVierge(nom, admin) {
    const now = new Date().toISOString(), y = new Date().getFullYear(), m = new Date().getMonth();
    const d0 = m >= 8 ? y : y - 1;
    const categories = [
      { id: 1, nom: 'Primaire', bareme: 10, seuil: 5,  appreciations: defaultScale(10), decisions: defaultDecisions(10), bareme_valide: true },
      { id: 2, nom: 'Collège',  bareme: 20, seuil: 10, appreciations: defaultScale(20), decisions: defaultDecisions(20), bareme_valide: false },
      { id: 3, nom: 'Lycée',    bareme: 20, seuil: 10, appreciations: defaultScale(20), decisions: defaultDecisions(20), bareme_valide: false }
    ];
    const db = {
      _version: SCHEMA_VERSION, _created: now,
      ecole: { id: 1, nom, code_ecole: '', sigle: nom.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 5), devise: '', logo: null, email: '', telephone: '', adresse: '', quartier: '', ville: '', pays: '',
        region: '', prefecture: '', type_etablissement: 'Primaire-Collège-Lycée', ministere: '', ire: '', dce: '', dsse: '', quartier_entete: '', directeur_etudes: '', directeur_general: '',
        passage_valideurs: ['superadmin', 'directeur'], modele: defaultModele() },
      admins: [{ id: 1, nom: admin.nom, prenom: admin.prenom, tel: admin.tel || '', email: admin.email || '', utilisateur: admin.utilisateur, mot_de_passe: admin.mot_de_passe, role: 'superadmin', actif: 1, tentatives: 0, bloque_jusqu: null, date_creation: now }],
      annees_scolaires: [{ id: 1, annee: `${d0}-${d0 + 1}`, date_debut: `${d0}-10-01`, date_fin: `${d0 + 1}-07-31`, statut: 'ouverte', date_creation: now }],
      categories, periodes: defaultPeriodes(categories), types_evaluation: [...defaultTypes(1, 1), ...defaultTypes(2, 3), ...defaultTypes(3, 5)],
      roles: rolesParDefaut(), validations_resultats: [],
      classes: [], eleves: [], inscriptions: [], passages: [], documents_delivres: [], matieres: [], classe_matieres: [], evaluations: [], notes: [], coef_snapshots: [], journal: [], sauvegardes: []
    };
    return db;
  }
  /**
   * Crée un établissement (réservé au super administrateur de l'établissement plateforme).
   * data : { nom, admin: { nom, prenom, utilisateur, mot_de_passe, email } }
   */
  function creerEtablissement(data, user) {
    if (!accesAutorise(user) || ECOLE_ID !== 1 || user.role !== 'superadmin') throw new Error('Action réservée au super administrateur de la plateforme.');
    const nom = String(data.nom || '').trim(), a = data.admin || {};
    if (nom.length < 3) throw new Error('Le nom de l\'établissement est obligatoire (3 caractères minimum).');
    if (!a.nom?.trim() || !a.prenom?.trim() || !a.utilisateur?.trim()) throw new Error('Nom, prénom et identifiant de l\'administrateur sont obligatoires.');
    if (String(a.mot_de_passe || '').length < 8) throw new Error('Le mot de passe doit contenir au moins 8 caractères.');
    const reg = _lireRegistre();
    if (reg.some(e => norm(e.nom) === norm(nom))) throw new Error('Un établissement porte déjà ce nom.');
    const id = reg.reduce((m, e) => Math.max(m, e.id), 0) + 1;
    const cle = `ibkschool_db_${id}_${_slug(nom)}`;
    localStorage.setItem(cle, JSON.stringify(_seedVierge(nom, { ...a, utilisateur: a.utilisateur.trim(), nom: a.nom.trim(), prenom: a.prenom.trim() })));
    reg.push({ id, nom, cle, cree: new Date().toISOString() });
    localStorage.setItem(REGISTRE_KEY, JSON.stringify(reg));
    return { id, nom };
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
  function updateEcole(data) { const db = load(); db.ecole = { ...db.ecole, ...data }; save(db); _syncNomRegistre(); return db.ecole; }
  /** Le registre affiche le nom courant de chaque établissement (liste de connexion) */
  function _syncNomRegistre() {
    try {
      const reg = _lireRegistre(), e = reg.find(x => x.id === ECOLE_ID), nom = _cache?.ecole?.nom;
      if (e && nom && e.nom !== nom) { e.nom = nom; localStorage.setItem(REGISTRE_KEY, JSON.stringify(reg)); }
    } catch { /* registre indisponible */ }
  }

  function getAnnees()      { return load().annees_scolaires; }
  function getAnneeActive() { return load().annees_scolaires.find(a => a.statut === 'ouverte') || null; }
  function getAnneeById(id) { return load().annees_scolaires.find(a => a.id === +id) || null; }
  function createAnnee(data) {
    const avant = load().annees_scolaires.find(a => a.statut === 'ouverte')?.id;
    const db = load();
    if (!/^\d{4}-\d{4}$/.test(data.annee || '')) throw new Error('Format attendu : 2025-2026.');
    if (db.annees_scolaires.some(a => a.annee === data.annee)) throw new Error('Cette année scolaire existe déjà.');
    if (data.date_debut && data.date_fin && data.date_fin < data.date_debut) throw new Error('La date de fin précède la date de début.');
    if (data.statut === 'ouverte') db.annees_scolaires.forEach(a => { if (a.statut === 'ouverte') a.statut = 'cloturee'; });
    const rec = { id: nextId(db, 'annees'), ...data, date_creation: new Date().toISOString() };
    db.annees_scolaires.push(rec); save(db); _apresChangementAnnee(avant); return rec;
  }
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
    db.annees_scolaires = db.annees_scolaires.filter(a => a.id !== +id); save(db);
  }

  function getCategories()     { return load().categories; }
  function getCategorieById(id){ return load().categories.find(c => c.id === +id) || null; }
  function _checkCategorie(db, data, id) {
    if (!data.nom || !data.nom.trim()) throw new Error('Le nom est obligatoire.');
    if (db.categories.some(c => norm(c.nom) === norm(data.nom) && c.id !== id)) throw new Error('Cette catégorie existe déjà.');
    if (!(+data.bareme > 0)) throw new Error('Le barème doit être supérieur à 0.');
    if (!(+data.seuil > 0 && +data.seuil <= +data.bareme)) throw new Error('Le seuil de réussite doit être compris entre 0 et le barème.');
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
    const db = load(); data = { ...data, nom: data.nom?.trim(), bareme: +data.bareme || 20 };
    data.seuil = +data.seuil || data.bareme / 2;
    _checkCategorie(db, data);
    const rec = { id: nextId(db, 'categories'), appreciations: defaultScale(data.bareme), decisions: defaultDecisions(data.bareme), bareme_valide: estPrimaire(data), ...data };
    db.categories.push(rec);
    defaultTypes(rec.id, 0).forEach(t => db.types_evaluation.push({ ...t, id: nextId(db, 'types_evaluation') }));
    save(db); return rec;
  }
  function updateCategorie(id, data) {
    const db = load(); const i = db.categories.findIndex(c => c.id === +id); if (i < 0) return null;
    const next = { ...db.categories[i], ...data };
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
    if (db.classes.some(c => c.id_categorie === +id)) throw new Error('Des classes utilisent cette catégorie.');
    db.categories = db.categories.filter(c => c.id !== +id);
    db.types_evaluation = db.types_evaluation.filter(t => t.id_categorie !== +id);
    save(db);
  }

  /** Périodes triées ; avec id_categorie : uniquement celles applicables à cette catégorie */
  function getPeriodes(id_categorie) {
    const l = load().periodes.slice().sort((a, b) => a.numero - b.numero || a.id - b.id);
    return id_categorie ? l.filter(p => !p.categories?.length || p.categories.includes(+id_categorie)) : l;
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
  function getPeriodesParNumero(id_categorie) {
    const g = new Map();
    getPeriodes(id_categorie).forEach(p => {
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
    if (!Array.isArray(data.categories) || !data.categories.length) throw new Error('Choisissez au moins une catégorie pour cette période.');
    if (data.categories.some(c => !db.categories.some(x => x.id === c))) throw new Error('Catégorie invalide.');
    if (db.periodes.some(p => p.id !== id && norm(p.nom) === norm(data.nom) && p.categories?.some(c => data.categories.includes(c)))) throw new Error('Cette période existe déjà pour cette catégorie.');
  }
  function createPeriode(data) {
    const db = load(); data = { nom: data.nom?.trim(), court: (data.court || '').trim(), categories: (data.categories || db.categories.map(c => c.id)).map(Number) };
    _checkPeriode(db, data);
    const voisines = db.periodes.filter(p => !p.categories?.length || p.categories.some(c => data.categories.includes(c)));
    if (voisines.length >= 6) throw new Error('6 périodes maximum par catégorie.');
    const numero = voisines.reduce((m, p) => Math.max(m, p.numero), 0) + 1;
    const rec = { id: nextId(db, 'periodes'), nom: data.nom, court: data.court || data.nom.split(' ')[0], numero, categories: data.categories };
    db.periodes.push(rec); save(db); return rec;
  }
  function updatePeriode(id, data) {
    const db = load(); const i = db.periodes.findIndex(p => p.id === +id); if (i < 0) return null;
    const cur = db.periodes[i];
    const next = { ...cur, nom: (data.nom ?? cur.nom).trim(), court: (data.court ?? cur.court).trim(), categories: (data.categories ?? cur.categories ?? db.categories.map(c => c.id)).map(Number) };
    _checkPeriode(db, next, +id);
    const retirees = (cur.categories || []).filter(c => !next.categories.includes(c));
    if (retirees.length && db.evaluations.some(e => e.id_periode === cur.id && db.classes.some(c => c.id === e.id_classe && retirees.includes(c.id_categorie))))
      throw new Error('Des notes existent pour cette période dans une catégorie retirée.');
    db.periodes[i] = next; save(db); return next;
  }
  function deletePeriode(id) {
    const db = load();
    if (db.periodes.length <= 1) throw new Error('Il faut au moins une période.');
    if (db.evaluations.some(e => e.id_periode === +id)) throw new Error('Des notes existent pour cette période : suppression impossible.');
    db.periodes = db.periodes.filter(p => p.id !== +id); save(db);
  }

  /* ══════════════════════════════════════════════════
     API : CLASSES
  ══════════════════════════════════════════════════ */
  function getClasses(id_annee) { const db = load(); return id_annee ? db.classes.filter(c => c.id_annee === +id_annee) : db.classes; }
  function getClasseById(id)    { return load().classes.find(c => c.id === +id) || null; }
  function getCategorieDeClasse(id_classe) { const c = getClasseById(id_classe); return c ? getCategorieById(c.id_categorie) : null; }
  function _checkClasse(db, data, id) {
    if (!data.nom || !data.nom.trim()) throw new Error('Le nom de la classe est obligatoire.');
    if (!db.categories.some(c => c.id === +data.id_categorie)) throw new Error('Catégorie invalide.');
    if (!db.annees_scolaires.some(a => a.id === +data.id_annee)) throw new Error('Année scolaire invalide.');
    if (db.classes.some(c => c.id !== id && c.id_annee === +data.id_annee && norm(c.nom) === norm(data.nom)))
      throw new Error('Une classe portant ce nom existe déjà pour cette année scolaire.');
    if (data.capacite !== null && data.capacite !== undefined && data.capacite !== '' && !(+data.capacite > 0)) throw new Error('Capacité invalide.');
  }
  function createClasse(data) {
    const db = load(); data = { ...data, nom: data.nom?.trim(), id_categorie: +data.id_categorie, id_annee: +data.id_annee };
    _anneeModifiable(db, data.id_annee);
    _checkClasse(db, data);
    const rec = { id: nextId(db, 'classes'), ...data }; db.classes.push(rec); save(db); return rec;
  }
  function updateClasse(id, data) {
    const db = load(); const i = db.classes.findIndex(c => c.id === +id); if (i < 0) return null;
    const next = { ...db.classes[i], ...data, nom: (data.nom ?? db.classes[i].nom).trim() };
    next.id_categorie = +next.id_categorie; next.id_annee = +next.id_annee;
    _anneeModifiable(db, db.classes[i].id_annee);
    _checkClasse(db, next, +id);
    const nb = db.inscriptions.filter(x => x.id_classe === +id && x.id_annee === next.id_annee).length;
    if (next.capacite && nb > +next.capacite) throw new Error(`La classe compte déjà ${nb} élèves : capacité insuffisante.`);
    const hasNotes = db.evaluations.some(e => e.id_classe === +id && db.notes.some(n => n.id_evaluation === e.id));
    if ((next.id_categorie !== db.classes[i].id_categorie || next.id_annee !== db.classes[i].id_annee) && (hasNotes || db.inscriptions.some(x => x.id_classe === +id)))
      throw new Error('Le niveau et l\'année ne peuvent plus changer : la classe contient des élèves ou des notes.');
    if (next.id_categorie !== db.classes[i].id_categorie) {
      const cat = db.categories.find(c => c.id === next.id_categorie);
      db.classe_matieres.forEach(cm => { if (cm.id_classe === +id) cm.bareme = cat.bareme; });
    }
    db.classes[i] = next; save(db); return next;
  }
  function deleteClasse(id) {
    const db = load();
    _anneeModifiable(db, db.classes.find(c => c.id === +id)?.id_annee);
    if (db.inscriptions.some(i => i.id_classe === +id)) throw new Error('Cette classe contient des inscriptions : transférez ou supprimez-les d\'abord.');
    if (db.evaluations.some(e => e.id_classe === +id && db.notes.some(n => n.id_evaluation === e.id))) throw new Error('Cette classe contient des notes.');
    const evIds = new Set(db.evaluations.filter(e => e.id_classe === +id).map(e => e.id));
    db.evaluations = db.evaluations.filter(e => !evIds.has(e.id));
    db.classe_matieres = db.classe_matieres.filter(cm => cm.id_classe !== +id);
    db.classes = db.classes.filter(c => c.id !== +id); save(db);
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
  function createEleve(data) {
    const db = load();
    data = { ...data, prenom: data.prenom?.trim(), nom: data.nom?.trim() };
    const annee = getAnneeActive();
    const yr = annee ? annee.annee.split('-')[0] : new Date().getFullYear();
    let seq = nextId(db, 'eleves');
    let matricule = (data.matricule || '').trim();
    if (!matricule) { const pref = String(db.ecole?.sigle || 'ECO').replace(/\s+/g, ''); do { matricule = `${pref}-${yr}-${String(seq).padStart(3, '0')}`; seq++; } while (db.eleves.some(e => norm(e.matricule) === norm(matricule))); }
    _checkEleve(db, { ...data, matricule });
    const rec = { id: nextId(db, 'eleves'), photo: null, ...data, matricule, actif: 1, date_creation: new Date().toISOString() };
    db.eleves.push(rec); save(db); return rec;
  }
  function updateEleve(id, data) {
    const db = load(); const i = db.eleves.findIndex(e => e.id === +id); if (i < 0) return null;
    const next = { ...db.eleves[i], ...data };
    if (data.matricule !== undefined && !String(data.matricule || '').trim()) next.matricule = db.eleves[i].matricule;
    _checkEleve(db, next, +id);
    db.eleves[i] = next; save(db); return next;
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
    if (f.id_eleve)  l = l.filter(i => i.id_eleve === +f.id_eleve);
    if (f.statut)    l = l.filter(i => i.statut === f.statut);
    return l;
  }
  function getInscriptionById(id)         { return load().inscriptions.find(i => i.id === +id) || null; }
  function getInscriptionEleve(id_e, id_a){ return load().inscriptions.find(i => i.id_eleve === +id_e && i.id_annee === +id_a) || null; }
  const _inscActive = (i, db) => i.statut !== 'abandon' && i.statut !== 'transfere' && db.eleves.find(e => e.id === i.id_eleve)?.actif === 1;

  /** Élèves d'une classe (inscriptions actives), triés par nom — source unique pour notes, bulletins, rapports */
  function getEffectif(id_classe, id_annee) {
    return memo(`effectif|${id_classe}|${id_annee}`, () => {
      const db = load();
      const idx = new Map(db.eleves.map(e => [e.id, e]));
      return db.inscriptions
        .filter(i => i.id_classe === +id_classe && i.id_annee === +id_annee && _inscActive(i, db))
        .map(i => ({ inscription: i, eleve: idx.get(i.id_eleve) }))
        .sort((a, b) => (a.eleve.nom + ' ' + a.eleve.prenom).localeCompare(b.eleve.nom + ' ' + b.eleve.prenom, 'fr'));
    });
  }

  function createInscription(data) {
    const db = load();
    const eleve = db.eleves.find(e => e.id === +data.id_eleve);
    const classe = db.classes.find(c => c.id === +data.id_classe);
    if (!eleve) throw new Error('Élève introuvable.');
    if (!classe) throw new Error('Classe introuvable.');
    _anneeModifiable(db, classe.id_annee);
    if (classe.id_annee !== +data.id_annee) throw new Error('Cette classe n\'appartient pas à l\'année scolaire choisie.');
    if (db.inscriptions.some(i => i.id_eleve === +data.id_eleve && i.id_annee === +data.id_annee)) throw new Error('Cet élève est déjà inscrit pour cette année scolaire.');
    const nb = db.inscriptions.filter(i => i.id_classe === classe.id && i.id_annee === classe.id_annee && _inscActive(i, db)).length;
    if (classe.capacite && nb >= classe.capacite) throw new Error(`La classe ${classe.nom} est complète (${classe.capacite} places).`);
    const rec = { id: nextId(db, 'inscriptions'), id_eleve: eleve.id, id_annee: +data.id_annee, id_classe: classe.id,
      date_inscription: new Date().toISOString(), statut: data.statut || 'inscrit' };
    db.inscriptions.push(rec); save(db); return rec;
  }
  function updateInscription(id, data) {
    const db = load(); const i = db.inscriptions.findIndex(x => x.id === +id); if (i < 0) return null;
    const cur = db.inscriptions[i];
    _anneeModifiable(db, cur.id_annee);
    if (data.id_classe && +data.id_classe !== cur.id_classe) {
      const cl = db.classes.find(c => c.id === +data.id_classe);
      if (!cl || cl.id_annee !== cur.id_annee) throw new Error('Classe invalide pour cette année.');
      if (db.notes.some(n => n.id_inscription === cur.id)) throw new Error('Cet élève a déjà des notes dans sa classe : changement de classe impossible.');
      const nb = db.inscriptions.filter(x => x.id_classe === cl.id && x.id_annee === cl.id_annee && _inscActive(x, db)).length;
      if (cl.capacite && nb >= cl.capacite) throw new Error(`La classe ${cl.nom} est complète.`);
    }
    db.inscriptions[i] = { ...cur, ...data }; save(db); return db.inscriptions[i];
  }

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
  function classeSuivante(classe, id_annee_dest, redoublement = false) {
    const db = load(), n = _niveau(classe.nom);
    const cands = db.classes.filter(c => c.id_annee === +id_annee_dest);
    if (n === null) return { classe: null, fin_cycle: false };
    const cible = n + (redoublement ? 0 : 1);
    const meme = cands.filter(c => _niveau(c.nom) === cible);
    if (!meme.length) {
      const maxN = Math.max(0, ...db.classes.filter(c => c.id_annee === classe.id_annee).map(c => _niveau(c.nom) || 0));
      return { classe: null, fin_cycle: !redoublement && n >= maxN };
    }
    const effectif = c => db.inscriptions.filter(i => i.id_classe === c.id && _inscActive(i, db)).length;
    const pick = meme.find(c => _gabarit(c.nom) === _gabarit(classe.nom) && (c.salle || '') === (classe.salle || '')) || meme.find(c => (c.salle || '') === (classe.salle || ''))
      || meme.slice().sort((p, q) => effectif(p) - effectif(q))[0];
    return { classe: pick, fin_cycle: false };
  }

  /**
   * Prépare les propositions de passage d'une classe à partir de la moyenne annuelle (moteur de calcul).
   * N'enregistre que des propositions « en_attente » ; ignore les élèves déjà proposés/validés ou dont les résultats sont incomplets.
   */
  function preparerPassages(id_classe, id_annee_dest, user) {
    const db = load();
    const classe = db.classes.find(c => c.id === +id_classe); if (!classe) throw new Error('Classe introuvable.');
    const dest = db.annees_scolaires.find(a => a.id === +id_annee_dest); if (!dest) throw new Error('Choisissez l\'année de destination.');
    if (dest.id === classe.id_annee) throw new Error('L\'année de destination doit être différente de l\'année d\'origine.');
    if (dest.statut === 'cloturee') throw new Error('L\'année de destination est clôturée.');
    const res = calculerClasse(classe.id, classe.id_annee); if (!res) throw new Error('Calcul impossible pour cette classe.');
    const crees = [], ignores = [];
    res.annuel.forEach(a => {
      const insc = db.inscriptions.find(i => i.id === a.id_inscription);
      const nomE = `${a.eleve.prenom} ${a.eleve.nom}`;
      if (db.passages.some(p => p.id_inscription_precedente === insc.id && (p.statut === 'en_attente' || p.statut === 'valide'))) { ignores.push({ eleve: nomE, raison: 'Passage déjà proposé ou validé' }); return; }
      if (!a.complet || a.moyenne === null) { ignores.push({ eleve: nomE, raison: `Résultats incomplets (${a.nb_periodes}/${a.nb_attendu} périodes complètes)` }); return; }
      const redouble = a.decision?.code === 'redoublement';
      const sug = classeSuivante(classe, dest.id, redouble);
      const decision = sug.fin_cycle && !redouble ? 'sortie' : a.decision.code;
      const rec = { id: nextId(db, 'passages'), type: 'annuel', id_eleve: insc.id_eleve, id_inscription_precedente: insc.id,
        id_annee_origine: classe.id_annee, id_classe_origine: classe.id, id_annee_destination: dest.id, id_classe_destination: sug.classe?.id || null,
        moyenne_annuelle: round(a.moyenne, 4), rang_annuel: a.rang, decision_calculee: a.decision.code, decision, statut: 'en_attente', statut_resultat: a.statut,
        propose_par: _qui(user), date_proposition: new Date().toISOString(), valide_par: null, date_decision: null, id_inscription_suivante: null, commentaire: '', motif_refus: '' };
      db.passages.push(rec); crees.push(rec);
    });
    if (crees.length) save(db);
    return { crees: crees.length, ignores };
  }

  /** Demande manuelle : transfert ou changement de classe (même année) — soumise elle aussi à approbation */
  function creerPassageManuel(data, user) {
    const db = load();
    const insc = db.inscriptions.find(i => i.id === +data.id_inscription); if (!insc) throw new Error('Inscription introuvable.');
    if (!['transfert', 'changement_classe'].includes(data.decision)) throw new Error('Type de demande invalide.');
    if (db.passages.some(p => p.id_inscription_precedente === insc.id && (p.statut === 'en_attente' || p.statut === 'valide') && p.type === 'manuel')) throw new Error('Une demande est déjà en cours pour cette inscription.');
    let id_classe_destination = null;
    if (data.decision === 'changement_classe') {
      const cl = db.classes.find(c => c.id === +data.id_classe_destination);
      if (!cl || cl.id_annee !== insc.id_annee) throw new Error('Choisissez une classe de la même année scolaire.');
      if (cl.id === insc.id_classe) throw new Error('L\'élève est déjà dans cette classe.');
      id_classe_destination = cl.id;
    }
    const rec = { id: nextId(db, 'passages'), type: 'manuel', id_eleve: insc.id_eleve, id_inscription_precedente: insc.id,
      id_annee_origine: insc.id_annee, id_classe_origine: insc.id_classe, id_annee_destination: insc.id_annee, id_classe_destination,
      moyenne_annuelle: null, decision_calculee: null, decision: data.decision, statut: 'en_attente', propose_par: _qui(user),
      date_proposition: new Date().toISOString(), valide_par: null, date_decision: null, id_inscription_suivante: null, commentaire: data.commentaire || '', motif_refus: '' };
    db.passages.push(rec); save(db); return rec;
  }

  /** Ajuste une proposition en attente (décision et classe de destination) */
  function modifierPassage(id, data) {
    const db = load(), p = db.passages.find(x => x.id === +id); if (!p) throw new Error('Proposition introuvable.');
    if (p.statut !== 'en_attente') throw new Error('Seule une proposition en attente peut être modifiée.');
    if (data.decision !== undefined) {
      if (!['passage', 'passage_revision', 'redoublement', 'sortie', 'transfert', 'changement_classe'].includes(data.decision)) throw new Error('Décision invalide.');
      if (p.type === 'manuel' && !['transfert', 'changement_classe'].includes(data.decision)) throw new Error('Décision invalide pour cette demande.');
      p.decision = data.decision;
    }
    if (data.id_classe_destination !== undefined) p.id_classe_destination = data.id_classe_destination ? +data.id_classe_destination : null;
    if (data.commentaire !== undefined) p.commentaire = String(data.commentaire).slice(0, 300);
    save(db); return p;
  }

  /** Validation (circuit d'approbation) : crée l'inscription de destination, clôt l'inscription d'origine, trace l'utilisateur */
  function validerPassage(id, user) {
    _exigerValideur(user);
    const db = load(), p = db.passages.find(x => x.id === +id); if (!p) throw new Error('Proposition introuvable.');
    if (p.statut !== 'en_attente') throw new Error('Cette proposition a déjà été traitée.');
    const src = db.inscriptions.find(i => i.id === p.id_inscription_precedente); if (!src) throw new Error('Inscription d\'origine introuvable.');
    if (db.passages.some(x => x.id !== p.id && x.id_inscription_precedente === src.id && x.statut === 'valide' && x.type !== 'historique')) throw new Error('Doublon : cet élève a déjà un passage validé pour cette inscription.');
    if (p.type === 'annuel') {                                   // recalcul : la moyenne validée est celle du moment
      const a = calculerClasse(src.id_classe, src.id_annee)?.annuel.find(x => x.id_inscription === src.id);
      if (!a || !a.complet) throw new Error('Les résultats annuels de cet élève ne sont plus complets : validation impossible.');
      p.moyenne_annuelle = round(a.moyenne, 4); p.rang_annuel = a.rang;
    }
    const d = p.decision;
    let nouvelle = null;
    if (['passage', 'passage_revision', 'redoublement'].includes(d)) {
      const cl = db.classes.find(c => c.id === p.id_classe_destination);
      if (!cl) throw new Error('Choisissez la classe de destination avant de valider.');
      if (cl.id_annee !== p.id_annee_destination) throw new Error('La classe de destination n\'appartient pas à l\'année de destination.');
      nouvelle = createInscription({ id_eleve: p.id_eleve, id_annee: p.id_annee_destination, id_classe: cl.id });   // refuse doublon d'année / classe complète
      src.statut = 'termine';
    } else if (d === 'sortie') src.statut = 'termine';
    else if (d === 'transfert') src.statut = 'transfere';
    else if (d === 'changement_classe') {
      const cl = db.classes.find(c => c.id === p.id_classe_destination);
      if (!cl) throw new Error('Choisissez la nouvelle classe.');
      updateInscription(src.id, { id_classe: cl.id });           // refusé si l'élève a déjà des notes
      nouvelle = src;
    }
    Object.assign(p, { statut: 'valide', valide_par: _qui(user), date_decision: new Date().toISOString(), id_inscription_suivante: nouvelle?.id || null });
    save(db); return p;
  }
  function refuserPassage(id, motif, user) {
    _exigerValideur(user);
    const db = load(), p = db.passages.find(x => x.id === +id); if (!p) throw new Error('Proposition introuvable.');
    if (p.statut !== 'en_attente') throw new Error('Cette proposition a déjà été traitée.');
    Object.assign(p, { statut: 'refuse', motif_refus: String(motif || '').slice(0, 300), valide_par: _qui(user), date_decision: new Date().toISOString() });
    save(db); return p;
  }
  /** Parcours scolaire d'un élève : une ligne par année (classe, moyenne annuelle, décision) — jamais supprimé */
  function getParcoursEleve(id_eleve) {
    return getInscriptions({ id_eleve }).map(i => {
      const a = calculerClasse(i.id_classe, i.id_annee)?.annuel.find(x => x.id_inscription === i.id);
      const p = load().passages.find(x => x.id_inscription_precedente === i.id && x.statut === 'valide');
      return { inscription: i, annee: getAnneeById(i.id_annee), classe: getClasseById(i.id_classe), moyenne: a?.moyenne ?? null, rang: a?.rang ?? null, decision: p ? (DECISIONS[p.decision] || p.decision) : null };
    }).sort((x, y) => x.inscription.id_annee - y.inscription.id_annee);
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
    return (_anneeVueId && db.annees_scolaires.find(a => a.id === _anneeVueId)) || getAnneeActive();
  }
  function setAnneeVue(id) {
    _anneeVueId = id ? +id : null;
    try { if (_anneeVueId) sessionStorage.setItem(_cleVue(), String(_anneeVueId)); else sessionStorage.removeItem(_cleVue()); } catch { /* stockage indisponible */ }
    _touch(); _emitAnnee('vue');
  }
  function consultationSeule() { const v = getAnneeVue(), a = getAnneeActive(); return !!v && (!a || v.id !== a.id); }
  function onAnneeChange(fn) { _ecouteursAnnee.add(fn); return () => _ecouteursAnnee.delete(fn); }
  function _emitAnnee(type) { _ecouteursAnnee.forEach(fn => { try { fn(type, getAnneeVue()); } catch (e) { console.error('[IBK] année', e); } }); }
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
    exiger('resultats.definitifs');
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
    exiger('notes.rouvrir');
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
      catch (e) { _miroirOk = false; console.warn('[IBK] miroir IndexedDB :', e.message); }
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
    const base = `IBK_sauvegarde_${slug}_${_horodatage(maintenant)}_${_slugRole(raison) || 'manuelle'}`;
    const existants = new Set((await _toutesSauvegardes()).map(x => x.id));
    let id = base, n = 1; while (existants.has(id)) id = `${base}_${++n}`;                 // nom unique : jamais d'écrasement
    const rec = { id, nom: id + '.txt', ecole_id: ECOLE_ID, raison, date: maintenant.toISOString(), taille: texte.length, empreinte: _hash(texte), notes: (load().notes || []).length, eleves: (load().eleves || []).length, texte };
    try { await _ecrireSauvegarde(rec); } catch (e) { throw new Error('Écriture de la sauvegarde impossible (' + e.message + ').'); }
    const lu = await _lireSauvegarde(id);
    if (!lu || lu.empreinte !== rec.empreinte || _hash(lu.texte) !== rec.empreinte) throw new Error('La sauvegarde n\'a pas pu être vérifiée après écriture.');
    return rec;
  }
  async function creerSauvegardeDurable(raison = 'manuelle') { exiger('administration.sauvegardes'); const r = await _creerSauvegardeDurable(raison); _tracer('SAUVEGARDE', 'CREATE', `Sauvegarde ${r.nom} (${r.eleves} élève(s), ${r.notes} note(s))`); return r; }
  async function getSauvegardesDurables() {
    return (await _toutesSauvegardes()).filter(r => r.ecole_id === ECOLE_ID).map(({ texte, ...m }) => m).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }
  /** Restaure une sauvegarde permanente ; l'état courant est d'abord sauvegardé (rien n'est jamais perdu) */
  async function restaurerSauvegardeDurable(id) {
    exiger('administration.sauvegardes');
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
  async function lireSauvegardeDurable(id) { exiger("administration.sauvegardes"); const r = await _lireSauvegarde(id); if (!r || r.ecole_id !== ECOLE_ID) throw new Error("Sauvegarde introuvable."); return r; }
  /** Réinitialisation SÛRE : sauvegarde permanente vérifiée d'abord ; en cas d'échec, rien n'est supprimé */
  async function reinitialiser() {
    exiger('administration.reinitialiser');
    let sauvegarde;
    try { sauvegarde = await _creerSauvegardeDurable('reinitialisation'); }
    catch (e) { throw new Error('Réinitialisation interrompue : la sauvegarde préalable a échoué (' + e.message + '). Aucune donnée n\'a été supprimée.'); }
    reset();
    _tracer('SYSTEME', 'DELETE', `Réinitialisation (sauvegarde préalable : ${sauvegarde.nom})`);
    return sauvegarde;
  }
  function infoStockage() {
    return { fichier: _fileHandle?.name || null, lie: !!_fileHandle, miroir: _miroirOk, indexedDB: typeof indexedDB !== 'undefined' };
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
  function getMatieres()      { return load().matieres; }
  function getMatiereById(id) { return load().matieres.find(m => m.id === +id) || null; }
  function _checkMatiere(db, data, id) {
    if (!data.nom?.trim()) throw new Error('Le nom de la matière est obligatoire.');
    if (db.matieres.some(m => m.id !== id && norm(m.nom) === norm(data.nom))) throw new Error('Cette matière existe déjà.');
  }
  function createMatiere(data) {
    const db = load(); data = { nom: data.nom?.trim() };            // aucun coefficient ici : il est défini à l'affectation à une classe
    _checkMatiere(db, data);
    const rec = { id: nextId(db, 'matieres'), bareme: 20, ...data }; db.matieres.push(rec); save(db); return rec;
  }
  function updateMatiere(id, data) {
    const db = load(); const i = db.matieres.findIndex(m => m.id === +id); if (i < 0) return null;
    const next = { ...db.matieres[i], ...data, nom: (data.nom ?? db.matieres[i].nom).trim() }; delete next.coefficient;
    _checkMatiere(db, next, +id);
    db.matieres[i] = next; save(db); return next;
  }
  function _cmHasNotes(db, cmId) { return db.notes.some(n => n.id_classe_matiere === cmId); }
  function deleteMatiere(id) {
    const db = load();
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
    if (!db.matieres.some(m => m.id === +data.id_matiere)) throw new Error('Matière introuvable.');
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
  function getTypesEval(id_cat) {
    const l = load().types_evaluation.slice().sort((a, b) => a.id_categorie - b.id_categorie || a.ordre - b.ordre);
    return id_cat ? l.filter(t => t.id_categorie === +id_cat) : l;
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
    _checkType(db, data);
    const ordre = db.types_evaluation.filter(t => t.id_categorie === data.id_categorie).reduce((m, t) => Math.max(m, t.ordre || 0), 0) + 1;
    const rec = { id: nextId(db, 'types_evaluation'), ordre, ...data }; db.types_evaluation.push(rec); save(db); return rec;
  }
  function updateTypeEval(id, data) {
    const db = load(); const i = db.types_evaluation.findIndex(t => t.id === +id); if (i < 0) return null;
    const next = { ...db.types_evaluation[i], ...data, nom: (data.nom ?? db.types_evaluation[i].nom).trim() };
    next.id_categorie = db.types_evaluation[i].id_categorie; delete next.coefficient;   // le niveau d'un type ne change pas ; aucun poids
    _checkType(db, next, +id);
    db.types_evaluation[i] = next; save(db); return next;
  }
  function deleteTypeEval(id) {
    const db = load();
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
  function saveNotes(id_evaluation, entries) {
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
    const now = new Date().toISOString(); const removed = new Set(); let saved = 0, deleted = 0;
    ops.forEach(o => {
      const key = o.cm + '|' + o.insc; const k = index.get(key);
      if (o.v === null) { if (k !== undefined) { removed.add(k); deleted++; } return; }
      if (k !== undefined) { if (db.notes[k].valeur !== o.v) { db.notes[k] = { ...db.notes[k], valeur: o.v, date_modification: now }; saved++; } }
      else { index.set(key, db.notes.length); db.notes.push({ id: nextId(db, 'notes'), id_evaluation: ev.id, id_classe_matiere: o.cm, id_inscription: o.insc, valeur: o.v, date_saisie: now, date_modification: now }); saved++; }
    });
    if (removed.size) db.notes = db.notes.filter((_, k) => !removed.has(k));
    if (saved || deleted) save(db);
    return { saved, deleted };
  }
  function deleteNote(id) { const db = load(); db.notes = db.notes.filter(n => n.id !== +id); save(db); }

  /* ══════════════════════════════════════════════════
     API : UTILISATEURS / JOURNAL / SAUVEGARDES
  ══════════════════════════════════════════════════ */
  function getAdmins(actif = null) { const db = load(); return actif === null ? db.admins : db.admins.filter(a => a.actif === actif); }
  function getAdminById(id)  { return load().admins.find(a => a.id === +id) || null; }
  function getAdminByUser(u) { return load().admins.find(a => a.utilisateur === u) || null; }
  function createAdmin(data) {
    const db = load();
    if (db.admins.find(a => a.utilisateur === data.utilisateur)) throw new Error('Cet identifiant existe déjà.');
    if (db.admins.find(a => a.email === data.email)) throw new Error('Cet email est déjà utilisé.');
    const rec = { id: nextId(db, 'admins'), ...data, actif: 1, tentatives: 0, bloque_jusqu: null, date_creation: new Date().toISOString() };
    db.admins.push(rec); save(db); return rec;
  }
  function updateAdmin(id, data) { const db = load(); const i = db.admins.findIndex(a => a.id === +id); if (i < 0) return null; db.admins[i] = { ...db.admins[i], ...data }; save(db); return db.admins[i]; }
  function loginAttempt(utilisateur, motDePasse) {
    const db = load();
    const i = db.admins.findIndex(a => a.utilisateur === utilisateur);
    if (i < 0) return { ok: false, msg: 'Identifiant ou mot de passe incorrect.' };
    const admin = db.admins[i];
    if (!admin.actif) return { ok: false, msg: 'Ce compte est désactivé.' };
    if (admin.bloque_jusqu && new Date() < new Date(admin.bloque_jusqu)) {
      const mins = Math.ceil((new Date(admin.bloque_jusqu) - new Date()) / 60000);
      return { ok: false, msg: `Compte bloqué. Réessayez dans ${mins} min.` };
    }
    if (admin.mot_de_passe !== motDePasse) {
      const t = (admin.tentatives || 0) + 1;
      if (t >= 5) { db.admins[i] = { ...admin, tentatives: 0, bloque_jusqu: new Date(Date.now() + 15 * 60 * 1000).toISOString() }; save(db); return { ok: false, msg: 'Compte bloqué après 5 tentatives. Réessayez dans 15 min.' }; }
      db.admins[i] = { ...admin, tentatives: t }; save(db); return { ok: false, msg: `Mot de passe incorrect. ${5 - t} tentative(s) restante(s).` };
    }
    db.admins[i] = { ...admin, tentatives: 0, bloque_jusqu: null }; save(db);
    const connecte = { ...db.admins[i], mot_de_passe: undefined, ecole_id: ECOLE_ID };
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

      cms.forEach(cm => {
        const r = _rangs(eleves.map(e => ({ id: e.id_inscription, v: e.matieres[cm.id].moyenne })));
        eleves.forEach(e => { e.matieres[cm.id].rang = r.get(e.id_inscription) || null; });
      });
      const rg = _rangs(eleves.map(e => ({ id: e.id_inscription, v: e.moyenne_generale })));
      eleves.forEach(e => { e.rang = rg.get(e.id_inscription) || null; });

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
      const r = _rangs(annuel.map(a => ({ id: a.id_inscription, v: a.moyenne })));
      annuel.forEach(a => { a.rang = r.get(a.id_inscription) || null; });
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
      return { periode: p, moyenne: r?.moyenne_generale ?? null, rang: r?.rang ?? null, appreciation: r?.appreciation ?? '—', effectif: res.periodes[p.id].effectif, statut: r?.statut || 'vide' };
    });
    const ann = res.annuel.find(a => a.id_inscription === +id_inscription);
    return { periode: pr, per, row, trimestres, annuel: ann, effectif: per.effectif, categorie: res.categorie };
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
  function statistiquesClasse(id_classe, id_annee, id_periode) {
    return memo(`stats|${id_classe}|${id_annee}|${id_periode}`, () => {
      const per = calculerPeriode(id_classe, id_annee, id_periode); if (!per) return null;
      const compo = per.types.find(t => t.code === 'compo') || per.types[per.types.length - 1];
      const seuil = per.seuil;
      const pair = (arr, f) => ({ T: arr.filter(f).length, F: arr.filter(f).filter(e => e.eleve.sexe === 'F').length });
      const eff = pair(per.eleves, () => true);
      const base = per.eleves;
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
      return { classe: per.classe, categorie: per.categorie, bareme: per.bareme, seuil, global: g, matieres, tranches,
        moyenne_classe: per.moyenne_classe, max: per.max, min: per.min };
    });
  }

  /**
   * Statistiques de l'ANNÉE d'une classe (moyennes annuelles = moyenne des périodes de la catégorie) : même structure que statistiquesClasse
   * (effectif, ont composé, ont / n'ont pas la moyenne, tranches). « Ont composé » = au moins une composition > 0 sur l'année.
   */
  function statistiquesAnnuelles(id_classe, id_annee) {
    return memo(`statsAn|${id_classe}|${id_annee}`, () => {
      const calc = calculerClasse(id_classe, id_annee); if (!calc) return null;
      const cat = calc.categorie, seuil = cat.seuil;
      const tCompo = Object.values(calc.periodes)[0].types.find(t => t.code === 'compo');
      const L = calc.annuel.map(a => ({ eleve: a.eleve, v: a.moyenne,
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
      const evolution = getPeriodesParNumero(id_categorie).map(p => {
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
    load, save, reset, exportJSON, exportCSV, exportToTxt, importFromFile, download, migrate,
    openFileHandle, restoreFileHandle, reconnectFile, readFromFile, syncToFile, onChange,
    get linked() { return !!_fileHandle; },
    get fileHandle() { return _fileHandle; },
    get pendingWrite() { return _pendingWrite; },
    get version() { return SCHEMA_VERSION; },
    get revision() { return _rev; },
    /* École / Années / Catégories / Périodes */
    getDocumentsDelivres, ajouterDocumentDelivre,
    getEcole, updateEcole, getEtablissements, ecoleId, useEcole, ecolePreferee, accesAutorise, creerEtablissement, defaultModele,
    getAnnees, getAnneeActive, getAnneeById, createAnnee, updateAnnee, deleteAnnee,
    getCategories, getCategorieById, getCategorieDeClasse, createCategorie, updateCategorie, deleteCategorie,
    getPeriodes, getPeriodeById, periodeDeClasse, getPeriodesParNumero, situationLabel, createPeriode, updatePeriode, deletePeriode,
    /* Classes */
    getClasses, getClasseById, createClasse, updateClasse, deleteClasse,
    /* Élèves & inscriptions */
    getEleves, getEleveById, getEleveByMatricule, createEleve, updateEleve, archiverEleve, restaurerEleve,
    getInscriptions, getInscriptionById, getInscriptionEleve, getEffectif, createInscription, updateInscription,
    getPassages, getPassageById, peutValiderPassage, getAnneeSuivante, classeSuivante, preparerPassages, creerPassageManuel, modifierPassage, validerPassage, refuserPassage, getParcoursEleve,
    /* Matières */
    getMatieres, getMatiereById, createMatiere, updateMatiere, deleteMatiere,
    getClasseMatieres, getClasseMatiereById, getHistoriqueCoefficients, createClasseMatiere, affecterMatiere, updateClasseMatiere, deleteClasseMatiere, setAffectationsClasse,
    /* Types éval, évaluations, notes */
    getTypesEval, getTypeEvalById, createTypeEval, updateTypeEval, deleteTypeEval,
    getEvaluations, getEvaluationById, findEvaluation, getOrCreateEvaluation, setEvaluationStatut, deleteEvaluation,
    getNotes, getNotesMap, saveNotes, deleteNote,
    /* Admins, journal, sauvegardes */
    getAdmins, getAdminById, getAdminByUser, createAdmin, updateAdmin, loginAttempt,
    getJournal, addJournal,
    getSauvegardes, creerSauvegarde, restaurerSauvegarde,
    /* Calculs */
    appreciation, decisionAnnuelle, FORMULES, rangLabel, round, DECISIONS, REFERENCE_SECONDAIRE, defaultDecisions, estPrimaire,
    calculerPeriode, calculerClasse, getSituationEleve, statistiquesClasse, statistiquesAnnuelles, repartitionMoyennes, resumeAnnee, indicateursDashboard
  };
  API.setSession = setSession; API.getSession = getSession; API.peut = peut; API.peutRole = peutRole; API.exiger = exiger; API.initialiserEtablissement = initialiserEtablissement;
  API.getRoles = getRoles; API.getRole = getRole; API.getPermissions = getPermissions; API.createRole = createRole; API.updateRole = updateRole; API.deleteRole = deleteRole;
  API.PERM_LIBELLES = PERM_LIBELLES; API.idPerm = idPerm;
  Object.assign(API, { getAnneeVue, setAnneeVue, consultationSeule, onAnneeChange, getValidationResultats, statutResultats, getValidationsResultats, validerResultatsDefinitifs, rouvrirResultats, classementTop,
    initStockage, creerSauvegardeDurable, getSauvegardesDurables, lireSauvegardeDurable, restaurerSauvegardeDurable, reinitialiser, texteSauvegarde, infoStockage });

  /* ── CONTRÔLE D'ACCÈS : chaque opération qui modifie des données exige la permission correspondante (voir PERMISSIONS) ── */
  const GARDES = {
    createEleve: 'eleves.creer', updateEleve: 'eleves.modifier', archiverEleve: 'eleves.archiver', restaurerEleve: 'eleves.archiver',
    createClasse: 'classes.gerer', updateClasse: 'classes.gerer', deleteClasse: 'classes.gerer',
    createInscription: 'inscriptions.gerer', updateInscription: 'inscriptions.gerer',
    preparerPassages: 'passages.gerer', creerPassageManuel: 'passages.gerer', modifierPassage: 'passages.gerer', validerPassage: 'passages.valider', refuserPassage: 'passages.valider',
    createMatiere: 'matieres.gerer', updateMatiere: 'matieres.gerer', deleteMatiere: 'matieres.gerer',
    createClasseMatiere: 'affectations.gerer', affecterMatiere: 'affectations.gerer', updateClasseMatiere: 'affectations.gerer', deleteClasseMatiere: 'affectations.gerer', setAffectationsClasse: 'affectations.gerer',
    createTypeEval: 'parametrage.configuration', updateTypeEval: 'parametrage.configuration', deleteTypeEval: 'parametrage.configuration',
    createCategorie: 'parametrage.configuration', updateCategorie: 'parametrage.configuration', deleteCategorie: 'parametrage.configuration',
    createPeriode: 'parametrage.configuration', updatePeriode: 'parametrage.configuration', deletePeriode: 'parametrage.configuration',
    updateEcole: 'parametrage.ecole', createAnnee: 'parametrage.annees', updateAnnee: 'parametrage.annees', deleteAnnee: 'parametrage.annees',
    getOrCreateEvaluation: 'notes.saisir', saveNotes: 'notes.saisir', deleteNote: 'notes.saisir', deleteEvaluation: 'notes.rouvrir',
    createAdmin: 'administration.utilisateurs', updateAdmin: 'administration.utilisateurs',
    creerSauvegarde: 'administration.sauvegardes', restaurerSauvegarde: 'administration.sauvegardes', importFromFile: 'administration.sauvegardes',
    ajouterDocumentDelivre: 'documents.generer'
  };
  Object.entries(GARDES).forEach(([nom, perm]) => { const f = API[nom]; if (typeof f !== 'function') throw new Error('Garde sur une fonction absente : ' + nom); API[nom] = (...a) => { exiger(perm); return f(...a); }; });
  { const f = API.setEvaluationStatut; API.setEvaluationStatut = (id, statut, ...r) => { exiger(statut === 'verrouillee' ? 'notes.verrouiller' : 'notes.rouvrir'); return f(id, statut, ...r); }; }
  { const f = API.reset; API.reset = (...a) => { exiger('administration.reinitialiser'); return f(...a); }; }
  return API;
})();
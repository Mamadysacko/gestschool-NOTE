/* ═══════════════════════════════════════════════════════════
   GEST SCHOOL — DONNÉES DE DÉMONSTRATION (TESTS UNIQUEMENT)
   Ce fichier N'EST PAS chargé par l'application (index.html) : il sert aux bancs de test (TEST-APPLICATION.html, tests Node / navigateur).
   Lorsqu'il est chargé AVANT data.js dans un stockage vide, la base de démonstration (établissement fictif, classes, élèves, notes)
   remplace la base commerciale vierge. Ne jamais l'inclure dans une installation client.
═══════════════════════════════════════════════════════════ */
globalThis.GS_DONNEES_DEMO = function (h) {
  const { defaultScale, defaultDecisions, defaultTypes, defaultPeriodes, defaultModele, estPrimaire, SCHEMA_VERSION } = h;
  const profilHistorique = () => ({
    ...defaultModele(), republique: 'RÉPUBLIQUE DE GUINÉE', devise_pays: 'Travail - Justice - Solidarité', pays_court: 'Guinée',
    drapeau: ['#ce1126', '#fcd116', '#009460'], afficher_drapeau: true,
    mention_nb: 'Toute modification, rature ou falsification sur le bulletin la rend invalide et entraîne des sanctions disciplinaires.'
  });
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
        id: 1, nom: '', code_ecole: 'IBK-DIXINN-001', sigle: 'IBK', devise: 'GNF', logo: null,
        email: 'gsibrahimababakake@gmail.com', telephone: '(+224) 624-24-56-24 / 624-39-68-84',
        adresse: 'Dixinn-Centre I', quartier: 'Dixinn', ville: 'Conakry', pays: 'Guinée', region: 'Conakry', prefecture: 'Dixinn',
        type_etablissement: 'Primaire-Collège-Lycée',
        ministere: 'MEPU-A', ire: 'IRE/CONAKRY', dce: 'DCE/ DIXINN', dsse: 'DSSE : DIXINN', quartier_entete: 'QUARTIER : DIXINN-CENTRE 1',
        directeur_etudes: 'M. Souleymane SOUMAH', directeur_general: 'M. Leonard SOUMAH', passage_valideurs: ['superadmin', 'directeur'], modele: profilHistorique(), configure: true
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
};

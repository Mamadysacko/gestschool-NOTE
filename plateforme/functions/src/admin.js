'use strict';
// Fonctions appelées par le portail administrateur (protocole des fonctions appelables). Chacune vérifie le compte,
// le rôle et, pour les actions sensibles, une connexion récente ; chacune écrit son entrée dans le journal d'audit.
// Chaque fonction est un DESCRIPTEUR { permission, traitement, options } indépendant de l'hébergeur : il est exécuté
// par executerAppel (ci-dessous), depuis Cloudflare Workers (serveur/worker.mjs) ou Firebase Functions (index.js).
const {
  db, auth, FieldValue, Timestamp, ROLES, PARAMETRES_DEFAUT, ErreurApi, secret, viderCache, erreur, V, comparerVersions, exigerAdmin, journaliser, ipDe
} = require('./commun');
const { genererCle, empreinteCle, apercuCle } = require('./crypto');
const { executerMaintenance } = require('./maintenance');

const poivre = () => secret('LICENCE_POIVRE');

function appel(permission, traitement, options = {}) { return { permission, traitement, options }; }

// Exécution d'un descripteur : contrôle d'accès, adresse IP pour le journal, erreurs inattendues masquées.
// request = { auth: { uid, token } | null, data, rawRequest: { headers, ip } }
async function executerAppel(desc, request) {
  if (desc.brut) return desc.traitement(request.data || {}, request);
  const acteur = await exigerAdmin(request, desc.permission);
  acteur.ip = ipDe(request);
  try {
    return await desc.traitement(request.data || {}, acteur, request);
  } catch (e) {
    if (e instanceof ErreurApi) throw e;
    console.error('Erreur inattendue', JSON.stringify({ permission: desc.permission, message: e.message, stack: e.stack }));
    throw erreur('internal', 'Erreur interne : l’opération n’a pas été effectuée.');
  }
}
exports.executerAppel = executerAppel;
const extra = (acteur, o = {}) => ({ ...o, ip: acteur.ip });
// Adresse de publication par défaut d'un produit (variable URL_MAJ_<PRODUIT> du serveur, voir scripts/configurer.mjs)
const urlMisesAJour = (id) => (process.env[`URL_MAJ_${id.toUpperCase()}`] || '').replace(/\/+$/, '');
const PRODUITS_INITIAUX = [
  ['gestschool', 'GEST SCHOOL', 'GS', 'Gestion scolaire : élèves, inscriptions, notes, bulletins, attestations et rapports'],
  ['gestscolarite', 'GEST SCHOOL SCOLARITÉ', 'GSS', 'Gestion financière : frais de scolarité, paiements, caisse, dépenses, paie et états financiers']
];

/* ═══ Initialisation et administrateurs ═══════════════════════════════════════ */

// Premier super administrateur : possible une seule fois, pour l'adresse configurée, e-mail vérifié.
exports.initialiserPlateforme = { brut: true, traitement: async (_d, request) => {
  if (!request.auth) throw erreur('unauthenticated', 'Connexion requise.');
  const email = String(request.auth.token.email || '').toLowerCase();
  const attendu = String(process.env.SUPER_ADMIN_EMAIL || '').toLowerCase();
  if (!attendu || email !== attendu) throw erreur('permission-denied', 'Ce compte n’est pas autorisé à initialiser la plateforme.');
  if (request.auth.token.email_verified !== true) throw erreur('failed-precondition', 'Vérifiez d’abord votre adresse e-mail.');
  return db.runTransaction(async (tx) => {
    const existants = await tx.get(db.collection('administrateurs').limit(1));
    if (!existants.empty) throw erreur('already-exists', 'La plateforme est déjà initialisée.');
    const admin = { email, nom: request.auth.token.name || email, role: 'super_admin', actif: true, cree_le: FieldValue.serverTimestamp(), cree_par: 'initialisation' };
    tx.set(db.doc(`administrateurs/${request.auth.uid}`), admin);
    tx.set(db.doc('parametres/global'), { ...PARAMETRES_DEFAUT, modifie_le: FieldValue.serverTimestamp() });
    // Produits commercialisés par KJS GROUP (modifiables ensuite dans le portail)
    for (const [id, nom, prefixe_cle, description] of PRODUITS_INITIAUX) {
      tx.set(db.doc(`produits/${id}`), { nom, prefixe_cle, description, actif: true, derniere_version: null, version_minimale_supportee: null, url_mises_a_jour: urlMisesAJour(id), cree_le: FieldValue.serverTimestamp() });
    }
    journaliser(tx, { uid: request.auth.uid, email, role: 'super_admin' }, 'plateforme.initialiser', { type: 'administrateur', id: request.auth.uid }, { ip: ipDe(request) });
    return { ok: true };
  });
} };

exports.journaliserConnexion = appel(null, async (_d, acteur) => {
  await journaliser(null, acteur, 'portail.connexion', { type: 'administrateur', id: acteur.uid }, extra(acteur));
  await db.doc(`administrateurs/${acteur.uid}`).update({ derniere_connexion: FieldValue.serverTimestamp() });
  return { ok: true, role: acteur.role };
});

exports.creerAdministrateur = appel('administrateurs.gerer', async (d, acteur) => {
  const email = V.email(d.email, 'email');
  const nom = V.texte(d.nom, 'nom', { min: 2, max: 120 });
  const role = V.choix(d.role, 'role', Object.keys(ROLES));
  let utilisateur;
  try { utilisateur = await auth.getUserByEmail(email); } catch { utilisateur = await auth.createUser({ email, displayName: nom, emailVerified: false }); }
  const ref = db.doc(`administrateurs/${utilisateur.uid}`);
  await db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) throw erreur('already-exists', 'Cet administrateur existe déjà.');
    const doc = { email, nom, role, actif: true, cree_le: FieldValue.serverTimestamp(), cree_par: acteur.email };
    tx.set(ref, doc);
    journaliser(tx, acteur, 'administrateur.creer', { type: 'administrateur', id: utilisateur.uid }, extra(acteur, { apres: { email, nom, role } }));
  });
  // Lien de définition du mot de passe, à transmettre à la personne (aucun mot de passe n'est choisi par l'émetteur)
  const lien = await auth.generatePasswordResetLink(email);
  return { uid: utilisateur.uid, lien_mot_de_passe: lien };
});

exports.modifierAdministrateur = appel('administrateurs.gerer', async (d, acteur) => {
  const uid = V.id(d.uid, 'uid');
  const ref = db.doc(`administrateurs/${uid}`);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erreur('not-found', 'Administrateur introuvable.');
    const avant = s.data();
    const maj = {};
    if (d.role !== undefined) maj.role = V.choix(d.role, 'role', Object.keys(ROLES));
    if (d.actif !== undefined) maj.actif = d.actif === true;
    if (d.nom !== undefined) maj.nom = V.texte(d.nom, 'nom', { min: 2, max: 120 });
    const perdSuperAdmin = avant.role === 'super_admin' && avant.actif && ((maj.role && maj.role !== 'super_admin') || maj.actif === false);
    if (perdSuperAdmin) {
      const supers = await tx.get(db.collection('administrateurs').where('role', '==', 'super_admin').where('actif', '==', true));
      if (supers.size <= 1) throw erreur('failed-precondition', 'Il doit rester au moins un super administrateur actif.');
    }
    tx.update(ref, { ...maj, modifie_le: FieldValue.serverTimestamp(), modifie_par: acteur.email });
    journaliser(tx, acteur, 'administrateur.modifier', { type: 'administrateur', id: uid }, extra(acteur, { avant: { role: avant.role, actif: avant.actif, nom: avant.nom }, apres: maj }));
  });
  if (d.actif === false) await auth.revokeRefreshTokens(uid);
  return { ok: true };
});

/* ═══ Produits ════════════════════════════════════════════════════════════════ */

exports.enregistrerProduit = appel('produits.ecrire', async (d, acteur) => {
  const id = V.id(d.id, 'code produit').toLowerCase();
  const doc = {
    nom: V.texte(d.nom, 'nom', { min: 2, max: 120 }),
    description: V.texte(d.description, 'description', { max: 500, requis: false }),
    prefixe_cle: V.texte(d.prefixe_cle, 'préfixe des clés', { min: 2, max: 6 }).toUpperCase(),
    actif: d.actif !== false,
    // Adresse des fichiers de mise à jour (latest.yml + installateur), par exemple une page de publications GitHub
    url_mises_a_jour: V.texte(d.url_mises_a_jour, 'adresse des mises à jour', { max: 300, requis: false }).replace(/\/+$/, '')
  };
  if (!/^[A-Z]{2,6}$/.test(doc.prefixe_cle)) throw erreur('invalid-argument', 'Préfixe des clés : 2 à 6 lettres.');
  if (doc.url_mises_a_jour && !/^https:\/\/[^\s]+$/i.test(doc.url_mises_a_jour) && !/^http:\/\/127\.0\.0\.1[:/]/.test(doc.url_mises_a_jour)) throw erreur('invalid-argument', 'Adresse des mises à jour : https://… attendu.');
  const ref = db.doc(`produits/${id}`);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    tx.set(ref, { ...doc, ...(s.exists ? {} : { cree_le: FieldValue.serverTimestamp(), version_minimale_supportee: null, derniere_version: null }), modifie_le: FieldValue.serverTimestamp() }, { merge: true });
    journaliser(tx, acteur, s.exists ? 'produit.modifier' : 'produit.creer', { type: 'produit', id }, extra(acteur, { avant: s.exists ? s.data() : null, apres: doc }));
  });
  return { id };
});

/* ═══ Clients et établissements ═══════════════════════════════════════════════ */

const CHAMPS_CLIENT = (d) => ({
  nom: V.texte(d.nom, 'nom', { min: 2, max: 160 }),
  type: V.choix(d.type, 'type', ['ecole_primaire', 'college', 'lycee', 'groupe_scolaire', 'universite', 'centre_formation', 'entreprise', 'autre']),
  pays: V.texte(d.pays, 'pays', { max: 80, requis: false }),
  ville: V.texte(d.ville, 'ville', { max: 80, requis: false }),
  adresse: V.texte(d.adresse, 'adresse', { max: 200, requis: false }),
  contact_nom: V.texte(d.contact_nom, 'contact', { max: 120, requis: false }),
  contact_email: V.email(d.contact_email, 'e-mail du contact', { requis: false }),
  contact_telephone: V.texte(d.contact_telephone, 'téléphone', { max: 40, requis: false }),
  statut: V.choix(d.statut, 'statut', ['prospect', 'actif', 'suspendu', 'archive'], { requis: false, defaut: 'actif' }),
  partage_donnees: V.choix(d.partage_donnees, 'partage des données', ['technique', 'technique_et_usage'], { requis: false, defaut: 'technique' }),
  notes: V.texte(d.notes, 'notes', { max: 2000, requis: false })
});

exports.enregistrerClient = appel('clients.ecrire', async (d, acteur) => {
  const champs = CHAMPS_CLIENT(d);
  const ref = d.id ? db.doc(`clients/${V.id(d.id, 'id')}`) : db.collection('clients').doc();
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (d.id && !s.exists) throw erreur('not-found', 'Client introuvable.');
    tx.set(ref, { ...champs, ...(s.exists ? {} : { cree_le: FieldValue.serverTimestamp(), cree_par: acteur.email }), modifie_le: FieldValue.serverTimestamp() }, { merge: true });
    journaliser(tx, acteur, s.exists ? 'client.modifier' : 'client.creer', { type: 'client', id: ref.id }, extra(acteur, { avant: s.exists ? s.data() : null, apres: champs }));
  });
  return { id: ref.id };
});

/* ═══ Contrats et renouvellements ═════════════════════════════════════════════ */

exports.enregistrerContrat = appel('contrats.ecrire', async (d, acteur) => {
  const champs = {
    client_id: V.id(d.client_id, 'client'),
    produit_id: V.id(d.produit_id, 'produit'),
    reference: V.texte(d.reference, 'référence', { min: 2, max: 60 }),
    debut: V.date(d.debut, 'début'),
    fin: V.date(d.fin, 'fin', { finDeJour: true }),
    montant: V.montant(d.montant ?? 0, 'montant'),
    devise: V.choix(d.devise, 'devise', ['GNF', 'XOF', 'EUR', 'USD'], { requis: false, defaut: 'GNF' }),
    periodicite: V.choix(d.periodicite, 'périodicité', ['unique', 'mensuelle', 'trimestrielle', 'annuelle'], { requis: false, defaut: 'annuelle' }),
    renouvellement_auto: d.renouvellement_auto === true,
    statut: V.choix(d.statut, 'statut', ['brouillon', 'actif', 'termine', 'resilie'], { requis: false, defaut: 'actif' }),
    notes: V.texte(d.notes, 'notes', { max: 2000, requis: false })
  };
  if (champs.fin.toMillis() <= champs.debut.toMillis()) throw erreur('invalid-argument', 'La fin du contrat doit suivre son début.');
  const ref = d.id ? db.doc(`contrats/${V.id(d.id, 'id')}`) : db.collection('contrats').doc();
  await db.runTransaction(async (tx) => {
    const [client, produit, s] = await Promise.all([tx.get(db.doc(`clients/${champs.client_id}`)), tx.get(db.doc(`produits/${champs.produit_id}`)), tx.get(ref)]);
    if (!client.exists) throw erreur('not-found', 'Client introuvable.');
    if (!produit.exists) throw erreur('not-found', 'Produit introuvable.');
    if (d.id && !s.exists) throw erreur('not-found', 'Contrat introuvable.');
    tx.set(ref, { ...champs, ...(s.exists ? {} : { cree_le: FieldValue.serverTimestamp(), cree_par: acteur.email }), modifie_le: FieldValue.serverTimestamp() }, { merge: true });
    journaliser(tx, acteur, s.exists ? 'contrat.modifier' : 'contrat.creer', { type: 'contrat', id: ref.id }, extra(acteur, { avant: s.exists ? s.data() : null, apres: champs }));
  });
  return { id: ref.id };
});

exports.renouvelerContrat = appel('contrats.ecrire', async (d, acteur) => {
  const ref = db.doc(`contrats/${V.id(d.id, 'id')}`);
  const fin = V.date(d.nouvelle_fin, 'nouvelle fin', { finDeJour: true });
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erreur('not-found', 'Contrat introuvable.');
    const c = s.data();
    if (fin.toMillis() <= c.fin.toMillis()) throw erreur('invalid-argument', 'La nouvelle échéance doit suivre l’échéance actuelle.');
    const maj = { fin, statut: 'actif', renouvellements: FieldValue.arrayUnion({ ancienne_fin: c.fin, nouvelle_fin: fin, par: acteur.email, le: Timestamp.now() }) };
    if (d.montant !== undefined) maj.montant = V.montant(d.montant, 'montant');
    tx.update(ref, { ...maj, modifie_le: FieldValue.serverTimestamp() });
    journaliser(tx, acteur, 'contrat.renouveler', { type: 'contrat', id: ref.id }, extra(acteur, { avant: { fin: c.fin, montant: c.montant }, apres: { fin, montant: maj.montant ?? c.montant } }));
  });
  return { ok: true };
});

/* ═══ Paiements (revenus effectivement enregistrés) ═══════════════════════════ */

exports.enregistrerPaiement = appel('paiements.ecrire', async (d, acteur) => {
  const champs = {
    client_id: V.id(d.client_id, 'client'),
    contrat_id: d.contrat_id ? V.id(d.contrat_id, 'contrat') : null,
    montant: V.montant(d.montant, 'montant'),
    devise: V.choix(d.devise, 'devise', ['GNF', 'XOF', 'EUR', 'USD'], { requis: false, defaut: 'GNF' }),
    date: V.date(d.date, 'date'),
    mode: V.choix(d.mode, 'mode', ['especes', 'virement', 'mobile_money', 'cheque', 'carte', 'autre']),
    reference: V.texte(d.reference, 'référence', { max: 80, requis: false })
  };
  if (champs.montant <= 0) throw erreur('invalid-argument', 'Le montant doit être positif.');
  const ref = db.collection('paiements').doc();
  await db.runTransaction(async (tx) => {
    if (!(await tx.get(db.doc(`clients/${champs.client_id}`))).exists) throw erreur('not-found', 'Client introuvable.');
    if (champs.contrat_id) {
      const c = await tx.get(db.doc(`contrats/${champs.contrat_id}`));
      if (!c.exists || c.data().client_id !== champs.client_id) throw erreur('invalid-argument', 'Ce contrat n’appartient pas à ce client.');
    }
    tx.set(ref, { ...champs, statut: 'valide', cree_le: FieldValue.serverTimestamp(), cree_par: acteur.email });
    journaliser(tx, acteur, 'paiement.enregistrer', { type: 'paiement', id: ref.id }, extra(acteur, { apres: champs }));
  });
  return { id: ref.id };
});

exports.annulerPaiement = appel('paiements.ecrire', async (d, acteur) => {
  const ref = db.doc(`paiements/${V.id(d.id, 'id')}`);
  const motif = V.texte(d.motif, 'motif', { min: 3, max: 300 });
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erreur('not-found', 'Paiement introuvable.');
    if (s.data().statut === 'annule') throw erreur('failed-precondition', 'Paiement déjà annulé.');
    tx.update(ref, { statut: 'annule', annule_le: FieldValue.serverTimestamp(), annule_par: acteur.email, motif_annulation: motif });
    journaliser(tx, acteur, 'paiement.annuler', { type: 'paiement', id: ref.id }, extra(acteur, { avant: { statut: 'valide', montant: s.data().montant }, apres: { statut: 'annule' }, details: { motif } }));
  });
  return { ok: true };
});

/* ═══ Licences ════════════════════════════════════════════════════════════════ */

const TYPES_LICENCE = ['annuelle', 'pluriannuelle', 'perpetuelle', 'essai', 'abonnement'];

// Crée une clé unique (index « cles/{empreinte} » créé dans la même transaction : aucune collision possible)
async function nouvelleCle(tx, prefixe, licenceId) {
  for (let i = 0; i < 5; i++) {
    const cle = genererCle(prefixe);
    const empreinte = empreinteCle(cle, poivre());
    const ref = db.doc(`cles/${empreinte}`);
    if (!(await tx.get(ref)).exists) return { cle, empreinte, ref, licenceId };
  }
  throw erreur('internal', 'Impossible de générer une clé unique.');
}

exports.creerLicence = appel('licences.ecrire', async (d, acteur) => {
  const champs = {
    produit_id: V.id(d.produit_id, 'produit'),
    client_id: V.id(d.client_id, 'client'),
    contrat_id: d.contrat_id ? V.id(d.contrat_id, 'contrat') : null,
    type: V.choix(d.type, 'type', TYPES_LICENCE),
    max_installations: V.entier(d.max_installations ?? 1, 'installations maximales', { min: 1, max: 500 }),
    hors_ligne_jours: V.entier(d.hors_ligne_jours, 'jours hors ligne', { min: 0, max: 365, requis: false }),
    expire_le: V.date(d.expire_le, 'expiration', { requis: false, finDeJour: true }),
    notes: V.texte(d.notes, 'notes', { max: 2000, requis: false })
  };
  if (champs.type === 'perpetuelle') champs.expire_le = null;
  else if (!champs.expire_le) throw erreur('invalid-argument', 'Date d’expiration obligatoire pour ce type de licence.');
  else if (champs.expire_le.toMillis() < Date.now()) throw erreur('invalid-argument', 'La date d’expiration est déjà passée.');
  const ref = db.collection('licences').doc();
  let cleClaire;
  await db.runTransaction(async (tx) => {
    const [produit, client] = await Promise.all([tx.get(db.doc(`produits/${champs.produit_id}`)), tx.get(db.doc(`clients/${champs.client_id}`))]);
    if (!produit.exists || produit.data().actif === false) throw erreur('not-found', 'Produit introuvable ou inactif.');
    if (!client.exists) throw erreur('not-found', 'Client introuvable.');
    if (champs.contrat_id) {
      const c = await tx.get(db.doc(`contrats/${champs.contrat_id}`));
      if (!c.exists || c.data().client_id !== champs.client_id) throw erreur('invalid-argument', 'Ce contrat n’appartient pas à ce client.');
    }
    const k = await nouvelleCle(tx, produit.data().prefixe_cle, ref.id);
    cleClaire = k.cle;
    tx.create(k.ref, { licence_id: ref.id, cree_le: FieldValue.serverTimestamp() });
    const doc = {
      ...champs, client_nom: client.data().nom, statut: 'active', cle_empreinte: k.empreinte, cle_apercu: apercuCle(k.cle),
      installations_actives: 0, activee_le: null, cree_le: FieldValue.serverTimestamp(), cree_par: acteur.email,
      remplace_licence_id: null, remplacee_par_id: null
    };
    tx.set(ref, doc);
    journaliser(tx, acteur, 'licence.creer', { type: 'licence', id: ref.id }, extra(acteur, { apres: { ...champs, cle_apercu: doc.cle_apercu } }));
  });
  return { id: ref.id, cle: cleClaire };
}, { secrets: ['LICENCE_POIVRE'] });

async function changerLicence(id, acteur, action, verifier, maj, details) {
  const ref = db.doc(`licences/${V.id(id, 'licence')}`);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erreur('not-found', 'Licence introuvable.');
    const l = s.data();
    verifier(l);
    const m = typeof maj === 'function' ? maj(l) : maj;
    tx.update(ref, { ...m, modifie_le: FieldValue.serverTimestamp(), modifie_par: acteur.email });
    const avant = Object.fromEntries(Object.keys(m).map((k) => [k, l[k] ?? null]));
    journaliser(tx, acteur, action, { type: 'licence', id: ref.id }, extra(acteur, { avant, apres: m, details }));
  });
}
const pasDefinitive = (l) => { if (['revoquee', 'remplacee'].includes(l.statut)) throw erreur('failed-precondition', 'Licence révoquée ou remplacée : opération impossible.'); };

exports.renouvelerLicence = appel('licences.ecrire', async (d, acteur) => {
  const expire = V.date(d.expire_le, 'nouvelle expiration', { finDeJour: true });
  await changerLicence(d.id, acteur, 'licence.renouveler', (l) => {
    pasDefinitive(l);
    if (l.type === 'perpetuelle') throw erreur('failed-precondition', 'Une licence perpétuelle n’expire pas.');
    if (expire.toMillis() <= Math.max(Date.now(), l.expire_le?.toMillis() || 0)) throw erreur('invalid-argument', 'La nouvelle expiration doit suivre l’expiration actuelle et la date du jour.');
  }, { expire_le: expire });
  return { ok: true };
});

exports.modifierLicence = appel('licences.ecrire', async (d, acteur) => {
  const m = {};
  if (d.max_installations !== undefined) m.max_installations = V.entier(d.max_installations, 'installations maximales', { min: 1, max: 500 });
  if (d.hors_ligne_jours !== undefined) m.hors_ligne_jours = V.entier(d.hors_ligne_jours, 'jours hors ligne', { min: 0, max: 365, requis: false });
  if (d.notes !== undefined) m.notes = V.texte(d.notes, 'notes', { max: 2000, requis: false });
  if (!Object.keys(m).length) throw erreur('invalid-argument', 'Aucune modification.');
  await changerLicence(d.id, acteur, 'licence.modifier', (l) => {
    pasDefinitive(l);
    if (m.max_installations !== undefined && m.max_installations < l.installations_actives) throw erreur('failed-precondition', `${l.installations_actives} installation(s) active(s) : désactivez-en avant de réduire la limite.`);
  }, m);
  return { ok: true };
});

exports.suspendreLicence = appel('licences.ecrire', async (d, acteur) => {
  const motif = V.texte(d.motif, 'motif', { min: 3, max: 300 });
  await changerLicence(d.id, acteur, 'licence.suspendre', (l) => { pasDefinitive(l); if (l.statut === 'suspendue') throw erreur('failed-precondition', 'Licence déjà suspendue.'); },
    { statut: 'suspendue', motif_statut: motif }, { motif });
  return { ok: true };
});

exports.reactiverLicence = appel('licences.ecrire', async (d, acteur) => {
  await changerLicence(d.id, acteur, 'licence.reactiver', (l) => { if (l.statut !== 'suspendue') throw erreur('failed-precondition', 'Seule une licence suspendue peut être réactivée.'); },
    { statut: 'active', motif_statut: null });
  return { ok: true };
});

exports.revoquerLicence = appel('licences.revoquer', async (d, acteur) => {
  const motif = V.texte(d.motif, 'motif', { min: 3, max: 300 });
  await changerLicence(d.id, acteur, 'licence.revoquer', pasDefinitive, { statut: 'revoquee', motif_statut: motif, revoquee_le: FieldValue.serverTimestamp() }, { motif });
  return { ok: true };
});

// Remplacement (clé divulguée, changement de client…) : nouvelle clé, mêmes conditions ; les installations
// existantes sont rattachées à la nouvelle licence et continuent de fonctionner ; l'ancienne clé est refusée.
exports.remplacerLicence = appel('licences.revoquer', async (d, acteur) => {
  const ancienneRef = db.doc(`licences/${V.id(d.id, 'licence')}`);
  const motif = V.texte(d.motif, 'motif', { min: 3, max: 300 });
  const nouvelleRef = db.collection('licences').doc();
  let cleClaire;
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ancienneRef);
    if (!s.exists) throw erreur('not-found', 'Licence introuvable.');
    const l = s.data();
    pasDefinitive(l);
    const installations = await tx.get(db.collection('installations').where('licence_id', '==', ancienneRef.id));
    const produit = await tx.get(db.doc(`produits/${l.produit_id}`));
    const k = await nouvelleCle(tx, produit.data().prefixe_cle, nouvelleRef.id);
    cleClaire = k.cle;
    tx.create(k.ref, { licence_id: nouvelleRef.id, cree_le: FieldValue.serverTimestamp() });
    const { cle_empreinte, cle_apercu, cree_le, cree_par, modifie_le, modifie_par, ...conditions } = l;
    tx.set(nouvelleRef, {
      ...conditions, statut: l.statut === 'suspendue' ? 'suspendue' : 'active', cle_empreinte: k.empreinte, cle_apercu: apercuCle(k.cle),
      remplace_licence_id: ancienneRef.id, remplacee_par_id: null, cree_le: FieldValue.serverTimestamp(), cree_par: acteur.email
    });
    tx.update(ancienneRef, { statut: 'remplacee', remplacee_par_id: nouvelleRef.id, motif_statut: motif, installations_actives: 0, modifie_le: FieldValue.serverTimestamp() });
    installations.forEach((i) => tx.update(i.ref, { licence_id: nouvelleRef.id }));
    journaliser(tx, acteur, 'licence.remplacer', { type: 'licence', id: ancienneRef.id }, extra(acteur, { details: { motif, nouvelle_licence: nouvelleRef.id, installations_transferees: installations.size } }));
  });
  return { id: nouvelleRef.id, cle: cleClaire };
}, { secrets: ['LICENCE_POIVRE'] });

/* ═══ Installations ═══════════════════════════════════════════════════════════ */

exports.desactiverInstallation = appel('installations.gerer', async (d, acteur) => {
  const ref = db.doc(`installations/${V.id(d.id, 'installation')}`);
  const motif = V.texte(d.motif, 'motif', { min: 3, max: 300 });
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erreur('not-found', 'Installation introuvable.');
    const i = s.data();
    if (i.statut !== 'active') throw erreur('failed-precondition', 'Installation déjà désactivée.');
    const lref = db.doc(`licences/${i.licence_id}`);
    await tx.get(lref);
    tx.update(ref, { statut: 'desactivee', motif_statut: motif, desactivee_le: FieldValue.serverTimestamp() });
    tx.update(lref, { installations_actives: FieldValue.increment(-1) });
    journaliser(tx, acteur, 'installation.desactiver', { type: 'installation', id: ref.id }, extra(acteur, { avant: { statut: 'active' }, apres: { statut: 'desactivee' }, details: { motif } }));
  });
  return { ok: true };
});

exports.reactiverInstallation = appel('installations.gerer', async (d, acteur) => {
  const ref = db.doc(`installations/${V.id(d.id, 'installation')}`);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erreur('not-found', 'Installation introuvable.');
    const i = s.data();
    if (i.statut === 'active') throw erreur('failed-precondition', 'Installation déjà active.');
    const lref = db.doc(`licences/${i.licence_id}`);
    const l = (await tx.get(lref)).data();
    if (l.installations_actives >= l.max_installations) throw erreur('resource-exhausted', 'Limite d’installations de la licence atteinte.');
    tx.update(ref, { statut: 'active', motif_statut: null });
    tx.update(lref, { installations_actives: FieldValue.increment(1) });
    journaliser(tx, acteur, 'installation.reactiver', { type: 'installation', id: ref.id }, extra(acteur, { avant: { statut: i.statut }, apres: { statut: 'active' } }));
  });
  return { ok: true };
});

/* ═══ Versions et publications ════════════════════════════════════════════════ */

exports.publierVersion = appel('versions.publier', async (d, acteur) => {
  const produit_id = V.id(d.produit_id, 'produit');
  const version = V.version(d.version, 'version');
  const champs = {
    produit_id, version,
    notes: V.texte(d.notes, 'notes de version', { min: 3, max: 5000 }),
    obligatoire: d.obligatoire === true,
    migration_incompatible: d.migration_incompatible === true,
    fichier: V.texte(d.fichier, 'fichier', { max: 200 }),
    sha512: V.texte(d.sha512, 'empreinte SHA-512', { min: 80, max: 100 }),
    taille: V.entier(d.taille, 'taille', { min: 1, max: 5e9 })
  };
  const ref = db.doc(`versions/${produit_id}_${version.replace(/\./g, '-')}`);
  await db.runTransaction(async (tx) => {
    const pref = db.doc(`produits/${produit_id}`);
    const [p, s] = await Promise.all([tx.get(pref), tx.get(ref)]);
    if (!p.exists) throw erreur('not-found', 'Produit introuvable.');
    if (s.exists && s.data().statut === 'publiee') throw erreur('already-exists', 'Cette version est déjà publiée.');
    const derniere = p.data().derniere_version;
    if (derniere && comparerVersions(version, derniere) <= 0) throw erreur('failed-precondition', `La version doit être supérieure à la dernière publiée (${derniere}).`);
    tx.set(ref, { ...champs, statut: 'publiee', publiee_le: FieldValue.serverTimestamp(), publiee_par: acteur.email });
    const majProduit = { derniere_version: version, modifie_le: FieldValue.serverTimestamp() };
    if (champs.obligatoire) majProduit.version_minimale_supportee = version;
    tx.update(pref, majProduit);
    journaliser(tx, acteur, 'version.publier', { type: 'version', id: ref.id }, extra(acteur, { apres: { version, obligatoire: champs.obligatoire, fichier: champs.fichier } }));
  });
  return { id: ref.id };
});

// Retrait d'une version défectueuse : plus proposée ; la dernière version publiée restante redevient la référence
exports.retirerVersion = appel('versions.publier', async (d, acteur) => {
  const ref = db.doc(`versions/${V.id(d.id, 'version')}`);
  const motif = V.texte(d.motif, 'motif', { min: 3, max: 300 });
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.data().statut !== 'publiee') throw erreur('not-found', 'Version publiée introuvable.');
    const v = s.data();
    const pref = db.doc(`produits/${v.produit_id}`);
    const autres = await tx.get(db.collection('versions').where('produit_id', '==', v.produit_id).where('statut', '==', 'publiee'));
    const restantes = autres.docs.map((x) => x.data().version).filter((x) => x !== v.version).sort(comparerVersions);
    tx.update(ref, { statut: 'retiree', retiree_le: FieldValue.serverTimestamp(), motif_retrait: motif });
    tx.update(pref, { derniere_version: restantes.at(-1) || null });
    journaliser(tx, acteur, 'version.retirer', { type: 'version', id: ref.id }, extra(acteur, { details: { motif } }));
  });
  return { ok: true };
});

// Lecture du latest.yml publié (pré-remplissage du formulaire « Publier une version ») : lu par le serveur, car
// les pages de publication (GitHub…) ne sont pas lisibles directement depuis le navigateur.
exports.lirePublication = appel('versions.publier', async (d) => {
  const p = await db.doc(`produits/${V.id(d.produit_id, 'produit')}`).get();
  if (!p.exists) throw erreur('not-found', 'Produit introuvable.');
  const base = p.data().url_mises_a_jour || urlMisesAJour(p.id);
  if (!base) throw erreur('failed-precondition', 'Renseignez d’abord l’adresse des mises à jour du produit (page Produits).');
  let texte;
  try {
    const r = await fetch(`${base}/latest.yml`, { redirect: 'follow', headers: { 'Cache-Control': 'no-cache' } });
    if (!r.ok) throw new Error(String(r.status));
    texte = await r.text();
  } catch (e) {
    throw erreur('not-found', `latest.yml introuvable à ${base}/latest.yml (publication non encore déposée ?).`);
  }
  const val = (cle) => (texte.match(new RegExp(`^\\s*-?\\s*${cle}:\\s*['"]?([^'"\\n]+)['"]?\\s*$`, 'm')) || [])[1]?.trim();
  return { version: val('version') || null, fichier: val('path') || val('url') || null, sha512: val('sha512') || null, taille: Number(val('size')) || null, adresse: base };
});

exports.definirVersionMinimale = appel('versions.publier', async (d, acteur) => {
  const pref = db.doc(`produits/${V.id(d.produit_id, 'produit')}`);
  const version = d.version ? V.version(d.version, 'version') : null;
  await db.runTransaction(async (tx) => {
    const p = await tx.get(pref);
    if (!p.exists) throw erreur('not-found', 'Produit introuvable.');
    if (version && p.data().derniere_version && comparerVersions(version, p.data().derniere_version) > 0) throw erreur('invalid-argument', 'La version minimale ne peut dépasser la dernière version publiée.');
    tx.update(pref, { version_minimale_supportee: version });
    journaliser(tx, acteur, 'version.minimale', { type: 'produit', id: pref.id }, extra(acteur, { avant: { version_minimale_supportee: p.data().version_minimale_supportee }, apres: { version_minimale_supportee: version } }));
  });
  return { ok: true };
});

/* ═══ Historique d'un objet métier (tous les rôles) ═══════════════════════════ */

const TYPES_HISTORIQUE = ['licence', 'client', 'contrat', 'installation', 'version', 'produit', 'paiement', 'alerte'];
exports.historique = appel(null, async (d) => {
  const id = V.id(d.cible_id, 'objet');
  const s = await db.collection('journal').where('cible_id', '==', id).orderBy('horodatage', 'desc').limit(200).get();
  return s.docs.map((x) => ({ id: x.id, ...x.data() })).filter((e) => TYPES_HISTORIQUE.includes(e.cible_type)).map((e) => ({
    id: e.id, action: e.action, acteur: e.acteur, acteur_role: e.acteur_role, avant: e.avant, apres: e.apres, details: e.details,
    horodatage: e.horodatage?.toDate?.().toISOString() || null
  }));
});

/* ═══ Alertes, paramètres, maintenance, effacement ════════════════════════════ */

exports.traiterAlerte = appel('alertes.traiter', async (d, acteur) => {
  const ref = db.doc(`alertes/${V.id(d.id, 'alerte')}`);
  const statut = V.choix(d.statut, 'statut', ['resolue', 'ignoree']);
  const commentaire = V.texte(d.commentaire, 'commentaire', { max: 500, requis: false });
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erreur('not-found', 'Alerte introuvable.');
    tx.update(ref, { statut, commentaire, traitee_le: FieldValue.serverTimestamp(), traitee_par: acteur.email });
    journaliser(tx, acteur, 'alerte.traiter', { type: 'alerte', id: ref.id }, extra(acteur, { avant: { statut: s.data().statut }, apres: { statut } }));
  });
  return { ok: true };
});

exports.modifierParametres = appel('parametres.ecrire', async (d, acteur) => {
  const p = {};
  const ent = (k, min, max) => { if (d[k] !== undefined) p[k] = V.entier(d[k], k, { min, max }); };
  ent('activite_recente_heures', 1, 24 * 30);
  ent('inactivite_alerte_jours', 1, 365);
  ent('hors_ligne_jours', 0, 365);
  ent('expiration_alerte_jours', 1, 180);
  ent('retention_evenements_jours', 30, 3650);
  ent('retention_journal_jours', 365, 3650);
  ent('reauthentification_minutes', 1, 60);
  if (d.action_licence_invalide !== undefined) p.action_licence_invalide = V.choix(d.action_licence_invalide, 'action', ['avertir', 'bloquer']);
  if (d.mfa_obligatoire !== undefined) p.mfa_obligatoire = d.mfa_obligatoire === true;
  if (!Object.keys(p).length) throw erreur('invalid-argument', 'Aucune modification.');
  const ref = db.doc('parametres/global');
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const avant = s.exists ? Object.fromEntries(Object.keys(p).map((k) => [k, s.data()[k] ?? null])) : null;
    tx.set(ref, { ...p, modifie_le: FieldValue.serverTimestamp(), modifie_par: acteur.email }, { merge: true });
    journaliser(tx, acteur, 'parametres.modifier', { type: 'parametres', id: 'global' }, extra(acteur, { avant, apres: p }));
  });
  viderCache();
  return { ok: true };
});

exports.executerMaintenance = appel('maintenance.executer', async (_d, acteur) => {
  const bilan = await executerMaintenance();
  await journaliser(null, acteur, 'maintenance.executer', { type: 'plateforme', id: 'maintenance' }, extra(acteur, { details: bilan }));
  return bilan;
}, { timeoutSeconds: 300 });

// Effacement des données techniques d'un client (fin de contrat, demande d'effacement). Les licences, contrats et
// paiements sont conservés (obligations comptables), le client est anonymisé.
exports.effacerDonneesClient = appel('donnees.supprimer', async (d, acteur) => {
  const clientId = V.id(d.client_id, 'client');
  if (d.confirmation !== 'EFFACER') throw erreur('invalid-argument', 'Saisissez EFFACER pour confirmer.');
  const cref = db.doc(`clients/${clientId}`);
  if (!(await cref.get()).exists) throw erreur('not-found', 'Client introuvable.');
  let evenements = 0;
  for (;;) {
    const lot = await db.collection('evenements').where('client_id', '==', clientId).limit(400).get();
    if (lot.empty) break;
    const b = db.batch();
    lot.docs.forEach((x) => b.delete(x.ref));
    await b.commit();
    evenements += lot.size;
  }
  const inst = await db.collection('installations').where('client_id', '==', clientId).get();
  const b = db.batch();
  inst.docs.forEach((x) => b.update(x.ref, { poste_nom: null, etat_technique: {}, usage: {} }));
  b.update(cref, { nom: `Client effacé (${clientId.slice(0, 6)})`, adresse: '', contact_nom: '', contact_email: '', contact_telephone: '', notes: '', statut: 'archive', efface_le: FieldValue.serverTimestamp() });
  await b.commit();
  await journaliser(null, acteur, 'client.effacer_donnees', { type: 'client', id: clientId }, extra(acteur, { details: { evenements_supprimes: evenements, installations_anonymisees: inst.size } }));
  return { evenements_supprimes: evenements, installations_anonymisees: inst.size };
});


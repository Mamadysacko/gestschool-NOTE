'use strict';
// Points d'accès des applications clientes installées (Electron, processus principal) :
//   POST /activerInstallation  : clé de licence → installation enregistrée, jeton secret, certificat signé
//   POST /synchroniser         : jeton → métadonnées techniques, événements en attente, certificat à jour
// Aucune donnée scolaire (élèves, notes…) n'est acceptée : seuls des champs techniques listés sont enregistrés.
// App Check ne s'applique pas ici (aucun fournisseur d'attestation pour une application Windows de bureau) :
// chaque installation s'authentifie avec son jeton, et les tentatives d'activation sont limitées par adresse.
const crypto = require('node:crypto');
const { db, FieldValue, Timestamp, secret, lireAvecCache, parametres, comparerVersions, journaliser, alerte } = require('./commun');
const { normaliserCle, empreinteCle, genererJeton, empreinteJeton, jetonValide, signerCertificat } = require('./crypto');


const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TYPES_EVENEMENT = ['demarrage', 'arret', 'erreur', 'diagnostic', 'usage', 'mise_a_jour', 'licence', 'synchro', 'sauvegarde'];
const NIVEAUX = ['info', 'avertissement', 'erreur', 'critique'];
const CHAMPS_ETAT = ['systeme', 'arch', 'memoire_mo', 'stockage_ko', 'fichier_lie', 'file_attente', 'echecs_synchro', 'derniere_erreur', 'demarrages', 'langue'];
const CHAMPS_USAGE = ['eleves', 'classes', 'enseignants', 'evaluations', 'annees'];
const MAX_EVENEMENTS = 100;
const MAX_ECHECS_HEURE = 20;

class Refus extends Error {
  constructor(statut, code, message, extra = {}) { super(message); this.statut = statut; this.code = code; this.extra = extra; }
}

const texte = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const ipEmpreinte = (req) => crypto.createHash('sha256').update(String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim()).digest('hex').slice(0, 32);

function simple(obj, cles) {
  const r = {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return r;
  for (const k of cles) {
    const v = obj[k];
    if (typeof v === 'number' && Number.isFinite(v)) r[k] = v;
    else if (typeof v === 'boolean') r[k] = v;
    else if (typeof v === 'string') r[k] = v.slice(0, 300);
  }
  return r;
}

// Limite des échecs d'activation par adresse et par heure (protection contre les essais de clés)
async function verifierLimite(req) {
  const id = `${ipEmpreinte(req)}_${new Date().toISOString().slice(0, 13)}`;
  const s = await db.doc(`limites/${id}`).get();
  if (s.exists && s.data().echecs >= MAX_ECHECS_HEURE) throw new Refus(429, 'trop_de_tentatives', 'Trop de tentatives : réessayez dans une heure.');
  return id;
}
const noterEchec = (id) => db.doc(`limites/${id}`).set({ echecs: FieldValue.increment(1), expire_le: Timestamp.fromMillis(Date.now() + 2 * 3600e3) }, { merge: true });

// Certificat signé de l'état de la licence pour cette installation
function certificat(licence, licenceId, installationId, installation, p) {
  const maintenant = Date.now();
  const joursHorsLigne = licence.hors_ligne_jours ?? p.hors_ligne_jours;
  const expire = licence.expire_le ? licence.expire_le.toMillis() : null;
  let horsLigne = maintenant + joursHorsLigne * 864e5;
  if (expire) horsLigne = Math.min(horsLigne, expire);
  let statut = licence.statut;
  if (statut === 'active' && expire && expire < maintenant) statut = 'expiree';
  if (installation && installation.statut !== 'active') statut = 'installation_desactivee';
  return signerCertificat({
    v: 1,
    licence_id: licenceId,
    installation_id: installationId,
    produit_id: licence.produit_id,
    client_nom: licence.client_nom,
    type: licence.type,
    statut,
    expire_le: expire ? new Date(expire).toISOString() : null,
    max_installations: licence.max_installations,
    emis_le: new Date(maintenant).toISOString(),
    hors_ligne_jusqu_au: new Date(horsLigne).toISOString(),
    action_si_invalide: p.action_licence_invalide
  }, secret('LICENCE_CLE_PRIVEE'));
}

async function infoVersions(produitId, versionApp) {
  const p = await lireAvecCache(`produits/${produitId}`);
  if (!p) return null;
  const { derniere_version: derniere, version_minimale_supportee: minimale } = p;
  const detail = derniere ? await lireAvecCache(`versions/${produitId}_${derniere.replace(/\./g, '-')}`) : null;
  return {
    actuelle: versionApp,
    derniere: derniere || null,
    minimale: minimale || null,
    disponible: !!derniere && comparerVersions(versionApp, derniere) < 0,
    obligatoire: !!minimale && comparerVersions(versionApp, minimale) < 0,
    notes: detail?.notes || null,
    sha512: detail?.sha512 || null,
    fichier: detail?.fichier || null,
    migration_incompatible: detail?.migration_incompatible === true
  };
}

// Point d'accès indépendant de l'hébergeur : { http: true, traitement, secrets }, exécuté par executerHttp.
// req = { method, body, headers (noms en minuscules), ip, json: le corps est-il du JSON ? }
function gestionnaire(traitement, secrets) { return { http: true, traitement, secrets }; }

async function executerHttp(desc, req) {
  if (req.method !== 'POST') return { statut: 405, corps: { code: 'methode', message: 'POST attendu.' } };
  if (!req.json || !req.body || typeof req.body !== 'object') return { statut: 400, corps: { code: 'format', message: 'JSON attendu.' } };
  try {
    return { statut: 200, corps: await desc.traitement(req) };
  } catch (e) {
    if (e instanceof Refus) return { statut: e.statut, corps: { code: e.code, message: e.message, ...e.extra } };
    console.error('Erreur point d’accès client', JSON.stringify({ message: e.message, stack: e.stack }));
    return { statut: 500, corps: { code: 'interne', message: 'Erreur interne du serveur.' } };
  }
}
exports.executerHttp = executerHttp;

/* ═══ Activation ══════════════════════════════════════════════════════════════ */

exports.activerInstallation = gestionnaire(async (req) => {
  const b = req.body;
  const limite = await verifierLimite(req);
  const cle = normaliserCle(b.cle);
  const produitId = texte(b.produit, 40);
  const installationId = texte(b.installation_id, 36).toLowerCase();
  const empreintePoste = texte(b.empreinte_poste, 64).toLowerCase();
  const versionApp = /^\d+\.\d+\.\d+$/.test(b.version_app || '') ? b.version_app : null;
  if (!cle) { await noterEchec(limite); throw new Refus(400, 'cle_invalide', 'Format de clé invalide.'); }
  if (!produitId || !UUID.test(installationId) || !/^[0-9a-f]{64}$/.test(empreintePoste) || !versionApp) throw new Refus(400, 'format', 'Données d’activation incomplètes.');
  const poste = { nom: texte(b.poste?.nom, 80), systeme: texte(b.poste?.systeme, 80), arch: texte(b.poste?.arch, 20) };

  const empreinte = empreinteCle(cle, secret('LICENCE_POIVRE'));
  const p = await parametres();
  const jeton = genererJeton();
  let refusAlerte = null;
  const resultat = await db.runTransaction(async (tx) => {
    const index = await tx.get(db.doc(`cles/${empreinte}`));
    if (!index.exists) return { refus: new Refus(404, 'cle_inconnue', 'Clé de licence inconnue.'), echec: true };
    const licenceId = index.data().licence_id;
    const lref = db.doc(`licences/${licenceId}`);
    const iref = db.doc(`installations/${installationId}`);
    const [ls, is, memePoste] = await Promise.all([
      tx.get(lref), tx.get(iref),
      tx.get(db.collection('installations').where('licence_id', '==', licenceId).where('empreinte_poste', '==', empreintePoste).where('statut', '==', 'active'))
    ]);
    const l = ls.data();
    if (l.produit_id !== produitId) {
      refusAlerte = { id: `produit_${licenceId}_${installationId}`, type: 'activation_incompatible', gravite: 'moyenne', message: `Clé ${l.cle_apercu} (produit ${l.produit_id}) utilisée pour activer « ${produitId} ».`, cible_type: 'licence', cible_id: licenceId, client_id: l.client_id };
      return { refus: new Refus(403, 'produit_incompatible', 'Cette clé ne correspond pas à ce logiciel.') };
    }
    if (l.statut === 'suspendue') return { refus: new Refus(403, 'licence_suspendue', 'Licence suspendue : contactez l’éditeur.') };
    if (l.statut === 'revoquee') return { refus: new Refus(403, 'licence_revoquee', 'Licence révoquée.') };
    if (l.statut === 'remplacee') return { refus: new Refus(403, 'licence_remplacee', 'Cette clé a été remplacée par une nouvelle clé : utilisez la nouvelle clé reçue.') };
    if (l.expire_le && l.expire_le.toMillis() < Date.now()) return { refus: new Refus(403, 'licence_expiree', 'Licence expirée : contactez l’éditeur pour la renouveler.') };

    const existante = is.exists ? is.data() : null;
    let delta = 0;
    const ecritures = [];
    if (existante && existante.licence_id === licenceId) {
      if (existante.statut === 'desactivee') return { refus: new Refus(403, 'installation_desactivee', 'Cette installation a été désactivée par l’éditeur.') };
      if (existante.statut !== 'active') delta = 1;
    } else {
      // Réinstallation sur le même poste : l'ancienne installation libère sa place
      const anciennes = memePoste.docs.filter((d) => d.id !== installationId);
      anciennes.forEach((d) => ecritures.push(() => tx.update(d.ref, { statut: 'remplacee', remplacee_par: installationId, motif_statut: 'Réinstallation sur le même poste' })));
      delta = 1 - anciennes.length;
      if (existante && existante.statut === 'active') {
        // Installation rattachée à une autre licence (nouvelle clé) : transfert
        const autre = db.doc(`licences/${existante.licence_id}`);
        ecritures.push(() => tx.update(autre, { installations_actives: FieldValue.increment(-1) }));
      }
    }
    if (delta > 0 && l.installations_actives + delta > l.max_installations) {
      refusAlerte = { id: `limite_${licenceId}_${new Date().toISOString().slice(0, 10)}`, type: 'limite_installations', gravite: 'moyenne', message: `Activation refusée : limite de ${l.max_installations} installation(s) atteinte pour ${l.client_nom} (clé ${l.cle_apercu}).`, cible_type: 'licence', cible_id: licenceId, client_id: l.client_id };
      return { refus: new Refus(403, 'limite_installations', `Nombre maximal d’installations atteint (${l.max_installations}). Contactez l’éditeur.`) };
    }
    ecritures.forEach((f) => f());
    const maintenant = FieldValue.serverTimestamp();
    const installation = {
      licence_id: licenceId, client_id: l.client_id, client_nom: l.client_nom, produit_id: l.produit_id,
      poste_nom: poste.nom, systeme: poste.systeme, arch: poste.arch, empreinte_poste: empreintePoste,
      version_app: versionApp, statut: 'active', motif_statut: null, derniere_activation: maintenant, derniere_synchro: maintenant,
      ...(existante ? {} : { premiere_activation: maintenant, nb_synchros: 0, nb_erreurs: 0, etat_technique: {}, usage: {} })
    };
    tx.set(iref, installation, { merge: true });
    tx.set(db.doc(`installations_secretes/${installationId}`), { jeton_empreinte: empreinteJeton(jeton), emis_le: maintenant });
    tx.update(lref, { installations_actives: FieldValue.increment(delta), ...(l.activee_le ? {} : { activee_le: maintenant }) });
    journaliser(tx, { type: 'installation' }, existante ? 'installation.reactivation' : 'installation.activation', { type: 'installation', id: installationId },
      { details: { licence_id: licenceId, client: l.client_nom, poste: poste.nom, version: versionApp } });
    return { licenceId, licence: { ...l, installations_actives: l.installations_actives + delta } };
  });

  if (resultat.refus) {
    if (resultat.echec) await noterEchec(limite);
    if (refusAlerte) await alerte(refusAlerte.id, refusAlerte);
    throw resultat.refus;
  }
  return {
    installation_id: installationId,
    jeton,
    certificat: certificat(resultat.licence, resultat.licenceId, installationId, { statut: 'active' }, p),
    versions: await infoVersions(produitId, versionApp)
  };
}, ['LICENCE_POIVRE', 'LICENCE_CLE_PRIVEE']);

/* ═══ Synchronisation ═════════════════════════════════════════════════════════ */

function validerEvenement(e) {
  if (!e || typeof e !== 'object') return 'format';
  if (!UUID.test(String(e.id || '').toLowerCase())) return 'identifiant';
  if (!TYPES_EVENEMENT.includes(e.type)) return 'type';
  if (!NIVEAUX.includes(e.niveau)) return 'niveau';
  const t = Date.parse(e.horodatage);
  if (!Number.isFinite(t)) return 'horodatage';
  if (e.donnees !== undefined && (typeof e.donnees !== 'object' || Array.isArray(e.donnees) || JSON.stringify(e.donnees).length > 2000)) return 'donnees';
  return null;
}

exports.synchroniser = gestionnaire(async (req) => {
  const b = req.body;
  const installationId = texte(b.installation_id, 36).toLowerCase();
  const jeton = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!UUID.test(installationId) || !jeton) throw new Refus(401, 'jeton_invalide', 'Installation non authentifiée.');
  const [is, ss] = await Promise.all([db.doc(`installations/${installationId}`).get(), db.doc(`installations_secretes/${installationId}`).get()]);
  if (!is.exists || !ss.exists || !jetonValide(jeton, ss.data().jeton_empreinte)) throw new Refus(401, 'jeton_invalide', 'Installation non authentifiée : réactivez la licence.');
  const inst = is.data();
  const versionApp = /^\d+\.\d+\.\d+$/.test(b.version_app || '') ? b.version_app : inst.version_app;
  const [ls, cs, p] = await Promise.all([db.doc(`licences/${inst.licence_id}`).get(), db.doc(`clients/${inst.client_id}`).get(), parametres()]);
  const licence = ls.data();
  if (inst.statut !== 'active') {
    throw new Refus(403, 'installation_desactivee', 'Cette installation a été désactivée par l’éditeur.', { certificat: certificat(licence, inst.licence_id, installationId, inst, p) });
  }

  // Événements : identifiant unique par installation → création idempotente (un renvoi est reconnu comme doublon)
  const lot = Array.isArray(b.evenements) ? b.evenements.slice(0, MAX_EVENEMENTS) : [];
  const acceptes = [], doublons = [], rejetes = [];
  let erreurs = 0;
  const maintenant = Date.now();
  const valides = [];
  for (const e of lot) {
    const raison = validerEvenement(e);
    const id = String(e?.id || '').toLowerCase();
    if (raison) { rejetes.push({ id: id || null, raison }); continue; }
    if (valides.some((v) => v.id === id)) { doublons.push(id); continue; } // même identifiant deux fois dans le lot
    const t = Date.parse(e.horodatage);
    valides.push({
      id, e,
      ref: db.doc(`evenements/${installationId}_${id}`),
      data: {
        installation_id: installationId, evenement_id: id, licence_id: inst.licence_id, client_id: inst.client_id, produit_id: inst.produit_id,
        type: e.type, niveau: e.niveau, message: texte(e.message, 500), donnees: simple(e.donnees, Object.keys(e.donnees || {}).slice(0, 20)),
        version_app: versionApp, horodatage_client: Timestamp.fromMillis(t), horloge_suspecte: t > maintenant + 864e5 || t < maintenant - 400 * 864e5,
        recu_le: FieldValue.serverTimestamp()
      }
    });
  }
  // Une seule écriture groupée (chaque création est indépendante : un événement déjà reçu est un doublon)
  const resultats = valides.length ? await db.creerPlusieurs(valides) : [];
  const nouvellesAlertes = [];
  resultats.forEach((r, i) => {
    const { id, e, data } = valides[i];
    if (r === 'existe') { doublons.push(id); return; }
    acceptes.push(id);
    if (['erreur', 'critique'].includes(e.niveau)) erreurs += 1;
    if (e.niveau === 'critique' || (e.type === 'mise_a_jour' && e.donnees?.resultat === 'echec')) {
      nouvellesAlertes.push({
        ref: db.doc(`alertes/evt_${installationId}_${id}`),
        data: { type: e.type === 'mise_a_jour' ? 'mise_a_jour_echec' : 'erreur_critique', gravite: 'haute', message: `${inst.client_nom} — ${inst.poste_nom || 'poste'} : ${data.message || e.type}`, cible_type: 'installation', cible_id: installationId, client_id: inst.client_id, statut: 'ouverte', cree_le: FieldValue.serverTimestamp() }
      });
    }
  });
  if (nouvellesAlertes.length) await db.creerPlusieurs(nouvellesAlertes);

  const partageUsage = cs.exists && cs.data().partage_donnees === 'technique_et_usage';
  await db.doc(`installations/${installationId}`).update({
    derniere_synchro: FieldValue.serverTimestamp(),
    version_app: versionApp,
    etat_technique: simple(b.etat, CHAMPS_ETAT),
    ...(partageUsage ? { usage: simple(b.usage, CHAMPS_USAGE) } : {}),
    nb_synchros: FieldValue.increment(1),
    ...(erreurs ? { nb_erreurs: FieldValue.increment(erreurs), derniere_erreur_le: FieldValue.serverTimestamp() } : {})
  });

  return {
    acceptes, doublons, rejetes,
    certificat: certificat(licence, inst.licence_id, installationId, inst, p),
    versions: await infoVersions(inst.produit_id, versionApp),
    partage_usage: partageUsage,
    heure_serveur: new Date().toISOString()
  };
}, ['LICENCE_CLE_PRIVEE']);

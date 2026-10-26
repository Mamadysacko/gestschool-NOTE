'use strict';
// Socle commun des fonctions serveur : accès Firestore, rôles et permissions, validation des entrées,
// journal d'audit, authentification renforcée. Toute écriture métier passe par les fonctions (règles Firestore :
// aucune écriture depuis un navigateur ou une application cliente).
//
// Le code métier ne dépend d'aucun hébergeur. L'accès aux données est fourni par un « moteur » :
//  - Cloudflare Workers (offre gratuite) : moteur REST (backend-rest.js), installé par serveur/worker.mjs ;
//  - Firebase Cloud Functions (offre Blaze) et émulateurs : SDK Admin (backend-admin.js), chargé par défaut.
const moteur = globalThis.__PLATEFORME_MOTEUR__ || require(['.', 'backend-admin'].join('/')); // chemin calculé : non embarqué dans le Worker
const { db, auth, FieldValue, Timestamp } = moteur;

// Erreur renvoyée au portail (mêmes codes que les fonctions appelables Firebase)
const STATUTS = {
  'invalid-argument': ['INVALID_ARGUMENT', 400], 'failed-precondition': ['FAILED_PRECONDITION', 400], unauthenticated: ['UNAUTHENTICATED', 401],
  'permission-denied': ['PERMISSION_DENIED', 403], 'not-found': ['NOT_FOUND', 404], 'already-exists': ['ALREADY_EXISTS', 409],
  'resource-exhausted': ['RESOURCE_EXHAUSTED', 429], internal: ['INTERNAL', 500], unavailable: ['UNAVAILABLE', 503]
};
class ErreurApi extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
    const [statut, http] = STATUTS[code] || STATUTS.internal;
    this.statut = statut;
    this.http = http;
  }
  toJSON() { return { status: this.statut, message: this.message, ...(this.details !== undefined ? { details: this.details } : {}) }; }
}

// Secrets et paramètres : variables d'environnement (secrets Cloudflare, Secret Manager, fichiers .secret.local)
function secret(nom) {
  const v = process.env[nom];
  if (!v) throw new ErreurApi('internal', `Configuration incomplète du serveur (${nom}).`);
  return v.includes('\\n') ? v.replace(/\\n/g, '\n') : v;
}

/* ── Rôles du portail ───────────────────────────────────────────────────────── */
const ROLES = {
  super_admin: 'Super administrateur',
  gestionnaire_licences: 'Gestionnaire des licences',
  commercial: 'Commercial',
  support: 'Support technique',
  lecture: 'Lecture seule (audit)'
};

// Permission → rôles autorisés. « sensible » : exige une connexion récente (et la double authentification si
// le paramètre de sécurité l'impose).
const PERMISSIONS = {
  'clients.ecrire': { roles: ['super_admin', 'gestionnaire_licences', 'commercial'] },
  'contrats.ecrire': { roles: ['super_admin', 'gestionnaire_licences', 'commercial'] },
  'paiements.ecrire': { roles: ['super_admin', 'commercial'] },
  'licences.ecrire': { roles: ['super_admin', 'gestionnaire_licences'] },
  'licences.revoquer': { roles: ['super_admin', 'gestionnaire_licences'], sensible: true },
  'installations.gerer': { roles: ['super_admin', 'gestionnaire_licences', 'support'] },
  'alertes.traiter': { roles: ['super_admin', 'gestionnaire_licences', 'support'] },
  'produits.ecrire': { roles: ['super_admin'] },
  'versions.publier': { roles: ['super_admin'], sensible: true },
  'administrateurs.gerer': { roles: ['super_admin'], sensible: true },
  'parametres.ecrire': { roles: ['super_admin'], sensible: true },
  'maintenance.executer': { roles: ['super_admin'] },
  'donnees.supprimer': { roles: ['super_admin'], sensible: true }
};

const PARAMETRES_DEFAUT = {
  activite_recente_heures: 72,          // « installation récemment active » : synchronisée dans ce délai
  inactivite_alerte_jours: 14,          // alerte si aucune synchronisation depuis ce délai
  hors_ligne_jours: 30,                 // politique hors ligne par défaut (surchargée par licence)
  action_licence_invalide: 'avertir',   // 'avertir' | 'bloquer' : comportement de l'application cliente
  expiration_alerte_jours: 30,          // alerte de renouvellement
  retention_evenements_jours: 180,      // purge des événements techniques
  retention_journal_jours: 1095,        // purge du journal d'audit (3 ans)
  reauthentification_minutes: 15,       // fenêtre de l'authentification renforcée
  mfa_obligatoire: false                // double authentification exigée pour les actions sensibles
};

// Lecture avec cache court (CACHE_LECTURES_SECONDES, 0 par défaut) pour les documents rarement modifiés et lus à
// chaque synchronisation (paramètres, produit, version) : économise le quota gratuit de lectures Firestore.
const cacheLectures = new Map();
async function lireAvecCache(chemin) {
  const ttl = Number(process.env.CACHE_LECTURES_SECONDES || 0) * 1000;
  const c = cacheLectures.get(chemin);
  if (ttl && c && c.expire > Date.now()) return c.valeur;
  const s = await db.doc(chemin).get();
  const valeur = s.exists ? s.data() : null;
  if (ttl) cacheLectures.set(chemin, { valeur, expire: Date.now() + ttl });
  return valeur;
}
const viderCache = () => cacheLectures.clear();

async function parametres() {
  return { ...PARAMETRES_DEFAUT, ...((await lireAvecCache('parametres/global')) || {}) };
}

/* ── Erreurs et validation ──────────────────────────────────────────────────── */
const erreur = (code, message, details) => new ErreurApi(code, message, details);

const V = {
  texte(v, nom, { min = 0, max = 200, requis = true } = {}) {
    if (v === undefined || v === null || v === '') {
      if (requis) throw erreur('invalid-argument', `Champ obligatoire : ${nom}`);
      return '';
    }
    if (typeof v !== 'string') throw erreur('invalid-argument', `Texte attendu : ${nom}`);
    const s = v.trim();
    if (s.length < min || s.length > max) throw erreur('invalid-argument', `Longueur invalide : ${nom} (${min} à ${max})`);
    return s;
  },
  entier(v, nom, { min = 0, max = 1e9, requis = true } = {}) {
    if (v === undefined || v === null || v === '') {
      if (requis) throw erreur('invalid-argument', `Champ obligatoire : ${nom}`);
      return null;
    }
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw erreur('invalid-argument', `Entier invalide : ${nom} (${min} à ${max})`);
    return n;
  },
  montant(v, nom) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 1e12) throw erreur('invalid-argument', `Montant invalide : ${nom}`);
    return Math.round(n * 100) / 100;
  },
  choix(v, nom, liste, { requis = true, defaut } = {}) {
    if ((v === undefined || v === null || v === '') && !requis) return defaut;
    if (!liste.includes(v)) throw erreur('invalid-argument', `Valeur invalide : ${nom}`);
    return v;
  },
  // Date « AAAA-MM-JJ » → Timestamp (fin de journée UTC pour une échéance)
  date(v, nom, { requis = true, finDeJour = false } = {}) {
    if (v === undefined || v === null || v === '') {
      if (requis) throw erreur('invalid-argument', `Date obligatoire : ${nom}`);
      return null;
    }
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw erreur('invalid-argument', `Date invalide (AAAA-MM-JJ) : ${nom}`);
    const d = new Date(`${v}T${finDeJour ? '23:59:59.000' : '00:00:00.000'}Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw erreur('invalid-argument', `Date inexistante : ${nom}`);
    return Timestamp.fromDate(d);
  },
  email(v, nom, { requis = true } = {}) {
    const s = V.texte(v, nom, { max: 160, requis });
    if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) throw erreur('invalid-argument', `Adresse e-mail invalide : ${nom}`);
    return s.toLowerCase();
  },
  id(v, nom) {
    const s = V.texte(v, nom, { max: 128 });
    if (!/^[A-Za-z0-9_-]+$/.test(s)) throw erreur('invalid-argument', `Identifiant invalide : ${nom}`);
    return s;
  },
  version(v, nom) {
    const s = V.texte(v, nom, { max: 40 });
    if (!/^\d+\.\d+\.\d+$/.test(s)) throw erreur('invalid-argument', `Version invalide (x.y.z) : ${nom}`);
    return s;
  },
  // Objet limité à des clés autorisées (valeurs simples)
  objet(v, nom, cles) {
    if (v === undefined || v === null) return {};
    if (typeof v !== 'object' || Array.isArray(v)) throw erreur('invalid-argument', `Objet attendu : ${nom}`);
    const r = {};
    for (const k of Object.keys(v)) {
      if (!cles.includes(k)) throw erreur('invalid-argument', `Champ non autorisé : ${nom}.${k}`);
      const x = v[k];
      if (!['string', 'number', 'boolean'].includes(typeof x) && x !== null) throw erreur('invalid-argument', `Valeur simple attendue : ${nom}.${k}`);
      r[k] = typeof x === 'string' ? x.slice(0, 500) : x;
    }
    return r;
  }
};

// Comparaison de versions x.y.z
function comparerVersions(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
}

/* ── Contrôle d'accès des fonctions appelées depuis le portail ──────────────── */
// Retourne l'administrateur (document Firestore = source de vérité : la désactivation est immédiate).
async function exigerAdmin(request, permission) {
  if (!request.auth) throw erreur('unauthenticated', 'Connexion requise.');
  const snap = await db.doc(`administrateurs/${request.auth.uid}`).get();
  const admin = snap.exists ? snap.data() : null;
  if (!admin || admin.actif !== true) throw erreur('permission-denied', 'Compte administrateur inexistant ou désactivé.');
  if (permission) {
    const p = PERMISSIONS[permission];
    if (!p) throw erreur('internal', `Permission inconnue : ${permission}`);
    if (!p.roles.includes(admin.role)) throw erreur('permission-denied', `Action non autorisée pour le rôle « ${ROLES[admin.role] || admin.role} ».`);
    if (p.sensible) await exigerAuthRenforcee(request);
  }
  return { uid: request.auth.uid, email: admin.email, nom: admin.nom, role: admin.role };
}

// Authentification renforcée : connexion de moins de N minutes, et second facteur si exigé
async function exigerAuthRenforcee(request) {
  const p = await parametres();
  const authTime = Number(request.auth.token.auth_time || 0);
  if (Date.now() / 1000 - authTime > p.reauthentification_minutes * 60) {
    throw erreur('failed-precondition', 'Action sensible : confirmez votre mot de passe pour continuer.', { code: 'reauthentification' });
  }
  if (p.mfa_obligatoire && !request.auth.token.firebase?.sign_in_second_factor) {
    throw erreur('failed-precondition', 'Action sensible : la double authentification est obligatoire.', { code: 'mfa' });
  }
}

/* ── Journal d'audit (écrit uniquement par les fonctions) ───────────────────── */
function entreeJournal(acteur, action, cible, { avant = null, apres = null, details = null, ip = null } = {}) {
  return {
    acteur_uid: acteur?.uid || null,
    acteur: acteur?.email || acteur?.type || 'système',
    acteur_role: acteur?.role || null,
    action,
    cible_type: cible?.type || null,
    cible_id: cible?.id || null,
    avant: nettoyer(avant),
    apres: nettoyer(apres),
    details: nettoyer(details),
    ip,
    horodatage: FieldValue.serverTimestamp()
  };
}
function journaliser(tx, acteur, action, cible, extra) {
  const ref = db.collection('journal').doc();
  const e = entreeJournal(acteur, action, cible, extra);
  if (tx) tx.set(ref, e); else return ref.set(e);
  return null;
}
// Retire les champs secrets (empreintes de clés, jetons) des copies avant/après du journal
function nettoyer(o) {
  if (!o || typeof o !== 'object') return o ?? null;
  const r = {};
  for (const [k, v] of Object.entries(o)) {
    if (/empreinte|jeton|secret|mot_de_passe/i.test(k)) continue;
    r[k] = v;
  }
  return r;
}
const ipDe = (request) => (request.rawRequest?.headers?.['x-forwarded-for'] || request.rawRequest?.ip || '').toString().split(',')[0].trim() || null;

// Alerte idempotente (identifiant déterministe : une même situation ne crée qu'une alerte ouverte)
// Retourne true si l'alerte a été créée, false si elle existait déjà.
async function alerte(id, { type, gravite = 'moyenne', message, cible_type = null, cible_id = null, client_id = null }) {
  const doc = { type, gravite, message, cible_type, cible_id, client_id, statut: 'ouverte', cree_le: FieldValue.serverTimestamp() };
  try {
    await db.doc(`alertes/${id.replace(/[^A-Za-z0-9_-]/g, '_')}`).create(doc);
    return true;
  } catch (e) {
    if (e.code === 6) return false; // ALREADY_EXISTS
    throw e;
  }
}

module.exports = {
  db, auth, FieldValue, Timestamp, ErreurApi, secret, lireAvecCache, viderCache, ROLES, PERMISSIONS, PARAMETRES_DEFAUT, parametres, erreur, V, comparerVersions,
  exigerAdmin, exigerAuthRenforcee, journaliser, entreeJournal, nettoyer, ipDe, alerte
};

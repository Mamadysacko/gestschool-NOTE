'use strict';
// Moteur de données « REST » pour Cloudflare Workers (offre gratuite, sans carte bancaire).
// Reproduit le sous-ensemble du SDK Admin utilisé par le code métier, au-dessus des API REST officielles :
//   Firestore  : https://firestore.googleapis.com/v1/projects/<projet>/databases/(default)/documents
//   Auth       : https://identitytoolkit.googleapis.com/v1/projects/<projet>/accounts
// Authentification auprès de Google : compte de service du projet (clé générée dans la console Firebase, offre
// gratuite Spark), stockée en secret chiffré du Worker. Avec les émulateurs : jeton « owner ».
// Les règles Firestore ne s'appliquent pas à ce compte de service (comme pour le SDK Admin) : c'est le serveur.
const crypto = require('node:crypto');

/* ═══ Configuration ═══════════════════════════════════════════════════════════ */
const conf = () => {
  const projet = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT;
  if (!projet) throw new Error('FIREBASE_PROJECT_ID manquant');
  const emuFs = process.env.FIRESTORE_EMULATOR_HOST, emuAuth = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  return {
    projet,
    firestore: `${emuFs ? `http://${emuFs}` : 'https://firestore.googleapis.com'}/v1/projects/${projet}/databases/(default)/documents`,
    racine: `projects/${projet}/databases/(default)/documents`,
    auth: `${emuAuth ? `http://${emuAuth}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com'}/v1/projects/${projet}`,
    emuFs: !!emuFs, emuAuth: !!emuAuth
  };
};

/* ═══ Jeton d'accès Google (compte de service, JWT RS256, mis en cache ~55 min) ═ */
let jetonCache = null;
async function jetonAcces(pourEmulateur) {
  if (pourEmulateur) return 'owner';
  if (jetonCache && jetonCache.expire > Date.now() + 60e3) return jetonCache.valeur;
  const email = process.env.FIREBASE_CLIENT_EMAIL;
  const cle = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  if (!email || !cle) throw new Error('Compte de service non configuré (FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY)');
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const iat = Math.floor(Date.now() / 1000);
  const corps = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: email, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/cloud-platform'
  })}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(corps), cle).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${corps}.${signature}`
  });
  const j = await r.json();
  if (!j.access_token) throw new Error(`Authentification Google refusée : ${j.error_description || j.error || r.status}`);
  jetonCache = { valeur: j.access_token, expire: Date.now() + (j.expires_in || 3600) * 1000 };
  return jetonCache.valeur;
}

// Codes d'erreur gRPC (compatibles avec le SDK Admin : 6 = ALREADY_EXISTS, 10 = ABORTED…)
const CODES = { CANCELLED: 1, INVALID_ARGUMENT: 3, NOT_FOUND: 5, ALREADY_EXISTS: 6, PERMISSION_DENIED: 7, RESOURCE_EXHAUSTED: 8, FAILED_PRECONDITION: 9, ABORTED: 10, UNAVAILABLE: 14, UNAUTHENTICATED: 16 };
class ErreurFirestore extends Error {
  constructor(statut, message) { super(message || statut); this.statut = statut; this.code = CODES[statut] ?? 2; }
}

async function appelFs(chemin, corps, methode = 'POST') {
  const c = conf();
  const r = await fetch(`${c.firestore}${chemin}`, {
    method: methode,
    headers: { Authorization: `Bearer ${await jetonAcces(c.emuFs)}`, 'Content-Type': 'application/json' },
    body: corps === undefined ? undefined : JSON.stringify(corps)
  });
  const texte = await r.text();
  const j = texte ? JSON.parse(texte) : {};
  if (!r.ok) {
    const e = Array.isArray(j) ? j[0]?.error : j.error;
    throw new ErreurFirestore(e?.status || `HTTP_${r.status}`, e?.message);
  }
  return j;
}

/* ═══ Valeurs ═════════════════════════════════════════════════════════════════ */
class Timestamp {
  constructor(seconds, nanoseconds = 0) { this.seconds = seconds; this.nanoseconds = nanoseconds; }
  static now() { return Timestamp.fromMillis(Date.now()); }
  static fromMillis(ms) { return new Timestamp(Math.floor(ms / 1000), Math.round((ms % 1000) * 1e6)); }
  static fromDate(d) { return Timestamp.fromMillis(d.getTime()); }
  static fromISO(s) {
    const m = String(s).match(/\.(\d+)Z$/);
    const secondes = Math.floor(Date.parse(String(s).replace(/\.\d+Z$/, 'Z')) / 1000);
    return new Timestamp(secondes, m ? Number(m[1].padEnd(9, '0').slice(0, 9)) : 0);
  }
  toMillis() { return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6); }
  toDate() { return new Date(this.toMillis()); }
  toISO() { return new Date(this.seconds * 1000).toISOString().replace(/\.\d{3}Z$/, `.${String(this.nanoseconds).padStart(9, '0')}Z`); }
  isEqual(o) { return o instanceof Timestamp && o.seconds === this.seconds && o.nanoseconds === this.nanoseconds; }
  toJSON() { return { seconds: this.seconds, nanoseconds: this.nanoseconds }; }
}

class Sentinelle { constructor(type, valeur) { this.type = type; this.valeur = valeur; } }
const FieldValue = {
  serverTimestamp: () => new Sentinelle('serverTimestamp'),
  increment: (n) => new Sentinelle('increment', n),
  arrayUnion: (...v) => new Sentinelle('arrayUnion', v),
  delete: () => new Sentinelle('delete')
};

function encoder(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Timestamp) return { timestampValue: v.toISO() };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encoder) } };
  if (v instanceof Sentinelle) throw new Error('Valeur spéciale non autorisée à cet endroit');
  if (typeof v === 'object') return { mapValue: { fields: encoderChamps(v) } };
  throw new Error(`Type non pris en charge : ${typeof v}`);
}
function encoderChamps(o) {
  const r = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && !(v instanceof Sentinelle)) r[k] = encoder(v);
  return r;
}
function decoder(v) {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return Timestamp.fromISO(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decoder);
  if ('mapValue' in v) return decoderChamps(v.mapValue.fields || {});
  if ('referenceValue' in v) return v.referenceValue;
  if ('bytesValue' in v) return v.bytesValue;
  if ('geoPointValue' in v) return v.geoPointValue;
  return null;
}
function decoderChamps(f) { const r = {}; for (const [k, v] of Object.entries(f || {})) r[k] = decoder(v); return r; }

const segment = (s) => (/^[A-Za-z_][A-Za-z_0-9]*$/.test(s) ? s : `\`${s.replace(/\\/g, '\\\\').replace(/`/g, '\\`')}\``);
const chemin = (parts) => parts.map(segment).join('.');

// Valeurs spéciales (y compris imbriquées) → transformations ; chemins des champs feuilles pour les fusions
function analyser(data, prefixe = [], transformations = [], feuilles = [], suppressions = []) {
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    const p = [...prefixe, k];
    if (v instanceof Sentinelle) {
      if (v.type === 'serverTimestamp') transformations.push({ fieldPath: chemin(p), setToServerValue: 'REQUEST_TIME' });
      else if (v.type === 'increment') transformations.push({ fieldPath: chemin(p), increment: encoder(v.valeur) });
      else if (v.type === 'arrayUnion') transformations.push({ fieldPath: chemin(p), appendMissingElements: { values: v.valeur.map(encoder) } });
      else if (v.type === 'delete') suppressions.push(chemin(p));
    } else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Timestamp) && !(v instanceof Date) && Object.keys(v).length) {
      analyser(v, p, transformations, feuilles, suppressions);
    } else {
      feuilles.push(chemin(p));
    }
  }
  return { transformations, feuilles, suppressions };
}
// Champs encodés, valeurs spéciales retirées à toutes les profondeurs
function nettoyer(o) {
  const r = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v instanceof Sentinelle) continue;
    r[k] = v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Timestamp) && !(v instanceof Date) ? nettoyer(v) : v;
  }
  return r;
}

function ecriture(type, ref, data, options = {}) {
  if (type === 'delete') return { delete: ref.nom };
  const { transformations, feuilles, suppressions } = analyser(data);
  const w = { update: { name: ref.nom, fields: encoderChamps(nettoyer(data)) } };
  if (transformations.length) w.updateTransforms = transformations;
  if (type === 'create') w.currentDocument = { exists: false };
  if (type === 'update') {
    w.updateMask = { fieldPaths: [...Object.entries(data).filter(([, v]) => v !== undefined && !(v instanceof Sentinelle && v.type !== 'delete')).map(([k]) => segment(k))] };
    w.currentDocument = { exists: true };
  }
  if (type === 'set' && options.merge) w.updateMask = { fieldPaths: [...feuilles, ...suppressions] };
  return w;
}

/* ═══ Documents, requêtes, instantanés ════════════════════════════════════════ */
class Instantane {
  constructor(ref, doc) { this.ref = ref; this.id = ref.id; this.exists = !!doc; this._d = doc ? decoderChamps(doc.fields) : undefined; }
  data() { return this._d === undefined ? undefined : this._d; }
  get(champ) { return this._d?.[champ]; }
}
class InstantaneRequete {
  constructor(docs) { this.docs = docs; this.size = docs.length; this.empty = docs.length === 0; }
  forEach(f) { this.docs.forEach(f); }
}

class Ref {
  constructor(db, chemin) {
    this.db = db; this.path = chemin; this.id = chemin.split('/').pop();
    this.nom = `${conf().racine}/${chemin}`;
  }
  async get() {
    try { return new Instantane(this, await appelFs(`/${this.path}`, undefined, 'GET')); }
    catch (e) { if (e.code === 5) return new Instantane(this, null); throw e; }
  }
  set(data, options) { return this.db._commit([ecriture('set', this, data, options)]); }
  update(data) { return this.db._commit([ecriture('update', this, data)]); }
  create(data) { return this.db._commit([ecriture('create', this, data)]); }
  delete() { return this.db._commit([ecriture('delete', this)]); }
}

const OPS = { '==': 'EQUAL', '!=': 'NOT_EQUAL', '<': 'LESS_THAN', '<=': 'LESS_THAN_OR_EQUAL', '>': 'GREATER_THAN', '>=': 'GREATER_THAN_OR_EQUAL', in: 'IN', 'array-contains': 'ARRAY_CONTAINS' };
class Requete {
  constructor(db, collection, filtres = [], tris = [], limite = null) { Object.assign(this, { db, collection, filtres, tris, limite }); }
  where(champ, op, valeur) { return new Requete(this.db, this.collection, [...this.filtres, { champ, op, valeur }], this.tris, this.limite); }
  orderBy(champ, sens = 'asc') { return new Requete(this.db, this.collection, this.filtres, [...this.tris, { champ, sens }], this.limite); }
  limit(n) { return new Requete(this.db, this.collection, this.filtres, this.tris, n); }
  structure() {
    const q = { from: [{ collectionId: this.collection }] };
    const f = this.filtres.map(({ champ, op, valeur }) => ({ fieldFilter: { field: { fieldPath: chemin(champ.split('.')) }, op: OPS[op], value: encoder(valeur) } }));
    if (f.length === 1) q.where = f[0];
    else if (f.length > 1) q.where = { compositeFilter: { op: 'AND', filters: f } };
    if (this.tris.length) q.orderBy = this.tris.map(({ champ, sens }) => ({ field: { fieldPath: chemin(champ.split('.')) }, direction: sens === 'desc' ? 'DESCENDING' : 'ASCENDING' }));
    if (this.limite) q.limit = this.limite;
    return q;
  }
  async get(transaction) {
    const r = await appelFs(':runQuery', { structuredQuery: this.structure(), ...(transaction ? { transaction } : {}) });
    const racine = `${conf().racine}/`;
    return new InstantaneRequete(r.filter((x) => x.document).map((x) => new Instantane(new Ref(this.db, x.document.name.slice(racine.length)), x.document)));
  }
}
class Collection extends Requete {
  doc(id) { return new Ref(this.db, `${this.collection}/${id || idAuto()}`); }
}
const idAuto = () => { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; const o = crypto.randomBytes(20); let s = ''; for (const b of o) s += a[b % 62]; return s; };

class Lot {
  constructor(db) { this.db = db; this.ecritures = []; }
  set(ref, data, options) { this.ecritures.push(ecriture('set', ref, data, options)); return this; }
  update(ref, data) { this.ecritures.push(ecriture('update', ref, data)); return this; }
  create(ref, data) { this.ecritures.push(ecriture('create', ref, data)); return this; }
  delete(ref) { this.ecritures.push(ecriture('delete', ref)); return this; }
  commit() { return this.db._commit(this.ecritures); }
}

class Transaction extends Lot {
  constructor(db, id) { super(db); this.idTx = id; }
  async get(cible) {
    if (cible instanceof Requete) return cible.get(this.idTx);
    const r = await appelFs(':batchGet', { documents: [cible.nom], transaction: this.idTx });
    const x = r.find((e) => e.found || e.missing);
    return new Instantane(cible, x?.found || null);
  }
}

class Base {
  doc(chemin) { return new Ref(this, chemin); }
  collection(nom) { return new Collection(this, nom); }
  batch() { return new Lot(this); }
  async _commit(ecritures, transaction) {
    if (!ecritures.length && !transaction) return [];
    const r = await appelFs(':commit', { writes: ecritures, ...(transaction ? { transaction } : {}) });
    return r.writeResults || [];
  }
  async runTransaction(fn) {
    for (let essai = 0; ; essai++) {
      const { transaction } = await appelFs(':beginTransaction', { options: { readWrite: {} } });
      const tx = new Transaction(this, transaction);
      try {
        const resultat = await fn(tx);
        await this._commit(tx.ecritures, transaction);
        return resultat;
      } catch (e) {
        try { await appelFs(':rollback', { transaction }); } catch { /* transaction déjà close */ }
        if (e.code === 10 && essai < 4) { await new Promise((r) => setTimeout(r, 50 * 2 ** essai)); continue; }
        throw e;
      }
    }
  }
  // Création de plusieurs documents en UNE requête (batchWrite, non atomique) : 'ok' ou 'existe' pour chacun
  async creerPlusieurs(elements) {
    const resultats = [];
    for (let i = 0; i < elements.length; i += 400) {
      const lot = elements.slice(i, i + 400);
      const r = await appelFs(':batchWrite', { writes: lot.map(({ ref, data }) => ecriture('create', ref, data)) });
      (r.status || []).forEach((s, j) => {
        if (!s.code) resultats.push('ok');
        else if (s.code === 6 || (s.code === 9 && /exist/i.test(s.message || ''))) resultats.push('existe');
        else throw new ErreurFirestore(Object.keys(CODES).find((k) => CODES[k] === s.code) || 'UNKNOWN', s.message || `Échec de l’écriture ${lot[j].ref.path}`);
      });
    }
    return resultats;
  }
}

/* ═══ Authentification (administration des comptes du portail) ════════════════ */
async function appelAuth(chemin, corps) {
  const c = conf();
  const r = await fetch(`${c.auth}${chemin}`, {
    method: 'POST', headers: { Authorization: `Bearer ${await jetonAcces(c.emuAuth)}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corps)
  });
  const j = await r.json();
  if (!r.ok) { const e = new Error(j.error?.message || `HTTP ${r.status}`); e.code = `auth/${String(j.error?.message || '').toLowerCase()}`; throw e; }
  return j;
}
const auth = {
  async getUserByEmail(email) {
    const j = await appelAuth('/accounts:lookup', { email: [email] });
    const u = j.users?.[0];
    if (!u) { const e = new Error('Utilisateur introuvable'); e.code = 'auth/user-not-found'; throw e; }
    return { uid: u.localId, email: u.email, displayName: u.displayName, emailVerified: !!u.emailVerified };
  },
  async createUser({ email, displayName, emailVerified = false, password }) {
    const j = await appelAuth('/accounts', { email, displayName, emailVerified, ...(password ? { password } : {}) });
    return { uid: j.localId, email };
  },
  async generatePasswordResetLink(email) {
    const j = await appelAuth('/accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email, returnOobLink: true });
    return j.oobLink;
  },
  async revokeRefreshTokens(uid) {
    await appelAuth('/accounts:update', { localId: uid, validSince: String(Math.floor(Date.now() / 1000)) });
  }
};

// Vérification d'un jeton d'identification Firebase (portail) : signature RS256 de Google, audience, émetteur,
// dates. Avec l'émulateur Auth, les jetons non signés de l'émulateur sont acceptés (jamais en production).
let clesGoogle = null;
async function verifierJetonId(jeton) {
  const c = conf();
  const [h, p, s] = String(jeton || '').split('.');
  if (!h || !p) throw new Error('Jeton mal formé');
  const entete = JSON.parse(Buffer.from(h, 'base64url').toString('utf8'));
  const charge = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  if (!c.emuAuth) {
    if (entete.alg !== 'RS256') throw new Error('Algorithme refusé');
    if (!clesGoogle || clesGoogle.expire < Date.now()) {
      const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
      const age = Number((r.headers.get('cache-control') || '').match(/max-age=(\d+)/)?.[1] || 3600);
      clesGoogle = { cles: (await r.json()).keys, expire: Date.now() + age * 1000 };
    }
    const jwk = clesGoogle.cles.find((k) => k.kid === entete.kid);
    if (!jwk) throw new Error('Clé de signature inconnue');
    const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s || '', 'base64url'));
    if (!ok) throw new Error('Signature invalide');
  }
  const t = Math.floor(Date.now() / 1000);
  if (charge.aud !== c.projet || charge.iss !== `https://securetoken.google.com/${c.projet}`) throw new Error('Jeton d’un autre projet');
  if (!(charge.exp > t) || charge.iat > t + 300 || !charge.sub || (charge.auth_time && charge.auth_time > t + 300)) throw new Error('Jeton expiré ou invalide');
  return { ...charge, uid: charge.sub };
}

const db = new Base();
module.exports = { db, auth, FieldValue, Timestamp, verifierJetonId, ErreurFirestore };

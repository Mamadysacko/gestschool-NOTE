// Outils communs des tests : émulateurs Firebase (projet de démonstration « demo-gestschool », aucune ressource réelle).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

export const PROJET = 'demo-gestschool';
export const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`;
export const FIRESTORE = `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8180'}`;
// Serveur testé : fonctions Firebase (émulateur) ou serveur Cloudflare Workers local (PLATEFORME_URL)
export const FONCTIONS = process.env.PLATEFORME_URL || `http://127.0.0.1:5001/${PROJET}/europe-west1`;
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8180';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';

if (!getApps().length) initializeApp({ projectId: PROJET });
export const db = getFirestore();
export const auth = getAuth();
export const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const clePublique = () => fs.readFileSync(path.join(racine, 'tests', '.cle-publique-emulateur.pem'), 'utf8');

/* ── Mini-exécuteur de tests ── */
let reussis = 0;
const echecs = [];
export async function test(nom, fn) {
  try {
    await fn();
    reussis += 1;
    console.log(`ok - ${nom}`);
  } catch (e) {
    echecs.push(nom);
    console.log(`ÉCHEC - ${nom}\n    ${String(e.stack || e).split('\n').slice(0, 4).join('\n    ')}`);
  }
}
export function bilan(suite) {
  console.log(`${suite} : ${reussis} réussi(s), ${echecs.length} échec(s)`);
  if (echecs.length) process.exitCode = 1;
}

/* ── Émulateurs ── */
export async function viderTout() {
  await fetch(`${FIRESTORE}/emulator/v1/projects/${PROJET}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`${AUTH}/emulator/v1/projects/${PROJET}/accounts`, { method: 'DELETE' });
}

export async function creerCompte(email, motDePasse = 'MotDePasse!2026', { verifie = true } = {}) {
  const u = await auth.createUser({ email, password: motDePasse, emailVerified: verifie, displayName: email.split('@')[0] });
  return u.uid;
}
export async function connexion(email, motDePasse = 'MotDePasse!2026') {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=cle-demo`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: motDePasse, returnSecureToken: true })
  });
  const j = await r.json();
  if (!j.idToken) throw new Error(`Connexion impossible : ${JSON.stringify(j)}`);
  return j.idToken;
}

// Jeton d'émulateur avec une connexion ancienne (auth_time), pour vérifier l'authentification renforcée
export function jetonAncien(uid, email, minutes = 120) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const maintenant = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
    iss: `https://securetoken.google.com/${PROJET}`, aud: PROJET, auth_time: maintenant - minutes * 60, user_id: uid, sub: uid,
    iat: maintenant, exp: maintenant + 3600, email, email_verified: true, firebase: { identities: { email: [email] }, sign_in_provider: 'password' }
  })}.`;
}

// Appel d'une fonction onCall (protocole HTTP des fonctions appelables)
export async function appeler(nom, data, jeton) {
  const r = await fetch(`${FONCTIONS}/${nom}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}) },
    body: JSON.stringify({ data: data ?? {} })
  });
  const j = await r.json();
  if (j.error) { const e = new Error(j.error.message); e.statut = j.error.status; e.details = j.error.details; throw e; }
  return j.result;
}
export async function refuse(promesse, statut, motif) {
  try { await promesse; } catch (e) {
    if (statut) assert.equal(e.statut, statut, `statut attendu ${statut}, reçu ${e.statut} : ${e.message}`);
    if (motif) assert.match(e.message, motif);
    return e;
  }
  assert.fail('Opération acceptée alors qu’elle devait être refusée');
}

// Point d'accès des applications installées
export async function client(nom, corps, jeton) {
  const r = await fetch(`${FONCTIONS}/${nom}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}) },
    body: JSON.stringify(corps)
  });
  return { statut: r.status, corps: await r.json() };
}

export const uuid = () => crypto.randomUUID();
export const empreintePoste = (graine = crypto.randomUUID()) => crypto.createHash('sha256').update(graine).digest('hex');
export const dans = (jours) => new Date(Date.now() + jours * 864e5).toISOString().slice(0, 10);
export function lireCertificat(certificat) {
  const charge = Buffer.from(certificat.charge, 'base64url');
  const ok = crypto.verify(null, charge, crypto.createPublicKey(clePublique()), Buffer.from(certificat.signature, 'base64url'));
  return ok ? JSON.parse(charge.toString('utf8')) : null;
}

// Plateforme initialisée : super administrateur, produit GEST SCHOOL, un administrateur par rôle
export async function initialiser() {
  await viderTout();
  await creerCompte('proprietaire@demo.test');
  const jSuper = await connexion('proprietaire@demo.test');
  await appeler('initialiserPlateforme', {}, jSuper);
  const comptes = { super_admin: jSuper };
  for (const role of ['gestionnaire_licences', 'commercial', 'support', 'lecture']) {
    const email = `${role}@demo.test`;
    await appeler('creerAdministrateur', { email, nom: `Démo ${role}`, role }, jSuper);
    await auth.updateUser((await auth.getUserByEmail(email)).uid, { password: 'MotDePasse!2026', emailVerified: true });
    comptes[role] = await connexion(email);
  }
  await appeler('enregistrerProduit', { id: 'gestschool', nom: 'GEST SCHOOL', prefixe_cle: 'GS', description: 'Gestion scolaire' }, jSuper);
  return comptes;
}

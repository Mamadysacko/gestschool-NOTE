// Tests unitaires du service cloud de l'application de bureau (sans réseau ni Electron).
// Usage : node tests-cloud/unitaires.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Stockage } = require('../electron/cloud/stockage.js');
const { FileAttente } = require('../electron/cloud/file-attente.js');
const { evaluer } = require('../electron/cloud/licence.js');
const { ServiceCloud } = require('../electron/cloud/service.js');
const { GestionnaireMisesAJour } = require('../electron/cloud/mises-a-jour.js');

let ok = 0, ko = 0;
async function test(nom, fn) {
  try { await fn(); ok += 1; console.log(`ok - ${nom}`); }
  catch (e) { ko += 1; console.log(`ÉCHEC - ${nom}\n    ${String(e.stack).split('\n').slice(0, 3).join('\n    ')}`); }
}
const dossier = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gs-cloud-test-'));

// Paire de clés de test et certificats signés comme le serveur
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
const PUB = publicKey.export({ type: 'spki', format: 'pem' });
function cert(contenu, cle = privateKey) {
  const charge = Buffer.from(JSON.stringify(contenu));
  return { charge: charge.toString('base64url'), signature: crypto.sign(null, charge, cle).toString('base64url') };
}
const JOUR = 864e5;
const contenu = (o = {}) => ({ v: 1, licence_id: 'L1', installation_id: 'I1', produit_id: 'gestschool', client_nom: '[DÉMO] École', type: 'annuelle', statut: 'active', expire_le: new Date(Date.now() + 100 * JOUR).toISOString(), emis_le: new Date().toISOString(), hors_ligne_jusqu_au: new Date(Date.now() + 30 * JOUR).toISOString(), action_si_invalide: 'avertir', ...o });
const CONFIG = { produit: 'gestschool', url_fonctions: 'https://exemple.invalid', cle_publique: PUB, intervalle_minutes: 15 };

/* ── Stockage ── */
await test('stockage : écriture atomique, copie précédente utilisée si le fichier principal est corrompu', () => {
  const s = new Stockage(dossier());
  s.ecrire('x', { n: 1 });
  s.ecrire('x', { n: 2 });
  assert.deepEqual(s.lire('x'), { n: 2 });
  fs.writeFileSync(s.chemin('x'), '{"n": 3, coupure'); // écriture interrompue
  assert.deepEqual(s.lire('x'), { n: 1 }, 'repli sur la copie .bak');
  assert.equal(fs.readdirSync(s.dossier).filter((f) => f.endsWith('.tmp')).length, 0, 'aucun fichier temporaire laissé');
});

/* ── File d'attente ── */
await test('file d’attente : persistante entre deux démarrages, identifiants uniques, horodatage', () => {
  const d = dossier();
  const f1 = new FileAttente(new Stockage(d));
  const a = f1.ajouter({ type: 'diagnostic', message: 'un' });
  f1.ajouter({ type: 'erreur', niveau: 'erreur', message: 'deux' });
  const f2 = new FileAttente(new Stockage(d)); // « redémarrage »
  assert.equal(f2.taille, 2);
  assert.match(a.id, /^[0-9a-f-]{36}$/);
  assert.ok(Date.parse(a.horodatage));
  f2.retirer([a.id]);
  assert.equal(new FileAttente(new Stockage(d)).taille, 1);
  assert.throws(() => f2.ajouter({ type: 'notes_eleves' }), /inconnu/);
});

await test('file d’attente : capacité bornée, les événements d’information partent en premier', () => {
  const f = new FileAttente(new Stockage(dossier()), { capacite: 3 });
  f.ajouter({ type: 'erreur', niveau: 'erreur', message: 'E1' });
  f.ajouter({ type: 'diagnostic', message: 'I1' });
  f.ajouter({ type: 'diagnostic', message: 'I2' });
  f.ajouter({ type: 'erreur', niveau: 'critique', message: 'C1' });
  assert.deepEqual(f.evenements.map((e) => e.message), ['E1', 'I2', 'C1']);
  assert.equal(f.perdus, 1);
});

/* ── Licence ── */
await test('licence : certificat valide, falsifié, d’une autre installation, expiré, hors ligne dépassé', () => {
  const base = { configure: true, clePublique: PUB, installationId: 'I1' };
  assert.equal(evaluer({ ...base, certificat: cert(contenu()) }).etat, 'valide');
  const c = cert(contenu());
  const falsifie = { ...c, charge: Buffer.from(JSON.stringify(contenu({ hors_ligne_jusqu_au: '2099-01-01T00:00:00Z' }))).toString('base64url') };
  assert.equal(evaluer({ ...base, certificat: falsifie }).etat, 'invalide');
  const autreCle = crypto.generateKeyPairSync('ed25519').privateKey;
  assert.equal(evaluer({ ...base, certificat: cert(contenu(), autreCle) }).etat, 'invalide');
  assert.equal(evaluer({ ...base, certificat: cert(contenu({ installation_id: 'I2' })) }).etat, 'invalide', 'certificat copié d’un autre poste');
  assert.equal(evaluer({ ...base, certificat: cert(contenu({ expire_le: new Date(Date.now() - JOUR).toISOString() })) }).etat, 'expiree');
  const r = evaluer({ ...base, certificat: cert(contenu({ hors_ligne_jusqu_au: new Date(Date.now() - 1000).toISOString() })) });
  assert.equal(r.etat, 'a_revalider');
  assert.equal(r.action, 'avertir');
  assert.equal(evaluer({ ...base, certificat: cert(contenu({ statut: 'suspendue', action_si_invalide: 'bloquer' })) }).action, 'bloquer');
});

await test('licence : le recul de l’horloge du poste ne prolonge pas la période hors ligne', () => {
  const c = cert(contenu({ hors_ligne_jusqu_au: new Date(Date.now() + 2 * JOUR).toISOString() }));
  const r = evaluer({ configure: true, clePublique: PUB, installationId: 'I1', certificat: c, maintenant: Date.now(), heureMax: Date.now() + 5 * JOUR });
  assert.equal(r.etat, 'a_revalider');
  assert.equal(r.horloge_reculee, true);
});

await test('licence : mode local (non configuré) et non activée ne bloquent pas l’application, sauf exigence explicite', () => {
  assert.equal(evaluer({ configure: false }).action, 'aucune');
  assert.equal(evaluer({ configure: true, certificat: null }).action, 'aucune');
  assert.equal(evaluer({ configure: true, certificat: null, exigerActivation: true }).action, 'bloquer');
});

/* ── Service : hors ligne, reprise, doublons ── */
function serveurFactice() {
  const recus = new Map();
  let enLigne = true;
  const appels = [];
  const transport = async (nom, corps, jeton) => {
    appels.push(nom);
    if (!enLigne) throw new TypeError('fetch failed');
    if (nom === 'activerInstallation') {
      if (corps.cle !== 'GS-BONNE-CLE') return { statut: 404, corps: { code: 'cle_inconnue', message: 'Clé de licence inconnue.' } };
      return { statut: 200, corps: { jeton: 'secret-installation', certificat: cert(contenu({ installation_id: corps.installation_id })), versions: null } };
    }
    if (jeton !== 'secret-installation') return { statut: 401, corps: { code: 'jeton_invalide' } };
    const acceptes = [], doublons = [];
    for (const e of corps.evenements) (recus.has(e.id) ? doublons : acceptes).push(e.id), recus.set(e.id, e);
    return { statut: 200, corps: { acceptes, doublons, rejetes: [], certificat: cert(contenu({ installation_id: corps.installation_id })), versions: { derniere: '4.1.0', disponible: false }, partage_usage: false, heure_serveur: new Date().toISOString() } };
  };
  return { transport, recus, appels, couper: () => { enLigne = false; }, retablir: () => { enLigne = true; } };
}

await test('service : activation (clé inconnue refusée), jeton chiffré au repos', async () => {
  const srv = serveurFactice();
  const s = new ServiceCloud({ config: CONFIG, stockage: new Stockage(dossier()), transport: srv.transport, versionApp: '4.1.0', chiffrer: (x) => `chiffre:${x}`, dechiffrer: (x) => x.replace(/^chiffre:/, '') });
  const r = await s.activer('GS-MAUVAISE');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'cle_inconnue');
  assert.equal((await s.activer('GS-BONNE-CLE')).ok, true);
  assert.equal(s.stockage.lire('licence').jeton, 'chiffre:secret-installation');
  await s.enCours;
  assert.equal(s.etat().licence.etat, 'valide');
});

await test('service : hors ligne, les événements restent en file (y compris après redémarrage) puis partent une seule fois', async () => {
  const d = dossier();
  const srv = serveurFactice();
  let t = Date.now();
  const creer = () => new ServiceCloud({ config: CONFIG, stockage: new Stockage(d), transport: srv.transport, versionApp: '4.1.0', horloge: () => t, alea: () => 0.5 });
  const s1 = creer();
  await s1.activer('GS-BONNE-CLE');
  await s1.enCours;
  srv.couper();
  for (let i = 0; i < 250; i++) s1.signaler({ type: 'diagnostic', message: `hors ligne ${i}` });
  const r = await s1.synchroniser();
  assert.equal(r.statut, 'echec');
  assert.equal(s1.etat().synchro.en_attente, 250, 'les 250 événements hors ligne sont conservés (l’événement d’activation était déjà envoyé)');
  // Reprise exponentielle bornée
  const delais = [];
  for (let i = 0; i < 12; i++) { await s1.synchroniser(); delais.push(s1.delaiProchaineTentative()); }
  assert.ok(delais[1] > delais[0] && delais.at(-1) <= 30 * 60e3 * 1.2, `délais : ${delais}`);
  // Redémarrage de l'application pendant la coupure
  const s2 = creer();
  assert.equal(s2.etat().synchro.en_attente, s1.etat().synchro.en_attente);
  srv.retablir();
  t += 3600e3;
  const ok2 = await s2.synchroniser();
  assert.equal(ok2.statut, 'ok');
  assert.equal(s2.etat().synchro.en_attente, 0);
  assert.equal(s2.etat().synchro.echecs, 0);
  assert.equal(srv.recus.size, 251, 'chaque événement reçu une seule fois');
  assert.ok(srv.appels.filter((a) => a === 'synchroniser').length >= 3, 'envoi par lots de 100');
});

await test('service : un accusé de réception perdu provoque un renvoi reconnu comme doublon, sans perte', async () => {
  const srv = serveurFactice();
  const s = new ServiceCloud({ config: CONFIG, stockage: new Stockage(dossier()), transport: srv.transport, versionApp: '4.1.0' });
  await s.activer('GS-BONNE-CLE'); await s.enCours;
  s.signaler({ type: 'erreur', niveau: 'erreur', message: 'X' });
  const vrai = s.transport;
  s.transport = async (...a) => { await vrai(...a); throw new TypeError('connexion coupée après envoi'); };
  await s.synchroniser();
  assert.equal(s.etat().synchro.en_attente, 1, 'non retiré sans accusé de réception');
  s.transport = vrai;
  const r = await s.synchroniser();
  assert.equal(r.doublons, 1);
  assert.equal(s.etat().synchro.en_attente, 0);
});

await test('service : jeton refusé (401) → réactivation demandée, événements conservés', async () => {
  const srv = serveurFactice();
  const s = new ServiceCloud({ config: CONFIG, stockage: new Stockage(dossier()), transport: srv.transport, versionApp: '4.1.0' });
  await s.activer('GS-BONNE-CLE'); await s.enCours;
  s.licence.jeton = 'jeton-perime';
  s.signaler({ type: 'diagnostic', message: 'à garder' });
  await s.synchroniser();
  assert.equal(s.etat().reactivation_requise, true);
  assert.equal(s.etat().synchro.en_attente, 1);
});

await test('service : non configuré → aucun appel réseau', async () => {
  const srv = serveurFactice();
  const s = new ServiceCloud({ config: { produit: 'gestschool' }, stockage: new Stockage(dossier()), transport: srv.transport, versionApp: '4.1.0' });
  assert.equal((await s.synchroniser()).statut, 'non_configure');
  assert.equal((await s.activer('GS-BONNE-CLE')).code, 'non_configure');
  assert.equal(srv.appels.length, 0);
  assert.equal(s.etat().licence.etat, 'non_configure');
});

/* ── Mises à jour ── */
function majFactice({ versions, obligatoire = false }) {
  const au = new EventEmitter();
  Object.assign(au, { telecharge: 0, setFeedURL() {}, async checkForUpdates() {}, async downloadUpdate() { au.telecharge += 1; }, quitAndInstall() { au.installe = true; } });
  const signales = [];
  const service = { etat: () => ({ versions: versions && { ...versions, obligatoire } }), signaler: (e) => signales.push(e) };
  return { au, service, signales };
}
const infoMaj = (version, sha512) => ({ version, files: [{ url: `GEST-SCHOOL-${version}-installation.exe`, sha512 }] });

await test('mises à jour : une version non autorisée par le serveur (ou d’empreinte différente) est refusée', async () => {
  const { au, service, signales } = majFactice({ versions: { derniere: '4.2.0', disponible: true, sha512: 'SHA-OK' } });
  const m = new GestionnaireMisesAJour({ autoUpdater: au, service, stockage: new Stockage(dossier()), versionApp: '4.1.0', dossierSauvegardes: dossier(), demanderSauvegarde: async () => '{}', url: 'https://exemple.invalid' });
  au.emit('update-available', infoMaj('4.3.0', 'SHA-OK'));
  assert.equal(m.etat().statut, 'non_autorisee');
  au.emit('update-available', infoMaj('4.2.0', 'SHA-FALSIFIE'));
  assert.equal(m.etat().statut, 'non_autorisee');
  assert.equal(au.telecharge, 0);
  assert.equal(signales.filter((s) => s.donnees.resultat === 'refusee').length, 2);
  au.emit('update-available', infoMaj('4.2.0', 'SHA-OK'));
  assert.equal(m.etat().statut, 'disponible');
});

await test('mises à jour : facultative différable 24 h ; obligatoire téléchargée d’office et non différable', async () => {
  const f = majFactice({ versions: { derniere: '4.2.0', disponible: true, sha512: 'S' } });
  const m = new GestionnaireMisesAJour({ autoUpdater: f.au, service: f.service, stockage: new Stockage(dossier()), versionApp: '4.1.0', dossierSauvegardes: dossier(), demanderSauvegarde: async () => '{}', url: 'https://exemple.invalid' });
  f.au.emit('update-available', infoMaj('4.2.0', 'S'));
  assert.equal(f.au.telecharge, 0, 'facultative : pas de téléchargement sans accord');
  assert.equal(m.differer().ok, true);
  const g = majFactice({ versions: { derniere: '4.2.0', disponible: true, sha512: 'S' }, obligatoire: true });
  const m2 = new GestionnaireMisesAJour({ autoUpdater: g.au, service: g.service, stockage: new Stockage(dossier()), versionApp: '4.1.0', dossierSauvegardes: dossier(), demanderSauvegarde: async () => '{}', url: 'https://exemple.invalid' });
  g.au.emit('update-available', infoMaj('4.2.0', 'S'));
  assert.equal(g.au.telecharge, 1, 'obligatoire : téléchargement automatique');
  assert.equal(m2.differer().ok, false);
});

await test('mises à jour : sauvegarde vérifiée (SHA-256) avant installation, bilan au redémarrage', async () => {
  const f = majFactice({ versions: { derniere: '4.2.0', disponible: true, sha512: 'S' } });
  const st = new Stockage(dossier()), sauv = dossier();
  const base = JSON.stringify({ _version: '2.5', eleves: [{ id: 1, nom: '[DÉMO] Élève' }] });
  let quitte = false;
  const m = new GestionnaireMisesAJour({ autoUpdater: f.au, service: f.service, stockage: st, versionApp: '4.1.0', dossierSauvegardes: sauv, demanderSauvegarde: async () => base, url: 'https://exemple.invalid', quitter: () => { quitte = true; } });
  f.au.emit('update-available', infoMaj('4.2.0', 'S'));
  f.au.emit('update-downloaded', { version: '4.2.0' });
  assert.equal((await m.installer()).ok, true);
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(quitte, true);
  const json = fs.readdirSync(sauv).find((x) => x.endsWith('.json'));
  const empreinte = fs.readFileSync(path.join(sauv, `${json}.sha256`), 'utf8').split(' ')[0];
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(sauv, json))).digest('hex'), empreinte);
  assert.equal(fs.readFileSync(path.join(sauv, json), 'utf8'), base);
  // Redémarrage dans la nouvelle version
  const g = majFactice({ versions: null });
  const apres = new GestionnaireMisesAJour({ autoUpdater: g.au, service: g.service, stockage: st, versionApp: '4.2.0', dossierSauvegardes: sauv, demanderSauvegarde: async () => '{}', url: 'https://exemple.invalid' });
  assert.equal(apres.bilanDemarrage().reussie, true);
  assert.equal(g.signales.at(-1).donnees.resultat, 'succes');
  assert.equal(apres.bilanDemarrage(), null, 'bilan fait une seule fois');
});

await test('mises à jour : migration incompatible bloquée si la sauvegarde échoue ; version portable signalée', async () => {
  const f = majFactice({ versions: { derniere: '5.0.0', disponible: true, sha512: 'S', migration_incompatible: true } });
  f.service.etat = () => ({ versions: { derniere: '5.0.0', disponible: true, sha512: 'S', migration_incompatible: true } });
  let quitte = false;
  const m = new GestionnaireMisesAJour({ autoUpdater: f.au, service: f.service, stockage: new Stockage(dossier()), versionApp: '4.1.0', dossierSauvegardes: dossier(), demanderSauvegarde: async () => { throw new Error('page fermée'); }, url: 'https://exemple.invalid', quitter: () => { quitte = true; } });
  f.au.emit('update-available', infoMaj('5.0.0', 'S'));
  f.au.emit('update-downloaded', { version: '5.0.0' });
  const r = await m.installer();
  assert.equal(r.ok, false);
  assert.match(r.message, /sauvegarde/);
  assert.equal(quitte, false);
  const p = majFactice({ versions: null });
  assert.equal(new GestionnaireMisesAJour({ autoUpdater: p.au, service: p.service, stockage: new Stockage(dossier()), versionApp: '4.1.0', url: 'https://x.invalid', portable: true }).etat().statut, 'portable');
  assert.equal(new GestionnaireMisesAJour({ autoUpdater: p.au, service: p.service, stockage: new Stockage(dossier()), versionApp: '4.1.0', url: '' }).etat().statut, 'non_configure');
});

console.log(`Service cloud (unitaires) : ${ok} réussi(s), ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;

// Intégration : le service cloud de l'application de bureau (electron/cloud) contre les vraies fonctions serveur
// (émulateurs). Coupure réseau simulée en pointant le transport vers un port fermé.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test, bilan, db, initialiser, appeler, FONCTIONS, clePublique, dans } from './outils.mjs';

const require = createRequire(import.meta.url);
const { Stockage } = require('../../electron/cloud/stockage.js');
const { ServiceCloud } = require('../../electron/cloud/service.js');

const C = await initialiser();
const { id: clientId } = await appeler('enregistrerClient', { nom: '[DÉMO] Lycée Synchro', type: 'lycee', partage_donnees: 'technique_et_usage' }, C.super_admin);
const L = await appeler('creerLicence', { produit_id: 'gestschool', client_id: clientId, type: 'annuelle', expire_le: dans(365), max_installations: 1 }, C.super_admin);

let reseau = true;
const transport = async (nom, corps, jeton) => {
  const url = reseau ? `${FONCTIONS}/${nom}` : `http://127.0.0.1:9/${nom}`; // port fermé = hors ligne
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}) }, body: JSON.stringify(corps) });
  return { statut: r.status, corps: await r.json() };
};
const config = { produit: 'gestschool', url_fonctions: FONCTIONS, cle_publique: clePublique(), intervalle_minutes: 15 };
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-synchro-integration-'));
const nouveau = () => new ServiceCloud({ config, stockage: new Stockage(dossier), transport, versionApp: '4.1.0' });

let s = nouveau();
const installation = s.etat().installation_id;

await test('activation réelle depuis l’application : licence valide, certificat vérifié avec la clé publique', async () => {
  const r = await s.activer(L.cle);
  assert.equal(r.ok, true, JSON.stringify(r));
  await s.enCours;
  assert.equal(s.etat().licence.etat, 'valide');
  assert.equal(s.etat().licence.client, '[DÉMO] Lycée Synchro');
  const i = (await db.doc(`installations/${installation}`).get()).data();
  assert.equal(i.statut, 'active');
  assert.ok(i.derniere_synchro);
});

await test('hors ligne : fonctionnement local, événements conservés malgré un redémarrage, reprise à la reconnexion', async () => {
  reseau = false;
  for (let i = 0; i < 130; i++) s.signaler({ type: 'diagnostic', niveau: 'info', message: `[DÉMO] événement hors ligne ${i}` });
  s.signaler({ type: 'erreur', niveau: 'erreur', message: '[DÉMO] erreur pendant la coupure' });
  const r = await s.synchroniser();
  assert.equal(r.statut, 'echec');
  assert.equal(s.etat().licence.etat, 'valide', 'la licence reste valide hors ligne');
  assert.ok(s.etat().synchro.prochaine_tentative, 'nouvel essai planifié');
  s = nouveau(); // fermeture et réouverture de l'application pendant la coupure
  assert.equal(s.etat().synchro.en_attente, 131);
  reseau = true;
  const ok = await s.synchroniser();
  assert.equal(ok.statut, 'ok', JSON.stringify(ok));
  assert.equal(s.etat().synchro.en_attente, 0);
  const serveur = await db.collection('evenements').where('installation_id', '==', installation).get();
  const messages = serveur.docs.map((d) => d.data().message);
  assert.equal(messages.filter((m) => m.startsWith('[DÉMO] événement hors ligne')).length, 130, 'aucune perte, aucun doublon');
  assert.equal(new Set(serveur.docs.map((d) => d.data().evenement_id)).size, serveur.size);
  const horodatage = serveur.docs.find((d) => d.data().message === '[DÉMO] erreur pendant la coupure').data();
  assert.ok(horodatage.horodatage_client.toMillis() < horodatage.recu_le.toMillis(), 'date de l’événement conservée (antérieure à la réception)');
});

await test('renvoi d’un lot déjà reçu (accusé perdu) : reconnu comme doublon côté serveur', async () => {
  s.signaler({ type: 'diagnostic', message: '[DÉMO] accusé perdu' });
  const lot = s.file.lot();
  const vrai = s.transport;
  s.transport = async (...a) => { await vrai(...a); throw new TypeError('coupure après envoi'); };
  await s.synchroniser();
  s.transport = vrai;
  const r = await s.synchroniser();
  assert.equal(r.doublons, 1);
  assert.equal((await db.collection('evenements').where('installation_id', '==', installation).where('evenement_id', '==', lot[0].id).get()).size, 1);
});

await test('statistiques d’usage : envoyées seulement avec l’accord de l’établissement', async () => {
  s.definirUsage({ eleves: 640, classes: 18 });
  await s.synchroniser();
  assert.deepEqual((await db.doc(`installations/${installation}`).get()).data().usage, {}, 'pas d’accord local : rien envoyé');
  s.definirConsentementUsage(true);
  await s.synchroniser();
  assert.deepEqual((await db.doc(`installations/${installation}`).get()).data().usage, { eleves: 640, classes: 18 });
});

await test('suspension par l’éditeur : prise en compte à la synchronisation suivante, puis levée', async () => {
  await appeler('suspendreLicence', { id: L.id, motif: '[DÉMO] retard de paiement' }, C.super_admin);
  await s.synchroniser();
  assert.equal(s.etat().licence.etat, 'suspendue');
  assert.equal(s.etat().licence.action, 'avertir', 'politique par défaut : avertir, sans bloquer');
  await appeler('reactiverLicence', { id: L.id }, C.super_admin);
  await s.synchroniser();
  assert.equal(s.etat().licence.etat, 'valide');
});

await test('mise à jour annoncée par le serveur à l’application', async () => {
  await appeler('publierVersion', { produit_id: 'gestschool', version: '4.2.0', notes: '[DÉMO] notes', fichier: 'GEST-SCHOOL-4.2.0-installation.exe', sha512: 'b'.repeat(88), taille: 1000 }, C.super_admin);
  await s.synchroniser();
  const v = s.etat().versions;
  assert.equal(v.disponible, true);
  assert.equal(v.derniere, '4.2.0');
  assert.equal(v.sha512, 'b'.repeat(88));
});

await test('désactivation de l’installation : état transmis, synchronisation refusée', async () => {
  await appeler('desactiverInstallation', { id: installation, motif: '[DÉMO] poste remplacé' }, C.super_admin);
  const r = await s.synchroniser();
  assert.equal(r.statut, 'echec');
  assert.equal(s.etat().licence.etat, 'installation_desactivee');
});

bilan('Synchronisation (application ↔ serveur)');

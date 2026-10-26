// Tests des règles Firestore (émulateur, projet isolé « demo-regles »).
import fs from 'node:fs';
import path from 'node:path';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, setLogLevel } from 'firebase/firestore';
import { test, bilan, racine } from './outils.mjs';

setLogLevel('silent'); // les refus attendus ne sont pas des erreurs

const [hote, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8180').split(':');
const env = await initializeTestEnvironment({
  projectId: 'demo-regles',
  firestore: { rules: fs.readFileSync(path.join(racine, 'firestore.rules'), 'utf8'), host: hote, port: Number(port) }
});
await env.clearFirestore();

const ROLES = ['super_admin', 'gestionnaire_licences', 'commercial', 'support', 'lecture'];
await env.withSecurityRulesDisabled(async (ctx) => {
  const d = ctx.firestore();
  for (const r of ROLES) await setDoc(doc(d, `administrateurs/${r}`), { email: `${r}@demo.test`, role: r, actif: true });
  await setDoc(doc(d, 'administrateurs/ancien'), { email: 'ancien@demo.test', role: 'super_admin', actif: false });
  for (const c of ['produits', 'clients', 'contrats', 'licences', 'installations', 'versions', 'alertes', 'paiements', 'evenements', 'journal', 'cles', 'installations_secretes', 'limites']) {
    await setDoc(doc(d, `${c}/demo`), { nom: '[DÉMO]' });
  }
  await setDoc(doc(d, 'parametres/global'), { hors_ligne_jours: 30 });
});

const bd = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const lire = (uid, chemin) => getDoc(doc(bd(uid), chemin));
const lister = (uid, c) => getDocs(collection(bd(uid), c));

// Matrice de lecture attendue
const LECTURE = {
  produits: ROLES, clients: ROLES, contrats: ROLES, licences: ROLES, installations: ROLES, versions: ROLES, alertes: ROLES,
  paiements: ['super_admin', 'commercial', 'lecture'],
  evenements: ['super_admin', 'gestionnaire_licences', 'support', 'lecture'],
  journal: ['super_admin', 'lecture'],
  cles: [], installations_secretes: [], limites: []
};

for (const [c, autorises] of Object.entries(LECTURE)) {
  await test(`lecture « ${c} » : ${autorises.length ? autorises.join(', ') : 'personne'}`, async () => {
    for (const r of ROLES) {
      if (autorises.includes(r)) { await assertSucceeds(lire(r, `${c}/demo`)); await assertSucceeds(lister(r, c)); }
      else { await assertFails(lire(r, `${c}/demo`)); await assertFails(lister(r, c)); }
    }
  });
}

await test('aucune écriture depuis un client, même pour un super administrateur', async () => {
  for (const c of ['licences', 'clients', 'installations', 'journal', 'administrateurs', 'parametres', 'cles', 'evenements']) {
    await assertFails(setDoc(doc(bd('super_admin'), `${c}/nouveau`), { x: 1 }));
    await assertFails(updateDoc(doc(bd('super_admin'), `${c}/demo`), { x: 1 }).catch((e) => { throw e; }));
    await assertFails(deleteDoc(doc(bd('super_admin'), `${c}/demo`)));
  }
  await assertFails(updateDoc(doc(bd('lecture'), 'administrateurs/lecture'), { role: 'super_admin' }));
});

await test('visiteur non connecté, compte non administrateur et compte désactivé : aucun accès', async () => {
  for (const uid of [null, 'application-cliente', 'ancien']) {
    await assertFails(lire(uid, 'licences/demo'));
    await assertFails(lister(uid, 'clients'));
    await assertFails(lire(uid, 'parametres/global'));
  }
});

await test('comptes du portail : chacun lit le sien, seul le super administrateur lit les autres', async () => {
  await assertSucceeds(lire('support', 'administrateurs/support'));
  await assertFails(lire('support', 'administrateurs/super_admin'));
  await assertFails(lister('gestionnaire_licences', 'administrateurs'));
  await assertSucceeds(lister('super_admin', 'administrateurs'));
});

await env.cleanup();
bilan('Règles Firestore');

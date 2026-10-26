// Test de bout en bout du portail (Chrome sans fenêtre) sur les émulateurs, avec des données de démonstration
// clairement identifiées « [DÉMO] ». Vérifie que les indicateurs affichés correspondent exactement à la base.
import assert from 'node:assert/strict';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Timestamp } from 'firebase-admin/firestore';
import { test, bilan, db, initialiser, appeler, client, uuid, empreintePoste, dans } from './outils.mjs';

const PORTAIL = `http://127.0.0.1:5050/portail/${process.env.PLATEFORME_URL ? `?api=${encodeURIComponent(process.env.PLATEFORME_URL)}` : ''}`;
const CAPTURES = process.env.PORTAIL_CAPTURES || '';
const MDP = 'MotDePasse!2026';

/* ── Données de démonstration ── */
const C = await initialiser();
const S = C.super_admin;
await appeler('enregistrerProduit', { id: 'gestscolarite', nom: 'GEST SCHOOL SCOLARITÉ', prefixe_cle: 'GSS' }, S);
const clients = [];
for (const [nom, type, ville] of [['[DÉMO] Groupe scolaire Les Palmiers', 'groupe_scolaire', 'Conakry'], ['[DÉMO] Lycée Horizon', 'lycee', 'Kindia'], ['[DÉMO] École Le Savoir', 'ecole_primaire', 'Labé']]) {
  clients.push((await appeler('enregistrerClient', { nom, type, ville, pays: 'Guinée' }, S)).id);
}
await appeler('enregistrerClient', { nom: '[DÉMO] Prospect Kankan', type: 'college', statut: 'prospect' }, S);
const k1 = await appeler('enregistrerContrat', { client_id: clients[0], produit_id: 'gestschool', reference: '[DÉMO] CT-001', debut: dans(-340), fin: dans(20), montant: 3000000, devise: 'GNF' }, S);
await appeler('enregistrerContrat', { client_id: clients[1], produit_id: 'gestschool', reference: '[DÉMO] CT-002', debut: dans(-30), fin: dans(335), montant: 1500000, devise: 'GNF' }, S);
const L1 = await appeler('creerLicence', { produit_id: 'gestschool', client_id: clients[0], contrat_id: k1.id, type: 'annuelle', expire_le: dans(20), max_installations: 2 }, S);
const L2 = await appeler('creerLicence', { produit_id: 'gestschool', client_id: clients[1], type: 'perpetuelle' }, S);
await appeler('creerLicence', { produit_id: 'gestschool', client_id: clients[2], type: 'essai', expire_le: dans(10) }, S);
const L4 = await appeler('creerLicence', { produit_id: 'gestscolarite', client_id: clients[2], type: 'annuelle', expire_le: dans(200) }, S);
await appeler('suspendreLicence', { id: L4.id, motif: '[DÉMO] impayé' }, S);
const activer = async (cle) => {
  const id = uuid();
  const r = await client('activerInstallation', { cle, produit: 'gestschool', installation_id: id, empreinte_poste: empreintePoste(), version_app: '4.1.0', poste: { nom: `[DÉMO] POSTE-${id.slice(0, 4).toUpperCase()}`, systeme: 'Windows 11', arch: 'x64' } });
  assert.equal(r.statut, 200);
  return { id, jeton: r.corps.jeton };
};
const I = [await activer(L1.cle), await activer(L1.cle), await activer(L2.cle)];
const evt = (o) => ({ id: uuid(), type: 'diagnostic', niveau: 'info', message: '[DÉMO] démarrage', horodatage: new Date().toISOString(), ...o });
await client('synchroniser', { installation_id: I[0].id, etat: { echecs_synchro: 0, file_attente: 0 }, evenements: [evt(), evt({ type: 'erreur', niveau: 'erreur', message: '[DÉMO] erreur d’écriture' })] }, I[0].jeton);
await client('synchroniser', { installation_id: I[1].id, etat: { echecs_synchro: 2, derniere_erreur: '[DÉMO] serveur injoignable' }, evenements: [evt()] }, I[1].jeton);
await db.doc(`installations/${I[2].id}`).update({ derniere_synchro: Timestamp.fromMillis(Date.now() - 10 * 864e5) }); // poste éteint depuis 10 jours
await appeler('enregistrerPaiement', { client_id: clients[0], contrat_id: k1.id, montant: 3000000, devise: 'GNF', date: dans(-5), mode: 'virement', reference: '[DÉMO] VIR-1' }, S);
await appeler('enregistrerPaiement', { client_id: clients[1], montant: 750000, devise: 'GNF', date: dans(-2), mode: 'mobile_money', reference: '[DÉMO] OM-2' }, S);
const pAnnule = await appeler('enregistrerPaiement', { client_id: clients[1], montant: 999, devise: 'GNF', date: dans(-1), mode: 'especes' }, S);
await appeler('annulerPaiement', { id: pAnnule.id, motif: '[DÉMO] erreur de saisie' }, S);
await appeler('publierVersion', { produit_id: 'gestschool', version: '4.2.0', notes: '[DÉMO] Améliorations', fichier: 'GEST-SCHOOL-4.2.0-installation.exe', sha512: 'c'.repeat(88), taille: 115000000 }, S);
await appeler('executerMaintenance', {}, S);

/* ── Navigateur (CDP) ── */
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((c) => fs.existsSync(c));
const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'ibk-e2e-portail-'));
const port = 9450 + Math.floor(Math.random() * 300);
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${profil}`, `--remote-debugging-port=${port}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let cible;
for (let i = 0; i < 40 && !cible; i++) { await pause(250); try { cible = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { /* démarrage */ } }
const ws = new WebSocket(cible.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let n = 0; const attente = new Map(); const erreurs = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && attente.has(d.id)) { attente.get(d.id)(d); attente.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') erreurs.push(d.params.exceptionDetails.exception?.description?.split('\n')[0] || d.params.exceptionDetails.text);
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') erreurs.push(d.params.args.map((a) => a.value || a.description).join(' ').slice(0, 300));
  if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error' && !/favicon/.test(d.params.entry.url || '')) erreurs.push(`${d.params.entry.text} ${d.params.entry.url || ''}`.slice(0, 300));
};
const send = (method, params = {}) => new Promise((r) => { const i = ++n; attente.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (code) => {
  const r = await send('Runtime.evaluate', { expression: `(async()=>{const $=(s)=>document.querySelector(s);const $$=(s)=>[...document.querySelectorAll(s)];const sleep=(t)=>new Promise(r=>setTimeout(r,t));${code}})()`, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result?.result?.value;
};
const attendre = async (cond, ms = 30000) => { const fin = Date.now() + ms; while (Date.now() < fin) { if (await ev(`return !!(${cond})`)) return; await pause(150); } throw new Error(`Délai dépassé : ${cond}`); };
const capture = async (nom) => { if (!CAPTURES) return; fs.mkdirSync(CAPTURES, { recursive: true }); const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(CAPTURES, `${nom}.png`), Buffer.from(r.result.data, 'base64')); };
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');

async function connexion(email) {
  await send('Page.navigate', { url: PORTAIL });
  await attendre(`$('#ecran-connexion') && !$('#ecran-connexion').hidden || $('#app') && !$('#app').hidden`);
  if (await ev(`return !$('#app').hidden`)) { await ev(`$('#btn-deconnexion').click()`); await attendre(`!$('#ecran-connexion').hidden`); }
  await ev(`const f=$('#form-connexion'); f.email.value=${JSON.stringify(email)}; f.mdp.value=${JSON.stringify(MDP)}; f.requestSubmit();`);
  // Données temps réel reçues (le tableau de bord n'affiche ses indicateurs qu'ensuite)
  await attendre(`!$('#app').hidden && document.body.dataset.donnees === 'pretes' && $('.kpi')`, 45000);
  await pause(400);
}
const aller = async (hash, cond) => { await ev(`location.hash=${JSON.stringify(hash)}`); await attendre(cond); await pause(300); };
const kpi = (id) => ev(`return $('[data-kpi="${id}"] .valeur')?.innerText.trim()`);

try {
  await test('connexion refusée avec un mauvais mot de passe', async () => {
    await send('Page.navigate', { url: PORTAIL });
    await attendre(`!$('#ecran-connexion').hidden`);
    await ev(`const f=$('#form-connexion'); f.email.value='proprietaire@demo.test'; f.mdp.value='faux'; f.requestSubmit();`);
    await attendre(`$('#connexion-message').textContent.length > 0`);
    assert.match(await ev(`return $('#connexion-message').textContent`), /incorrects/);
    await capture('01-connexion');
    erreurs.length = 0; // le refus (HTTP 400) du mauvais mot de passe est attendu
  });

  await test('tableau de bord : indicateurs égaux aux données réelles de la base', async () => {
    await connexion('proprietaire@demo.test');
    const k = {
      clients: (await db.collection('clients').get()).docs.filter((d) => !['prospect', 'archive'].includes(d.data().statut)).length,
      licences_actives: (await db.collection('licences').get()).docs.filter((d) => d.data().statut === 'active' && (!d.data().expire_le || d.data().expire_le.toMillis() > Date.now())).length,
      installations_recentes: (await db.collection('installations').get()).docs.filter((d) => d.data().statut === 'active' && Date.now() - d.data().derniere_synchro.toMillis() < 72 * 3600e3).length,
      alertes: (await db.collection('alertes').where('statut', '==', 'ouverte').get()).size
    };
    assert.equal(await kpi('clients'), String(k.clients));
    assert.equal(k.clients, 3);
    assert.equal(await kpi('licences_actives'), String(k.licences_actives));
    assert.equal(await kpi('licences_expirees'), '0');
    assert.equal(await kpi('installations_recentes'), String(k.installations_recentes));
    assert.equal(k.installations_recentes, 2);
    assert.equal(await kpi('installations_silencieuses'), '1');
    assert.equal(await kpi('versions_obsoletes'), '3');
    assert.equal(await kpi('erreurs_synchro'), '1');
    assert.equal(await kpi('alertes'), String(k.alertes));
    assert.ok(k.alertes >= 3, 'alertes de maintenance (expirations, contrat, silence, versions)');
    assert.match((await kpi('revenus')).replace(/\s/g, ' '), /3 750 000 GNF/, 'paiement annulé exclu');
    assert.match(await ev(`return document.body.innerText`), /pas une connexion en temps réel/);
    assert.ok(await ev(`return $$('#g-revenus svg rect, #g-licences svg path, #g-versions svg rect').length >= 3`), 'graphiques affichés');
    await capture('02-tableau-de-bord');
  });

  await test('les 12 modules s’ouvrent sans erreur', async () => {
    for (const [hash, titre] of [['#/clients', 'Clients'], ['#/produits', 'Produits'], ['#/licences', 'Licences'], ['#/installations', 'Installations'], ['#/synchro', 'Connexions'], ['#/versions', 'Versions'], ['#/alertes', 'Centre'], ['#/journal', 'Historique'], ['#/contrats', 'Contrats'], ['#/statistiques', 'Statistiques'], ['#/securite', 'Sécurité'], ['#/tableau', 'Tableau']]) {
      await aller(hash, `$('.titre-page h1') && $('.titre-page h1').textContent.includes(${JSON.stringify(titre)})`);
      await capture(`03-${hash.slice(2)}`);
    }
    assert.deepEqual(erreurs, [], JSON.stringify(erreurs, null, 1));
  });

  await test('recherche globale et fiche client', async () => {
    await ev(`const c=$('#recherche-globale'); c.value='palmiers'; c.dispatchEvent(new Event('input'))`);
    await attendre(`!$('#resultats-recherche').hidden && $('#resultats-recherche button')`);
    await ev(`$('#resultats-recherche button').click()`);
    await attendre(`$('.titre-page h1') && $('.titre-page h1').textContent.includes('Palmiers')`);
    const texte = await ev(`return document.body.innerText`);
    assert.match(texte, /Licences \(1\)/);
    assert.match(texte, /Installations \(2\)/);
    await capture('04-fiche-client');
  });

  await test('filtres, tri et export CSV des licences', async () => {
    await aller('#/licences/filtre/suspendue', `$('#t tbody tr')`);
    await pause(300);
    assert.equal(await ev(`return $$('#t tbody tr').length`), 1);
    assert.match(await ev(`return $('#t tbody').innerText`), /Suspendue/);
    assert.ok(await ev(`return !!$('[data-export]')`));
  });

  let nouvelleCle;
  await test('création d’une licence depuis le portail : clé affichée une seule fois, non stockée', async () => {
    await aller('#/licences', `$('#nouvelle')`);
    await ev(`$('#nouvelle').click()`);
    await attendre(`$('#form-fenetre')`);
    await ev(`const f=$('#form-fenetre'); f.client_id.value=${JSON.stringify(clients[2])}; f.produit_id.value='gestschool'; f.type.value='annuelle'; f.max_installations.value='3'; f.requestSubmit();`);
    await attendre(`$('.cle-affichee')`);
    nouvelleCle = await ev(`return $('.cle-affichee').textContent.trim()`);
    assert.match(nouvelleCle, /^GS-[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/);
    await capture('05-cle-generee');
    await ev(`$('#fermer').click()`);
    const toutes = (await db.collection('licences').get()).docs.map((d) => JSON.stringify(d.data()));
    assert.ok(!toutes.some((t) => t.includes(nouvelleCle)), 'clé non stockée en clair');
    const r = await client('activerInstallation', { cle: nouvelleCle, produit: 'gestschool', installation_id: uuid(), empreinte_poste: empreintePoste(), version_app: '4.2.0' });
    assert.equal(r.statut, 200, 'la clé fonctionne');
  });

  await test('fiche licence : suspension avec motif (formulaire), historique affiché', async () => {
    await aller(`#/licences/${L2.id}`, `$('[data-a="suspendre"]')`);
    await ev(`$('[data-a="suspendre"]').click()`);
    await attendre(`$('#form-fenetre')`);
    await ev(`const f=$('#form-fenetre'); f.requestSubmit();`);
    await pause(300);
    assert.ok(await ev(`return !!$('#form-fenetre')`), 'motif obligatoire : formulaire non envoyé');
    await ev(`const f=$('#form-fenetre'); f.motif.value='[DÉMO] contrôle'; f.requestSubmit();`);
    await attendre(`$('#fenetre').hidden`);
    await pause(800);
    assert.equal((await db.doc(`licences/${L2.id}`).get()).data().statut, 'suspendue');
    await attendre(`$('#historique') && $('#historique').innerText.includes('licence.suspendre')`);
    await capture('06-fiche-licence');
  });

  await test('alertes : traitement d’une alerte', async () => {
    await aller('#/alertes', `$('#t tbody tr.cliquable')`);
    const avant = (await db.collection('alertes').where('statut', '==', 'ouverte').get()).size;
    await ev(`$('#t tbody tr.cliquable').click()`);
    await attendre(`$('#form-fenetre')`);
    await ev(`const f=$('#form-fenetre'); f.commentaire.value='[DÉMO] vu'; f.requestSubmit();`);
    await attendre(`$('#fenetre').hidden`);
    await pause(600);
    assert.equal((await db.collection('alertes').where('statut', '==', 'ouverte').get()).size, avant - 1);
  });

  await test('rôle « Lecture seule (audit) » : aucune action, journal consultable', async () => {
    await connexion('lecture@demo.test');
    const menu = await ev(`return $$('#menu a').map(a=>a.dataset.page)`);
    assert.ok(menu.includes('journal') && menu.includes('statistiques'));
    await aller('#/licences', `$('#t tbody tr')`);
    assert.equal(await ev(`return !!$('#nouvelle')`), false);
    await aller(`#/licences/${L1.id}`, `$('.titre-page h1')`);
    assert.equal(await ev(`return $$('[data-a]').length`), 0);
    await aller('#/securite', `$('.titre-page h1')`);
    assert.equal(await ev(`return !!$('#nouvel-admin') || !!$('#parametres')`), false);
  });

  await test('rôle « Commercial » : pas d’accès aux événements techniques ni au journal', async () => {
    await connexion('commercial@demo.test');
    const menu = await ev(`return $$('#menu a').map(a=>a.dataset.page)`);
    assert.ok(!menu.includes('synchro') && !menu.includes('journal'));
    assert.ok(menu.includes('statistiques') && menu.includes('contrats'));
    await aller('#/journal', `$('.titre-page h1')`);
    assert.doesNotMatch(await ev(`return $('.titre-page h1').textContent`), /Historique/, 'page interdite non affichée');
    assert.equal(await ev(`return !!$('[data-kpi="erreurs_synchro"]')`), true);
  });

  await test('affichage téléphone : menu repliable, aucun défilement horizontal', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await aller('#/tableau', `$('.kpi')`);
    await pause(400);
    assert.equal(await ev(`return document.documentElement.scrollWidth <= innerWidth + 1`), true);
    assert.equal(await ev(`return getComputedStyle($('#btn-menu')).display !== 'none'`), true);
    await capture('07-mobile');
    await ev(`$('#btn-menu').click()`);
    await pause(300);
    await capture('08-mobile-menu');
    await send('Emulation.clearDeviceMetricsOverride');
  });

  await test('aucune erreur JavaScript ni violation de la politique de sécurité', async () => {
    const restantes = erreurs.filter((e) => !/permission-denied|Missing or insufficient permissions/.test(e));
    assert.deepEqual(restantes, [], JSON.stringify(restantes, null, 1));
  });
} finally {
  try { ws.close(); } catch { /* fermé */ }
  try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }); } catch { /* arrêté */ }
  await pause(500);
  try { fs.rmSync(profil, { recursive: true, force: true }); } catch { /* verrouillé */ }
}
bilan('Portail (navigateur)');

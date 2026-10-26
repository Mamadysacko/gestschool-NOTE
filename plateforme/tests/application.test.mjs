// GEST SCHOOL (Electron, mode développement, profil temporaire) relié aux émulateurs : indicateur, activation de la
// licence depuis le panneau, remontée des erreurs de la page, isolement des fenêtres d'impression.
import assert from 'node:assert/strict';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, bilan, db, initialiser, appeler, FONCTIONS, clePublique, dans, racine } from './outils.mjs';

const C = await initialiser();
const { id: clientId } = await appeler('enregistrerClient', { nom: '[DÉMO] Collège Electron', type: 'college' }, C.super_admin);
const L = await appeler('creerLicence', { produit_id: 'gestschool', client_id: clientId, type: 'annuelle', expire_le: dans(300) }, C.super_admin);

const projet = path.join(racine, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ibk-e2e-app-'));
const config = path.join(tmp, 'cloud-config.json');
fs.writeFileSync(config, JSON.stringify({ produit: 'gestschool', url_fonctions: FONCTIONS, url_mises_a_jour: '', cle_publique: clePublique(), intervalle_minutes: 1 }));
const profil = path.join(tmp, 'profil');
const env = { ...process.env, GEST_SCHOOL_CLOUD_CONFIG: config };
delete env.ELECTRON_RUN_AS_NODE;
const port = 9600 + Math.floor(Math.random() * 200);
const proc = spawn(path.join(projet, 'node_modules', 'electron', 'dist', 'electron.exe'), [projet, `--remote-debugging-port=${port}`, `--user-data-dir=${profil}`], { env, stdio: 'ignore' });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const cibles = async () => { try { return (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === 'page'); } catch { return []; } };
async function connecter(cible) {
  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0; const attente = new Map(); const erreurs = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && attente.has(d.id)) { attente.get(d.id)(d); attente.delete(d.id); } if (d.method === 'Runtime.exceptionThrown') erreurs.push(d.params.exceptionDetails.exception?.description?.split('\n')[0]); };
  const send = (method, params = {}) => new Promise((r) => { const i = ++n; attente.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable');
  const ev = async (code) => (await send('Runtime.evaluate', { expression: `(async()=>{const $=(s)=>document.querySelector(s);${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true })).result?.result?.value;
  return { ws, send, ev, erreurs };
}
const attendre = async (p, cond, ms = 20000) => { const fin = Date.now() + ms; while (Date.now() < fin) { if (await p.ev(`return !!(${cond})`)) return; await pause(250); } throw new Error(`Délai dépassé : ${cond}`); };

let page;
try {
  let cible;
  for (let i = 0; i < 80 && !cible; i++) { await pause(500); cible = (await cibles()).find((t) => /index\.html/.test(t.url)); }
  page = await connecter(cible);
  await pause(3000);

  await test('indicateur cloud affiché : licence non activée, application utilisable (aucun blocage)', async () => {
    await attendre(page, `$('#cloud-indicateur') && $('#cloud-indicateur').textContent.includes('non activée')`);
    assert.equal(await page.ev(`return !!document.getElementById('cloud-blocage')`), false);
    assert.equal(await page.ev(`return typeof require === 'undefined' && typeof process === 'undefined'`), true, 'pas d’accès Node.js');
    assert.equal(await page.ev(`return Object.keys(window.gestCloud).includes('activer') && !('jeton' in window.gestCloud)`), true);
  });

  await test('activation depuis le panneau (clé saisie), installation enregistrée sur le serveur', async () => {
    // Le panneau autorise l'activation au Super Administrateur ; ici on appelle le pont comme le bouton « Activer »
    const r = await page.ev(`return await window.gestCloud.activer(${JSON.stringify(L.cle)})`);
    assert.equal(r.ok, true, JSON.stringify(r));
    await attendre(page, `$('#cloud-indicateur').textContent.includes('Synchronisé')`);
    const inst = (await db.collection('installations').where('licence_id', '==', L.id).get()).docs.map((d) => d.data());
    assert.equal(inst.length, 1);
    assert.equal(inst[0].version_app, JSON.parse(fs.readFileSync(path.join(projet, 'package.json'), 'utf8')).version);
    assert.ok(inst[0].poste_nom);
    const etat = await page.ev(`return await window.gestCloud.etat()`);
    assert.equal(etat.licence.etat, 'valide');
    assert.equal(etat.licence.client, '[DÉMO] Collège Electron');
    const disque = JSON.parse(fs.readFileSync(path.join(profil, 'cloud', 'licence.json'), 'utf8'));
    assert.match(disque.jeton, /^dpapi:/, 'jeton chiffré par Windows (DPAPI) sur le disque');
  });

  await test('erreur de la page : mise en file puis envoyée au serveur (sans données)', async () => {
    await page.ev(`setTimeout(() => { throw new Error('[DÉMO] erreur volontaire de test'); }, 0); return true`);
    await pause(500);
    await page.ev(`return await window.gestCloud.synchroniser()`);
    const e = (await db.collection('evenements').where('type', '==', 'erreur').get()).docs.map((d) => d.data());
    assert.ok(e.some((x) => x.message.includes('[DÉMO] erreur volontaire de test')), JSON.stringify(e.map((x) => x.message)));
    assert.ok((await db.collection('evenements').where('type', '==', 'demarrage').get()).size >= 1);
  });

  await test('fenêtre d’impression : aucun accès au pont cloud', async () => {
    await page.ev(`Docs.imprimer('Essai isolement', '<p>x</p>'); return true`);
    await pause(1500);
    const apercu = (await cibles()).find((t) => t.title === 'Essai isolement');
    assert.ok(apercu);
    const a = await connecter(apercu);
    assert.equal(await a.ev(`return typeof window.gestCloud`), 'undefined');
    await a.ev(`window.close(); return true`);
    a.ws.close();
  });

  await test('le panneau « Licence et mises à jour » s’affiche avec l’état réel', async () => {
    await page.ev(`Cloud.ouvrir(); return true`);
    await attendre(page, `document.getElementById('cloud-panneau')`);
    const texte = await page.ev(`return document.getElementById('cloud-panneau').innerText`);
    assert.match(texte, /Licence valide/);
    assert.match(texte, /\[DÉMO\] Collège Electron/);
    assert.match(texte, /Aucune donnée d’élève/);
    const img = await page.send('Page.captureScreenshot', { format: 'png' });
    if (process.env.PORTAIL_CAPTURES) fs.writeFileSync(path.join(process.env.PORTAIL_CAPTURES, 'app-panneau-cloud.png'), Buffer.from(img.result.data, 'base64'));
    assert.deepEqual(page.erreurs.filter((e) => !/erreur volontaire/.test(e)), []);
  });
} finally {
  try { page?.ws.close(); } catch { /* fermé */ }
  try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }); } catch { /* arrêté */ }
  await pause(800);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* verrouillé */ }
}
bilan('Application de bureau ↔ serveur');

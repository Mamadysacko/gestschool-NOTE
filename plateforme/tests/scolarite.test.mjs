// GEST SCHOOL SCOLARITÉ (Electron, mode développement, profil temporaire) reliée aux émulateurs : premier compte,
// activation par le panneau (saisie et clic), refus d'une clé d'un autre produit, remontée d'erreur, politique CSP.
// Dossier de l'application : SCOLARITE_DOSSIER (par défaut C:\Users\hp\OneDrive\Bureau\scolarite ibk).
import assert from 'node:assert/strict';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, bilan, db, initialiser, appeler, FONCTIONS, clePublique, dans } from './outils.mjs';

const projet = process.env.SCOLARITE_DOSSIER || 'C:/Users/hp/OneDrive/Bureau/scolarite ibk';
if (!fs.existsSync(path.join(projet, 'electron', 'cloud', 'service.js'))) { console.log('GEST SCHOOL SCOLARITÉ : test ignoré (dossier introuvable)'); process.exit(0); }

const C = await initialiser();
const produit = (await db.doc('produits/gestscolarite').get()).data();
const { id: clientId } = await appeler('enregistrerClient', { nom: '[DÉMO] Complexe scolaire Finances', type: 'groupe_scolaire' }, C.super_admin);
const L = await appeler('creerLicence', { produit_id: 'gestscolarite', client_id: clientId, type: 'annuelle', expire_le: dans(300) }, C.super_admin);
const LAutre = await appeler('creerLicence', { produit_id: 'gestschool', client_id: clientId, type: 'annuelle', expire_le: dans(300) }, C.super_admin);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ibk-e2e-scolarite-'));
const config = path.join(tmp, 'cloud-config.json');
fs.writeFileSync(config, JSON.stringify({ produit: 'gestscolarite', url_fonctions: FONCTIONS, url_mises_a_jour: '', cle_publique: clePublique(), intervalle_minutes: 1 }));
const env = { ...process.env, GEST_SCHOOL_CLOUD_CONFIG: config };
delete env.ELECTRON_RUN_AS_NODE;
const port = 9700 + Math.floor(Math.random() * 90);
const proc = spawn(path.join(projet, 'node_modules', 'electron', 'dist', 'electron.exe'), [projet, `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(tmp, 'profil')}`], { env, stdio: 'ignore' });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

let ws;
try {
  let cible;
  for (let i = 0; i < 80 && !cible; i++) { await pause(500); try { cible = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page' && /index\.html/.test(t.url)); } catch { /* démarrage */ } }
  ws = new WebSocket(cible.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0; const attente = new Map(); const erreurs = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && attente.has(d.id)) { attente.get(d.id)(d); attente.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') erreurs.push(d.params.exceptionDetails.exception?.description?.split('\n')[0]);
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') erreurs.push(d.params.entry.text);
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++n; attente.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Log.enable');
  const ev = async (code) => (await send('Runtime.evaluate', { expression: `(async()=>{const $=(s)=>document.querySelector(s);const set=(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));};${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true })).result?.result?.value;
  const attendre = async (cond, ms = 20000) => { const fin = Date.now() + ms; while (Date.now() < fin) { if (await ev(`return !!(${cond})`)) return; await pause(250); } throw new Error(`Délai dépassé : ${cond}`); };
  await pause(2500);

  await test('produit GEST SCHOOL SCOLARITÉ créé à l’initialisation (clés GSS)', async () => {
    assert.equal(produit.nom, 'GEST SCHOOL SCOLARITÉ');
    assert.match(L.cle, /^GSS-/);
  });

  await test('premier compte puis indicateur « Licence non activée », application utilisable', async () => {
    await ev(`const f=$('.login-card'); set($('[name=nom]',f),'Directeur'); set($('[name=username]',f),'admin'); set($('[name=password]',f),'Secret2026'); set($('[name=confirm]',f),'Secret2026'); f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})); return true`);
    await attendre(`!$('#app-shell').hidden && $('#cloudIndicateur')`);
    await attendre(`$('#cloudIndicateur').textContent.includes('non activée')`);
    assert.equal(await ev(`return !!$('#cloudBlocage')`), false);
    assert.equal(await ev(`return typeof require === 'undefined' && typeof process === 'undefined'`), true);
  });

  await test('clé d’un autre produit (GEST SCHOOL) refusée avec un message clair', async () => {
    await ev(`$('#cloudIndicateur').click(); return true`);
    await attendre(`$('#cloudCle')`);
    await ev(`$('#cloudCle').value=${JSON.stringify(LAutre.cle)}; $('form[data-cloud=activer] button[type=submit]').click(); return true`);
    await attendre(`$('#cloudActivationMessage').textContent.includes('ne correspond pas')`);
  });

  await test('activation par le panneau : licence valide, installation enregistrée sur le serveur', async () => {
    await ev(`$('#cloudCle').value=${JSON.stringify(L.cle)}; $('form[data-cloud=activer] button[type=submit]').click(); return true`);
    await attendre(`$('#cloudCorps') && $('#cloudCorps').innerText.includes('Licence valide')`);
    await attendre(`$('#cloudIndicateur').textContent.includes('Synchronisé')`);
    const inst = (await db.collection('installations').where('licence_id', '==', L.id).get()).docs.map((d) => d.data());
    assert.equal(inst.length, 1);
    assert.equal(inst[0].produit_id, 'gestscolarite');
    assert.equal(inst[0].version_app, JSON.parse(fs.readFileSync(path.join(projet, 'package.json'), 'utf8')).version);
    assert.match(await ev(`return $('#cloudCorps').innerText`), /\[DÉMO\] Complexe scolaire Finances/);
    if (process.env.PORTAIL_CAPTURES) { const img = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.PORTAIL_CAPTURES, 'scolarite-panneau-cloud.png'), Buffer.from(img.result.data, 'base64')); }
  });

  await test('erreur de la page remontée au serveur, synchronisation manuelle depuis le panneau', async () => {
    await ev(`setTimeout(() => { throw new Error('[DÉMO] erreur volontaire scolarité'); }, 0); return true`);
    await pause(500);
    await ev(`$('[data-cloud=synchroniser]').click(); return true`);
    const fin = Date.now() + 15000;
    let trouve = false;
    while (!trouve && Date.now() < fin) {
      await pause(500);
      trouve = (await db.collection('evenements').where('type', '==', 'erreur').get()).docs.some((d) => d.data().message.includes('[DÉMO] erreur volontaire scolarité'));
    }
    assert.ok(trouve);
  });

  await test('politique de sécurité stricte respectée (aucune erreur de la page)', async () => {
    assert.deepEqual(erreurs.filter((e) => !/erreur volontaire/.test(e)), []);
  });
} finally {
  try { ws?.close(); } catch { /* fermé */ }
  try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }); } catch { /* arrêté */ }
  await pause(800);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* verrouillé */ }
}
bilan('GEST SCHOOL SCOLARITÉ ↔ serveur');

// Test RÉEL de mise à jour d'une version installée (Windows), sur les émulateurs. Facultatif (installe un logiciel) :
//   MAJ_ANCIEN = installateur d'essai de la version N (« … ESSAI », voir la procédure de test du guide)
//   MAJ_DIST_NOUVEAU = dossier de construction de la version N+1 (latest.yml + installateur)
//   MAJ_PRODUIT = gestschool (défaut) ou gestscolarite
// Déroulé : installation silencieuse de N → activation → données marquées dans la base → publication de N+1
// (fichiers + portail) → vérification, téléchargement, sauvegarde, installation et redémarrage automatiques →
// contrôle de la version, de la licence et des données → désinstallation et nettoyage.
import assert from 'node:assert/strict';
import { spawn, spawnSync, execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { test, bilan, db, initialiser, appeler, dans, racine } from './outils.mjs';

const ANCIEN = process.env.MAJ_ANCIEN, DIST = process.env.MAJ_DIST_NOUVEAU;
const PRODUIT = process.env.MAJ_PRODUIT || 'gestschool';
if (!ANCIEN || !DIST) { console.log('Mise à jour réelle : test ignoré (MAJ_ANCIEN et MAJ_DIST_NOUVEAU non définis)'); process.exit(0); }

// Particularités de chaque produit : nom de la version d'essai, écriture et lecture d'un marqueur dans la base
const BASE_SCOLARITE = 'ibk_school_premium_v1';
const PRODUITS = {
  gestschool: {
    nom: 'GEST SCHOOL ESSAI', exe: 'GEST-SCHOOL-ESSAI.exe', cache: 'gestschool-essai-updater',
    ecrire: (m) => `const d = DB.load(); d.ecole.adresse = ${JSON.stringify(m)}; DB.save(); return true`,
    lire: 'return DB.getEcole().adresse',
    connexion: null
  },
  gestscolarite: {
    nom: 'GEST SCHOOL SCOLARITÉ ESSAI', exe: 'GEST-SCHOOL-SCOLARITE-ESSAI.exe', cache: 'gestschool-scolarite-essai-updater',
    ecrire: (m) => `const e = JSON.parse(localStorage.getItem('${BASE_SCOLARITE}')); e.config.nom = ${JSON.stringify(m)}; localStorage.setItem('${BASE_SCOLARITE}', JSON.stringify(e)); location.reload(); return true`,
    lire: `return JSON.parse(localStorage.getItem('${BASE_SCOLARITE}')).config.nom`,
    // Premier compte (installation neuve) ou reconnexion : la sauvegarde avant mise à jour est fournie par l'interface connectée
    connexion: (premier) => `const $ = (s) => document.querySelector(s);
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      const f = $('.login-card');
      if (!f || $('#login-root').hidden) return true;
      if (${premier}) { set($('[name=nom]', f), 'Directeur'); set($('[name=confirm]', f), 'Secret2026'); }
      set($('[name=username]', f), 'admin'); set($('[name=password]', f), 'Secret2026');
      f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      return true`
  }
};
const P = PRODUITS[PRODUIT];
const NOM = P.nom, EXE = P.exe;
const vAncienne = path.basename(ANCIEN).match(/(\d+\.\d+\.\d+)/)[1];
let vNouvelle;

// MAJ_REDIRECTION=1 : les fichiers sont servis comme par GitHub Releases (adresse « releases/latest/download » qui
// redirige vers un autre serveur). L'application d'essai doit avoir été construite avec cette adresse (ESSAI_URL_MAJ).
const REDIRECTION = process.env.MAJ_REDIRECTION === '1';
let serveurRedirection = null;
if (REDIRECTION) {
  serveurRedirection = http.createServer((req, res) => {
    const m = req.url.match(/^\/([^/]+)\/releases\/latest\/download\/([^?]+)/);
    if (!m) { res.writeHead(404); res.end(); return; }
    res.writeHead(302, { Location: `http://127.0.0.1:5050/mises-a-jour/${m[1]}/${m[2]}` });
    res.end();
  });
  await new Promise((r) => serveurRedirection.listen(5072, '127.0.0.1', r));
}

const dossierInstall = fs.mkdtempSync(path.join(os.tmpdir(), 'ibk-e2e-installe-'));
const donnees = path.join(process.env.APPDATA, NOM);
const publication = path.join(racine, 'public', 'mises-a-jour', PRODUIT);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const tuer = () => { try { execSync(`taskkill /IM ${EXE} /T /F`, { stdio: 'ignore' }); } catch { /* aucun */ } };
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;

fs.rmSync(donnees, { recursive: true, force: true }); // profil propre au produit d'essai
const C = await initialiser();
const { id: clientId } = await appeler('enregistrerClient', { nom: '[DÉMO] École mise à jour', type: 'college' }, C.super_admin);
const L = await appeler('creerLicence', { produit_id: PRODUIT, client_id: clientId, type: 'annuelle', expire_le: dans(300) }, C.super_admin);

async function lancer() {
  const port = 9800 + Math.floor(Math.random() * 150);
  spawn(path.join(dossierInstall, EXE), [`--remote-debugging-port=${port}`], { env, stdio: 'ignore' });
  let cible;
  for (let i = 0; i < 80 && !cible; i++) { await pause(500); try { cible = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page' && /index\.html/.test(t.url)); } catch { /* démarrage */ } }
  if (!cible) throw new Error('application installée non joignable');
  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0; const attente = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && attente.has(d.id)) { attente.get(d.id)(d); attente.delete(d.id); } };
  const send = (method, params = {}) => new Promise((r) => { const i = ++n; attente.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable');
  const ev = async (code) => (await send('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await pause(3000);
  return { ws, ev };
}
const attendre = async (app, code, ms = 60000) => { const fin = Date.now() + ms; for (;;) { const v = await app.ev(code); if (v) return v; if (Date.now() > fin) throw new Error(`Délai dépassé : ${code}`); await pause(1000); } };

const marqueur = `[DÉMO] marqueur ${crypto.randomUUID()}`;
let installation;
try {
  await test(`installation silencieuse de la version d’essai ${vAncienne} (${NOM})`, async () => {
    const r = spawnSync(ANCIEN, ['/S', `/D=${dossierInstall}`], { windowsVerbatimArguments: true, timeout: 180000 });
    assert.equal(r.status, 0);
    assert.ok(fs.existsSync(path.join(dossierInstall, EXE)));
  });

  let app;
  await test('version installée : activation et données de l’établissement enregistrées', async () => {
    app = await lancer();
    assert.equal(await app.ev('return (await window.gestCloud.etat()).version'), vAncienne);
    if (P.connexion) { await app.ev(P.connexion(true)); await pause(2000); }
    const r = await app.ev(`return await window.gestCloud.activer(${JSON.stringify(L.cle)})`);
    assert.equal(r.ok, true, JSON.stringify(r));
    installation = await app.ev('return (await window.gestCloud.etat()).installation_id');
    await app.ev(P.ecrire(marqueur));
    await pause(3000);
    if (P.connexion) { await app.ev(P.connexion(false)); await pause(2500); }
    assert.equal(await app.ev(P.lire), marqueur);
  });

  await test(`publication de la version suivante : fichiers vérifiés puis version autorisée dans le portail`, async () => {
    const r = spawnSync(process.execPath, [path.join(racine, '..', 'scripts', 'publier-version.mjs'), '--dist', DIST, '--produit', PRODUIT, '--destination', publication], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const yml = fs.readFileSync(path.join(publication, 'latest.yml'), 'utf8');
    const val = (k) => yml.match(new RegExp(`^\\s*-?\\s*${k}:\\s*['"]?([^'"\\n]+)`, 'm'))[1].trim();
    vNouvelle = val('version');
    if (REDIRECTION) {
      // Adresse de publication du produit (comme GitHub) : le serveur relit latest.yml en suivant la redirection
      const prod = (await db.doc(`produits/${PRODUIT}`).get()).data();
      await appeler('enregistrerProduit', { id: PRODUIT, nom: prod.nom, prefixe_cle: prod.prefixe_cle, url_mises_a_jour: `http://127.0.0.1:5072/${PRODUIT}/releases/latest/download` }, C.super_admin);
      const lu = await appeler('lirePublication', { produit_id: PRODUIT }, C.super_admin);
      assert.equal(lu.version, vNouvelle);
      assert.equal(lu.sha512, val('sha512'));
    }
    await appeler('publierVersion', { produit_id: PRODUIT, version: vNouvelle, fichier: val('path'), sha512: val('sha512'), taille: Number(val('size')), notes: '[DÉMO] Version de test de la mise à jour automatique' }, C.super_admin);
  });

  await test('mise à jour proposée, téléchargée, sauvegarde faite, installée et redémarrée automatiquement', async () => {
    await app.ev('await window.gestCloud.synchroniser(); await window.gestCloud.majVerifier(); return true');
    const s1 = await attendre(app, "const m = await window.gestCloud.majEtat(); return ['disponible','erreur','non_autorisee'].includes(m.statut) && m");
    assert.equal(s1.statut, 'disponible', JSON.stringify(s1));
    assert.equal(s1.version_disponible, vNouvelle);
    assert.match(s1.notes, /Version de test/);
    await app.ev('window.gestCloud.majTelecharger(); return true');
    const s2 = await attendre(app, "const m = await window.gestCloud.majEtat(); return ['pret','erreur'].includes(m.statut) && m", 240000);
    assert.equal(s2.statut, 'pret', JSON.stringify(s2));
    await app.ev('window.gestCloud.majInstaller(); return true');
    try { app.ws.close(); } catch { /* l'application se ferme */ }
    // Le serveur reçoit le bilan envoyé par la NOUVELLE version au redémarrage
    const fin = Date.now() + 300000;
    let ok = null;
    while (Date.now() < fin && !ok) {
      await pause(3000);
      const e = await db.collection('evenements').where('installation_id', '==', installation).where('type', '==', 'mise_a_jour').get();
      ok = e.docs.map((d) => d.data()).find((x) => x.donnees?.resultat === 'succes');
    }
    assert.ok(ok, 'bilan « succès » reçu du poste mis à jour');
    assert.equal(ok.version_app, vNouvelle);
    assert.equal((await db.doc(`installations/${installation}`).get()).data().version_app, vNouvelle);
  });

  await test('après la mise à jour : données, licence et installation conservées ; sauvegarde vérifiable', async () => {
    tuer();
    await pause(2000);
    const a = await lancer();
    const etat = await a.ev('return await window.gestCloud.etat()');
    assert.equal(etat.version, vNouvelle);
    assert.equal(etat.installation_id, installation, 'même installation (pas de nouvelle activation)');
    assert.equal(etat.licence.etat, 'valide');
    assert.equal(await a.ev(P.lire), marqueur, 'données de l’établissement intactes');
    const dossier = path.join(donnees, 'sauvegardes-mise-a-jour');
    const json = fs.readdirSync(dossier).find((f) => f.endsWith('.json'));
    assert.ok(json.includes(`v${vAncienne}-vers-v${vNouvelle}`), json);
    const contenu = fs.readFileSync(path.join(dossier, json));
    assert.equal(crypto.createHash('sha256').update(contenu).digest('hex'), fs.readFileSync(path.join(dossier, `${json}.sha256`), 'utf8').split(' ')[0]);
    assert.ok(contenu.toString('utf8').includes(marqueur), 'la sauvegarde contient les données d’avant la mise à jour');
    try { a.ws.close(); } catch { /* fermé */ }
  });
} finally {
  serveurRedirection?.close();
  tuer();
  await pause(1500);
  const desinstalleur = path.join(dossierInstall, `Uninstall ${NOM}.exe`);
  if (fs.existsSync(desinstalleur)) spawnSync(desinstalleur, ['/S'], { timeout: 120000 });
  await pause(3000);
  fs.rmSync(dossierInstall, { recursive: true, force: true });
  fs.rmSync(donnees, { recursive: true, force: true });
  fs.rmSync(path.join(process.env.LOCALAPPDATA, P.cache), { recursive: true, force: true });
  for (const lien of [path.join(process.env.USERPROFILE, 'Desktop', `${NOM}.lnk`), path.join(process.env.USERPROFILE, 'OneDrive', 'Bureau', `${NOM}.lnk`)]) fs.rmSync(lien, { force: true });
  fs.rmSync(publication, { recursive: true, force: true }); // fichiers d'essai : jamais déployés
}
bilan(`Mise à jour réelle d’une version installée (${PRODUIT})`);

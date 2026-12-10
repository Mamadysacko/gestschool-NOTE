'use strict';
// GEST SCHOOL — MODE PORTABLE : les données voyagent avec le programme (clé USB, dossier partagé, autre ordinateur).
//
// Dossier des données : « GEST-SCHOOL-DONNEES » à côté du programme.
//   • version portable (GEST-SCHOOL-x.y.z-portable.exe) : le dossier est créé automatiquement à côté de l'exécutable ;
//   • version installée : le mode portable s'active dès qu'un dossier « GEST-SCHOOL-DONNEES » existe à côté de GEST-SCHOOL.exe ;
//   • développement (npm start) : dossier « GEST-SCHOOL-DONNEES » à la racine du projet, s'il existe.
// Contenu :
//   database.txt              base complète (élèves, notes, comptes, licences, photos, logo…) — lue au démarrage, écrite à chaque modification
//   database.precedent.txt    version précédente (filet de sécurité, remplacée à chaque écriture)
//   photos/ (ou images/)      photos des élèves nommées par matricule (ex. 2025-0012.jpg), « logo.png » pour l'établissement
// Sécurité : seuls la fenêtre principale et ces opérations y ont accès ; les noms d'images sont vérifiés (aucune sortie du dossier).
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const NOM_DOSSIER = 'GEST-SCHOOL-DONNEES';
const FICHIER = 'database.txt';
const PRECEDENT = 'database.precedent.txt';
const DOSSIERS_IMAGES = ['photos', 'images', 'Photos', 'Images'];
const EXT_IMAGES = /\.(jpe?g|png|webp|gif|bmp)$/i;
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp' };
const TAILLE_MAX_BASE = 512 * 1024 * 1024;     // 512 Mo
const TAILLE_MAX_IMAGE = 15 * 1024 * 1024;     // 15 Mo par image
const MAX_IMAGES = 5000;

function dossierDonnees(app, racine) {
  const portable = process.env.PORTABLE_EXECUTABLE_DIR;
  if (portable) return { dossier: path.join(portable, NOM_DOSSIER), creer: true };
  const candidats = app.isPackaged ? [path.dirname(process.execPath)] : [racine];
  for (const c of candidats) {
    const d = path.join(c, NOM_DOSSIER);
    try { if (fs.statSync(d).isDirectory()) return { dossier: d, creer: false }; } catch { /* absent */ }
  }
  return null;
}

function demarrerStockagePortable({ app, ipcMain, racine, estPagePrincipale }) {
  const cible = dossierDonnees(app, racine);
  let actif = false, erreur = '';
  if (cible) {
    try { if (cible.creer) fs.mkdirSync(path.join(cible.dossier, 'photos'), { recursive: true }); actif = true; }
    catch (e) { erreur = `Dossier des données inaccessible : ${e.message}`; }
  }
  const dossier = cible?.dossier || '';
  const fichier = () => path.join(dossier, FICHIER);
  const dossierImages = () => DOSSIERS_IMAGES.map((n) => path.join(dossier, n)).find((d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } }) || null;

  // Fichier source : la base la plus récente du dossier, quel que soit son nom (database.txt, « database ibk portable.txt », copie
  // d'une clé USB…). Récence = max(date de modification, date de création) : une copie récente compte même si elle garde sa date d'origine.
  const EXCLUS = /^(database\.precedent\.txt|database_remplacee_.*|.*\.tmp)$/i;
  async function ressembleBase(p) {
    let fh; try {
      fh = await fsp.open(p, 'r'); const b = Buffer.alloc(4096); const { bytesRead } = await fh.read(b, 0, 4096, 0);
      const t = b.toString('utf8', 0, bytesRead).replace(/^﻿/, '').trimStart();
      return t.startsWith('{') && /"(_version|ecole|admins|annees_scolaires|eleves)"\s*:/.test(t);
    } catch { return false; } finally { try { await fh?.close(); } catch { /* rien */ } }
  }
  async function source() {
    let entrees = []; try { entrees = await fsp.readdir(dossier, { withFileTypes: true }); } catch { return null; }
    const c = [];
    for (const e of entrees) {
      if (!e.isFile() || !/\.(txt|json)$/i.test(e.name) || EXCLUS.test(e.name)) continue;
      const chemin = path.join(dossier, e.name);
      try { const st = await fsp.stat(chemin); if (st.size > 0) c.push({ nom: e.name, chemin, taille: st.size, modifie: st.mtimeMs, cree: st.birthtimeMs, recence: Math.max(st.mtimeMs, st.birthtimeMs || 0) }); } catch { /* ignoré */ }
    }
    c.sort((a, b) => b.recence - a.recence || (a.nom.toLowerCase() === FICHIER ? -1 : b.nom.toLowerCase() === FICHIER ? 1 : 0));
    for (const f of c) if (await ressembleBase(f.chemin)) return f;
    return null;
  }

  const garde = (f) => async (evenement, ...args) => {
    if (!estPagePrincipale(evenement.senderFrame)) throw new Error('Appel refusé');
    if (!actif) throw new Error(erreur || 'Mode portable inactif');
    return f(...args);
  };

  ipcMain.handle('stockage:info', (evenement) => {
    if (!estPagePrincipale(evenement.senderFrame)) throw new Error('Appel refusé');
    let existe = false; try { existe = fs.statSync(fichier()).size > 0; } catch { /* absent */ }
    return { actif, dossier, fichier: FICHIER, existe, images: actif && !!dossierImages(), erreur };
  });

  ipcMain.handle('stockage:lire', garde(async () => {
    const f = await source(); if (!f) return '';
    try { return await fsp.readFile(f.chemin, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; }
  }));

  // Empreinte rapide du fichier source (détection d'un remplacement ou d'une modification faite hors de l'application)
  ipcMain.handle('stockage:stat', garde(async () => { const f = await source(); return f ? { nom: f.nom, taille: f.taille, modifie: f.modifie, cree: f.cree } : null; }));

  // Écriture sûre : fichier temporaire puis remplacement ; la version précédente est conservée
  ipcMain.handle('stockage:ecrire', garde(async (texte) => {
    if (typeof texte !== 'string' || !texte.trim().startsWith('{')) return { ok: false, erreur: 'Contenu invalide' };
    if (Buffer.byteLength(texte, 'utf8') > TAILLE_MAX_BASE) return { ok: false, erreur: 'Base trop volumineuse' };
    const tmp = fichier() + '.tmp';
    try {
      await fsp.writeFile(tmp, texte, 'utf8');
      try { await fsp.copyFile(fichier(), path.join(dossier, PRECEDENT)); } catch { /* première écriture */ }
      await fsp.rename(tmp, fichier());
      return { ok: true };
    } catch (e) {
      try { await fsp.unlink(tmp); } catch { /* rien */ }
      return { ok: false, erreur: e.message };
    }
  }));

  // Liste des images du dossier photos/ (sous-dossiers sur 2 niveaux) : chemins relatifs
  ipcMain.handle('stockage:images', garde(async () => {
    const base = dossierImages(); if (!base) return [];
    const liste = [];
    const parcourir = async (d, prof) => {
      let entrees = []; try { entrees = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
      for (const e of entrees) {
        if (liste.length >= MAX_IMAGES) return;
        const p = path.join(d, e.name);
        if (e.isDirectory() && prof < 2) await parcourir(p, prof + 1);
        else if (e.isFile() && EXT_IMAGES.test(e.name)) {
          try { const st = await fsp.stat(p); if (st.size > 0 && st.size <= TAILLE_MAX_IMAGE) liste.push({ nom: path.relative(base, p).split(path.sep).join('/'), taille: st.size, modifie: st.mtimeMs }); } catch { /* ignorée */ }
        }
      }
    };
    await parcourir(base, 0);
    return liste;
  }));

  // Contenu d'une image (base64) — le chemin doit rester DANS le dossier des images
  ipcMain.handle('stockage:image', garde(async (nom) => {
    const base = dossierImages(); if (!base || typeof nom !== 'string' || !EXT_IMAGES.test(nom)) return null;
    const p = path.resolve(base, nom);
    if (!p.toLowerCase().startsWith(path.resolve(base).toLowerCase() + path.sep)) return null;
    const st = await fsp.stat(p).catch(() => null);
    if (!st || !st.isFile() || st.size > TAILLE_MAX_IMAGE) return null;
    const ext = path.extname(p).slice(1).toLowerCase();
    return { type: MIME[ext] || 'application/octet-stream', base64: (await fsp.readFile(p)).toString('base64') };
  }));

  return { actif, dossier };
}

module.exports = { demarrerStockagePortable, NOM_DOSSIER };

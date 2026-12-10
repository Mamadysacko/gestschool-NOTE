'use strict';
// GEST SCHOOL — application de bureau (Electron).
// La page (index.html, app.js, modules/, lib/) est exactement celle de la version navigateur ; ce processus principal
// ajoute une fenêtre native, un menu en français, l'icône de l'application et des protections :
//  - aucune page n'a accès à Node.js (contextIsolation, sandbox, nodeIntegration désactivé) ;
//  - seules les pages du dossier de l'application s'ouvrent ; les liens web, e-mail et téléphone vont au système ;
//  - les fenêtres d'aperçu et d'impression (bulletins, rapports, formulaires) restent permises, avec les mêmes protections ;
//  - permissions refusées, sauf l'accès au fichier de données et la copie dans le presse-papiers ;
//  - une seule instance à la fois (deux fenêtres écrivant la même base se contrediraient) ;
//  - outils de développement et débogage à distance désactivés dans la version installée ;
//  - service cloud (licence, synchronisation, mises à jour) dans le processus principal ; la page n'y accède que par
//    le pont preload.js, depuis la fenêtre principale uniquement.
const { app, BrowserWindow, Menu, shell, dialog, session, nativeImage, ipcMain, safeStorage, net } = require('electron');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

// Nom du produit (package.json) : détermine aussi le dossier des données (%APPDATA%<nom>)
const NOM = require('../package.json').productName || 'GEST SCHOOL';
// Identité de l'éditeur (reprise de modules/editeur.js, source utilisée par l'application elle-même)
const EDITEUR = {
  nom: 'SOCIÉTÉ KJS GROUP SARL',
  activites: 'Solutions numériques • Réseaux & systèmes • Formation',
  devise: 'Vision — Stratégie — Action',
  email: 'kjsgroup2025@gmail.com',
  telephone: '+224 664-33-33-66'
};
const RACINE = path.join(__dirname, '..');
const ICONE = path.join(RACINE, 'assets', 'gest-school-embleme-256.png');
const LOGO_EDITEUR = path.join(RACINE, 'assets', 'kjs-group-logo.png');
const PAGE = path.join(RACINE, 'index.html');
const PERMISSIONS_AUTORISEES = new Set(['fileSystem', 'clipboard-sanitized-write']);
const PREFERENCES_WEB = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  spellcheck: false,
  devTools: !app.isPackaged
};
// Fenêtre principale seulement : pont vers le service cloud (les fenêtres d'aperçu et d'impression n'y ont pas accès)
const PREFERENCES_PRINCIPALE = { ...PREFERENCES_WEB, preload: path.join(__dirname, 'preload.js') };

// Version installée : refuse le débogage à distance, qui permettrait d'exécuter du code dans la page
// (les fusibles Electron définis dans package.json interdisent déjà --inspect et ELECTRON_RUN_AS_NODE)
// Exception : la version d'ESSAI interne (« gestschoolEssai » dans package.json, protégé par le contrôle d'intégrité de
// app.asar) sert aux tests automatisés de mise à jour ; elle n'est jamais distribuée.
const ESSAI = require('../package.json').gestschoolEssai === true;
if (app.isPackaged && !ESSAI && ['remote-debugging-port', 'remote-debugging-pipe', 'remote-allow-origins'].some((s) => app.commandLine.hasSwitch(s))) {
  app.exit(1);
}

app.setName(NOM);
if (process.platform === 'win32') app.setAppUserModelId('com.kjsgroup.gestschool');

let fenetre = null;

// Une seule instance : une seconde ouverture ramène la fenêtre existante au premier plan
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!fenetre) return;
    if (fenetre.isMinimized()) fenetre.restore();
    fenetre.focus();
  });
}

const estExterne = (url) => /^(https?:|mailto:|tel:)/i.test(url);
// Page du dossier de l'application (index.html, guide des procédures, page de tests…)
function estInterne(url) {
  if (!/^file:/i.test(url)) return false;
  try {
    const chemin = path.normalize(fileURLToPath(url.split('#')[0].split('?')[0]));
    return chemin.toLowerCase().startsWith(path.normalize(RACINE + path.sep).toLowerCase());
  } catch {
    return false;
  }
}
// Fenêtre vide ouverte par l'application pour un aperçu ou une impression (contenu écrit par la page elle-même)
const estFenetreVide = (url) => url === '' || url === 'about:blank';

function creerFenetre() {
  fenetre = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    title: NOM,
    icon: ICONE,
    backgroundColor: '#f1f5f9',
    autoHideMenuBar: true,
    webPreferences: PREFERENCES_PRINCIPALE
  });
  fenetre.once('ready-to-show', () => {
    fenetre.maximize();
    fenetre.show();
  });
  fenetre.on('closed', () => { fenetre = null; });
  fenetre.loadFile(PAGE);
}

function aPropos() {
  dialog.showMessageBox(fenetre, {
    type: 'info',
    title: `À propos de ${NOM}`,
    icon: nativeImage.createFromPath(LOGO_EDITEUR).resize({ width: 96 }),
    message: `${NOM} — version ${app.getVersion()}`,
    detail: [
      'Logiciel de gestion scolaire : élèves, inscriptions, notes, bulletins, attestations et rapports.',
      '',
      `Conçu et développé par ${EDITEUR.nom}`,
      EDITEUR.activites,
      EDITEUR.devise,
      '',
      `E-mail : ${EDITEUR.email}`,
      `Téléphone : ${EDITEUR.telephone}`
    ].join('\n'),
    buttons: ['Fermer', 'Écrire à l’éditeur'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  }).then(({ response }) => { if (response === 1) shell.openExternal(`mailto:${EDITEUR.email}`); });
}

function menu() {
  const modele = [
    {
      label: 'Fichier',
      submenu: [{ label: 'Quitter', accelerator: 'Alt+F4', role: 'quit' }]
    },
    {
      label: 'Affichage',
      submenu: [
        { label: 'Actualiser', accelerator: 'F5', role: 'reload' },
        { type: 'separator' },
        { label: 'Zoom avant', accelerator: 'CmdOrCtrl+Plus', role: 'zoomIn' },
        { label: 'Zoom arrière', accelerator: 'CmdOrCtrl+-', role: 'zoomOut' },
        { label: 'Taille normale', accelerator: 'CmdOrCtrl+0', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Plein écran', accelerator: 'F11', role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ type: 'separator' }, { label: 'Outils de développement', accelerator: 'F12', role: 'toggleDevTools' }])
      ]
    },
    {
      label: 'Aide',
      submenu: [
        { label: 'Contacter l’éditeur', click: () => shell.openExternal(`mailto:${EDITEUR.email}`) },
        { type: 'separator' },
        { label: `À propos de ${NOM}`, click: aPropos }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(modele));
}

// Toute page : navigation limitée au dossier de l'application ; liens externes vers le système
app.on('web-contents-created', (_evenement, contenu) => {
  contenu.on('will-navigate', (evenement, url) => {
    if (estInterne(url)) return;
    evenement.preventDefault();
    if (estExterne(url)) shell.openExternal(url);
  });
  contenu.setWindowOpenHandler(({ url }) => {
    if (estFenetreVide(url) || estInterne(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { icon: ICONE, autoHideMenuBar: true, backgroundColor: '#ffffff', webPreferences: PREFERENCES_WEB }
      };
    }
    if (estExterne(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  contenu.on('will-attach-webview', (evenement) => evenement.preventDefault());
});

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_contenu, permission, rappel) => rappel(PERMISSIONS_AUTORISEES.has(permission)));
  session.defaultSession.setPermissionCheckHandler((_contenu, permission) => PERMISSIONS_AUTORISEES.has(permission));
  menu();
  // mode portable : enregistré AVANT la fenêtre, la page lit la base du dossier « GEST-SCHOOL-DONNEES » dès son démarrage
  require('./stockage-portable').demarrerStockagePortable({ app, ipcMain, racine: RACINE, estPagePrincipale });
  creerFenetre();
  demarrerService();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) creerFenetre(); });
});

// Service cloud et mises à jour (sans effet si electron/cloud-config.json n'est pas renseigné : mode local)
function demarrerService() {
  const { autoUpdater } = require('electron-updater');
  const { demarrerCloud } = require('./cloud');
  autoUpdater.logger = null;
  demarrerCloud({
    app, ipcMain, safeStorage, net, autoUpdater,
    fenetrePrincipale: () => fenetre,
    estPagePrincipale
  });
}
// Seule la page principale (index.html de l'application, fenêtre principale) peut appeler les services du processus principal
function estPagePrincipale(cadre) {
  return !!fenetre && !!cadre && cadre === fenetre.webContents.mainFrame && estInterne(cadre.url) && /\/index\.html(?:[?#].*)?$/.test(cadre.url);
}

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

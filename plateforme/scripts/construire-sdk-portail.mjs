// Construit le SDK Firebase du portail en UN fichier local (public/portail/js/vendor/firebase-<version>.js), à partir
// du paquet npm « firebase » installé (version figée dans package.json). Le portail ne dépend ainsi d'aucun serveur
// externe pour se charger (connexions instables) et la politique de sécurité n'autorise plus aucun script distant.
// Usage : node scripts/construire-sdk-portail.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(fs.readFileSync(path.join(racine, 'node_modules', 'firebase', 'package.json'), 'utf8')).version;
const dossier = path.join(racine, 'public', 'portail', 'js', 'vendor');
fs.rmSync(dossier, { recursive: true, force: true });
fs.mkdirSync(dossier, { recursive: true });

const resultat = await build({
  stdin: {
    contents: [
      "export { initializeApp } from 'firebase/app';",
      "export { getAuth, connectAuthEmulator, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail, sendEmailVerification, EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';",
      "export { getFirestore, connectFirestoreEmulator, collection, doc, onSnapshot, query, where, orderBy, limit, Timestamp } from 'firebase/firestore';",
      "export { getFunctions, connectFunctionsEmulator, httpsCallable, httpsCallableFromURL } from 'firebase/functions';",
      "export { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';"
    ].join('\n'),
    resolveDir: racine,
    loader: 'js'
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  legalComments: 'eof',
  outfile: path.join(dossier, `firebase-${version}.js`),
  metafile: true,
  logLevel: 'warning'
});
const taille = Object.values(resultat.metafile.outputs)[0].bytes;
console.log(`SDK Firebase ${version} du portail : js/vendor/firebase-${version}.js (${Math.round(taille / 1024)} Ko)`);

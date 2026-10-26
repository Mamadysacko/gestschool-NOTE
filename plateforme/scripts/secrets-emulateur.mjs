// Prépare les secrets de TEST pour les émulateurs (jamais utilisés en production, jamais versionnés) :
//   functions/.secret.local : LICENCE_POIVRE, LICENCE_CLE_PRIVEE (Ed25519)
//   functions/.env.local    : SUPER_ADMIN_EMAIL de démonstration
//   .dev.vars               : variables du serveur Cloudflare Workers en local (wrangler dev), reliées aux émulateurs
//   tests/.cle-publique-emulateur.pem : clé publique correspondante (vérification des certificats dans les tests)
// Usage : node scripts/secrets-emulateur.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const secretLocal = path.join(racine, 'functions', '.secret.local');
const publique = path.join(racine, 'tests', '.cle-publique-emulateur.pem');

if (!fs.existsSync(secretLocal) || !fs.existsSync(publique)) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).trim().replace(/\n/g, '\\n');
  fs.writeFileSync(secretLocal, `LICENCE_POIVRE=${crypto.randomBytes(32).toString('hex')}\nLICENCE_CLE_PRIVEE="${pem}"\n`);
  fs.writeFileSync(publique, publicKey.export({ type: 'spki', format: 'pem' }));
  console.log('Secrets de test créés (émulateurs uniquement).');
}
fs.writeFileSync(path.join(racine, 'functions', '.env.local'), 'SUPER_ADMIN_EMAIL=proprietaire@demo.test\n');

const secrets = fs.readFileSync(secretLocal, 'utf8').trim();
fs.writeFileSync(path.join(racine, '.dev.vars'), [
  'FIREBASE_PROJECT_ID=demo-gestschool',
  'FIRESTORE_EMULATOR_HOST=127.0.0.1:8180',
  'FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099',
  'SUPER_ADMIN_EMAIL=proprietaire@demo.test',
  'ORIGINES_AUTORISEES=http://127.0.0.1:5050',
  'CACHE_LECTURES_SECONDES=0',
  secrets
].join('\n') + '\n');

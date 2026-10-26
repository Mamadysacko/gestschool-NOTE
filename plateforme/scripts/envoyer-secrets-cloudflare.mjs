// Envoie les 4 secrets du serveur dans Cloudflare (chiffrés chez Cloudflare), sans jamais les afficher :
//   FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY  ← fichier JSON du compte de service (console Firebase)
//   LICENCE_POIVRE, LICENCE_CLE_PRIVEE           ← dossier KJS-SECRETS-CONFIDENTIEL
// Vérifie avant l'envoi : projet du compte de service, et correspondance entre la clé privée des licences et la clé
// publique intégrée aux applications. Le fichier temporaire est supprimé immédiatement après l'envoi.
// Usage : node scripts/envoyer-secrets-cloudflare.mjs <fichier-compte-de-service.json> [--secrets <dossier>]
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const compte = process.argv[2];
const i = process.argv.indexOf('--secrets');
const dossier = i > 0 ? process.argv[i + 1] : path.join(process.env.USERPROFILE || 'C:/Users/hp', 'Documents', 'KJS-SECRETS-CONFIDENTIEL');
if (!compte || !fs.existsSync(compte)) { console.error('Indiquez le fichier JSON du compte de service (console Firebase → Paramètres du projet → Comptes de service).'); process.exit(1); }

const projet = (fs.readFileSync(path.join(racine, 'wrangler.toml'), 'utf8').match(/^FIREBASE_PROJECT_ID = "([^"]+)"/m) || [])[1];
const sa = JSON.parse(fs.readFileSync(compte, 'utf8'));
if (sa.type !== 'service_account' || !sa.client_email || !sa.private_key) throw new Error('Ce fichier n’est pas une clé de compte de service.');
if (sa.project_id !== projet) throw new Error(`Compte de service du projet « ${sa.project_id} », attendu « ${projet} ».`);

const poivre = fs.readFileSync(path.join(dossier, 'licence-poivre.txt'), 'utf8').trim();
const clePrivee = fs.readFileSync(path.join(dossier, 'licence-cle-privee.pem'), 'utf8').trim();
if (!/^[0-9a-f]{64}$/.test(poivre)) throw new Error('licence-poivre.txt invalide.');
// La clé privée doit correspondre à la clé publique des applications (sinon aucune licence ne serait reconnue)
const publique = JSON.parse(fs.readFileSync(path.join(racine, '..', 'electron', 'cloud-config.json'), 'utf8')).cle_publique;
const sig = crypto.sign(null, Buffer.from('verification'), crypto.createPrivateKey(clePrivee));
if (!crypto.verify(null, Buffer.from('verification'), crypto.createPublicKey(publique), sig)) throw new Error('La clé privée ne correspond pas à la clé publique des applications.');

const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kjs-')), 'secrets.json');
try {
  fs.writeFileSync(tmp, JSON.stringify({ FIREBASE_CLIENT_EMAIL: sa.client_email, FIREBASE_PRIVATE_KEY: sa.private_key, LICENCE_POIVRE: poivre, LICENCE_CLE_PRIVEE: clePrivee }), { mode: 0o600 });
  const r = spawnSync(process.execPath, [path.join(racine, 'node_modules', 'wrangler', 'bin', 'wrangler.js'), 'secret', 'bulk', tmp], { cwd: racine, stdio: 'inherit' });
  if (r.status !== 0) throw new Error('Envoi refusé par Cloudflare (êtes-vous connecté ? npx wrangler login).');
  console.log('✔ 4 secrets envoyés au serveur kjs-plateforme (non affichés).');
} finally {
  fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
}

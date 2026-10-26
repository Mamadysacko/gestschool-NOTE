// Génère la paire de clés Ed25519 de PRODUCTION qui signe les certificats de licence.
//  - La clé privée est écrite dans le fichier indiqué (hors du dépôt), puis envoyée dans Secret Manager :
//      firebase functions:secrets:set LICENCE_CLE_PRIVEE --data-file <fichier>
//    Supprimez ensuite le fichier ou conservez-le dans un coffre (sa perte oblige à republier l'application).
//  - La clé publique est affichée : copiez-la dans electron/cloud-config.json (champ cle_publique).
// Usage : node scripts/generer-cles-signature.mjs <chemin-du-fichier-cle-privee>
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fichier = process.argv[2];
if (!fichier) { console.error('Indiquez le fichier de destination de la clé privée (hors du dépôt).'); process.exit(1); }
const absolu = path.resolve(fichier);
const depot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); // dossier IBK SCHOOL
if (absolu.toLowerCase().startsWith(depot.toLowerCase() + path.sep)) {
  console.error('Refusé : la clé privée ne doit pas être enregistrée dans le dossier du projet.');
  process.exit(1);
}
if (fs.existsSync(absolu)) { console.error('Refusé : le fichier existe déjà (aucune clé n’est écrasée).'); process.exit(1); }
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
fs.writeFileSync(absolu, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
console.log(`Clé privée écrite : ${absolu}`);
console.log('Clé publique (à copier dans electron/cloud-config.json → cle_publique) :');
console.log(publicKey.export({ type: 'spki', format: 'pem' }));

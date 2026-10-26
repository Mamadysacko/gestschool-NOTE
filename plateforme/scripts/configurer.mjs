// Configure toute la chaîne gratuite en une commande, une fois le serveur Cloudflare déployé et le compte GitHub créé :
//   - GEST SCHOOL et GEST SCHOOL SCOLARITÉ : electron/cloud-config.json (adresse du serveur, adresse des mises à jour)
//   - portail : public/portail/js/config.js (adresse du serveur)
//   - serveur : wrangler.toml (adresses des mises à jour par produit)
// Aucune donnée secrète n'est écrite. La clé publique de vérification des licences n'est pas modifiée.
// Usage :
//   node scripts/configurer.mjs --serveur https://kjs-plateforme.<sous-domaine>.workers.dev --github <compte GitHub>
//   options : --depot-gestschool <nom> (défaut gestschool-mises-a-jour), --depot-scolarite <nom> (défaut
//             gestscolarite-mises-a-jour), --scolarite <dossier de GEST SCHOOL SCOLARITÉ>, --intervalle <minutes> (60)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const opt = (nom, defaut) => { const i = process.argv.indexOf(`--${nom}`); return i > 0 ? process.argv[i + 1] : defaut; };
const serveur = String(opt('serveur', '')).replace(/\/+$/, '');
const compte = opt('github', '');
const depots = { gestschool: opt('depot-gestschool', 'gestschool-mises-a-jour'), gestscolarite: opt('depot-scolarite', 'gestscolarite-mises-a-jour') };
const intervalle = Number(opt('intervalle', 60));
const dossiers = {
  gestschool: path.join(racine, '..'),
  gestscolarite: opt('scolarite', path.join(process.env.USERPROFILE || 'C:/Users/hp', 'OneDrive', 'Bureau', 'scolarite ibk'))
};

if (!/^https:\/\/[a-z0-9.-]+$/i.test(serveur)) { console.error('Indiquez --serveur https://… (adresse affichée par « npm run serveur:deployer »).'); process.exit(1); }
if (!/^[A-Za-z0-9-]+$/.test(compte)) { console.error('Indiquez --github <nom du compte GitHub>.'); process.exit(1); }
if (!Number.isInteger(intervalle) || intervalle < 5 || intervalle > 1440) { console.error('--intervalle : 5 à 1440 minutes.'); process.exit(1); }
const urlMaj = (produit) => `https://github.com/${compte}/${depots[produit]}/releases/latest/download`;

// Applications
for (const produit of Object.keys(dossiers)) {
  const f = path.join(dossiers[produit], 'electron', 'cloud-config.json');
  if (!fs.existsSync(f)) { console.warn(`! ${produit} : ${f} introuvable (ignoré)`); continue; }
  const c = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (c.produit !== produit) throw new Error(`${f} concerne le produit « ${c.produit} » et non « ${produit} »`);
  Object.assign(c, { url_fonctions: serveur, url_mises_a_jour: urlMaj(produit), intervalle_minutes: intervalle });
  fs.writeFileSync(f, JSON.stringify(c, null, 2) + '\n');
  console.log(`✔ ${produit} : ${path.relative(path.join(racine, '..', '..'), f)}`);
}

// Portail
const cfgPortail = path.join(racine, 'public', 'portail', 'js', 'config.js');
let portail = fs.readFileSync(cfgPortail, 'utf8');
portail = portail.replace(/urlServeur: '[^']*'/, `urlServeur: '${serveur}'`);
fs.writeFileSync(cfgPortail, portail);
console.log('✔ portail : public/portail/js/config.js');

// Serveur (variables non secrètes)
const wrangler = path.join(racine, 'wrangler.toml');
let w = fs.readFileSync(wrangler, 'utf8');
for (const produit of Object.keys(depots)) {
  const ligne = `URL_MAJ_${produit.toUpperCase()} = "${urlMaj(produit)}"`;
  const re = new RegExp(`^URL_MAJ_${produit.toUpperCase()} = .*$`, 'm');
  w = re.test(w) ? w.replace(re, ligne) : w.replace(/^CACHE_LECTURES_SECONDES = .*$/m, (l) => `${l}\n${ligne}`);
}
fs.writeFileSync(wrangler, w);
console.log('✔ serveur : wrangler.toml');

console.log(`\nSuite :\n  1. npm run serveur:deployer        (serveur avec les nouvelles adresses)\n  2. npm run deployer                (portail)\n  3. reconstruire les deux installateurs : npm run dist dans chaque application`);
console.log(`\nDépôts GitHub publics à créer (vides) : ${compte}/${depots.gestschool} et ${compte}/${depots.gestscolarite}`);

// Construit une version d'ESSAI d'une application (nom, identifiant, raccourcis et dossier de données distincts :
// « … ESSAI »), reliée aux émulateurs, pour le test réel de mise à jour (tests/mise-a-jour.test.mjs).
// Ne modifie pas durablement l'application : sa configuration cloud est restaurée à la fin. Jamais distribuée.
// Usage : node scripts/construire-essai.mjs <dossierApplication> <produit> <version> <dossierSortie>
//   produit : gestschool | gestscolarite
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [projet, produit, version, sortie] = process.argv.slice(2);
const ici = path.dirname(fileURLToPath(import.meta.url));
const PRODUITS = {
  gestschool: { nom: 'GEST SCHOOL ESSAI', exe: 'GEST-SCHOOL-ESSAI', id: 'gestschool-essai', appId: 'com.kjsgroup.gestschool.essai' },
  gestscolarite: { nom: 'GEST SCHOOL SCOLARITÉ ESSAI', exe: 'GEST-SCHOOL-SCOLARITE-ESSAI', id: 'gestschool-scolarite-essai', appId: 'com.kjsgroup.gestschool.scolarite.essai' }
};
const p = PRODUITS[produit];
if (!p || !version || !sortie) { console.error('Usage : node scripts/construire-essai.mjs <dossierApplication> <gestschool|gestscolarite> <version> <dossierSortie>'); process.exit(1); }

const cfg = path.join(projet, 'electron', 'cloud-config.json');
const original = fs.readFileSync(cfg);
fs.writeFileSync(cfg, JSON.stringify({
  produit,
  // Serveur : fonctions Firebase (émulateur) par défaut, ou serveur Cloudflare local (ESSAI_URL_SERVEUR)
  url_fonctions: process.env.ESSAI_URL_SERVEUR || 'http://127.0.0.1:5001/demo-gestschool/europe-west1',
  // Fichiers de mise à jour : hébergement de l'émulateur par défaut, ou adresse imitant GitHub Releases (ESSAI_URL_MAJ)
  url_mises_a_jour: (process.env.ESSAI_URL_MAJ || 'http://127.0.0.1:5050/mises-a-jour/{produit}').replace('{produit}', produit),
  cle_publique: fs.readFileSync(path.join(ici, '..', 'tests', '.cle-publique-emulateur.pem'), 'utf8'), intervalle_minutes: 1
}, null, 2));
try {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  if (fs.existsSync(path.join(projet, 'build-offline.js'))) spawnSync(process.execPath, ['build-offline.js'], { cwd: projet, stdio: 'ignore' });
  const r = spawnSync(process.execPath, [path.join(projet, 'node_modules', 'electron-builder', 'cli.js'), '--win', 'nsis', '--x64', '--publish', 'never',
    `-c.extraMetadata.version=${version}`, `-c.extraMetadata.productName=${p.nom}`, '-c.extraMetadata.gestschoolEssai=true', `-c.extraMetadata.name=${p.id}`,
    `-c.productName=${p.nom}`, `-c.appId=${p.appId}`, `-c.executableName=${p.exe}`,
    `-c.nsis.shortcutName=${p.nom}`, `-c.nsis.uninstallDisplayName=${p.nom}`, `-c.nsis.artifactName=${p.exe}-\${version}-installation.\${ext}`,
    `-c.directories.output=${sortie}`], { cwd: projet, env, encoding: 'utf8' });
  console.log((r.stdout + r.stderr).split('\n').filter((l) => /target=nsis|error|⨯/i.test(l)).join('\n'));
  if (r.status !== 0) process.exitCode = 1;
} finally {
  fs.writeFileSync(cfg, original);
}

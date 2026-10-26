// Lance les suites dans l'ordre, sur les émulateurs démarrés par « npm test » (firebase emulators:exec).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const suites = process.argv.slice(2).length ? process.argv.slice(2) : ['regles', 'fonctions', 'synchro', 'portail', 'application', 'scolarite', 'mise-a-jour'];
let echecs = 0;
for (const s of suites) {
  const r = spawnSync(process.execPath, [path.join(ici, `${s}.test.mjs`)], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) echecs += 1;
}
console.log(echecs ? `${echecs} suite(s) en échec` : 'Toutes les suites de la plateforme sont passées');
process.exitCode = echecs ? 1 : 0;

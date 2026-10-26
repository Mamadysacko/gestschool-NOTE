// Lance les tests contre le serveur Cloudflare Workers exécuté LOCALEMENT dans le vrai moteur de Cloudflare
// (workerd, via « wrangler dev »), relié aux émulateurs Auth et Firestore. Aucun compte Cloudflare n'est nécessaire.
// Appelé par « npm run test:cloudflare » (à l'intérieur de « firebase emulators:exec »).
import { spawn, spawnSync, execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8787;
const URL_SERVEUR = `http://127.0.0.1:${PORT}`;
const suites = process.argv.slice(2).length ? process.argv.slice(2) : ['fonctions', 'synchro', 'portail', 'application', 'scolarite'];

spawnSync(process.execPath, [path.join(racine, 'scripts', 'secrets-emulateur.mjs')], { stdio: 'inherit' });
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
delete env.ELECTRON_RUN_AS_NODE;
const wrangler = spawn(process.execPath, [path.join(racine, 'node_modules', 'wrangler', 'bin', 'wrangler.js'), 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--show-interactive-dev-session=false', '--log-level', process.env.JOURNAL_SERVEUR || 'warn'], { cwd: racine, env, stdio: ['ignore', 'inherit', 'inherit'] });

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let pret = false;
for (let i = 0; i < 120 && !pret; i++) {
  await pause(1000);
  try { pret = (await (await fetch(`${URL_SERVEUR}/sante`)).json()).ok === true; } catch { /* démarrage */ }
}
let code = 1;
try {
  if (!pret) throw new Error('Le serveur Cloudflare local n’a pas démarré');
  console.log(`Serveur Cloudflare Workers local prêt : ${URL_SERVEUR}`);
  const r = spawnSync(process.execPath, [path.join(racine, 'tests', 'tout.mjs'), ...suites], { stdio: 'inherit', env: { ...process.env, PLATEFORME_URL: URL_SERVEUR } });
  code = r.status;
} finally {
  try { execSync(`taskkill /PID ${wrangler.pid} /T /F`, { stdio: 'ignore' }); } catch { wrangler.kill(); }
}
process.exit(code);

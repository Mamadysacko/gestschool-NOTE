// Serveur de la plateforme sur Cloudflare Workers (offre gratuite, sans carte bancaire).
// Même code métier que les fonctions Firebase (../functions/src) ; données dans Firestore (offre gratuite Spark)
// par l'API REST, avec le compte de service du projet.
//
//   POST /<fonction>             appels du portail (protocole des fonctions appelables Firebase : { data } → { result })
//   POST /activerInstallation    applications installées : activation de la licence
//   POST /synchroniser           applications installées : synchronisation
//   GET  /sante                  état du service
//   cron « 0 2 * * * »           maintenance quotidienne (2 h UTC = 2 h à Conakry)
import './installer-moteur.mjs'; // en premier
import admin from '../functions/src/admin.js';
import client from '../functions/src/client.js';
import maintenance from '../functions/src/maintenance.js';
import commun from '../functions/src/commun.js';

const { verifierJetonId } = globalThis.__PLATEFORME_MOTEUR__;
const POINTS_CLIENTS = ['activerInstallation', 'synchroniser'];
const VERSION = '1.0.0';

// Variables et secrets du Worker → process.env (lus par le code métier)
function chargerEnv(env) {
  for (const [k, v] of Object.entries(env || {})) if (typeof v === 'string') process.env[k] = v;
}

function originesAutorisees() {
  const projet = process.env.FIREBASE_PROJECT_ID;
  return (process.env.ORIGINES_AUTORISEES || `https://${projet}.web.app,https://${projet}.firebaseapp.com`).split(',').map((o) => o.trim()).filter(Boolean);
}
function entetesCors(requete) {
  const origine = requete.headers.get('Origin');
  if (!origine || !originesAutorisees().includes(origine)) return {};
  return {
    'Access-Control-Allow-Origin': origine,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': requete.headers.get('Access-Control-Request-Headers') || 'Authorization, Content-Type',
    'Access-Control-Max-Age': '3600',
    Vary: 'Origin'
  };
}
const json = (corps, statut = 200, entetes = {}) => new Response(JSON.stringify(corps), {
  status: statut,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...entetes }
});

async function lireCorps(requete) {
  const estJson = /application\/json/i.test(requete.headers.get('Content-Type') || '');
  if (!estJson) return { json: false, body: null };
  try { return { json: true, body: await requete.json() }; } catch { return { json: true, body: null }; }
}
const entetesMinuscules = (requete) => Object.fromEntries([...requete.headers].map(([k, v]) => [k.toLowerCase(), v]));

async function appelPortail(nom, requete, cors) {
  const desc = admin[nom];
  const { body } = await lireCorps(requete);
  if (!body || typeof body !== 'object') return json({ error: { status: 'INVALID_ARGUMENT', message: 'Requête invalide.' } }, 400, cors);
  let authentification = null;
  const jeton = (requete.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (jeton) {
    try {
      const t = await verifierJetonId(jeton);
      authentification = { uid: t.uid, token: t };
    } catch {
      return json({ error: { status: 'UNAUTHENTICATED', message: 'Session expirée : reconnectez-vous.' } }, 401, cors);
    }
  }
  const ip = requete.headers.get('CF-Connecting-IP') || '';
  try {
    const result = await admin.executerAppel(desc, { auth: authentification, data: body.data ?? {}, rawRequest: { headers: { 'x-forwarded-for': ip }, ip } });
    return json({ result: result ?? null }, 200, cors);
  } catch (e) {
    if (e instanceof commun.ErreurApi) return json({ error: e.toJSON() }, e.http, cors);
    console.error('Erreur', nom, e.message);
    return json({ error: { status: 'INTERNAL', message: 'Erreur interne : l’opération n’a pas été effectuée.' } }, 500, cors);
  }
}

export default {
  async fetch(requete, env) {
    chargerEnv(env);
    const url = new URL(requete.url);
    const nom = url.pathname.replace(/^\/+|\/+$/g, '');
    const cors = entetesCors(requete);
    if (requete.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (requete.method === 'GET' && (nom === 'sante' || nom === '')) return json({ service: 'Plateforme KJS GROUP', version: VERSION, ok: true }, 200, cors);

    if (POINTS_CLIENTS.includes(nom)) {
      const { json: estJson, body } = await lireCorps(requete);
      const r = await client.executerHttp(client[nom], {
        method: requete.method, body, json: estJson, headers: entetesMinuscules(requete), ip: requete.headers.get('CF-Connecting-IP') || ''
      });
      return json(r.corps, r.statut);
    }
    if (requete.method === 'POST' && admin[nom] && typeof admin[nom] === 'object' && admin[nom].traitement) return appelPortail(nom, requete, cors);
    return json({ error: { status: 'NOT_FOUND', message: 'Fonction inconnue.' } }, 404, cors);
  },

  async scheduled(_evenement, env, ctx) {
    chargerEnv(env);
    ctx.waitUntil((async () => {
      const bilan = await maintenance.executerMaintenance();
      await commun.journaliser(null, { type: 'système' }, 'maintenance.quotidienne', { type: 'plateforme', id: 'maintenance' }, { details: bilan });
      console.log('Maintenance quotidienne', JSON.stringify(bilan));
    })());
  }
};

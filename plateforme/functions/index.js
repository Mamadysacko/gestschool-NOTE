'use strict';
// Hébergement « Firebase Cloud Functions » (offre Blaze) et émulateurs : enveloppe des descripteurs métier.
// L'hébergement de production sans carte bancaire est Cloudflare Workers (../serveur/worker.mjs), avec le même code.
const { setGlobalOptions } = require('firebase-functions/v2');
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');

// Région européenne la plus proche de l'Afrique de l'Ouest disposant de tous les services utilisés
setGlobalOptions({ region: 'europe-west1', maxInstances: 10 });

const admin = require('./src/admin');
const client = require('./src/client');
const { executerMaintenance } = require('./src/maintenance');
const { journaliser, ErreurApi } = require('./src/commun');

const SECRETS = { LICENCE_POIVRE: defineSecret('LICENCE_POIVRE'), LICENCE_CLE_PRIVEE: defineSecret('LICENCE_CLE_PRIVEE') };
const lier = (noms = []) => noms.map((n) => SECRETS[n]);

// Portail administrateur (fonctions appelables)
for (const [nom, desc] of Object.entries(admin)) {
  if (typeof desc !== 'object' || !desc.traitement) continue;
  exports[nom] = onCall({ enforceAppCheck: process.env.EXIGER_APP_CHECK === 'true', cors: true, ...(desc.options?.timeoutSeconds ? { timeoutSeconds: desc.options.timeoutSeconds } : {}), secrets: lier(desc.options?.secrets) }, async (request) => {
    try {
      return await admin.executerAppel(desc, request);
    } catch (e) {
      if (e instanceof ErreurApi) throw new HttpsError(e.code, e.message, e.details);
      throw e;
    }
  });
}

// Applications installées (points d'accès HTTP)
for (const nom of ['activerInstallation', 'synchroniser']) {
  const desc = client[nom];
  exports[nom] = onRequest({ cors: false, maxInstances: 20, secrets: lier(desc.secrets) }, async (req, res) => {
    const r = await client.executerHttp(desc, {
      method: req.method, body: req.body, headers: req.headers, ip: req.ip, json: !!req.is('application/json')
    });
    res.set('Cache-Control', 'no-store');
    res.status(r.statut).json(r.corps);
  });
}

// Maintenance quotidienne (2 h, heure de Conakry)
exports.maintenanceQuotidienne = onSchedule({ schedule: '0 2 * * *', timeZone: 'Africa/Conakry', timeoutSeconds: 540 }, async () => {
  const bilan = await executerMaintenance();
  logger.info('Maintenance quotidienne', bilan);
  await journaliser(null, { type: 'système' }, 'maintenance.quotidienne', { type: 'plateforme', id: 'maintenance' }, { details: bilan });
});

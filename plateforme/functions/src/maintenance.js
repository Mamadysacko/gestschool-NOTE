'use strict';
// Maintenance quotidienne : alertes (expirations, contrats à renouveler, installations silencieuses, versions
// obsolètes) et purge selon la politique de conservation. Les alertes ont un identifiant déterministe : relancer la
// maintenance ne crée pas de doublon.
const { db, FieldValue, Timestamp, parametres, comparerVersions } = require('./commun');

const jour = (ms) => new Date(ms).toISOString().slice(0, 10);

async function purger(collection, champ, avant) {
  let total = 0;
  for (;;) {
    const lot = await db.collection(collection).where(champ, '<', Timestamp.fromMillis(avant)).limit(400).get();
    if (lot.empty) return total;
    const b = db.batch();
    lot.docs.forEach((d) => b.delete(d.ref));
    await b.commit();
    total += lot.size;
  }
}

async function executerMaintenance(maintenant = Date.now()) {
  const p = await parametres();
  const bilan = { alertes_creees: 0, evenements_purges: 0, journal_purge: 0, limites_purgees: 0 };
  // Alertes collectées puis créées en une écriture groupée (celles qui existent déjà sont ignorées)
  const aCreer = new Map();
  const creer = (id, a) => { aCreer.set(id.replace(/[^A-Za-z0-9_-]/g, '_'), a); };

  // Licences
  const licences = await db.collection('licences').where('statut', '==', 'active').get();
  for (const d of licences.docs) {
    const l = d.data();
    if (!l.expire_le) continue;
    const exp = l.expire_le.toMillis();
    if (exp < maintenant) {
      creer(`expiree_${d.id}_${jour(exp)}`, { type: 'licence_expiree', gravite: 'haute', message: `Licence expirée le ${jour(exp)} : ${l.client_nom} (${l.cle_apercu}).`, cible_type: 'licence', cible_id: d.id, client_id: l.client_id });
    } else if (exp < maintenant + p.expiration_alerte_jours * 864e5) {
      creer(`expiration_${d.id}_${jour(exp)}`, { type: 'expiration_proche', gravite: 'moyenne', message: `Licence à renouveler avant le ${jour(exp)} : ${l.client_nom} (${l.cle_apercu}).`, cible_type: 'licence', cible_id: d.id, client_id: l.client_id });
    }
  }

  // Contrats actifs arrivant à échéance
  const contrats = await db.collection('contrats').where('statut', '==', 'actif').get();
  for (const d of contrats.docs) {
    const c = d.data();
    const fin = c.fin.toMillis();
    if (fin < maintenant + p.expiration_alerte_jours * 864e5) {
      creer(`contrat_${d.id}_${jour(fin)}`, { type: fin < maintenant ? 'contrat_echu' : 'contrat_a_renouveler', gravite: fin < maintenant ? 'haute' : 'moyenne', message: `Contrat ${c.reference} : échéance le ${jour(fin)}${c.renouvellement_auto ? ' (renouvellement automatique prévu)' : ''}.`, cible_type: 'contrat', cible_id: d.id, client_id: c.client_id });
    }
  }

  // Installations : silence prolongé, version obsolète
  const produits = Object.fromEntries((await db.collection('produits').get()).docs.map((d) => [d.id, d.data()]));
  const installations = await db.collection('installations').where('statut', '==', 'active').get();
  for (const d of installations.docs) {
    const i = d.data();
    const derniere = i.derniere_synchro?.toMillis?.() || 0;
    if (derniere < maintenant - p.inactivite_alerte_jours * 864e5) {
      creer(`silence_${d.id}_${jour(derniere)}`, { type: 'installation_silencieuse', gravite: 'basse', message: `${i.client_nom} — ${i.poste_nom || 'poste'} : aucune synchronisation depuis le ${jour(derniere)}.`, cible_type: 'installation', cible_id: d.id, client_id: i.client_id });
    }
    const min = produits[i.produit_id]?.version_minimale_supportee;
    if (min && i.version_app && comparerVersions(i.version_app, min) < 0) {
      creer(`obsolete_${d.id}_${min}`, { type: 'version_obsolete', gravite: 'moyenne', message: `${i.client_nom} — ${i.poste_nom || 'poste'} : version ${i.version_app} inférieure à la version minimale ${min}.`, cible_type: 'installation', cible_id: d.id, client_id: i.client_id });
    }
  }

  if (aCreer.size) {
    const r = await db.creerPlusieurs([...aCreer].map(([id, a]) => ({ ref: db.doc(`alertes/${id}`), data: { cible_type: null, cible_id: null, client_id: null, gravite: 'moyenne', ...a, statut: 'ouverte', cree_le: FieldValue.serverTimestamp() } })));
    bilan.alertes_creees = r.filter((x) => x === 'ok').length;
  }

  // Conservation
  bilan.evenements_purges = await purger('evenements', 'recu_le', maintenant - p.retention_evenements_jours * 864e5);
  bilan.journal_purge = await purger('journal', 'horodatage', maintenant - p.retention_journal_jours * 864e5);
  bilan.limites_purgees = await purger('limites', 'expire_le', maintenant);
  return bilan;
}

module.exports = { executerMaintenance };

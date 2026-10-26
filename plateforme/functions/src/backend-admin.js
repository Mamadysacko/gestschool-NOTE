'use strict';
// Moteur de données « SDK Admin » : Firebase Cloud Functions (offre Blaze) et émulateurs.
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');

if (!getApps().length) initializeApp();
const db = getFirestore();
const auth = getAuth();

// Création de plusieurs documents, chacun indépendamment : 'ok' si créé, 'existe' s'il existait déjà (idempotence)
db.creerPlusieurs = async (elements) => {
  const r = await Promise.allSettled(elements.map(({ ref, data }) => ref.create(data)));
  return r.map((x) => {
    if (x.status === 'fulfilled') return 'ok';
    if (x.reason?.code === 6) return 'existe';
    throw x.reason;
  });
};

module.exports = { db, auth, FieldValue, Timestamp };

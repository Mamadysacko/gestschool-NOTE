// Tests des fonctions serveur sur les émulateurs (Auth, Firestore, Functions). Données de démonstration uniquement.
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase-admin/firestore';
import {
  test, bilan, db, auth, initialiser, creerCompte, connexion, appeler, refuse, client, uuid, empreintePoste, dans, lireCertificat, jetonAncien
} from './outils.mjs';

const C = await initialiser();
const S = C.super_admin;

// Données de démonstration clairement identifiées
const { id: clientId } = await appeler('enregistrerClient', { nom: '[DÉMO] Groupe scolaire Les Palmiers', type: 'groupe_scolaire', pays: 'Guinée', ville: 'Conakry' }, S);
const { id: client2 } = await appeler('enregistrerClient', { nom: '[DÉMO] École Horizon', type: 'ecole_primaire', partage_donnees: 'technique_et_usage' }, S);

async function activer(cle, { installation = uuid(), poste = empreintePoste(), produit = 'gestschool', version = '4.1.0' } = {}) {
  const r = await client('activerInstallation', { cle, produit, installation_id: installation, empreinte_poste: poste, version_app: version, poste: { nom: 'POSTE-DIRECTION', systeme: 'Windows 11', arch: 'x64' } });
  return { ...r, installation, poste };
}
const evt = (extra = {}) => ({ id: uuid(), type: 'diagnostic', niveau: 'info', message: 'Démarrage', horodatage: new Date().toISOString(), donnees: { duree_ms: 1200 }, ...extra });

await test('initialisation : une seule fois, uniquement pour l’adresse configurée et vérifiée', async () => {
  await refuse(appeler('initialiserPlateforme', {}, S), 'ALREADY_EXISTS');
  await creerCompte('intrus@demo.test');
  await refuse(appeler('initialiserPlateforme', {}, await connexion('intrus@demo.test')), 'PERMISSION_DENIED');
});

await test('accès : sans connexion ou sans compte administrateur, tout est refusé', async () => {
  await refuse(appeler('enregistrerClient', { nom: 'X', type: 'autre' }), 'UNAUTHENTICATED');
  await refuse(appeler('creerLicence', {}, await connexion('intrus@demo.test')), 'PERMISSION_DENIED');
});

await test('rôles : chaque rôle est limité à ses actions (contrôle côté serveur)', async () => {
  const lic = { produit_id: 'gestschool', client_id: clientId, type: 'annuelle', expire_le: dans(365), max_installations: 1 };
  await refuse(appeler('creerLicence', lic, C.commercial), 'PERMISSION_DENIED', /Commercial/);
  await refuse(appeler('creerLicence', lic, C.support), 'PERMISSION_DENIED');
  await refuse(appeler('creerLicence', lic, C.lecture), 'PERMISSION_DENIED');
  await refuse(appeler('enregistrerClient', { nom: 'Y', type: 'autre' }, C.support), 'PERMISSION_DENIED');
  await refuse(appeler('creerAdministrateur', { email: 'a@demo.test', nom: 'A', role: 'lecture' }, C.gestionnaire_licences), 'PERMISSION_DENIED');
  const r = await appeler('creerLicence', lic, C.gestionnaire_licences);
  assert.match(r.cle, /^GS-[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}$/);
});

await test('validation stricte des entrées', async () => {
  await refuse(appeler('enregistrerClient', { nom: 'Z', type: 'inconnu' }, S), 'INVALID_ARGUMENT');
  await refuse(appeler('creerLicence', { produit_id: 'gestschool', client_id: clientId, type: 'annuelle', expire_le: '2020-01-01' }, S), 'INVALID_ARGUMENT', /passée/);
  await refuse(appeler('creerLicence', { produit_id: 'gestschool', client_id: clientId, type: 'annuelle', expire_le: '2027-02-30' }, S), 'INVALID_ARGUMENT', /inexistante/);
  await refuse(appeler('creerLicence', { produit_id: 'gestschool', client_id: 'inconnu', type: 'perpetuelle' }, S), 'NOT_FOUND');
  await refuse(appeler('enregistrerContrat', { client_id: clientId, produit_id: 'gestschool', reference: 'C-1', debut: '2026-10-01', fin: '2026-09-01' }, S), 'INVALID_ARGUMENT');
});

let L; // licence principale (2 installations)
await test('licence : clé unique affichée une fois, seule une empreinte est conservée, journal sans secret', async () => {
  const { id: contrat } = await appeler('enregistrerContrat', { client_id: clientId, produit_id: 'gestschool', reference: '[DÉMO] CT-2026-001', debut: dans(-10), fin: dans(355), montant: 2500000, devise: 'GNF' }, S);
  L = await appeler('creerLicence', { produit_id: 'gestschool', client_id: clientId, contrat_id: contrat, type: 'annuelle', expire_le: dans(365), max_installations: 2, hors_ligne_jours: 20 }, S);
  const doc = (await db.doc(`licences/${L.id}`).get()).data();
  assert.ok(!JSON.stringify(doc).includes(L.cle), 'la clé ne doit pas être stockée en clair');
  assert.match(doc.cle_empreinte, /^[0-9a-f]{64}$/);
  assert.equal(doc.cle_apercu, `${L.cle.slice(0, 8)}…${L.cle.slice(-4)}`);
  const j = await db.collection('journal').where('cible_id', '==', L.id).get();
  assert.equal(j.size, 1);
  assert.ok(!JSON.stringify(j.docs[0].data()).includes(doc.cle_empreinte));
  const autres = new Set();
  for (let i = 0; i < 5; i++) autres.add((await appeler('creerLicence', { produit_id: 'gestschool', client_id: client2, type: 'essai', expire_le: dans(30) }, S)).cle);
  assert.equal(autres.size, 5);
});

let I1;
await test('activation : installation enregistrée, jeton remis, certificat signé vérifiable', async () => {
  I1 = await activer(L.cle.toLowerCase().replace(/-/g, ' '));
  assert.equal(I1.statut, 200, JSON.stringify(I1.corps));
  const cert = lireCertificat(I1.corps.certificat);
  assert.ok(cert, 'signature invalide');
  assert.equal(cert.statut, 'active');
  assert.equal(cert.installation_id, I1.installation);
  const jours = (Date.parse(cert.hors_ligne_jusqu_au) - Date.now()) / 864e5;
  assert.ok(jours > 19.9 && jours <= 20, `période hors ligne : ${jours}`);
  const falsifie = { ...I1.corps.certificat, charge: Buffer.from(JSON.stringify({ ...cert, hors_ligne_jusqu_au: '2099-01-01T00:00:00.000Z' })).toString('base64url') };
  assert.equal(lireCertificat(falsifie), null, 'un certificat modifié doit être rejeté');
  assert.equal((await db.doc(`licences/${L.id}`).get()).data().installations_actives, 1);
  const secret = (await db.doc(`installations_secretes/${I1.installation}`).get()).data();
  assert.ok(!JSON.stringify(secret).includes(I1.corps.jeton));
});

await test('activation : limite d’installations, réactivation et réinstallation sur le même poste', async () => {
  const bis = await activer(L.cle, { installation: I1.installation, poste: I1.poste });
  assert.equal(bis.statut, 200);
  I1.corps.jeton = bis.corps.jeton;
  assert.equal((await db.doc(`licences/${L.id}`).get()).data().installations_actives, 1, 'une réactivation ne consomme pas de place');
  const I2 = await activer(L.cle);
  assert.equal(I2.statut, 200);
  const I3 = await activer(L.cle);
  assert.equal(I3.statut, 403);
  assert.equal(I3.corps.code, 'limite_installations');
  const alertes = await db.collection('alertes').where('type', '==', 'limite_installations').get();
  assert.equal(alertes.size, 1);
  const reinst = await activer(L.cle, { poste: I2.poste });
  assert.equal(reinst.statut, 200, 'réinstallation sur le même poste acceptée');
  assert.equal((await db.doc(`installations/${I2.installation}`).get()).data().statut, 'remplacee');
  assert.equal((await db.doc(`licences/${L.id}`).get()).data().installations_actives, 2);
});

await test('activation : clé inconnue, format invalide, produit incompatible, limitation des essais', async () => {
  const inconnue = await activer('GS-00000-00000-00000-00000');
  assert.equal(inconnue.corps.code, 'cle_inconnue');
  assert.equal((await activer('n’importe quoi')).corps.code, 'cle_invalide');
  await appeler('enregistrerProduit', { id: 'gestscolarite', nom: 'GEST SCHOOL SCOLARITÉ', prefixe_cle: 'GSS' }, S);
  const autre = await activer(L.cle, { produit: 'gestscolarite' });
  assert.equal(autre.corps.code, 'produit_incompatible');
  assert.equal((await db.collection('alertes').where('type', '==', 'activation_incompatible').get()).size, 1);
  let dernier;
  for (let i = 0; i < 20; i++) dernier = await activer(`GS-ZZZZZ-ZZZZZ-ZZZZZ-ZZ${String(i).padStart(3, '0')}`);
  assert.equal(dernier.statut, 429, 'trop de tentatives');
  await db.recursiveDelete(db.collection('limites'));
});

await test('synchronisation : jeton exigé, événements idempotents, doublons détectés, données filtrées', async () => {
  assert.equal((await client('synchroniser', { installation_id: I1.installation, evenements: [] }, 'faux-jeton')).statut, 401);
  const lot = [evt(), evt({ type: 'erreur', niveau: 'erreur', message: 'Échec écriture fichier' }), evt({ type: 'inconnu' })];
  const r1 = await client('synchroniser', { installation_id: I1.installation, version_app: '4.1.0', etat: { systeme: 'Windows 11', file_attente: 3, eleves: 900 }, usage: { eleves: 900 }, evenements: lot }, I1.corps.jeton);
  assert.equal(r1.statut, 200, JSON.stringify(r1.corps));
  assert.deepEqual(r1.corps.acceptes.sort(), [lot[0].id, lot[1].id].sort());
  assert.deepEqual(r1.corps.rejetes, [{ id: lot[2].id, raison: 'type' }]);
  const r2 = await client('synchroniser', { installation_id: I1.installation, evenements: lot.slice(0, 2) }, I1.corps.jeton);
  assert.deepEqual(r2.corps.acceptes, []);
  assert.equal(r2.corps.doublons.length, 2, 'renvoi reconnu comme doublon');
  assert.equal((await db.collection('evenements').where('installation_id', '==', I1.installation).get()).size, 2);
  const inst = (await db.doc(`installations/${I1.installation}`).get()).data();
  assert.equal(inst.nb_erreurs, 1);
  assert.equal(inst.etat_technique.eleves, undefined, 'champ non autorisé ignoré');
  assert.deepEqual(inst.usage, {}, 'statistiques d’usage non partagées par ce client');
  assert.equal(lireCertificat(r1.corps.certificat).statut, 'active');
});

await test('synchronisation : statistiques d’usage enregistrées seulement si le client les partage', async () => {
  const l2 = await appeler('creerLicence', { produit_id: 'gestschool', client_id: client2, type: 'perpetuelle' }, S);
  const i = await activer(l2.cle);
  await client('synchroniser', { installation_id: i.installation, usage: { eleves: 120, classes: 6, notes: 'refusé' }, evenements: [] }, i.corps.jeton);
  assert.deepEqual((await db.doc(`installations/${i.installation}`).get()).data().usage, { eleves: 120, classes: 6 });
});

await test('suspension et réactivation : effet immédiat sur l’activation et le certificat', async () => {
  await appeler('suspendreLicence', { id: L.id, motif: 'Impayé (démo)' }, C.gestionnaire_licences);
  assert.equal((await activer(L.cle)).corps.code, 'licence_suspendue');
  const r = await client('synchroniser', { installation_id: I1.installation, evenements: [] }, I1.corps.jeton);
  assert.equal(lireCertificat(r.corps.certificat).statut, 'suspendue');
  await appeler('reactiverLicence', { id: L.id }, C.gestionnaire_licences);
  const r2 = await client('synchroniser', { installation_id: I1.installation, evenements: [] }, I1.corps.jeton);
  assert.equal(lireCertificat(r2.corps.certificat).statut, 'active');
});

await test('expiration : activation refusée, certificat « expirée », alerte de maintenance ; renouvellement', async () => {
  const lx = await appeler('creerLicence', { produit_id: 'gestschool', client_id: clientId, type: 'annuelle', expire_le: dans(10), max_installations: 3 }, S);
  const i = await activer(lx.cle);
  await db.doc(`licences/${lx.id}`).update({ expire_le: Timestamp.fromMillis(Date.now() - 864e5) });
  assert.equal((await activer(lx.cle)).corps.code, 'licence_expiree');
  const r = await client('synchroniser', { installation_id: i.installation, evenements: [] }, i.corps.jeton);
  assert.equal(lireCertificat(r.corps.certificat).statut, 'expiree');
  const b = await appeler('executerMaintenance', {}, S);
  assert.ok(b.alertes_creees >= 1);
  assert.equal((await db.collection('alertes').where('type', '==', 'licence_expiree').where('cible_id', '==', lx.id).get()).size, 1);
  const b2 = await appeler('executerMaintenance', {}, S);
  assert.equal((await db.collection('alertes').where('cible_id', '==', lx.id).get()).size, 1, 'aucune alerte en double');
  assert.ok(b2.alertes_creees <= b.alertes_creees);
  await appeler('renouvelerLicence', { id: lx.id, expire_le: dans(400) }, C.gestionnaire_licences);
  assert.equal(lireCertificat((await client('synchroniser', { installation_id: i.installation, evenements: [] }, i.corps.jeton)).corps.certificat).statut, 'active');
});

await test('authentification renforcée : révocation refusée avec une connexion ancienne', async () => {
  const uid = (await auth.getUserByEmail('gestionnaire_licences@demo.test')).uid;
  const e = await refuse(appeler('revoquerLicence', { id: L.id, motif: 'Test' }, jetonAncien(uid, 'gestionnaire_licences@demo.test')), 'FAILED_PRECONDITION', /confirmez/);
  assert.equal(e.details?.code, 'reauthentification');
});

let R;
await test('remplacement : nouvelle clé, ancienne refusée, installations transférées sans interruption', async () => {
  R = await appeler('remplacerLicence', { id: L.id, motif: 'Clé divulguée (démo)' }, C.gestionnaire_licences);
  assert.notEqual(R.cle, L.cle);
  assert.equal((await activer(L.cle)).corps.code, 'licence_remplacee');
  const r = await client('synchroniser', { installation_id: I1.installation, evenements: [] }, I1.corps.jeton);
  assert.equal(r.statut, 200);
  assert.equal(lireCertificat(r.corps.certificat).licence_id, R.id);
  assert.equal((await db.doc(`licences/${R.id}`).get()).data().installations_actives, 2);
});

await test('désactivation d’une installation : synchronisation refusée, place libérée', async () => {
  await refuse(appeler('desactiverInstallation', { id: I1.installation, motif: 'Poste volé' }, C.commercial), 'PERMISSION_DENIED');
  await appeler('desactiverInstallation', { id: I1.installation, motif: 'Poste volé (démo)' }, C.support);
  const r = await client('synchroniser', { installation_id: I1.installation, evenements: [evt()] }, I1.corps.jeton);
  assert.equal(r.statut, 403);
  assert.equal(r.corps.code, 'installation_desactivee');
  assert.equal(lireCertificat(r.corps.certificat).statut, 'installation_desactivee');
  assert.equal((await db.doc(`licences/${R.id}`).get()).data().installations_actives, 1);
  assert.equal((await activer(R.cle, { installation: I1.installation, poste: I1.poste })).corps.code, 'installation_desactivee');
});

await test('révocation (connexion récente) : définitive', async () => {
  await appeler('revoquerLicence', { id: R.id, motif: 'Fin de contrat (démo)' }, C.gestionnaire_licences);
  assert.equal((await activer(R.cle)).corps.code, 'licence_revoquee');
  await refuse(appeler('reactiverLicence', { id: R.id }, S), 'FAILED_PRECONDITION');
  await refuse(appeler('renouvelerLicence', { id: R.id, expire_le: dans(500) }, S), 'FAILED_PRECONDITION');
});

await test('versions : publication, mise à jour proposée puis obligatoire, ordre des versions contrôlé', async () => {
  const l = await appeler('creerLicence', { produit_id: 'gestschool', client_id: client2, type: 'annuelle', expire_le: dans(200) }, S);
  const i = await activer(l.cle, { version: '4.1.0' });
  const v = { produit_id: 'gestschool', notes: 'Corrections (démo)', fichier: 'GEST-SCHOOL-4.2.0-installation.exe', sha512: 'a'.repeat(88), taille: 120000000 };
  await refuse(appeler('publierVersion', { ...v, version: '4.2.0' }, C.gestionnaire_licences), 'PERMISSION_DENIED');
  await appeler('publierVersion', { ...v, version: '4.2.0' }, S);
  let r = (await client('synchroniser', { installation_id: i.installation, version_app: '4.1.0', evenements: [] }, i.corps.jeton)).corps.versions;
  assert.equal(r.disponible, true); assert.equal(r.obligatoire, false); assert.equal(r.derniere, '4.2.0'); assert.equal(r.sha512, v.sha512);
  await refuse(appeler('publierVersion', { ...v, version: '4.1.5' }, S), 'FAILED_PRECONDITION');
  await appeler('publierVersion', { ...v, version: '4.3.0', obligatoire: true, fichier: 'GEST-SCHOOL-4.3.0-installation.exe' }, S);
  r = (await client('synchroniser', { installation_id: i.installation, version_app: '4.1.0', evenements: [] }, i.corps.jeton)).corps.versions;
  assert.equal(r.obligatoire, true); assert.equal(r.minimale, '4.3.0');
  await appeler('executerMaintenance', {}, S);
  assert.ok((await db.collection('alertes').where('type', '==', 'version_obsolete').where('cible_id', '==', i.installation).get()).size === 1);
  await appeler('retirerVersion', { id: 'gestschool_4-3-0', motif: 'Défaut (démo)' }, S);
  assert.equal((await db.doc('produits/gestschool').get()).data().derniere_version, '4.2.0');
});

await test('paiements : enregistrés par le commercial, annulation tracée, refus au support', async () => {
  const p = await appeler('enregistrerPaiement', { client_id: clientId, montant: 1250000, devise: 'GNF', date: dans(0), mode: 'mobile_money', reference: '[DÉMO] OM-1' }, C.commercial);
  await refuse(appeler('enregistrerPaiement', { client_id: clientId, montant: 10, date: dans(0), mode: 'especes' }, C.support), 'PERMISSION_DENIED');
  await refuse(appeler('enregistrerPaiement', { client_id: clientId, montant: -5, date: dans(0), mode: 'especes' }, C.commercial), 'INVALID_ARGUMENT');
  await appeler('annulerPaiement', { id: p.id, motif: 'Saisie en double (démo)' }, C.commercial);
  const d = (await db.doc(`paiements/${p.id}`).get()).data();
  assert.equal(d.statut, 'annule');
  assert.equal(d.montant, 1250000, 'le paiement annulé reste consultable');
});

await test('administrateurs : dernier super administrateur protégé, désactivation immédiate', async () => {
  const uidSuper = (await auth.getUserByEmail('proprietaire@demo.test')).uid;
  await refuse(appeler('modifierAdministrateur', { uid: uidSuper, actif: false }, S), 'FAILED_PRECONDITION', /au moins un super/);
  const uidLecture = (await auth.getUserByEmail('lecture@demo.test')).uid;
  await appeler('modifierAdministrateur', { uid: uidLecture, actif: false }, S);
  await refuse(appeler('journaliserConnexion', {}, C.lecture), 'PERMISSION_DENIED', /désactivé/);
});

await test('paramètres (action sensible) et conservation : purge des événements anciens', async () => {
  await refuse(appeler('modifierParametres', { retention_evenements_jours: 60 }, C.gestionnaire_licences), 'PERMISSION_DENIED');
  await appeler('modifierParametres', { retention_evenements_jours: 60 }, S);
  await db.doc('evenements/ancien-demo').set({ client_id: clientId, recu_le: Timestamp.fromMillis(Date.now() - 90 * 864e5), type: 'diagnostic' });
  const b = await appeler('executerMaintenance', {}, S);
  assert.ok(b.evenements_purges >= 1);
  assert.equal((await db.doc('evenements/ancien-demo').get()).exists, false);
});

await test('effacement des données d’un client : confirmation exigée, licences et paiements conservés', async () => {
  await refuse(appeler('effacerDonneesClient', { client_id: clientId, confirmation: 'oui' }, S), 'INVALID_ARGUMENT');
  const r = await appeler('effacerDonneesClient', { client_id: clientId, confirmation: 'EFFACER' }, S);
  assert.ok(r.evenements_supprimes >= 2);
  assert.equal((await db.collection('evenements').where('client_id', '==', clientId).get()).size, 0);
  assert.match((await db.doc(`clients/${clientId}`).get()).data().nom, /^Client effacé/);
  assert.ok((await db.collection('paiements').where('client_id', '==', clientId).get()).size >= 1);
});

await test('journal d’audit : chaque action tracée avec l’acteur, sans aucun secret', async () => {
  const j = await db.collection('journal').get();
  const actions = new Set(j.docs.map((d) => d.data().action));
  for (const a of ['plateforme.initialiser', 'administrateur.creer', 'licence.creer', 'licence.suspendre', 'licence.revoquer', 'licence.remplacer', 'installation.activation', 'installation.desactiver', 'version.publier', 'paiement.annuler', 'parametres.modifier', 'client.effacer_donnees']) {
    assert.ok(actions.has(a), `action non journalisée : ${a}`);
  }
  assert.ok(!JSON.stringify(j.docs.map((d) => d.data())).match(/cle_empreinte|jeton_empreinte|GS-[0-9A-Z]{5}-/), 'aucun secret dans le journal');
});

await test('historique d’un objet : accessible à tous les rôles, sans les entrées d’administration', async () => {
  const h = await appeler('historique', { cible_id: L.id }, C.commercial);
  assert.ok(h.length >= 4);
  assert.ok(h.every((e) => e.horodatage && e.action.startsWith('licence.')));
  const uidSuper = (await auth.getUserByEmail('proprietaire@demo.test')).uid;
  assert.equal((await appeler('historique', { cible_id: uidSuper }, C.support)).length, 0, 'entrées d’administration exclues');
});

bilan('Fonctions');

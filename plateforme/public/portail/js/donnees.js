// Données du portail : abonnements temps réel Firestore (lecture seule, filtrés par les règles selon le rôle),
// période d'analyse et indicateurs calculés à partir des données réelles uniquement.
import { collection, doc, onSnapshot, query, where, orderBy, limit, Timestamp } from './vendor/firebase-12.19.0.js';
import { db } from './firebase.js';
import { ms, comparerVersions } from './ui.js';

export const ROLES = {
  super_admin: 'Super administrateur', gestionnaire_licences: 'Gestionnaire des licences', commercial: 'Commercial',
  support: 'Support technique', lecture: 'Lecture seule (audit)'
};
// Miroir de functions/src/commun.js (affichage des actions ; le serveur reste seul juge)
const PERMISSIONS = {
  'clients.ecrire': ['super_admin', 'gestionnaire_licences', 'commercial'],
  'contrats.ecrire': ['super_admin', 'gestionnaire_licences', 'commercial'],
  'paiements.ecrire': ['super_admin', 'commercial'],
  'licences.ecrire': ['super_admin', 'gestionnaire_licences'],
  'licences.revoquer': ['super_admin', 'gestionnaire_licences'],
  'installations.gerer': ['super_admin', 'gestionnaire_licences', 'support'],
  'alertes.traiter': ['super_admin', 'gestionnaire_licences', 'support'],
  'produits.ecrire': ['super_admin'],
  'versions.publier': ['super_admin'],
  'administrateurs.gerer': ['super_admin'],
  'parametres.ecrire': ['super_admin'],
  'maintenance.executer': ['super_admin'],
  'donnees.supprimer': ['super_admin'],
  'paiements.lire': ['super_admin', 'commercial', 'lecture'],
  'evenements.lire': ['super_admin', 'gestionnaire_licences', 'support', 'lecture'],
  'journal.lire': ['super_admin', 'lecture'],
  'administrateurs.lire': ['super_admin']
};

export const S = {
  moi: null, // { uid, email, nom, role }
  produits: [], clients: [], contrats: [], licences: [], installations: [], versions: [], alertes: [], paiements: [],
  evenements: [], journal: [], administrateurs: [], parametres: {},
  periode: { du: Date.now() - 30 * 864e5, au: Date.now(), jours: 30 },
  pret: new Set()
};
export const peut = (permission) => !!S.moi && (PERMISSIONS[permission] || []).includes(S.moi.role);

const ecouteurs = new Set();
export const surChangement = (f) => { ecouteurs.add(f); return () => ecouteurs.delete(f); };
let programme = null;
// Données de base reçues (les indicateurs ne sont affichés qu'ensuite : jamais de « 0 » provisoire)
const ESSENTIELLES = ['produits', 'clients', 'contrats', 'licences', 'installations', 'versions', 'alertes', 'parametres'];
export const donneesPretes = () => ESSENTIELLES.every((n) => S.pret.has(n)) && (!peut('paiements.lire') || S.pret.has('paiements'));
const signaler = () => {
  clearTimeout(programme);
  programme = setTimeout(() => {
    document.body.dataset.donnees = S.moi && donneesPretes() ? 'pretes' : 'chargement';
    ecouteurs.forEach((f) => f());
  }, 60);
};

let desabonnements = [];
const avecId = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
function suivre(nom, q) {
  desabonnements.push(onSnapshot(q, (snap) => { S[nom] = avecId(snap); S.pret.add(nom); signaler(); }, (err) => { console.warn(nom, err.code); S.pret.add(nom); signaler(); }));
}

export function demarrer(moi) {
  arreter();
  S.moi = moi;
  for (const c of ['produits', 'clients', 'contrats', 'licences', 'installations', 'versions']) suivre(c, collection(db, c));
  suivre('alertes', query(collection(db, 'alertes'), orderBy('cree_le', 'desc'), limit(1000)));
  desabonnements.push(onSnapshot(doc(db, 'parametres/global'), (s) => { S.parametres = s.data() || {}; S.pret.add('parametres'); signaler(); }));
  if (peut('paiements.lire')) suivre('paiements', collection(db, 'paiements'));
  if (peut('administrateurs.lire')) suivre('administrateurs', collection(db, 'administrateurs'));
  abonnementsPeriode();
}

// Événements et journal : volumineux, chargés pour la période choisie seulement
let desabPeriode = [];
function abonnementsPeriode() {
  desabPeriode.forEach((f) => f());
  desabPeriode = [];
  const du = Timestamp.fromMillis(S.periode.du), au = Timestamp.fromMillis(S.periode.au + 864e5);
  if (peut('evenements.lire')) {
    desabPeriode.push(onSnapshot(query(collection(db, 'evenements'), where('recu_le', '>=', du), where('recu_le', '<', au), orderBy('recu_le', 'desc'), limit(2000)),
      (s) => { S.evenements = avecId(s); S.pret.add('evenements'); signaler(); }, () => { S.pret.add('evenements'); signaler(); }));
  }
  if (peut('journal.lire')) {
    desabPeriode.push(onSnapshot(query(collection(db, 'journal'), where('horodatage', '>=', du), where('horodatage', '<', au), orderBy('horodatage', 'desc'), limit(2000)),
      (s) => { S.journal = avecId(s); S.pret.add('journal'); signaler(); }, () => { S.pret.add('journal'); signaler(); }));
  }
}

export function definirPeriode(du, au) {
  S.periode = { du, au, jours: Math.max(1, Math.round((au - du) / 864e5)) };
  abonnementsPeriode();
  signaler();
}

export function arreter() {
  desabonnements.forEach((f) => f());
  desabPeriode.forEach((f) => f());
  desabonnements = []; desabPeriode = [];
  Object.assign(S, { moi: null, produits: [], clients: [], contrats: [], licences: [], installations: [], versions: [], alertes: [], paiements: [], evenements: [], journal: [], administrateurs: [], parametres: {} });
  S.pret.clear();
}

/* ── Calculs ── */
export const dansPeriode = (v) => { const t = ms(v); return t >= S.periode.du && t < S.periode.au + 864e5; };
export const produitNom = (id) => S.produits.find((p) => p.id === id)?.nom || id;
export const clientNom = (id) => S.clients.find((c) => c.id === id)?.nom || '—';

// Statut affiché d'une licence (l'expiration se déduit de la date)
export function statutLicence(l) {
  if (l.statut === 'active' && l.expire_le && ms(l.expire_le) < Date.now()) return 'expiree';
  return l.statut;
}
export const LIBELLE_STATUT_LICENCE = { active: ['Active', 'ok'], expiree: ['Expirée', 'ko'], suspendue: ['Suspendue', 'attente'], revoquee: ['Révoquée', 'ko'], remplacee: ['Remplacée', 'neutre'] };

// Activité des installations : « récente » = synchronisée dans le délai paramétré. Ce n'est PAS une connexion en
// temps réel : une installation ne contacte le serveur que périodiquement (toutes les 15 min environ si en ligne).
export const heuresActivite = () => S.parametres.activite_recente_heures || 72;
export function activiteInstallation(i) {
  if (i.statut !== 'active') return 'inactive';
  const t = ms(i.derniere_synchro);
  if (!t) return 'jamais';
  return Date.now() - t <= heuresActivite() * 3600e3 ? 'recente' : 'silencieuse';
}
export const LIBELLE_ACTIVITE = { recente: ['Active récemment', 'ok'], silencieuse: ['Sans contact récent', 'attente'], jamais: ['Jamais synchronisée', 'neutre'], inactive: ['Désactivée', 'neutre'] };

export function versionObsolete(i) {
  const p = S.produits.find((x) => x.id === i.produit_id);
  if (!p || !i.version_app) return null;
  if (p.version_minimale_supportee && comparerVersions(i.version_app, p.version_minimale_supportee) < 0) return 'non_supportee';
  if (p.derniere_version && comparerVersions(i.version_app, p.derniere_version) < 0) return 'ancienne';
  return null;
}

export function indicateurs() {
  const maintenant = Date.now();
  const echeance = (S.parametres.expiration_alerte_jours || 30) * 864e5;
  const lic = S.licences.map((l) => ({ ...l, s: statutLicence(l) }));
  const actives = S.installations.filter((i) => i.statut === 'active');
  const paiementsPeriode = S.paiements.filter((p) => p.statut === 'valide' && dansPeriode(p.date));
  const revenus = {};
  paiementsPeriode.forEach((p) => { revenus[p.devise] = (revenus[p.devise] || 0) + p.montant; });
  return {
    clients: S.clients.filter((c) => c.statut !== 'archive' && c.statut !== 'prospect').length,
    prospects: S.clients.filter((c) => c.statut === 'prospect').length,
    licences_actives: lic.filter((l) => l.s === 'active').length,
    licences_expirees: lic.filter((l) => l.s === 'expiree').length,
    licences_suspendues: lic.filter((l) => l.s === 'suspendue').length,
    renouvellements: lic.filter((l) => l.s === 'active' && l.expire_le && ms(l.expire_le) - maintenant < echeance).length
      + S.contrats.filter((c) => c.statut === 'actif' && ms(c.fin) - maintenant < echeance).length,
    installations_recentes: actives.filter((i) => activiteInstallation(i) === 'recente').length,
    installations_silencieuses: actives.filter((i) => ['silencieuse', 'jamais'].includes(activiteInstallation(i))).length,
    installations_actives: actives.length,
    versions_obsoletes: actives.filter((i) => versionObsolete(i)).length,
    erreurs_synchro: actives.filter((i) => (i.etat_technique?.echecs_synchro || 0) > 0).length,
    erreurs_periode: S.evenements.filter((e) => ['erreur', 'critique'].includes(e.niveau)).length,
    alertes_ouvertes: S.alertes.filter((a) => a.statut === 'ouverte').length,
    revenus, nb_paiements: paiementsPeriode.length
  };
}

// Regroupement par mois (AAAA-MM) sur la période
export function parMois(elements, champDate, valeur = () => 1) {
  const mois = [];
  const d = new Date(S.periode.du); d.setDate(1);
  while (d.getTime() <= S.periode.au) { mois.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); d.setMonth(d.getMonth() + 1); }
  const somme = Object.fromEntries(mois.map((m) => [m, 0]));
  elements.forEach((x) => { const t = new Date(ms(x[champDate])); const k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; if (k in somme) somme[k] += valeur(x); });
  return mois.map((m) => ({ cle: m, libelle: new Date(`${m}-01T00:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }), court: new Date(`${m}-01T00:00:00`).toLocaleDateString('fr-FR', { month: 'short' }), valeur: somme[m] }));
}
export function parJour(elements, champDate, filtre = () => true) {
  const jours = [];
  for (let t = new Date(new Date(S.periode.du).toDateString()).getTime(); t <= S.periode.au; t += 864e5) jours.push(t);
  return jours.map((t) => ({
    libelle: new Date(t).toLocaleDateString('fr-FR'), court: new Date(t).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
    valeur: elements.filter((x) => filtre(x) && ms(x[champDate]) >= t && ms(x[champDate]) < t + 864e5).length
  }));
}

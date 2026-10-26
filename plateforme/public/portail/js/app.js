// Portail KJS GROUP : connexion, menu selon le rôle, navigation, recherche globale, période d'analyse.
import { signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail, sendEmailVerification } from './vendor/firebase-12.19.0.js';
import { auth, appeler, LOCAL } from './firebase.js';
import { $, $$, esc, notifier, iso, fermerFenetre } from './ui.js';
import { S, ROLES, demarrer, arreter, surChangement, definirPeriode, peut } from './donnees.js';

const PAGES = [
  { id: 'tableau', titre: 'Tableau de bord', icone: '▦', module: './pages/tableau.js' },
  { id: 'clients', titre: 'Clients et établissements', icone: '🏫', module: './pages/clients.js' },
  { id: 'produits', titre: 'Produits', icone: '📦', module: './pages/produits.js' },
  { id: 'licences', titre: 'Licences', icone: '🔑', module: './pages/licences.js' },
  { id: 'installations', titre: 'Installations', icone: '💻', module: './pages/installations.js' },
  { id: 'synchro', titre: 'Connexions et synchronisations', icone: '⟳', module: './pages/synchro.js', droit: 'evenements.lire' },
  { id: 'versions', titre: 'Versions et publications', icone: '⬆', module: './pages/versions.js' },
  { id: 'alertes', titre: 'Centre d’alertes', icone: '⚠', module: './pages/alertes.js', compteur: () => S.alertes.filter((a) => a.statut === 'ouverte').length },
  { id: 'journal', titre: 'Historique des opérations', icone: '☰', module: './pages/journal.js', droit: 'journal.lire' },
  { id: 'contrats', titre: 'Contrats et renouvellements', icone: '📄', module: './pages/contrats.js' },
  { id: 'statistiques', titre: 'Statistiques commerciales', icone: '📈', module: './pages/statistiques.js', droit: 'paiements.lire' },
  { id: 'securite', titre: 'Sécurité et administrateurs', icone: '🛡', module: './pages/securite.js' }
];

/* ── Thème ── */
const themeEnregistre = (() => { try { return localStorage.getItem('portail-theme'); } catch { return null; } })();
if (themeEnregistre) document.documentElement.dataset.theme = themeEnregistre;
$('#btn-theme').onclick = () => {
  const sombre = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = sombre ? 'light' : 'dark';
  try { localStorage.setItem('portail-theme', document.documentElement.dataset.theme); } catch { /* sans mémoire */ }
};
$('#badge-env').hidden = !LOCAL;

/* ── Connexion ── */
const message = (t) => { $('#connexion-message').textContent = t; };
$('#form-connexion').onsubmit = async (e) => {
  e.preventDefault();
  message('');
  $('#connexion-initialiser').hidden = true;
  const f = e.target;
  try {
    await signInWithEmailAndPassword(auth, f.email.value.trim(), f.mdp.value);
  } catch (err) {
    message(['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(err.code) ? 'Identifiants incorrects.' : err.code === 'auth/too-many-requests' ? 'Trop de tentatives : réessayez plus tard.' : 'Connexion impossible.');
  }
};
$('#mdp-oublie').onclick = async () => {
  const email = $('#form-connexion').email.value.trim();
  if (!email) { message('Saisissez votre adresse e-mail, puis cliquez sur « Mot de passe oublié ».'); return; }
  try { await sendPasswordResetEmail(auth, email); } catch { /* même message : on ne révèle pas l'existence du compte */ }
  message('');
  notifier('Si ce compte existe, un e-mail de réinitialisation a été envoyé.', 'ok');
};
$('#btn-initialiser').onclick = async () => {
  try {
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true); // jeton à jour (adresse vérifiée)
    await appeler('initialiserPlateforme', {});
    notifier('Plateforme initialisée : vous êtes super administrateur.', 'ok');
    await ouvrirSession(auth.currentUser);
  } catch (e) { message(e.message); }
};
// Première mise en service : l'adresse du futur super administrateur doit être vérifiée
$('#btn-verifier-email').onclick = async () => {
  try {
    await auth.currentUser.reload();
    if (auth.currentUser.emailVerified) { message('Adresse déjà vérifiée : cliquez sur « Initialiser la plateforme ».'); return; }
    await sendEmailVerification(auth.currentUser);
    notifier('E-mail de vérification envoyé : ouvrez le lien reçu, puis reconnectez-vous et initialisez la plateforme.', 'ok');
  } catch (e) { message(e.code === 'auth/too-many-requests' ? 'Trop de demandes : réessayez plus tard.' : 'Envoi impossible.'); }
};
$('#btn-deconnexion').onclick = () => signOut(auth);

async function ouvrirSession(utilisateur) {
  try {
    const r = await appeler('journaliserConnexion', {});
    const nom = utilisateur.displayName || utilisateur.email;
    S.moi = { uid: utilisateur.uid, email: utilisateur.email, nom, role: r.role };
    demarrer(S.moi);
    $('#moi-nom').textContent = nom;
    $('#moi-role').textContent = ROLES[r.role] || r.role;
    $('#ecran-connexion').hidden = true;
    $('#app').hidden = false;
    construireMenu();
    naviguer();
  } catch (e) {
    $('#app').hidden = true;
    $('#ecran-connexion').hidden = false;
    message(e.message);
    $('#connexion-initialiser').hidden = !/inexistant/.test(e.message);
    if (!/inexistant/.test(e.message)) await signOut(auth);
  }
}

onAuthStateChanged(auth, async (u) => {
  $('#chargement').hidden = true;
  if (!u) {
    arreter();
    fermerFenetre();
    $('#app').hidden = true;
    $('#ecran-connexion').hidden = false;
    return;
  }
  await ouvrirSession(u);
});

/* ── Menu et navigation ── */
const pagesAutorisees = () => PAGES.filter((p) => !p.droit || peut(p.droit));
function construireMenu() {
  $('#menu').innerHTML = pagesAutorisees().map((p) => `<a href="#/${p.id}" data-page="${p.id}"><span aria-hidden="true">${p.icone}</span>${esc(p.titre)}${p.compteur ? '<span class="compteur" data-compteur hidden></span>' : ''}</a>`).join('');
}
function majCompteurs() {
  for (const p of PAGES.filter((x) => x.compteur)) {
    const el = $(`#menu a[data-page="${p.id}"] [data-compteur]`);
    if (!el) continue;
    const n = p.compteur();
    el.textContent = n;
    el.hidden = !n;
  }
}

let pageCourante = null;
async function naviguer() {
  if (!S.moi) return;
  const [id, ...params] = (location.hash.replace(/^#\/?/, '') || 'tableau').split('/');
  const page = pagesAutorisees().find((p) => p.id === id) || pagesAutorisees()[0];
  $$('#menu a').forEach((a) => a.classList.toggle('actif', a.dataset.page === page.id));
  $('#barre').classList.remove('ouverte');
  const m = await import(page.module);
  pageCourante = { m, params: params.map(decodeURIComponent), id: page.id };
  document.title = `${page.titre} — Portail KJS GROUP`;
  rendrePage();
  $('#page').focus({ preventScroll: true });
}
function rendrePage() {
  if (!pageCourante) return;
  const conteneur = $('#page');
  // Les fenêtres ouvertes et la saisie en cours ne sont pas interrompues par les mises à jour temps réel
  if (!$('#fenetre').hidden && pageCourante.rendu) return;
  pageCourante.m.rendre(conteneur, pageCourante.params);
  pageCourante.rendu = true;
}
window.addEventListener('hashchange', naviguer);
surChangement(() => { majCompteurs(); if (pageCourante?.m.temps_reel !== false) rendrePage(); });
$('#btn-menu').onclick = () => $('#barre').classList.toggle('ouverte');

/* ── Période d'analyse ── */
const choix = $('#periode-choix');
function appliquerPeriode() {
  if (choix.value === 'perso') {
    $('#periode-perso').hidden = false;
    const du = Date.parse($('#periode-du').value), au = Date.parse($('#periode-au').value);
    if (du && au && au >= du) definirPeriode(du, au);
    return;
  }
  $('#periode-perso').hidden = true;
  const jours = Number(choix.value);
  definirPeriode(Date.now() - jours * 864e5, Date.now());
}
choix.onchange = appliquerPeriode;
$('#periode-du').value = iso(Date.now() - 30 * 864e5);
$('#periode-au').value = iso(Date.now());
$('#periode-du').onchange = appliquerPeriode;
$('#periode-au').onchange = appliquerPeriode;

/* ── Recherche globale ── */
const champ = $('#recherche-globale'), boite = $('#resultats-recherche');
champ.addEventListener('input', () => {
  const q = champ.value.trim().toLowerCase();
  if (q.length < 2) { boite.hidden = true; return; }
  const r = [];
  const cherche = (...v) => v.some((x) => String(x || '').toLowerCase().includes(q));
  S.clients.filter((c) => cherche(c.nom, c.ville, c.contact_nom, c.contact_email, c.id)).slice(0, 6).forEach((c) => r.push(['Client', c.nom, c.ville || '', `#/clients/${c.id}`]));
  S.licences.filter((l) => cherche(l.cle_apercu, l.client_nom, l.id)).slice(0, 6).forEach((l) => r.push(['Licence', l.cle_apercu, l.client_nom, `#/licences/${l.id}`]));
  S.installations.filter((i) => cherche(i.poste_nom, i.id, i.client_nom)).slice(0, 6).forEach((i) => r.push(['Installation', i.poste_nom || i.id, i.client_nom, `#/installations/${i.id}`]));
  S.contrats.filter((c) => cherche(c.reference)).slice(0, 4).forEach((c) => r.push(['Contrat', c.reference, '', `#/contrats/${c.id}`]));
  S.produits.filter((p) => cherche(p.nom, p.id)).forEach((p) => r.push(['Produit', p.nom, p.id, '#/produits']));
  boite.innerHTML = r.length ? r.map(([t, n, d, h]) => `<button type="button" data-h="${esc(h)}"><strong>${esc(n)}</strong><small>${esc(t)}${d ? ` · ${esc(d)}` : ''}</small></button>`).join('') : '<p class="vide">Aucun résultat</p>';
  boite.hidden = false;
  $$('button', boite).forEach((b) => { b.onclick = () => { location.hash = b.dataset.h; boite.hidden = true; champ.value = ''; }; });
});
champ.addEventListener('keydown', (e) => { if (e.key === 'Escape') boite.hidden = true; if (e.key === 'ArrowDown') $('button', boite)?.focus(); });
document.addEventListener('click', (e) => { if (!e.target.closest('.recherche')) boite.hidden = true; });

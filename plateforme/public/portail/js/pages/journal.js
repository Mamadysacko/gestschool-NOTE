// Historique des opérations (journal d'audit) : connexions, créations, modifications, activations, publications.
// Écrit uniquement par les fonctions serveur ; lecture réservée aux super administrateurs et au rôle d'audit.
import { $, esc, dateHeure, tableau } from '../ui.js';
import { S, ROLES } from '../donnees.js';

const resume = (o) => (o && Object.keys(o).length ? Object.entries(o).map(([k, v]) => `${k} : ${typeof v === 'object' && v ? (v.seconds ? new Date(v.seconds * 1000).toLocaleDateString('fr-FR') : JSON.stringify(v)) : v}`).join(' · ') : '');

export function rendre(c) {
  const actions = [...new Set(S.journal.map((e) => e.action))].sort();
  c.innerHTML = `<div class="titre-page"><div><h1>Historique des opérations</h1><p>${S.journal.length} opération(s) sur la période choisie · journal non modifiable depuis le portail</p></div></div><div class="carte" id="t"></div>`;
  tableau($('#t', c), {
    cle: 'journal', exporter: 'journal-audit', lignes: () => S.journal, parPage: 25,
    filtres: [
      { libelle: 'Action', options: actions.map((a) => [a, a]), test: (x, v) => x.action === v },
      { libelle: 'Famille', options: [['portail', 'Connexions'], ['licence', 'Licences'], ['installation', 'Installations'], ['client', 'Clients'], ['contrat', 'Contrats'], ['paiement', 'Paiements'], ['version', 'Versions'], ['administrateur', 'Administrateurs'], ['parametres', 'Paramètres']], test: (x, v) => x.action.startsWith(v) }
    ],
    colonnes: [
      { titre: 'Date', valeur: (e) => dateHeure(e.horodatage), tri: (e) => e.horodatage?.toMillis?.() || 0 },
      { titre: 'Acteur', valeur: (e) => e.acteur, html: (e) => `${esc(e.acteur)}${e.acteur_role ? `<br><small class="note">${esc(ROLES[e.acteur_role] || e.acteur_role)}</small>` : ''}` },
      { titre: 'Action', valeur: (e) => e.action, html: (e) => `<strong>${esc(e.action)}</strong>` },
      { titre: 'Objet', valeur: (e) => `${e.cible_type || ''} ${e.cible_id || ''}`, html: (e) => `${esc(e.cible_type || '')}<br><small class="mono">${esc((e.cible_id || '').slice(0, 20))}</small>` },
      { titre: 'Avant', valeur: (e) => resume(e.avant) },
      { titre: 'Après / détails', valeur: (e) => [resume(e.apres), resume(e.details)].filter(Boolean).join(' · ') },
      { titre: 'Adresse IP', valeur: (e) => e.ip || '' }
    ]
  });
}

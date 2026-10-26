// Centre d'alertes : expirations, contrats, installations silencieuses, versions obsolètes, activations refusées,
// erreurs critiques, échecs de mise à jour. Les alertes sont produites par le serveur (maintenance quotidienne et
// événements) ; elles se traitent ici.
import { $, esc, dateHeure, pastille, tableau } from '../ui.js';
import { S, peut } from '../donnees.js';
import { soumettre, executer } from '../actions.js';

const TYPES = {
  licence_expiree: 'Licence expirée', expiration_proche: 'Expiration proche', contrat_a_renouveler: 'Contrat à renouveler', contrat_echu: 'Contrat échu',
  installation_silencieuse: 'Installation silencieuse', version_obsolete: 'Version obsolète', limite_installations: 'Limite d’installations',
  activation_incompatible: 'Activation incompatible', erreur_critique: 'Erreur critique', mise_a_jour_echec: 'Échec de mise à jour'
};
const GRAVITE = { haute: ['Haute', 'ko'], moyenne: ['Moyenne', 'attente'], basse: ['Basse', 'neutre'] };
const lien = (a) => ({ licence: `#/licences/${a.cible_id}`, installation: `#/installations/${a.cible_id}`, contrat: `#/contrats/${a.cible_id}` }[a.cible_type] || '');

export function rendre(c) {
  const ouvertes = S.alertes.filter((a) => a.statut === 'ouverte');
  c.innerHTML = `<div class="titre-page"><div><h1>Centre d’alertes</h1><p>${ouvertes.length} alerte(s) ouverte(s) · ${ouvertes.filter((a) => a.gravite === 'haute').length} de gravité haute</p></div>
    <div class="actions">${peut('maintenance.executer') ? '<button class="btn" id="maintenance">Lancer la vérification maintenant</button>' : ''}</div></div><div class="carte" id="t"></div>`;
  $('#maintenance', c)?.addEventListener('click', async () => {
    try { const b = await executer('executerMaintenance', {}); (await import('../ui.js')).notifier(`${b.alertes_creees} nouvelle(s) alerte(s), ${b.evenements_purges} événement(s) purgé(s).`, 'ok'); }
    catch (e) { (await import('../ui.js')).notifier(e.message, 'ko'); }
  });
  tableau($('#t', c), {
    cle: 'alertes', exporter: 'alertes', lignes: () => S.alertes,
    filtres: [
      { libelle: 'Statut', options: [['ouverte', 'Ouverte'], ['resolue', 'Résolue'], ['ignoree', 'Ignorée']], test: (x, v) => x.statut === v },
      { libelle: 'Gravité', options: Object.entries(GRAVITE).map(([k, [l]]) => [k, l]), test: (x, v) => x.gravite === v },
      { libelle: 'Type', options: Object.entries(TYPES), test: (x, v) => x.type === v }
    ],
    surClic: peut('alertes.traiter') ? (a) => {
      if (a.statut !== 'ouverte') { if (lien(a)) location.hash = lien(a); return; }
      soumettre('Traiter l’alerte', [
        { nom: 'statut', libelle: 'Décision', type: 'select', options: [['resolue', 'Résolue'], ['ignoree', 'Ignorée (sans suite)']] },
        { nom: 'commentaire', libelle: 'Commentaire', type: 'textarea' }
      ], 'traiterAlerte', (v) => ({ id: a.id, ...v }), { avertissement: esc(a.message) + (lien(a) ? ` — <a href="${lien(a)}">ouvrir l’élément concerné</a>` : ''), succes: 'Alerte traitée.' });
    } : (a) => { if (lien(a)) location.hash = lien(a); },
    colonnes: [
      { titre: 'Date', valeur: (a) => dateHeure(a.cree_le), tri: (a) => a.cree_le?.toMillis?.() || 0 },
      { titre: 'Gravité', valeur: (a) => GRAVITE[a.gravite]?.[0], tri: (a) => ({ haute: 0, moyenne: 1, basse: 2 }[a.gravite]), html: (a) => pastille(...(GRAVITE[a.gravite] || [a.gravite])) },
      { titre: 'Type', valeur: (a) => TYPES[a.type] || a.type },
      { titre: 'Message', valeur: (a) => a.message },
      { titre: 'Statut', valeur: (a) => a.statut, html: (a) => (a.statut === 'ouverte' ? pastille('Ouverte', 'ko') : pastille(a.statut === 'resolue' ? 'Résolue' : 'Ignorée', 'neutre') + (a.traitee_par ? `<br><small class="note">${esc(a.traitee_par)}</small>` : '')) }
    ]
  });
  // Par défaut : alertes ouvertes
  const s = $('[data-f="0"]', c);
  if (!s.value && !c.dataset.init) { s.value = 'ouverte'; s.dispatchEvent(new Event('change')); }
  c.dataset.init = '1';
}

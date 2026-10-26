// Installations : postes activés, version, dernière synchronisation, état technique, désactivation/réactivation.
import { $, esc, dateHeure, depuis, pastille, tableau, confirmer, comparerVersions } from '../ui.js';
import { S, peut, activiteInstallation, LIBELLE_ACTIVITE, versionObsolete, produitNom, heuresActivite } from '../donnees.js';
import { executer } from '../actions.js';

const STATUTS = { active: ['Active', 'ok'], desactivee: ['Désactivée', 'ko'], remplacee: ['Remplacée (réinstallation)', 'neutre'] };

export function rendre(c, params) {
  if (params[0] && params[0] !== 'filtre') return fiche(c, params[0]);
  c.innerHTML = `<div class="titre-page"><div><h1>Installations</h1><p>${S.installations.filter((i) => i.statut === 'active').length} active(s) · « Active récemment » = synchronisée depuis moins de ${heuresActivite()} h</p></div></div><div class="carte" id="t"></div>`;
  const versions = [...new Set(S.installations.map((i) => i.version_app).filter(Boolean))].sort(comparerVersions);
  tableau($('#t', c), {
    cle: 'installations', exporter: 'installations', lignes: () => S.installations, surClic: (x) => { location.hash = `#/installations/${x.id}`; },
    filtres: [
      { libelle: 'Statut', options: Object.entries(STATUTS).map(([k, [l]]) => [k, l]), test: (x, v) => x.statut === v },
      { libelle: 'Activité', options: Object.entries(LIBELLE_ACTIVITE).map(([k, [l]]) => [k, l]), test: (x, v) => activiteInstallation(x) === v },
      { libelle: 'Version', options: [['obsolete', 'Obsolètes'], ...versions.map((v) => [v, `v${v}`])], test: (x, v) => (v === 'obsolete' ? !!versionObsolete(x) && x.statut === 'active' : x.version_app === v) },
      { libelle: 'Produit', options: S.produits.map((p) => [p.id, p.nom]), test: (x, v) => x.produit_id === v }
    ],
    colonnes: [
      { titre: 'Poste', valeur: (x) => x.poste_nom || x.id.slice(0, 8), html: (x) => `<strong>${esc(x.poste_nom || x.id.slice(0, 8))}</strong><br><small class="note">${esc(x.systeme || '')}</small>` },
      { titre: 'Client', valeur: (x) => x.client_nom },
      { titre: 'Produit', valeur: (x) => produitNom(x.produit_id) },
      { titre: 'Version', valeur: (x) => x.version_app, tri: (x) => (x.version_app || '0').split('.').map((n) => n.padStart(4, '0')).join('.'), html: (x) => `v${esc(x.version_app)} ${versionObsolete(x) === 'non_supportee' ? pastille('non supportée', 'ko') : versionObsolete(x) ? pastille('ancienne', 'attente') : ''}` },
      { titre: 'Dernière synchronisation', valeur: (x) => dateHeure(x.derniere_synchro), tri: (x) => x.derniere_synchro?.toMillis?.() || 0, html: (x) => `${esc(depuis(x.derniere_synchro))}<br><small class="note">${esc(dateHeure(x.derniere_synchro))}</small>` },
      { titre: 'Activité', valeur: (x) => LIBELLE_ACTIVITE[activiteInstallation(x)][0], html: (x) => pastille(...LIBELLE_ACTIVITE[activiteInstallation(x)]) },
      { titre: 'Statut', valeur: (x) => STATUTS[x.statut]?.[0] || x.statut, html: (x) => pastille(...(STATUTS[x.statut] || [x.statut])) }
    ]
  });
  if (params[0] === 'filtre' && params[1] === 'obsolete') { const s = $('[data-f="2"]', c); s.value = 'obsolete'; s.dispatchEvent(new Event('change')); }
}

function fiche(c, id) {
  const i = S.installations.find((x) => x.id === id);
  if (!i) { c.innerHTML = '<p class="vide">Installation introuvable (ou en cours de chargement).</p>'; return; }
  const l = S.licences.find((x) => x.id === i.licence_id);
  const et = i.etat_technique || {};
  const evts = S.evenements.filter((e) => e.installation_id === id).slice(0, 50);
  c.innerHTML = `<div class="titre-page"><div><a href="#/installations" class="note">← Installations</a><h1>${esc(i.poste_nom || 'Poste')}</h1><p>${esc(i.client_nom)} · ${esc(produitNom(i.produit_id))} v${esc(i.version_app)} ${pastille(...(STATUTS[i.statut] || [i.statut]))} ${pastille(...LIBELLE_ACTIVITE[activiteInstallation(i)])}</p></div>
    <div class="actions">${peut('installations.gerer') ? (i.statut === 'active' ? '<button class="btn danger" id="desactiver">Désactiver</button>' : '<button class="btn" id="reactiver">Réactiver</button>') : ''}</div></div>
    <div class="grille g2">
      <div class="carte"><h2>Installation</h2><dl class="fiche">
        <dt>Identifiant</dt><dd class="mono">${esc(i.id)}</dd>
        <dt>Licence</dt><dd>${l ? `<a href="#/licences/${esc(l.id)}" class="mono">${esc(l.cle_apercu)}</a>` : '—'}</dd>
        <dt>Première activation</dt><dd>${esc(dateHeure(i.premiere_activation))}</dd>
        <dt>Dernière activation</dt><dd>${esc(dateHeure(i.derniere_activation))}</dd>
        <dt>Dernière synchronisation</dt><dd>${esc(dateHeure(i.derniere_synchro))} (${esc(depuis(i.derniere_synchro))})</dd>
        <dt>Synchronisations</dt><dd>${i.nb_synchros || 0}</dd>
        <dt>Erreurs remontées</dt><dd>${i.nb_erreurs || 0}${i.derniere_erreur_le ? ` · dernière le ${esc(dateHeure(i.derniere_erreur_le))}` : ''}</dd>
        ${i.motif_statut ? `<dt>Motif du statut</dt><dd>${esc(i.motif_statut)}</dd>` : ''}</dl></div>
      <div class="carte"><h2>État technique (dernière synchronisation)</h2><dl class="fiche">
        <dt>Système</dt><dd>${esc(et.systeme || i.systeme || '—')} ${esc(et.arch || i.arch || '')}</dd>
        <dt>Mémoire</dt><dd>${et.memoire_mo ? `${et.memoire_mo} Mo` : '—'}</dd>
        <dt>Événements en attente</dt><dd>${et.file_attente ?? '—'}</dd>
        <dt>Échecs de synchronisation</dt><dd>${et.echecs_synchro ?? 0}</dd>
        <dt>Dernière erreur</dt><dd>${esc(et.derniere_erreur || '—')}</dd>
        <dt>Démarrages</dt><dd>${et.demarrages ?? '—'}</dd>
        ${Object.keys(i.usage || {}).length ? `<dt>Usage (accord du client)</dt><dd>${esc(Object.entries(i.usage).map(([k, v]) => `${k} : ${v}`).join(' · '))}</dd>` : ''}</dl></div>
      ${peut('evenements.lire') ? `<div class="carte" style="grid-column:1/-1"><h2>Événements de la période (${evts.length})</h2>${evts.length ? `<table><tbody>${evts.map((e) => `<tr><td>${esc(dateHeure(e.horodatage_client))}</td><td>${pastille(e.niveau, e.niveau === 'info' ? 'neutre' : e.niveau === 'avertissement' ? 'attente' : 'ko')}</td><td>${esc(e.type)}</td><td>${esc(e.message)}</td></tr>`).join('')}</tbody></table>` : '<p class="vide">Aucun événement sur la période.</p>'}</div>` : ''}
    </div>`;
  $('#desactiver', c)?.addEventListener('click', () => confirmer('Désactiver l’installation', 'Le poste ne pourra plus se synchroniser ni se réactiver avec cette licence ; la place est libérée. Réversible.', { motif: true, valider: 'Désactiver', envoyer: (v) => executer('desactiverInstallation', { id, ...v }, { succes: 'Installation désactivée.' }) }));
  $('#reactiver', c)?.addEventListener('click', () => confirmer('Réactiver l’installation', 'Le poste reprend une place sur la licence.', { valider: 'Réactiver', envoyer: () => executer('reactiverInstallation', { id }, { succes: 'Installation réactivée.' }) }));
}

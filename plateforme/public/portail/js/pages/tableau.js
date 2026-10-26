// Tableau de bord général : indicateurs calculés en direct à partir des données Firestore (aucune valeur fictive).
import { $, esc, nombre, montant, jour, ms, barres, anneau, courbe, comparerVersions, pastille } from '../ui.js';
import { S, peut, indicateurs, donneesPretes, statutLicence, LIBELLE_STATUT_LICENCE, heuresActivite, parMois, parJour } from '../donnees.js';

export function rendre(c) {
  if (!donneesPretes()) { c.innerHTML = '<div class="titre-page"><div><h1>Tableau de bord</h1><p>Chargement des données…</p></div></div>'; return; }
  const k = indicateurs();
  const h = heuresActivite();
  const revenus = Object.entries(k.revenus);
  const carte = (id, libelle, valeur, detail, lien, ton = '') => `<button class="kpi ${ton}" data-kpi="${id}" type="button" onclick="location.hash='${lien}'"><div class="libelle">${esc(libelle)}</div><div class="valeur">${valeur}</div><div class="detail">${esc(detail)}</div></button>`;
  c.innerHTML = `
    <div class="titre-page"><div><h1>Tableau de bord</h1><p>Données réelles de la plateforme · période : ${esc(jour(S.periode.du))} → ${esc(jour(S.periode.au))}</p></div></div>
    <div class="kpis">
      ${carte('clients', 'Clients', nombre(k.clients), `${k.prospects} prospect(s)`, '#/clients')}
      ${carte('licences_actives', 'Licences actives', nombre(k.licences_actives), `${k.licences_suspendues} suspendue(s)`, '#/licences/filtre/active', 'ok')}
      ${carte('licences_expirees', 'Licences expirées', nombre(k.licences_expirees), 'à renouveler ou clôturer', '#/licences/filtre/expiree', k.licences_expirees ? 'ko' : '')}
      ${carte('renouvellements', 'Renouvellements à venir', nombre(k.renouvellements), `licences et contrats < ${S.parametres.expiration_alerte_jours || 30} j`, '#/contrats', k.renouvellements ? 'attente' : '')}
      ${carte('installations_recentes', 'Installations actives récemment', nombre(k.installations_recentes), `synchronisées depuis moins de ${h} h`, '#/synchro', 'ok')}
      ${carte('installations_silencieuses', 'Installations sans contact', nombre(k.installations_silencieuses), `aucune synchronisation depuis ${h} h`, '#/synchro', k.installations_silencieuses ? 'attente' : '')}
      ${carte('versions_obsoletes', 'Versions obsolètes', nombre(k.versions_obsoletes), 'installations à mettre à jour', '#/installations/filtre/obsolete', k.versions_obsoletes ? 'attente' : '')}
      ${carte('erreurs_synchro', 'Erreurs de synchronisation', nombre(k.erreurs_synchro), peut('evenements.lire') ? `${k.erreurs_periode} erreur(s) remontée(s) sur la période` : 'installations signalant des échecs', '#/synchro', k.erreurs_synchro ? 'ko' : '')}
      ${peut('paiements.lire') ? carte('revenus', 'Revenus enregistrés', revenus.length ? revenus.map(([d, v]) => esc(montant(v, d))).join('<br>') : '0', `${k.nb_paiements} paiement(s) validé(s) sur la période`, '#/statistiques') : ''}
      ${carte('alertes', 'Alertes ouvertes', nombre(k.alertes_ouvertes), 'à traiter', '#/alertes', k.alertes_ouvertes ? 'ko' : '')}
    </div>
    <p class="note">« Active récemment » : l’installation a contacté le serveur dans les ${h} dernières heures (paramétrable). Les applications se synchronisent périodiquement lorsqu’elles sont en ligne : ce n’est pas une connexion en temps réel, et une installation hors ligne n’est jamais comptée comme connectée.</p>
    <div class="grille g2">
      ${peut('paiements.lire') ? '<div class="carte"><h2>Revenus enregistrés par mois</h2><div id="g-revenus"></div></div>' : ''}
      <div class="carte"><h2>Licences par statut</h2><div id="g-licences"></div></div>
      <div class="carte"><h2>Installations actives par version</h2><div id="g-versions"></div></div>
      ${peut('evenements.lire') ? '<div class="carte"><h2>Événements remontés par jour</h2><div id="g-evenements"></div></div>' : ''}
      <div class="carte"><h2>Alertes récentes <a href="#/alertes" class="note">Tout voir</a></h2><div id="l-alertes"></div></div>
      <div class="carte"><h2>Prochaines échéances <a href="#/contrats" class="note">Tout voir</a></h2><div id="l-echeances"></div></div>
    </div>`;

  if (peut('paiements.lire')) {
    const devise = Object.keys(k.revenus)[0] || 'GNF';
    barres($('#g-revenus', c), parMois(S.paiements.filter((p) => p.statut === 'valide' && p.devise === devise), 'date', (p) => p.montant), { format: (v) => montant(v, devise), surClic: () => { location.hash = '#/statistiques'; } });
  }
  const statuts = {};
  S.licences.forEach((l) => { const s = statutLicence(l); statuts[s] = (statuts[s] || 0) + 1; });
  const couleurs = { active: 'var(--ok)', expiree: 'var(--ko)', suspendue: 'var(--attente)', revoquee: 'var(--s4)', remplacee: 'var(--s6)' };
  anneau($('#g-licences', c), Object.entries(statuts).map(([s, n]) => ({ cle: s, libelle: LIBELLE_STATUT_LICENCE[s]?.[0] || s, valeur: n, couleur: couleurs[s] })), { surClic: (s) => { location.hash = `#/licences/filtre/${s}`; } });
  const parVersion = {};
  S.installations.filter((i) => i.statut === 'active').forEach((i) => { const v = i.version_app || '?'; parVersion[v] = (parVersion[v] || 0) + 1; });
  barres($('#g-versions', c), Object.entries(parVersion).sort((a, b) => comparerVersions(a[0], b[0])).map(([v, n]) => ({ libelle: `v${v}`, valeur: n, cle: v })), { couleur: 'var(--s3)', surClic: () => { location.hash = '#/installations'; } });
  if (peut('evenements.lire')) {
    courbe($('#g-evenements', c), [
      { nom: 'Tous les événements', points: parJour(S.evenements, 'recu_le') },
      { nom: 'Erreurs', couleur: 'var(--ko)', points: parJour(S.evenements, 'recu_le', (e) => ['erreur', 'critique'].includes(e.niveau)) }
    ]);
  }
  const alertes = S.alertes.filter((a) => a.statut === 'ouverte').slice(0, 6);
  $('#l-alertes', c).innerHTML = alertes.length ? `<div class="chronologie">${alertes.map((a) => `<div>${pastille(a.gravite, a.gravite === 'haute' ? 'ko' : a.gravite === 'moyenne' ? 'attente' : 'neutre')} ${esc(a.message)}<br><small>${esc(jour(a.cree_le))}</small></div>`).join('')}</div>` : '<p class="vide">Aucune alerte ouverte.</p>';
  const echeances = [
    ...S.licences.filter((l) => statutLicence(l) === 'active' && l.expire_le).map((l) => ({ t: ms(l.expire_le), txt: `Licence ${l.cle_apercu} — ${l.client_nom}`, h: `#/licences/${l.id}` })),
    ...S.contrats.filter((x) => x.statut === 'actif').map((x) => ({ t: ms(x.fin), txt: `Contrat ${x.reference}`, h: `#/contrats/${x.id}` }))
  ].filter((e) => e.t > Date.now()).sort((a, b) => a.t - b.t).slice(0, 6);
  $('#l-echeances', c).innerHTML = echeances.length ? `<div class="chronologie">${echeances.map((e) => `<div><a href="${e.h}">${esc(e.txt)}</a><br><small>${esc(jour(e.t))} · dans ${Math.ceil((e.t - Date.now()) / 864e5)} j</small></div>`).join('')}</div>` : '<p class="vide">Aucune échéance à venir.</p>';
}

// Connexions et synchronisations : contacts récents des installations, erreurs, flux des événements remontés.
import { $, esc, dateHeure, depuis, pastille, tableau, courbe } from '../ui.js';
import { S, activiteInstallation, LIBELLE_ACTIVITE, heuresActivite, parJour } from '../donnees.js';

export function rendre(c) {
  const actives = S.installations.filter((i) => i.statut === 'active');
  const compte = (a) => actives.filter((i) => activiteInstallation(i) === a).length;
  const enErreur = actives.filter((i) => (i.etat_technique?.echecs_synchro || 0) > 0 || (i.etat_technique?.file_attente || 0) > 500);
  c.innerHTML = `<div class="titre-page"><div><h1>Connexions et synchronisations</h1>
      <p>Les applications contactent le serveur périodiquement lorsqu’elles sont en ligne. « Active récemment » : dernier contact il y a moins de ${heuresActivite()} h. Aucune installation n’est présentée comme connectée en temps réel.</p></div></div>
    <div class="kpis">
      <div class="kpi ok"><div class="libelle">Actives récemment</div><div class="valeur">${compte('recente')}</div><div class="detail">contact < ${heuresActivite()} h</div></div>
      <div class="kpi attente"><div class="libelle">Sans contact récent</div><div class="valeur">${compte('silencieuse')}</div><div class="detail">hors ligne ou éteintes</div></div>
      <div class="kpi"><div class="libelle">Jamais synchronisées</div><div class="valeur">${compte('jamais')}</div><div class="detail">depuis l’activation</div></div>
      <div class="kpi ${enErreur.length ? 'ko' : ''}"><div class="libelle">En difficulté</div><div class="valeur">${enErreur.length}</div><div class="detail">échecs signalés ou file > 500</div></div>
    </div>
    <div class="carte"><h2>Synchronisations par jour (événements reçus)</h2><div id="g"></div></div>
    <div class="carte"><h2>Installations par dernier contact</h2><div id="t-inst"></div></div>
    <div class="carte"><h2>Événements reçus sur la période</h2><div id="t-evt"></div></div>`;
  courbe($('#g', c), [
    { nom: 'Synchronisations / démarrages', points: parJour(S.evenements, 'recu_le', (e) => ['demarrage', 'synchro', 'licence'].includes(e.type)) },
    { nom: 'Erreurs', couleur: 'var(--ko)', points: parJour(S.evenements, 'recu_le', (e) => ['erreur', 'critique'].includes(e.niveau)) }
  ]);
  tableau($('#t-inst', c), {
    cle: 'synchro-inst', exporter: 'synchronisations', lignes: () => actives, surClic: (x) => { location.hash = `#/installations/${x.id}`; },
    filtres: [{ libelle: 'Activité', options: Object.entries(LIBELLE_ACTIVITE).filter(([k]) => k !== 'inactive').map(([k, [l]]) => [k, l]), test: (x, v) => activiteInstallation(x) === v }],
    colonnes: [
      { titre: 'Poste', valeur: (x) => x.poste_nom || x.id.slice(0, 8) },
      { titre: 'Client', valeur: (x) => x.client_nom },
      { titre: 'Dernier contact', valeur: (x) => dateHeure(x.derniere_synchro), tri: (x) => x.derniere_synchro?.toMillis?.() || 0, html: (x) => `${esc(depuis(x.derniere_synchro))}<br><small class="note">${esc(dateHeure(x.derniere_synchro))}</small>` },
      { titre: 'En attente', valeur: (x) => x.etat_technique?.file_attente ?? 0 },
      { titre: 'Échecs', valeur: (x) => x.etat_technique?.echecs_synchro ?? 0, html: (x) => ((x.etat_technique?.echecs_synchro || 0) > 0 ? pastille(x.etat_technique.echecs_synchro, 'ko') : '0') },
      { titre: 'Dernière erreur', valeur: (x) => x.etat_technique?.derniere_erreur || '' },
      { titre: 'Activité', valeur: (x) => LIBELLE_ACTIVITE[activiteInstallation(x)][0], html: (x) => pastille(...LIBELLE_ACTIVITE[activiteInstallation(x)]) }
    ]
  });
  tableau($('#t-evt', c), {
    cle: 'synchro-evt', exporter: 'evenements', lignes: () => S.evenements, parPage: 20,
    filtres: [
      { libelle: 'Niveau', options: [['info', 'Information'], ['avertissement', 'Avertissement'], ['erreur', 'Erreur'], ['critique', 'Critique']], test: (x, v) => x.niveau === v },
      { libelle: 'Type', options: ['demarrage', 'arret', 'erreur', 'diagnostic', 'usage', 'mise_a_jour', 'licence', 'synchro', 'sauvegarde'].map((t) => [t, t]), test: (x, v) => x.type === v }
    ],
    colonnes: [
      { titre: 'Survenu le (poste)', valeur: (x) => dateHeure(x.horodatage_client), tri: (x) => x.horodatage_client?.toMillis?.() || 0, html: (x) => `${esc(dateHeure(x.horodatage_client))}${x.horloge_suspecte ? ' ' + pastille('horloge ?', 'attente') : ''}` },
      { titre: 'Reçu le', valeur: (x) => dateHeure(x.recu_le), tri: (x) => x.recu_le?.toMillis?.() || 0 },
      { titre: 'Client', valeur: (x) => S.installations.find((i) => i.id === x.installation_id)?.client_nom || '—' },
      { titre: 'Niveau', valeur: (x) => x.niveau, html: (x) => pastille(x.niveau, x.niveau === 'info' ? 'neutre' : x.niveau === 'avertissement' ? 'attente' : 'ko') },
      { titre: 'Type', valeur: (x) => x.type },
      { titre: 'Message', valeur: (x) => x.message },
      { titre: 'Version', valeur: (x) => x.version_app }
    ]
  });
}

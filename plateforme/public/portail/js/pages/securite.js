// Sécurité et administrateurs : comptes du portail et rôles, paramètres (politique hors ligne, activité récente,
// conservation, authentification renforcée), informations de sécurité.
import { $, esc, dateHeure, pastille, tableau, fenetre, fermerFenetre, notifier } from '../ui.js';
import { S, peut, ROLES } from '../donnees.js';
import { soumettre } from '../actions.js';

export function rendre(c) {
  const p = S.parametres;
  c.innerHTML = `<div class="titre-page"><div><h1>Sécurité et administrateurs</h1><p>Votre rôle : ${esc(ROLES[S.moi.role])}</p></div>
    <div class="actions">${peut('administrateurs.gerer') ? '<button class="btn primaire" id="nouvel-admin">Nouvel administrateur</button>' : ''}${peut('parametres.ecrire') ? '<button class="btn" id="parametres">Modifier les paramètres</button>' : ''}</div></div>
    ${peut('administrateurs.lire') ? '<div class="carte"><h2>Administrateurs du portail</h2><div id="t"></div></div>' : ''}
    <div class="grille g2">
      <div class="carte"><h2>Paramètres en vigueur</h2><dl class="fiche">
        <dt>Activité récente</dt><dd>synchronisation depuis moins de ${p.activite_recente_heures ?? 72} h</dd>
        <dt>Alerte d’inactivité</dt><dd>après ${p.inactivite_alerte_jours ?? 14} jour(s) sans synchronisation</dd>
        <dt>Politique hors ligne</dt><dd>${p.hors_ligne_jours ?? 30} jour(s) sans revalidation (sauf valeur propre à une licence)</dd>
        <dt>Licence invalide ou à revalider</dt><dd>${p.action_licence_invalide === 'bloquer' ? 'l’application est bloquée (données conservées)' : 'avertissement dans l’application, sans blocage'}</dd>
        <dt>Alerte de renouvellement</dt><dd>${p.expiration_alerte_jours ?? 30} jour(s) avant l’échéance</dd>
        <dt>Conservation des événements</dt><dd>${p.retention_evenements_jours ?? 180} jour(s)</dd>
        <dt>Conservation du journal</dt><dd>${p.retention_journal_jours ?? 1095} jour(s)</dd>
        <dt>Actions sensibles</dt><dd>mot de passe redemandé au-delà de ${p.reauthentification_minutes ?? 15} min${p.mfa_obligatoire ? ' · double authentification obligatoire' : ''}</dd></dl></div>
      <div class="carte"><h2>Protection des données</h2><ul class="note" style="margin:0;padding-left:1.1rem;display:grid;gap:.4rem">
        <li>Aucune écriture directe dans la base depuis le portail ou les applications : toute modification passe par une fonction serveur qui vérifie le rôle et la journalise.</li>
        <li>Les applications installées n’ont accès qu’à leur propre installation (jeton individuel) : un client ne peut ni lire ni modifier une autre licence.</li>
        <li>Les clés de licence et les jetons ne sont jamais stockés en clair (empreintes uniquement).</li>
        <li>Seules des métadonnées techniques sont reçues ; des statistiques d’usage globales uniquement si le contrat et l’établissement l’acceptent. Aucune donnée d’élève ni note.</li>
        <li>La désactivation d’un administrateur prend effet immédiatement.</li></ul></div>
    </div>`;
  if (peut('administrateurs.lire')) {
    tableau($('#t', c), {
      cle: 'admins', lignes: () => S.administrateurs, recherche: false,
      surClic: peut('administrateurs.gerer') ? (a) => soumettre(`Modifier ${a.email}`, [
        { nom: 'nom', libelle: 'Nom', requis: true, valeur: a.nom },
        { nom: 'role', libelle: 'Rôle', type: 'select', options: Object.entries(ROLES), valeur: a.role },
        { nom: 'actif', libelle: 'Compte actif', type: 'case', valeur: a.actif }
      ], 'modifierAdministrateur', (v) => ({ uid: a.id, ...v }), { succes: 'Administrateur mis à jour.' }) : null,
      colonnes: [
        { titre: 'Nom', valeur: (a) => a.nom },
        { titre: 'E-mail', valeur: (a) => a.email },
        { titre: 'Rôle', valeur: (a) => ROLES[a.role] || a.role },
        { titre: 'Dernière connexion', valeur: (a) => dateHeure(a.derniere_connexion), tri: (a) => a.derniere_connexion?.toMillis?.() || 0 },
        { titre: 'Statut', valeur: (a) => (a.actif ? 'Actif' : 'Désactivé'), html: (a) => (a.actif ? pastille('Actif', 'ok') : pastille('Désactivé', 'neutre')) }
      ]
    });
  }
  $('#nouvel-admin', c)?.addEventListener('click', async () => {
    const r = await soumettre('Nouvel administrateur', [
      { nom: 'email', libelle: 'E-mail', type: 'email', requis: true },
      { nom: 'nom', libelle: 'Nom complet', requis: true },
      { nom: 'role', libelle: 'Rôle', type: 'select', options: Object.entries(ROLES), valeur: 'lecture' }
    ], 'creerAdministrateur', (v) => v, { avertissement: 'Principe du moindre privilège : attribuez le rôle le plus limité suffisant.' });
    if (r?.lien_mot_de_passe) {
      const corps = fenetre('Compte créé', `<p>Transmettez ce lien à la personne (une seule fois, par un canal sûr) : elle y choisira elle-même son mot de passe.</p>
        <textarea readonly rows="4" id="lien">${esc(r.lien_mot_de_passe)}</textarea><div class="actions"><button class="btn primaire" id="copier">Copier le lien</button><button class="btn" id="ok">Terminé</button></div>`);
      $('#copier', corps).onclick = async () => { try { await navigator.clipboard.writeText(r.lien_mot_de_passe); notifier('Lien copié.', 'ok'); } catch { $('#lien', corps).select(); } };
      $('#ok', corps).onclick = fermerFenetre;
    }
  });
  $('#parametres', c)?.addEventListener('click', () => soumettre('Paramètres de la plateforme', [
    { nom: 'activite_recente_heures', libelle: 'Activité récente (heures)', type: 'number', min: 1, max: 720, valeur: p.activite_recente_heures ?? 72 },
    { nom: 'inactivite_alerte_jours', libelle: 'Alerte d’inactivité (jours)', type: 'number', min: 1, max: 365, valeur: p.inactivite_alerte_jours ?? 14 },
    { nom: 'hors_ligne_jours', libelle: 'Politique hors ligne par défaut (jours)', type: 'number', min: 0, max: 365, valeur: p.hors_ligne_jours ?? 30 },
    { nom: 'action_licence_invalide', libelle: 'Licence invalide ou à revalider', type: 'select', options: [['avertir', 'Avertir sans bloquer'], ['bloquer', 'Bloquer l’application (données conservées)']], valeur: p.action_licence_invalide || 'avertir' },
    { nom: 'expiration_alerte_jours', libelle: 'Alerte de renouvellement (jours)', type: 'number', min: 1, max: 180, valeur: p.expiration_alerte_jours ?? 30 },
    { nom: 'retention_evenements_jours', libelle: 'Conservation des événements (jours)', type: 'number', min: 30, max: 3650, valeur: p.retention_evenements_jours ?? 180 },
    { nom: 'retention_journal_jours', libelle: 'Conservation du journal (jours)', type: 'number', min: 365, max: 3650, valeur: p.retention_journal_jours ?? 1095 },
    { nom: 'reauthentification_minutes', libelle: 'Validité de la confirmation d’identité (minutes)', type: 'number', min: 1, max: 60, valeur: p.reauthentification_minutes ?? 15 },
    { nom: 'mfa_obligatoire', libelle: 'Exiger la double authentification pour les actions sensibles (Identity Platform requis)', type: 'case', valeur: p.mfa_obligatoire, plein: true }
  ], 'modifierParametres', (v) => v, { succes: 'Paramètres enregistrés.', avertissement: 'Action sensible, journalisée. Les applications appliquent la politique de licence à leur prochaine synchronisation.' }));
}

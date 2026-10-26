// Licences : génération (clé affichée une seule fois), renouvellement, suspension, réactivation, révocation,
// remplacement, modification, historique complet.
import { $, esc, jour, dateHeure, pastille, tableau, fenetre, fermerFenetre, ms, iso, notifier, confirmer } from '../ui.js';
import { S, peut, statutLicence, LIBELLE_STATUT_LICENCE, produitNom, activiteInstallation, LIBELLE_ACTIVITE } from '../donnees.js';
import { soumettre, executer } from '../actions.js';

const TYPES = [['annuelle', 'Annuelle'], ['pluriannuelle', 'Pluriannuelle'], ['abonnement', 'Abonnement'], ['essai', 'Essai'], ['perpetuelle', 'Perpétuelle']];
const libType = (t) => TYPES.find(([k]) => k === t)?.[1] || t;

function afficherCle(cle, titre = 'Clé de licence générée') {
  const corps = fenetre(titre, `<p class="avertissement">Cette clé n’est affichée qu’une seule fois : seule son empreinte est conservée. Copiez-la et transmettez-la au client par un canal sûr.</p>
    <div class="cle-affichee" id="cle">${esc(cle)}</div>
    <div class="actions"><button class="btn primaire" id="copier">Copier la clé</button><button class="btn" id="fermer">J’ai copié la clé</button></div>`);
  $('#copier', corps).onclick = async () => { try { await navigator.clipboard.writeText(cle); notifier('Clé copiée.', 'ok'); } catch { notifier('Copie impossible : sélectionnez la clé manuellement.', 'ko'); } };
  $('#fermer', corps).onclick = fermerFenetre;
}

export async function nouvelleLicence(clientId) {
  const r = await soumettre('Nouvelle licence', [
    { nom: 'client_id', libelle: 'Client', type: 'select', requis: true, options: S.clients.filter((x) => x.statut !== 'archive').map((x) => [x.id, x.nom]), valeur: clientId, plein: true },
    { nom: 'produit_id', libelle: 'Produit', type: 'select', requis: true, options: S.produits.filter((p) => p.actif !== false).map((p) => [p.id, p.nom]) },
    { nom: 'type', libelle: 'Type', type: 'select', options: TYPES, valeur: 'annuelle' },
    { nom: 'expire_le', libelle: 'Expiration (sauf perpétuelle)', type: 'date', valeur: iso(Date.now() + 365 * 864e5) },
    { nom: 'max_installations', libelle: 'Installations maximales', type: 'number', min: 1, max: 500, valeur: 1, requis: true },
    { nom: 'hors_ligne_jours', libelle: `Jours hors ligne autorisés (vide = ${S.parametres.hors_ligne_jours ?? 30})`, type: 'number', min: 0, max: 365 },
    { nom: 'contrat_id', libelle: 'Contrat (facultatif)', type: 'select', options: [['', '—'], ...S.contrats.map((k) => [k.id, `${k.reference} — ${S.clients.find((x) => x.id === k.client_id)?.nom || ''}`])] },
    { nom: 'notes', libelle: 'Notes', type: 'textarea' }
  ], 'creerLicence', (v) => ({ ...v, expire_le: v.type === 'perpetuelle' ? undefined : v.expire_le, contrat_id: v.contrat_id || undefined }));
  if (r?.cle) afficherCle(r.cle);
}

export function rendre(c, params) {
  if (params[0] && params[0] !== 'filtre') return fiche(c, params[0]);
  const filtreInitial = params[0] === 'filtre' ? params[1] : '';
  c.innerHTML = `<div class="titre-page"><div><h1>Licences</h1><p>${S.licences.length} licence(s) · la date d’expiration détermine automatiquement le statut « Expirée »</p></div>
    <div class="actions">${peut('licences.ecrire') ? '<button class="btn primaire" id="nouvelle">Nouvelle licence</button>' : ''}</div></div><div class="carte" id="t"></div>`;
  $('#nouvelle', c)?.addEventListener('click', () => nouvelleLicence());
  const statuts = Object.entries(LIBELLE_STATUT_LICENCE).map(([k, [l]]) => [k, l]);
  const echeance = (S.parametres.expiration_alerte_jours || 30) * 864e5;
  const t = tableau($('#t', c), {
    cle: 'licences', exporter: 'licences', lignes: () => S.licences, surClic: (x) => { location.hash = `#/licences/${x.id}`; },
    filtres: [
      { libelle: 'Statut', options: [...statuts, ['bientot', 'Expire bientôt']], test: (x, v) => (v === 'bientot' ? statutLicence(x) === 'active' && x.expire_le && ms(x.expire_le) - Date.now() < echeance : statutLicence(x) === v) },
      { libelle: 'Produit', options: S.produits.map((p) => [p.id, p.nom]), test: (x, v) => x.produit_id === v },
      { libelle: 'Type', options: TYPES, test: (x, v) => x.type === v }
    ],
    colonnes: [
      { titre: 'Clé', valeur: (x) => x.cle_apercu, html: (x) => `<span class="mono">${esc(x.cle_apercu)}</span>` },
      { titre: 'Client', valeur: (x) => x.client_nom },
      { titre: 'Produit', valeur: (x) => produitNom(x.produit_id) },
      { titre: 'Type', valeur: (x) => libType(x.type) },
      { titre: 'Installations', valeur: (x) => `${x.installations_actives || 0} / ${x.max_installations}`, tri: (x) => x.installations_actives || 0 },
      { titre: 'Expiration', valeur: (x) => (x.expire_le ? jour(x.expire_le) : 'Perpétuelle'), tri: (x) => ms(x.expire_le) || Infinity },
      { titre: 'Statut', valeur: (x) => LIBELLE_STATUT_LICENCE[statutLicence(x)]?.[0], html: (x) => pastille(...(LIBELLE_STATUT_LICENCE[statutLicence(x)] || [x.statut])) }
    ]
  });
  if (filtreInitial) { const s = $('[data-f="0"]', c); s.value = filtreInitial; s.dispatchEvent(new Event('change')); }
  return t;
}

async function fiche(c, id) {
  const l = S.licences.find((x) => x.id === id);
  if (!l) { c.innerHTML = '<p class="vide">Licence introuvable (ou en cours de chargement).</p>'; return; }
  const s = statutLicence(l);
  const definitive = ['revoquee', 'remplacee'].includes(l.statut);
  const inst = S.installations.filter((i) => i.licence_id === id);
  const g = peut('licences.ecrire') && !definitive;
  c.innerHTML = `<div class="titre-page"><div><a href="#/licences" class="note">← Licences</a><h1 class="mono">${esc(l.cle_apercu)}</h1><p>${esc(l.client_nom)} · ${esc(produitNom(l.produit_id))} ${pastille(...(LIBELLE_STATUT_LICENCE[s] || [s]))}</p></div>
    <div class="actions">
      ${g && l.type !== 'perpetuelle' ? '<button class="btn primaire" data-a="renouveler">Renouveler</button>' : ''}
      ${g ? '<button class="btn" data-a="modifier">Modifier</button>' : ''}
      ${g && l.statut === 'active' ? '<button class="btn" data-a="suspendre">Suspendre</button>' : ''}
      ${peut('licences.ecrire') && l.statut === 'suspendue' ? '<button class="btn" data-a="reactiver">Réactiver</button>' : ''}
      ${peut('licences.revoquer') && !definitive ? '<button class="btn" data-a="remplacer">Remplacer la clé</button><button class="btn danger" data-a="revoquer">Révoquer</button>' : ''}
    </div></div>
    <div class="grille g2">
      <div class="carte"><h2>Conditions</h2><dl class="fiche">
        <dt>Client</dt><dd><a href="#/clients/${esc(l.client_id)}">${esc(l.client_nom)}</a></dd>
        <dt>Type</dt><dd>${esc(libType(l.type))}</dd>
        <dt>Créée le</dt><dd>${esc(dateHeure(l.cree_le))} par ${esc(l.cree_par || '—')}</dd>
        <dt>Première activation</dt><dd>${esc(dateHeure(l.activee_le))}</dd>
        <dt>Expiration</dt><dd>${l.expire_le ? esc(jour(l.expire_le)) : 'Aucune (perpétuelle)'}</dd>
        <dt>Installations</dt><dd>${l.installations_actives || 0} active(s) sur ${l.max_installations} autorisée(s)</dd>
        <dt>Hors ligne autorisé</dt><dd>${l.hors_ligne_jours ?? `${S.parametres.hors_ligne_jours ?? 30} (défaut)`} jour(s)</dd>
        ${l.motif_statut ? `<dt>Motif du statut</dt><dd>${esc(l.motif_statut)}</dd>` : ''}
        ${l.remplace_licence_id ? `<dt>Remplace</dt><dd><a href="#/licences/${esc(l.remplace_licence_id)}">licence précédente</a></dd>` : ''}
        ${l.remplacee_par_id ? `<dt>Remplacée par</dt><dd><a href="#/licences/${esc(l.remplacee_par_id)}">nouvelle licence</a></dd>` : ''}
        ${l.contrat_id ? `<dt>Contrat</dt><dd><a href="#/contrats/${esc(l.contrat_id)}">${esc(S.contrats.find((k) => k.id === l.contrat_id)?.reference || l.contrat_id)}</a></dd>` : ''}
        <dt>Notes</dt><dd>${esc(l.notes || '—')}</dd></dl></div>
      <div class="carte"><h2>Installations associées (${inst.length})</h2>${inst.length ? `<table><tbody>${inst.map((i) => `<tr class="cliquable" onclick="location.hash='#/installations/${i.id}'"><td>${esc(i.poste_nom || i.id.slice(0, 8))}</td><td>v${esc(i.version_app)}</td><td>${pastille(...LIBELLE_ACTIVITE[activiteInstallation(i)])}</td><td>${esc(i.statut)}</td></tr>`).join('')}</tbody></table>` : '<p class="vide">Pas encore activée.</p>'}</div>
      <div class="carte" style="grid-column:1/-1"><h2>Historique des opérations</h2><div id="historique"><p class="note">Chargement…</p></div></div>
    </div>`;
  const act = (nom, donnees, succes) => executer(nom, { id, ...donnees }, { succes });
  const actions = {
    renouveler: () => soumettre('Renouveler la licence', [{ nom: 'expire_le', libelle: 'Nouvelle date d’expiration', type: 'date', requis: true, valeur: iso(Math.max(Date.now(), ms(l.expire_le)) + 365 * 864e5) }], 'renouvelerLicence', (v) => ({ id, ...v }), { succes: 'Licence renouvelée.' }),
    modifier: () => soumettre('Modifier la licence', [
      { nom: 'max_installations', libelle: 'Installations maximales', type: 'number', min: 1, max: 500, valeur: l.max_installations, requis: true },
      { nom: 'hors_ligne_jours', libelle: 'Jours hors ligne autorisés', type: 'number', min: 0, max: 365, valeur: l.hors_ligne_jours ?? '' },
      { nom: 'notes', libelle: 'Notes', type: 'textarea', valeur: l.notes }
    ], 'modifierLicence', (v) => ({ id, ...v, notes: v.notes ?? '' }), { succes: 'Licence modifiée.' }),
    suspendre: () => confirmer('Suspendre la licence', 'Les installations seront informées à leur prochaine synchronisation ; toute nouvelle activation sera refusée. Réversible.', { motif: true, valider: 'Suspendre', envoyer: (v) => act('suspendreLicence', v, 'Licence suspendue.') }),
    reactiver: () => confirmer('Réactiver la licence', 'La licence redevient utilisable.', { valider: 'Réactiver', envoyer: () => act('reactiverLicence', {}, 'Licence réactivée.') }),
    revoquer: () => confirmer('Révoquer la licence', 'Révocation DÉFINITIVE : la clé ne sera plus jamais acceptée. Action sensible : votre mot de passe peut être redemandé.', { motif: true, valider: 'Révoquer définitivement', envoyer: (v) => act('revoquerLicence', v, 'Licence révoquée.') }),
    remplacer: async () => {
      const r = await confirmer('Remplacer la clé', 'Une nouvelle clé est générée avec les mêmes conditions ; l’ancienne est refusée. Les installations existantes sont transférées et continuent de fonctionner.', { motif: true, valider: 'Générer une nouvelle clé', envoyer: (v) => act('remplacerLicence', v) });
      if (r?.cle) { afficherCle(r.cle, 'Nouvelle clé de licence'); }
    }
  };
  c.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => actions[b.dataset.a](); });
  try {
    const h = await executer('historique', { cible_id: id });
    const zone = $('#historique', c);
    if (zone) zone.innerHTML = h.length ? `<div class="chronologie">${h.map((e) => `<div><strong>${esc(e.action)}</strong> — ${esc(e.acteur)}${e.details?.motif ? ` · motif : ${esc(e.details.motif)}` : ''}<br><small>${esc(dateHeure(e.horodatage))}${e.apres ? ` · ${esc(JSON.stringify(e.apres)).slice(0, 220)}` : ''}</small></div>`).join('')}</div>` : '<p class="vide">Aucune opération.</p>';
  } catch (e) { const zone = $('#historique', c); if (zone) zone.innerHTML = `<p class="message">${esc(e.message)}</p>`; }
}

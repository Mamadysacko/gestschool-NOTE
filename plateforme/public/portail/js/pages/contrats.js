// Contrats et renouvellements, paiements enregistrés (revenus réels) et annulations tracées.
import { $, esc, jour, montant, pastille, tableau, ms, iso, confirmer } from '../ui.js';
import { S, peut, clientNom, produitNom } from '../donnees.js';
import { soumettre, executer } from '../actions.js';

const STATUTS = { brouillon: ['Brouillon', 'neutre'], actif: ['Actif', 'ok'], termine: ['Terminé', 'neutre'], resilie: ['Résilié', 'ko'] };
const DEVISES = [['GNF', 'GNF'], ['XOF', 'XOF'], ['EUR', 'EUR'], ['USD', 'USD']];
const MODES = [['mobile_money', 'Mobile Money'], ['virement', 'Virement'], ['especes', 'Espèces'], ['cheque', 'Chèque'], ['carte', 'Carte'], ['autre', 'Autre']];

const champs = (k = {}, clientId) => [
  { nom: 'client_id', libelle: 'Client', type: 'select', requis: true, options: S.clients.map((x) => [x.id, x.nom]), valeur: k.client_id || clientId, plein: true },
  { nom: 'produit_id', libelle: 'Produit', type: 'select', requis: true, options: S.produits.map((p) => [p.id, p.nom]), valeur: k.produit_id },
  { nom: 'reference', libelle: 'Référence', requis: true, valeur: k.reference, placeholder: 'CT-2026-001' },
  { nom: 'debut', libelle: 'Début', type: 'date', requis: true, valeur: k.debut ? iso(ms(k.debut)) : iso(Date.now()) },
  { nom: 'fin', libelle: 'Fin', type: 'date', requis: true, valeur: k.fin ? iso(ms(k.fin)) : iso(Date.now() + 365 * 864e5) },
  { nom: 'montant', libelle: 'Montant', type: 'number', min: 0, pas: '0.01', valeur: k.montant ?? 0 },
  { nom: 'devise', libelle: 'Devise', type: 'select', options: DEVISES, valeur: k.devise || 'GNF' },
  { nom: 'periodicite', libelle: 'Périodicité', type: 'select', options: [['annuelle', 'Annuelle'], ['trimestrielle', 'Trimestrielle'], ['mensuelle', 'Mensuelle'], ['unique', 'Paiement unique']], valeur: k.periodicite || 'annuelle' },
  { nom: 'statut', libelle: 'Statut', type: 'select', options: Object.entries(STATUTS).map(([v, [l]]) => [v, l]), valeur: k.statut || 'actif' },
  { nom: 'renouvellement_auto', libelle: 'Renouvellement automatique prévu au contrat', type: 'case', valeur: k.renouvellement_auto },
  { nom: 'notes', libelle: 'Notes', type: 'textarea', valeur: k.notes }
];
export const nouveauContrat = (clientId) => soumettre('Nouveau contrat', champs({}, clientId), 'enregistrerContrat', (v) => v, { succes: 'Contrat enregistré.' });
const nouveauPaiement = (clientId, contratId) => soumettre('Enregistrer un paiement reçu', [
  { nom: 'client_id', libelle: 'Client', type: 'select', requis: true, options: S.clients.map((x) => [x.id, x.nom]), valeur: clientId, plein: true },
  { nom: 'contrat_id', libelle: 'Contrat', type: 'select', options: [['', '—'], ...S.contrats.map((k) => [k.id, `${k.reference} — ${clientNom(k.client_id)}`])], valeur: contratId || '' },
  { nom: 'montant', libelle: 'Montant reçu', type: 'number', min: 0.01, pas: '0.01', requis: true },
  { nom: 'devise', libelle: 'Devise', type: 'select', options: DEVISES },
  { nom: 'date', libelle: 'Date de réception', type: 'date', requis: true, valeur: iso(Date.now()) },
  { nom: 'mode', libelle: 'Mode', type: 'select', options: MODES },
  { nom: 'reference', libelle: 'Référence (reçu, transaction)' }
], 'enregistrerPaiement', (v) => ({ ...v, contrat_id: v.contrat_id || undefined }), { succes: 'Paiement enregistré.', avertissement: 'N’enregistrez que des sommes effectivement reçues : elles alimentent les revenus du tableau de bord.' });

export function rendre(c, [id]) {
  if (id) return fiche(c, id);
  const echeance = (S.parametres.expiration_alerte_jours || 30) * 864e5;
  c.innerHTML = `<div class="titre-page"><div><h1>Contrats et renouvellements</h1><p>${S.contrats.filter((k) => k.statut === 'actif').length} contrat(s) actif(s) · ${S.contrats.filter((k) => k.statut === 'actif' && ms(k.fin) - Date.now() < echeance).length} à renouveler sous ${S.parametres.expiration_alerte_jours || 30} jours</p></div>
    <div class="actions">${peut('contrats.ecrire') ? '<button class="btn primaire" id="nouveau">Nouveau contrat</button>' : ''}${peut('paiements.ecrire') ? '<button class="btn" id="paiement">Enregistrer un paiement</button>' : ''}</div></div>
    <div class="carte"><h2>Contrats</h2><div id="t"></div></div>
    ${peut('paiements.lire') ? '<div class="carte"><h2>Paiements</h2><div id="p"></div></div>' : ''}`;
  $('#nouveau', c)?.addEventListener('click', () => nouveauContrat());
  $('#paiement', c)?.addEventListener('click', () => nouveauPaiement());
  tableau($('#t', c), {
    cle: 'contrats', exporter: 'contrats', lignes: () => S.contrats, surClic: (k) => { location.hash = `#/contrats/${k.id}`; },
    filtres: [
      { libelle: 'Statut', options: Object.entries(STATUTS).map(([v, [l]]) => [v, l]), test: (x, v) => x.statut === v },
      { libelle: 'Échéance', options: [['30', 'Sous 30 jours'], ['90', 'Sous 90 jours'], ['echu', 'Échus']], test: (x, v) => (v === 'echu' ? ms(x.fin) < Date.now() : ms(x.fin) >= Date.now() && ms(x.fin) - Date.now() < Number(v) * 864e5) }
    ],
    colonnes: [
      { titre: 'Référence', valeur: (k) => k.reference, html: (k) => `<strong>${esc(k.reference)}</strong>` },
      { titre: 'Client', valeur: (k) => clientNom(k.client_id) },
      { titre: 'Produit', valeur: (k) => produitNom(k.produit_id) },
      { titre: 'Période', valeur: (k) => `${jour(k.debut)} → ${jour(k.fin)}`, tri: (k) => ms(k.fin) },
      { titre: 'Montant', valeur: (k) => montant(k.montant, k.devise), tri: (k) => k.montant },
      { titre: 'Échéance', valeur: (k) => Math.ceil((ms(k.fin) - Date.now()) / 864e5), html: (k) => { const j = Math.ceil((ms(k.fin) - Date.now()) / 864e5); return j < 0 ? pastille(`échu depuis ${-j} j`, 'ko') : j < 30 ? pastille(`dans ${j} j`, 'attente') : `dans ${j} j`; } },
      { titre: 'Statut', valeur: (k) => STATUTS[k.statut]?.[0], html: (k) => pastille(...(STATUTS[k.statut] || [k.statut])) + (k.renouvellement_auto ? ' ' + pastille('auto', 'info') : '') }
    ]
  });
  if (peut('paiements.lire')) {
    tableau($('#p', c), {
      cle: 'paiements', exporter: 'paiements', lignes: () => S.paiements,
      surClic: peut('paiements.ecrire') ? (p) => {
        if (p.statut === 'annule') return;
        confirmer('Annuler le paiement', `${montant(p.montant, p.devise)} du ${jour(p.date)} — le paiement reste consultable avec la mention « annulé ».`, { motif: true, valider: 'Annuler le paiement', envoyer: (v) => executer('annulerPaiement', { id: p.id, ...v }, { succes: 'Paiement annulé.' }) });
      } : null,
      filtres: [{ libelle: 'Statut', options: [['valide', 'Validé'], ['annule', 'Annulé']], test: (x, v) => x.statut === v }],
      colonnes: [
        { titre: 'Date', valeur: (p) => jour(p.date), tri: (p) => ms(p.date) },
        { titre: 'Client', valeur: (p) => clientNom(p.client_id) },
        { titre: 'Montant', valeur: (p) => montant(p.montant, p.devise), tri: (p) => p.montant },
        { titre: 'Mode', valeur: (p) => MODES.find(([k]) => k === p.mode)?.[1] || p.mode },
        { titre: 'Référence', valeur: (p) => p.reference || '' },
        { titre: 'Saisi par', valeur: (p) => p.cree_par },
        { titre: 'Statut', valeur: (p) => p.statut, html: (p) => (p.statut === 'annule' ? pastille('Annulé', 'neutre') + `<br><small class="note">${esc(p.motif_annulation || '')}</small>` : pastille('Validé', 'ok')) }
      ]
    });
  }
}

function fiche(c, id) {
  const k = S.contrats.find((x) => x.id === id);
  if (!k) { c.innerHTML = '<p class="vide">Contrat introuvable (ou en cours de chargement).</p>'; return; }
  const paiements = S.paiements.filter((p) => p.contrat_id === id && p.statut === 'valide');
  const recu = paiements.reduce((s, p) => s + (p.devise === k.devise ? p.montant : 0), 0);
  c.innerHTML = `<div class="titre-page"><div><a href="#/contrats" class="note">← Contrats</a><h1>${esc(k.reference)}</h1><p>${esc(clientNom(k.client_id))} · ${esc(produitNom(k.produit_id))} ${pastille(...(STATUTS[k.statut] || [k.statut]))}</p></div>
    <div class="actions">${peut('contrats.ecrire') ? '<button class="btn primaire" id="renouveler">Renouveler</button><button class="btn" id="modifier">Modifier</button>' : ''}${peut('paiements.ecrire') ? '<button class="btn" id="paiement">Enregistrer un paiement</button>' : ''}</div></div>
    <div class="grille g2"><div class="carte"><h2>Conditions</h2><dl class="fiche">
      <dt>Période</dt><dd>${esc(jour(k.debut))} → ${esc(jour(k.fin))}</dd><dt>Montant</dt><dd>${esc(montant(k.montant, k.devise))} (${esc(k.periodicite)})</dd>
      ${peut('paiements.lire') ? `<dt>Reçu sur ce contrat</dt><dd>${esc(montant(recu, k.devise))}</dd>` : ''}
      <dt>Renouvellement automatique</dt><dd>${k.renouvellement_auto ? 'Oui' : 'Non'}</dd><dt>Notes</dt><dd>${esc(k.notes || '—')}</dd></dl></div>
      <div class="carte"><h2>Renouvellements</h2>${(k.renouvellements || []).length ? `<div class="chronologie">${k.renouvellements.map((r) => `<div>${esc(jour(r.ancienne_fin))} → <strong>${esc(jour(r.nouvelle_fin))}</strong><br><small>${esc(r.par)} · ${esc(jour(r.le))}</small></div>`).join('')}</div>` : '<p class="vide">Aucun renouvellement.</p>'}</div></div>`;
  $('#renouveler', c)?.addEventListener('click', () => soumettre('Renouveler le contrat', [
    { nom: 'nouvelle_fin', libelle: 'Nouvelle échéance', type: 'date', requis: true, valeur: iso(ms(k.fin) + 365 * 864e5) },
    { nom: 'montant', libelle: `Montant (${k.devise})`, type: 'number', min: 0, pas: '0.01', valeur: k.montant }
  ], 'renouvelerContrat', (v) => ({ id, ...v }), { succes: 'Contrat renouvelé.' }));
  $('#modifier', c)?.addEventListener('click', () => soumettre('Modifier le contrat', champs(k), 'enregistrerContrat', (v) => ({ ...v, id }), { succes: 'Contrat mis à jour.' }));
  $('#paiement', c)?.addEventListener('click', () => nouveauPaiement(k.client_id, id));
}

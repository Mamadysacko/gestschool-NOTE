// Produits commercialisés : plusieurs logiciels gérés depuis la même plateforme (préfixe de clé, versions).
import { $, esc, pastille, tableau } from '../ui.js';
import { S, peut, statutLicence } from '../donnees.js';
import { soumettre } from '../actions.js';

const champs = (p = {}) => [
  { nom: 'id', libelle: 'Code (identifiant technique, définitif)', requis: true, valeur: p.id, placeholder: 'gestschool' },
  { nom: 'nom', libelle: 'Nom commercial', requis: true, valeur: p.nom },
  { nom: 'prefixe_cle', libelle: 'Préfixe des clés (2 à 6 lettres)', requis: true, valeur: p.prefixe_cle, placeholder: 'GS' },
  { nom: 'url_mises_a_jour', libelle: 'Adresse des mises à jour (identique à url_mises_a_jour de l’application)', valeur: p.url_mises_a_jour, placeholder: 'https://github.com/<compte>/<dépôt>/releases/latest/download', plein: true },
  { nom: 'actif', libelle: 'Commercialisé (nouvelles licences possibles)', type: 'case', valeur: p.actif !== false },
  { nom: 'description', libelle: 'Description', type: 'textarea', valeur: p.description }
];

export function rendre(c) {
  c.innerHTML = `<div class="titre-page"><div><h1>Produits</h1><p>Logiciels commercialisés et gérés depuis cette plateforme</p></div>
    <div class="actions">${peut('produits.ecrire') ? '<button class="btn primaire" id="nouveau">Nouveau produit</button>' : ''}</div></div><div class="carte" id="t"></div>`;
  $('#nouveau', c)?.addEventListener('click', () => soumettre('Nouveau produit', champs(), 'enregistrerProduit', (v) => v, { succes: 'Produit enregistré.' }));
  tableau($('#t', c), {
    cle: 'produits', lignes: () => S.produits, recherche: false,
    surClic: peut('produits.ecrire') ? (p) => soumettre(`Modifier ${p.nom}`, champs(p).map((x) => (x.nom === 'id' ? { ...x, type: 'text' } : x)), 'enregistrerProduit', (v) => ({ ...v, id: p.id }), { succes: 'Produit mis à jour.' }) : null,
    colonnes: [
      { titre: 'Produit', valeur: (p) => p.nom, html: (p) => `<strong>${esc(p.nom)}</strong><br><small class="note">${esc(p.description || '')}</small>` },
      { titre: 'Code', valeur: (p) => p.id },
      { titre: 'Préfixe', valeur: (p) => p.prefixe_cle },
      { titre: 'Dernière version', valeur: (p) => p.derniere_version || '—' },
      { titre: 'Version minimale', valeur: (p) => p.version_minimale_supportee || '—' },
      { titre: 'Licences actives', valeur: (p) => S.licences.filter((l) => l.produit_id === p.id && statutLicence(l) === 'active').length },
      { titre: 'Installations', valeur: (p) => S.installations.filter((i) => i.produit_id === p.id && i.statut === 'active').length },
      { titre: 'Statut', valeur: (p) => (p.actif === false ? 'Retiré' : 'Commercialisé'), html: (p) => (p.actif === false ? pastille('Retiré', 'neutre') : pastille('Commercialisé', 'ok')) }
    ]
  });
}

// Clients et établissements : liste, fiche (licences, installations, contrats, paiements), création, modification,
// effacement des données techniques (politique de conservation).
import { $, esc, jour, montant, pastille, tableau, notifier } from '../ui.js';
import { S, peut, statutLicence, LIBELLE_STATUT_LICENCE, activiteInstallation, LIBELLE_ACTIVITE, produitNom } from '../donnees.js';
import { soumettre, executer } from '../actions.js';
import { formulaire } from '../ui.js';

export const TYPES = [['ecole_primaire', 'École primaire'], ['college', 'Collège'], ['lycee', 'Lycée'], ['groupe_scolaire', 'Groupe scolaire'], ['universite', 'Université'], ['centre_formation', 'Centre de formation'], ['entreprise', 'Entreprise'], ['autre', 'Autre']];
const STATUTS = [['prospect', 'Prospect'], ['actif', 'Actif'], ['suspendu', 'Suspendu'], ['archive', 'Archivé']];
const ton = { actif: 'ok', prospect: 'info', suspendu: 'attente', archive: 'neutre' };
const lib = (liste, v) => liste.find(([k]) => k === v)?.[1] || v;

function champs(x = {}) {
  return [
    { nom: 'nom', libelle: 'Nom de l’établissement', requis: true, valeur: x.nom, plein: true },
    { nom: 'type', libelle: 'Type', type: 'select', options: TYPES, valeur: x.type || 'groupe_scolaire' },
    { nom: 'statut', libelle: 'Statut', type: 'select', options: STATUTS, valeur: x.statut || 'actif' },
    { nom: 'pays', libelle: 'Pays', valeur: x.pays || 'Guinée' },
    { nom: 'ville', libelle: 'Ville', valeur: x.ville },
    { nom: 'adresse', libelle: 'Adresse', valeur: x.adresse, plein: true },
    { nom: 'contact_nom', libelle: 'Contact', valeur: x.contact_nom },
    { nom: 'contact_email', libelle: 'E-mail', type: 'email', valeur: x.contact_email },
    { nom: 'contact_telephone', libelle: 'Téléphone', valeur: x.contact_telephone },
    { nom: 'partage_donnees', libelle: 'Données transmises (selon le contrat)', type: 'select', options: [['technique', 'Techniques uniquement'], ['technique_et_usage', 'Techniques + statistiques d’usage (accord du client)']], valeur: x.partage_donnees || 'technique', plein: true },
    { nom: 'notes', libelle: 'Notes internes', type: 'textarea', valeur: x.notes }
  ];
}
export const nouveauClient = () => soumettre('Nouveau client', champs(), 'enregistrerClient', (v) => v, { succes: 'Client enregistré.' });

export function rendre(c, [id]) {
  if (id) return fiche(c, id);
  c.innerHTML = `<div class="titre-page"><div><h1>Clients et établissements</h1><p>${S.clients.length} client(s)</p></div>
    <div class="actions">${peut('clients.ecrire') ? '<button class="btn primaire" id="nouveau">Nouveau client</button>' : ''}</div></div><div class="carte" id="t"></div>`;
  $('#nouveau', c)?.addEventListener('click', nouveauClient);
  tableau($('#t', c), {
    cle: 'clients', exporter: 'clients', lignes: () => S.clients, surClic: (x) => { location.hash = `#/clients/${x.id}`; },
    filtres: [{ libelle: 'Statut', options: STATUTS, test: (x, v) => x.statut === v }, { libelle: 'Type', options: TYPES, test: (x, v) => x.type === v }],
    colonnes: [
      { titre: 'Établissement', valeur: (x) => x.nom, html: (x) => `<strong>${esc(x.nom)}</strong>` },
      { titre: 'Type', valeur: (x) => lib(TYPES, x.type) },
      { titre: 'Ville', valeur: (x) => [x.ville, x.pays].filter(Boolean).join(', ') },
      { titre: 'Licences actives', valeur: (x) => S.licences.filter((l) => l.client_id === x.id && statutLicence(l) === 'active').length },
      { titre: 'Installations', valeur: (x) => S.installations.filter((i) => i.client_id === x.id && i.statut === 'active').length },
      { titre: 'Statut', valeur: (x) => lib(STATUTS, x.statut), html: (x) => pastille(lib(STATUTS, x.statut), ton[x.statut]) }
    ]
  });
}

function fiche(c, id) {
  const x = S.clients.find((y) => y.id === id);
  if (!x) { c.innerHTML = '<p class="vide">Client introuvable (ou en cours de chargement).</p>'; return; }
  const licences = S.licences.filter((l) => l.client_id === id);
  const inst = S.installations.filter((i) => i.client_id === id);
  const contrats = S.contrats.filter((k) => k.client_id === id);
  const paiements = S.paiements.filter((p) => p.client_id === id);
  c.innerHTML = `<div class="titre-page"><div><a href="#/clients" class="note">← Clients</a><h1>${esc(x.nom)}</h1><p>${esc(lib(TYPES, x.type))} · ${esc([x.ville, x.pays].filter(Boolean).join(', '))} ${pastille(lib(STATUTS, x.statut), ton[x.statut])}</p></div>
    <div class="actions">
      ${peut('clients.ecrire') ? '<button class="btn" id="modifier">Modifier</button>' : ''}
      ${peut('licences.ecrire') ? '<button class="btn primaire" id="licence">Nouvelle licence</button>' : ''}
      ${peut('contrats.ecrire') ? '<button class="btn" id="contrat">Nouveau contrat</button>' : ''}
      ${peut('donnees.supprimer') ? '<button class="btn danger" id="effacer">Effacer les données techniques</button>' : ''}
    </div></div>
    <div class="grille g2">
      <div class="carte"><h2>Coordonnées</h2><dl class="fiche">
        <dt>Contact</dt><dd>${esc(x.contact_nom || '—')}</dd><dt>E-mail</dt><dd>${x.contact_email ? `<a href="mailto:${esc(x.contact_email)}">${esc(x.contact_email)}</a>` : '—'}</dd>
        <dt>Téléphone</dt><dd>${esc(x.contact_telephone || '—')}</dd><dt>Adresse</dt><dd>${esc(x.adresse || '—')}</dd>
        <dt>Données transmises</dt><dd>${x.partage_donnees === 'technique_et_usage' ? 'Techniques + statistiques d’usage' : 'Techniques uniquement'}</dd>
        <dt>Client depuis</dt><dd>${esc(jour(x.cree_le))}</dd><dt>Notes</dt><dd>${esc(x.notes || '—')}</dd></dl></div>
      <div class="carte"><h2>Licences (${licences.length})</h2>${licences.length ? `<table><tbody>${licences.map((l) => { const s = statutLicence(l); return `<tr class="cliquable" onclick="location.hash='#/licences/${l.id}'"><td class="mono">${esc(l.cle_apercu)}</td><td>${esc(produitNom(l.produit_id))}</td><td>${pastille(...(LIBELLE_STATUT_LICENCE[s] || [s]))}</td><td>${l.expire_le ? esc(jour(l.expire_le)) : 'Perpétuelle'}</td></tr>`; }).join('')}</tbody></table>` : '<p class="vide">Aucune licence.</p>'}</div>
      <div class="carte"><h2>Installations (${inst.length})</h2>${inst.length ? `<table><tbody>${inst.map((i) => { const a = activiteInstallation(i); return `<tr class="cliquable" onclick="location.hash='#/installations/${i.id}'"><td>${esc(i.poste_nom || i.id.slice(0, 8))}</td><td>v${esc(i.version_app)}</td><td>${pastille(...LIBELLE_ACTIVITE[a])}</td></tr>`; }).join('')}</tbody></table>` : '<p class="vide">Aucune installation.</p>'}</div>
      <div class="carte"><h2>Contrats (${contrats.length})</h2>${contrats.length ? `<table><tbody>${contrats.map((k) => `<tr class="cliquable" onclick="location.hash='#/contrats/${k.id}'"><td>${esc(k.reference)}</td><td>${esc(jour(k.debut))} → ${esc(jour(k.fin))}</td><td>${esc(montant(k.montant, k.devise))}</td></tr>`).join('')}</tbody></table>` : '<p class="vide">Aucun contrat.</p>'}</div>
      ${peut('paiements.lire') ? `<div class="carte"><h2>Paiements (${paiements.length})</h2>${paiements.length ? `<table><tbody>${paiements.map((p) => `<tr><td>${esc(jour(p.date))}</td><td>${esc(montant(p.montant, p.devise))}</td><td>${p.statut === 'annule' ? pastille('Annulé', 'neutre') : pastille('Validé', 'ok')}</td></tr>`).join('')}</tbody></table>` : '<p class="vide">Aucun paiement.</p>'}</div>` : ''}
    </div>`;
  $('#modifier', c)?.addEventListener('click', () => soumettre('Modifier le client', champs(x), 'enregistrerClient', (v) => ({ ...v, id }), { succes: 'Client mis à jour.' }));
  $('#licence', c)?.addEventListener('click', async () => { const m = await import('./licences.js'); m.nouvelleLicence(id); });
  $('#contrat', c)?.addEventListener('click', async () => { const m = await import('./contrats.js'); m.nouveauContrat(id); });
  $('#effacer', c)?.addEventListener('click', () => formulaire('Effacer les données techniques',
    [{ nom: 'confirmation', libelle: 'Saisissez EFFACER pour confirmer', requis: true, plein: true }],
    { valider: 'Effacer définitivement', avertissement: 'Suppression définitive des événements techniques de ce client et anonymisation de la fiche et des postes. Les licences, contrats et paiements sont conservés (obligations comptables). Opération journalisée.',
      envoyer: async (v) => {
        if (v.confirmation !== 'EFFACER') throw new Error('Saisissez exactement EFFACER.');
        const r = await executer('effacerDonneesClient', { client_id: id, confirmation: 'EFFACER' });
        notifier(`${r.evenements_supprimes} événement(s) supprimé(s), ${r.installations_anonymisees} poste(s) anonymisé(s).`, 'ok');
        return r;
      } }));
}

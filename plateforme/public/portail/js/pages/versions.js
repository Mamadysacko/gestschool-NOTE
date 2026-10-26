// Versions et publications : publication contrôlée d'une version déjà déposée sur l'hébergement (latest.yml), version
// minimale (mise à jour obligatoire), retrait d'une version défectueuse, répartition des versions installées.
import { $, esc, dateHeure, pastille, tableau, confirmer, notifier, comparerVersions } from '../ui.js';
import { S, peut, produitNom } from '../donnees.js';
import { soumettre, executer } from '../actions.js';

// Lecture minimale du latest.yml produit par electron-builder (version, fichier, sha512, taille)
function lireLatestYml(texte) {
  const val = (cle) => (texte.match(new RegExp(`^\\s*-?\\s*${cle}:\\s*['"]?([^'"\\n]+)['"]?\\s*$`, 'm')) || [])[1]?.trim();
  return { version: val('version'), fichier: val('url') || val('path'), sha512: val('sha512'), taille: Number(val('size')) || undefined };
}

async function preparer(produitId) {
  // latest.yml lu par le serveur à l'adresse de publication du produit (GitHub Releases…) ; sinon sur l'hébergement
  let info = {};
  try {
    info = await executer('lirePublication', { produit_id: produitId });
  } catch (e) {
    try {
      const r = await fetch(`/mises-a-jour/${encodeURIComponent(produitId)}/latest.yml`, { cache: 'no-store' });
      if (r.ok) info = lireLatestYml(await r.text());
    } catch { /* fichier absent */ }
    if (!info.version) notifier(`${e.message} Les valeurs peuvent aussi être saisies à la main (affichées par « npm run publier »).`, 'ko');
  }
  const p = S.produits.find((x) => x.id === produitId);
  await soumettre(`Publier une version — ${p?.nom || produitId}`, [
    { nom: 'version', libelle: 'Version', requis: true, valeur: info.version },
    { nom: 'fichier', libelle: 'Fichier d’installation', requis: true, valeur: info.fichier },
    { nom: 'sha512', libelle: 'Empreinte SHA-512 (latest.yml)', requis: true, valeur: info.sha512, plein: true },
    { nom: 'taille', libelle: 'Taille (octets)', type: 'number', requis: true, valeur: info.taille, min: 1 },
    { nom: 'notes', libelle: 'Notes de version (affichées aux utilisateurs)', type: 'textarea', requis: true, lignes: 5 },
    { nom: 'obligatoire', libelle: 'Mise à jour obligatoire (devient la version minimale supportée)', type: 'case' },
    { nom: 'migration_incompatible', libelle: 'Migration de données incompatible (sauvegarde préalable exigée)', type: 'case' }
  ], 'publierVersion', (v) => ({ ...v, produit_id: produitId }), {
    valider: 'Publier', succes: 'Version publiée : proposée aux installations à leur prochaine synchronisation.',
    avertissement: 'Les applications ne téléchargent que cette version et vérifient que son empreinte SHA-512 correspond. Vérifiez que les valeurs proviennent bien du latest.yml déployé.'
  });
}

export function rendre(c) {
  const parProduit = S.produits.map((p) => {
    const inst = S.installations.filter((i) => i.produit_id === p.id && i.statut === 'active');
    const aJour = inst.filter((i) => p.derniere_version && comparerVersions(i.version_app, p.derniere_version) >= 0).length;
    return { p, inst, aJour };
  });
  c.innerHTML = `<div class="titre-page"><div><h1>Versions et publications</h1><p>Seules les versions publiées ici sont installées par les applications (contrôle de l’empreinte SHA-512)</p></div></div>
    <div class="grille g2">${parProduit.map(({ p, inst, aJour }) => `<div class="carte"><h2>${esc(p.nom)} ${p.derniere_version ? pastille(`v${p.derniere_version}`, 'info') : ''}</h2>
      <dl class="fiche"><dt>Dernière version publiée</dt><dd>${esc(p.derniere_version || '—')}</dd>
      <dt>Version minimale supportée</dt><dd>${esc(p.version_minimale_supportee || 'aucune')} ${p.version_minimale_supportee ? '<small class="note">(mise à jour obligatoire en dessous)</small>' : ''}</dd>
      <dt>Installations à jour</dt><dd>${aJour} / ${inst.length}</dd></dl>
      <div class="actions" style="margin-top:.8rem">${peut('versions.publier') ? `<button class="btn primaire" data-publier="${esc(p.id)}">Publier une version</button><button class="btn" data-minimale="${esc(p.id)}">Version minimale</button>` : ''}</div></div>`).join('') || '<p class="vide">Aucun produit.</p>'}</div>
    <div class="carte"><h2>Historique des versions</h2><div id="t"></div></div>`;
  c.querySelectorAll('[data-publier]').forEach((b) => { b.onclick = () => preparer(b.dataset.publier); });
  c.querySelectorAll('[data-minimale]').forEach((b) => {
    b.onclick = () => {
      const p = S.produits.find((x) => x.id === b.dataset.minimale);
      soumettre(`Version minimale — ${p.nom}`, [{ nom: 'version', libelle: 'Version minimale (vide = aucune)', valeur: p.version_minimale_supportee || '' }], 'definirVersionMinimale', (v) => ({ produit_id: p.id, version: v.version || null }), {
        avertissement: 'Les installations d’une version inférieure téléchargeront la dernière version et ne pourront pas différer son installation.', succes: 'Version minimale enregistrée.'
      });
    };
  });
  tableau($('#t', c), {
    cle: 'versions', exporter: 'versions', lignes: () => S.versions,
    filtres: [{ libelle: 'Produit', options: S.produits.map((p) => [p.id, p.nom]), test: (x, v) => x.produit_id === v }],
    surClic: peut('versions.publier') ? (v) => {
      if (v.statut !== 'publiee') return;
      confirmer(`Retirer la version ${v.version}`, 'La version ne sera plus proposée ; la version publiée précédente redevient la référence. Les postes déjà mis à jour ne sont pas modifiés.', { motif: true, valider: 'Retirer', envoyer: (d) => executer('retirerVersion', { id: v.id, ...d }, { succes: 'Version retirée.' }) });
    } : null,
    colonnes: [
      { titre: 'Produit', valeur: (v) => produitNom(v.produit_id) },
      { titre: 'Version', valeur: (v) => v.version, tri: (v) => v.version.split('.').map((n) => n.padStart(4, '0')).join('.') },
      { titre: 'Publiée le', valeur: (v) => dateHeure(v.publiee_le), tri: (v) => v.publiee_le?.toMillis?.() || 0 },
      { titre: 'Par', valeur: (v) => v.publiee_par },
      { titre: 'Type', valeur: (v) => (v.obligatoire ? 'Obligatoire' : 'Facultative'), html: (v) => (v.obligatoire ? pastille('Obligatoire', 'ko') : pastille('Facultative', 'neutre')) + (v.migration_incompatible ? ' ' + pastille('migration', 'attente') : '') },
      { titre: 'Notes', valeur: (v) => v.notes },
      { titre: 'Installations', valeur: (v) => S.installations.filter((i) => i.produit_id === v.produit_id && i.version_app === v.version && i.statut === 'active').length },
      { titre: 'Statut', valeur: (v) => v.statut, html: (v) => (v.statut === 'publiee' ? pastille('Publiée', 'ok') : pastille('Retirée', 'neutre')) }
    ]
  });
}

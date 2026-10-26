// Statistiques commerciales : revenus réellement encaissés, licences vendues, renouvellements, meilleurs clients.
import { $, esc, montant, nombre, barres, anneau, tableau, ms } from '../ui.js';
import { S, parMois, dansPeriode, clientNom, produitNom } from '../donnees.js';

export function rendre(c) {
  const valides = S.paiements.filter((p) => p.statut === 'valide' && dansPeriode(p.date));
  const devises = [...new Set(valides.map((p) => p.devise))];
  const devise = devises[0] || 'GNF';
  const total = (d) => valides.filter((p) => p.devise === d).reduce((s, p) => s + p.montant, 0);
  const licencesPeriode = S.licences.filter((l) => dansPeriode(l.cree_le));
  const contratsEchus = S.contrats.filter((k) => dansPeriode(k.fin) || (k.renouvellements || []).some((r) => dansPeriode(r.ancienne_fin)));
  const renouveles = contratsEchus.filter((k) => (k.renouvellements || []).some((r) => dansPeriode(r.ancienne_fin)));
  const parClient = {};
  valides.filter((p) => p.devise === devise).forEach((p) => { parClient[p.client_id] = (parClient[p.client_id] || 0) + p.montant; });
  c.innerHTML = `<div class="titre-page"><div><h1>Statistiques commerciales</h1><p>Calculées uniquement à partir des paiements et licences enregistrés · période choisie en haut de page</p></div></div>
    <div class="kpis">
      ${(devises.length ? devises : ['GNF']).map((d) => `<div class="kpi ok"><div class="libelle">Encaissé (${esc(d)})</div><div class="valeur">${esc(montant(total(d), d))}</div><div class="detail">${valides.filter((p) => p.devise === d).length} paiement(s)</div></div>`).join('')}
      <div class="kpi"><div class="libelle">Licences créées</div><div class="valeur">${nombre(licencesPeriode.length)}</div><div class="detail">sur la période</div></div>
      <div class="kpi"><div class="libelle">Taux de renouvellement</div><div class="valeur">${contratsEchus.length ? Math.round((renouveles.length / contratsEchus.length) * 100) + ' %' : '—'}</div><div class="detail">${renouveles.length} / ${contratsEchus.length} contrat(s) arrivé(s) à échéance</div></div>
      <div class="kpi"><div class="libelle">Panier moyen (${esc(devise)})</div><div class="valeur">${valides.filter((p) => p.devise === devise).length ? esc(montant(total(devise) / valides.filter((p) => p.devise === devise).length, devise)) : '—'}</div><div class="detail">par paiement</div></div>
    </div>
    <div class="grille g2">
      <div class="carte"><h2>Encaissements par mois (${esc(devise)})</h2><div id="g1"></div></div>
      <div class="carte"><h2>Licences créées par type</h2><div id="g2"></div></div>
      <div class="carte"><h2>Licences créées par mois</h2><div id="g3"></div></div>
      <div class="carte"><h2>Revenus par produit (${esc(devise)})</h2><div id="g4"></div></div>
    </div>
    <div class="carte"><h2>Clients par montant encaissé (${esc(devise)})</h2><div id="t"></div></div>`;
  barres($('#g1', c), parMois(valides.filter((p) => p.devise === devise), 'date', (p) => p.montant), { format: (v) => montant(v, devise) });
  const types = {};
  licencesPeriode.forEach((l) => { types[l.type] = (types[l.type] || 0) + 1; });
  anneau($('#g2', c), Object.entries(types).map(([t, n]) => ({ libelle: t, valeur: n })));
  barres($('#g3', c), parMois(S.licences, 'cree_le'), { couleur: 'var(--s2)' });
  const parProduit = {};
  valides.filter((p) => p.devise === devise).forEach((p) => {
    const k = S.contrats.find((x) => x.id === p.contrat_id);
    const prod = k ? produitNom(k.produit_id) : 'Sans contrat';
    parProduit[prod] = (parProduit[prod] || 0) + p.montant;
  });
  barres($('#g4', c), Object.entries(parProduit).map(([p, v]) => ({ libelle: p, valeur: v })), { format: (v) => montant(v, devise), couleur: 'var(--s3)' });
  tableau($('#t', c), {
    cle: 'stats-clients', exporter: 'revenus-clients', recherche: false,
    lignes: () => Object.entries(parClient).map(([id, m]) => ({ id, m, n: valides.filter((p) => p.client_id === id).length })).sort((a, b) => b.m - a.m),
    surClic: (x) => { location.hash = `#/clients/${x.id}`; },
    colonnes: [
      { titre: 'Client', valeur: (x) => clientNom(x.id) },
      { titre: 'Encaissé', valeur: (x) => montant(x.m, devise), tri: (x) => x.m },
      { titre: 'Paiements', valeur: (x) => x.n },
      { titre: 'Dernier paiement', valeur: (x) => new Date(Math.max(...valides.filter((p) => p.client_id === x.id).map((p) => ms(p.date)))).toLocaleDateString('fr-FR') }
    ]
  });
}

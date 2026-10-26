/* ═══════════════════════════════════════════════════════════
   RÉINSCRIPTION (Scolarité → Réinscription) — remplace l'ancien onglet « Passages »

   A. RÉINSCRIRE : élèves inscrits l'année scolaire précédente. Moyenne annuelle → situation proposée ;
      décision explicite « Passer en classe supérieure » ou « Redoubler » ; classe (règles de succession) et salle ;
      récapitulatif puis enregistrement (décision, origine, destination, année, utilisateur).
   B. RÉINSCRIRE (RETOUR) : anciens élèves non inscrits pendant au moins une année scolaire enregistrée.
      Année de retour, déclaration de résultat COMPLÈTE obligatoire, classes compatibles, salle, traçabilité.

   Toutes les règles (succession, permissions, déclarations, examens, salles, doublons) sont appliquées par la couche
   de données (DB.dossierReinscription, DB.reinscrire, DB.reinscrireRetour…) : cet écran ne peut pas les contourner.
═══════════════════════════════════════════════════════════ */

const Reinscription = (() => {

  const esc = App.esc;
  const vide = () => ({
    a: { decision: null, classe: null, salle: null, motif: '', resultat: '', obs: '', ex: { pv: '', ecole_origine: '', moyenne_nationale: '', rang_national: '' } },
    b: { eq: null, classe: null, salle: null, motif: '', examen: false,
      decl: { annee_reference: '', classe_precedente: '', etablissement: '', moyenne_annuelle: '', bareme: '', resultat: '', resultat_detail: '', decision_proposee: '', observations: '' },
      ex: { pv: '', ecole_origine: '', moyenne_nationale: '', rang_national: '' } }
  });
  const _s = { onglet: 'ordinaire', q: '', classeF: '', etatF: 'a_faire', anneeRetour: null, id: null, ...vide() };
  const fm = (v, d = 2) => v === null || v === undefined || v === '' ? null : Number(v).toFixed(d).replace('.', ',');
  const nd = (titre = 'Donnée absente') => `<span class="badge badge-gray" title="${esc(titre)}">non disponible</span>`;
  const COUL = { passage: 'green', passage_revision: 'green', admis: 'green', sortie: 'blue', redoublement: 'orange', transfert: 'purple', retour: 'blue', admission_externe: 'blue', changement_classe: 'blue' };
  const host = () => document.getElementById('scolarite-content');
  const annee = a => a ? esc(a.annee) : '—';
  const salleDe = id => id ? DB.getSalleById(id) : null;
  const libCS = (c, s) => App.libClasseSalle(c, s);
  const cible = () => _s.onglet === 'retour' ? DB.getAnneeById(_s.anneeRetour) : DB.getAnneeVue();
  const nomEleve = e => `${esc(e.prenom)} ${esc(String(e.nom).toUpperCase())}`;

  function render(arg) {
    if (arg !== undefined && arg !== null && arg !== '' && !isNaN(+arg)) choisir(+arg, true);
    const h = host(); if (!h) return;
    if (_s.anneeRetour === null || !DB.getAnneeById(_s.anneeRetour)) { const v = DB.getAnneeVue(); _s.anneeRetour = v && v.statut !== 'cloturee' ? v.id : (anneesRetour()[0]?.id ?? null); }
    const d = _s.id ? DB.dossierReinscription(_s.id, cible()?.id) : null;
    if (_s.id && !d) _s.id = null;
    h.innerHTML = `${onglets()}${_s.onglet === 'retour' ? sectionRetour(d) : sectionOrdinaire(d)}`;
  }
  const anneesRetour = () => DB.getAnnees().filter(a => a.statut !== 'cloturee').slice().sort((a, b) => String(b.annee).localeCompare(String(a.annee)));

  function onglets() {
    const peutAdm = DB.peut('inscriptions.creer') && DB.peut('eleves.creer');
    const b = (k, ico, lib, sous) => `<button class="btn ${_s.onglet === k ? 'btn-primary' : 'btn-secondary'}" style="flex:1;min-width:220px;text-align:left;display:flex;gap:.6rem;align-items:center;white-space:normal" onclick="Reinscription.onglet('${k}')">
      <i class="fas ${ico}" style="font-size:1.3rem"></i><span><strong>${lib}</strong><br><small style="opacity:.85;font-weight:400">${sous}</small></span></button>`;
    return `<div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-bottom:1rem">
      ${b('ordinaire', 'fa-user-check', 'A · Réinscrire', 'Élèves inscrits l\'année précédente : passer ou redoubler')}
      ${b('retour', 'fa-undo', 'B · Réinscrire (retour)', 'Anciens élèves absents au moins une année : déclaration obligatoire')}
      ${peutAdm ? `<button class="btn btn-outline" onclick="Reinscription.nouvelExterne()" title="Élève jamais inscrit dans l'établissement"><i class="fas fa-school"></i> Admission (autre établissement)</button>` : ''}
    </div>`;
  }

  /* ══════════ A. RÉINSCRIRE ══════════ */
  function sectionOrdinaire(d) {
    const v = DB.getAnneeVue();
    if (!v) return `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Aucune année scolaire sélectionnée.</div></div>`;
    const prec = DB.getAnneePrecedente(v.id);
    if (d) return dossier(d, 'ordinaire');
    const tous = DB.elevesAReinscrire(v.id), q = _s.q.toLowerCase();
    const classes = [...new Map(tous.filter(x => x.classe).map(x => [x.classe.id, x.classe])).values()];
    const l = tous.filter(x => (!_s.classeF || x.classe?.id === +_s.classeF) && (!_s.etatF || x.etat === _s.etatF)
      && (!q || [x.eleve.matricule, x.eleve.nom + ' ' + x.eleve.prenom, x.eleve.prenom + ' ' + x.eleve.nom].some(t => String(t).toLowerCase().includes(q))));
    const nb = k => tous.filter(x => x.etat === k).length;
    const ETAT = { a_faire: ['orange', 'à réinscrire'], reinscrit: ['green', 'réinscrit'], parti: ['gray', 'parti / fin de cycle'] };
    const pct = tous.length ? Math.round((nb('reinscrit') + nb('parti')) / tous.length * 100) : 0;
    return `${prec ? cartes([['fa-hourglass-half', 'orange', nb('a_faire'), 'À réinscrire', 'etatF', 'a_faire'], ['fa-user-check', 'green', nb('reinscrit'), 'Réinscrits', 'etatF', 'reinscrit'],
        ['fa-sign-out-alt', 'purple', nb('parti'), 'Partis / fin de cycle', 'etatF', 'parti'], ['fa-tasks', 'blue', pct + ' %', 'Dossiers traités', 'etatF', '']]) : ''}
      <div class="card" style="margin-bottom:1rem">
      <div class="card-header" style="flex-wrap:wrap;gap:.5rem"><div><div class="card-title"><i class="fas fa-user-check"></i> Réinscrire en ${annee(v)}</div>
        <div class="card-subtitle">${prec ? `Élèves inscrits en <strong>${annee(prec)}</strong> (année précédente enregistrée) — ${nb('a_faire')} à réinscrire, ${nb('reinscrit')} réinscrit(s), ${nb('parti')} parti(s).` : 'Aucune année précédente enregistrée : utilisez les Inscriptions ou l\'admission.'} Changez d'année avec le sélecteur en haut.</div></div></div>
      ${v.statut === 'cloturee' ? `<div class="alert alert-warning"><i class="fas fa-lock"></i><div>${annee(v)} est clôturée : sélectionnez l'année à préparer pour réinscrire.</div></div>` : ''}
      <div class="table-toolbar"><div class="table-toolbar-left" style="flex-wrap:wrap">
        <div class="search-box"><i class="fas fa-id-card"></i><input type="text" id="ri-q" placeholder="Matricule ou nom…" value="${esc(_s.q)}" oninput="Reinscription.filtrer('q', this.value)" autocomplete="off"></div>
        <select class="filter-select" onchange="Reinscription.filtrer('classeF', this.value)"><option value="">Toutes les classes ${prec ? annee(prec) : ''}</option>${classes.map(c => `<option value="${c.id}" ${+_s.classeF === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select>
        <select class="filter-select" onchange="Reinscription.filtrer('etatF', this.value)"><option value="">Tous les états</option>${Object.entries(ETAT).map(([k, [, t]]) => `<option value="${k}" ${_s.etatF === k ? 'selected' : ''}>${t} (${nb(k)})</option>`).join('')}</select>
      </div></div>
      <div id="ri-liste">${App.buildTable([
        { label: 'Élève', render: x => `<div style="display:flex;align-items:center;gap:.6rem">${App.avatar(x.eleve, 32)}<div><strong>${nomEleve(x.eleve)}</strong><br><small style="color:var(--text-muted)">${esc(x.eleve.matricule)}</small></div></div>` },
        { label: `Classe ${prec ? annee(prec) : ''}`, render: x => `${libCS(x.classe, x.salle)}${x.classe?.examen ? ' <span class="badge badge-purple">examen</span>' : ''}` },
        { label: 'État', render: x => `<span class="badge badge-${ETAT[x.etat][0]}">${ETAT[x.etat][1]}</span>` },
        { label: '', render: x => `<button class="btn btn-sm ${x.etat === 'a_faire' ? 'btn-primary' : 'btn-secondary'}" onclick="Reinscription.choisir(${x.eleve.id})">${x.etat === 'a_faire' ? '<i class="fas fa-arrow-right"></i> Réinscrire' : 'Ouvrir'}</button>` }
      ], l, prec ? 'Aucun élève ne correspond aux filtres.' : 'Aucune année précédente.')}</div>
      <p class="form-hint" style="margin-top:.5rem"><i class="fas fa-info-circle"></i> Un ancien élève absent au moins une année n'apparaît pas ici : utilisez « B · Réinscrire (retour) ». Recherche d'un autre élève :
        <input class="form-control" style="display:inline-block;width:auto;min-width:220px;padding:.2rem .5rem" placeholder="Matricule exact + Entrée" onkeydown="if(event.key==='Enter')Reinscription.rechercher(this.value)"></p>
    </div>`;
  }

  /** Cartes d'indicateurs (cliquables = filtre rapide) */
  const cartes = l => `<div class="stats-grid" style="margin-bottom:1rem">${l.map(([ico, coul, v, lib, k, val]) => `<div class="stat-card" ${k ? `style="cursor:pointer" onclick="Reinscription.filtrer('${k}', '${val}')" title="Filtrer la liste"` : ''}>
    <div class="stat-icon ${coul}"><i class="fas ${ico}"></i></div><div class="stat-info"><div class="stat-value">${v}</div><div class="stat-label">${lib}</div></div></div>`).join('')}</div>`;
  /** Fil des étapes du formulaire (fait / en cours / à venir) */
  const fil = l => `<div class="ri-fil" style="display:flex;gap:.35rem;flex-wrap:wrap;margin:.25rem 0 1rem">${l.map(([lib, fait], k) => { const cour = !fait && l.slice(0, k).every(x => x[1]);
    return `<span class="badge badge-${fait ? 'green' : cour ? 'blue' : 'gray'}" style="padding:.35rem .6rem;font-size:.78rem">${fait ? '<i class="fas fa-check"></i>' : (k + 1) + '.'} ${lib}</span>`; }).join('<i class="fas fa-chevron-right" style="align-self:center;color:var(--text-muted);font-size:.7rem"></i>')}</div>`;

  /* ── Dossier commun : identité, historique, résultats, déclarations ── */
  function dossier(d, section) {
    const e = d.eleve;
    let corps = '';
    if (section === 'ordinaire') {
      if (d.mode === 'retour') corps = `<div class="alert alert-warning"><i class="fas fa-undo"></i><div>${esc(d.messages[0]?.texte || '')} Il s'agit d'un <strong>retour</strong> : la réinscription se fait dans la section B, avec une déclaration de résultat complète.
        <br><button class="btn btn-sm btn-primary" style="margin-top:.5rem" onclick="Reinscription.versRetour(${e.id})"><i class="fas fa-undo"></i> Ouvrir « Réinscrire (retour) »</button></div></div>`;
      else if (d.mode === 'nouveau') corps = formExterne(d);
      else if (d.mode === 'normal') corps = formOrdinaire(d);
      else corps = blocMessages(d) + (d.actions.includes('transfert') ? `<button class="btn btn-secondary" onclick="Reinscription.ouvrirTransfert()"><i class="fas fa-sign-out-alt"></i> Transférer</button>` : '');
    } else {
      if (d.mode === 'retour') corps = formRetour(d);
      else if (d.mode === 'normal') corps = `<div class="alert alert-info"><i class="fas fa-user-check"></i><div>Cet élève était inscrit l'année précédente : ce n'est pas un retour.
        <br><button class="btn btn-sm btn-primary" style="margin-top:.5rem" onclick="Reinscription.onglet('ordinaire', ${e.id})">Ouvrir « Réinscrire »</button></div></div>`;
      else corps = blocMessages(d);
    }
    return `<div class="card" style="margin-bottom:1rem"><div class="card-header" style="flex-wrap:wrap;gap:.5rem"><div class="card-title"><i class="fas fa-id-badge"></i> ${nomEleve(e)} <small style="color:var(--text-muted);font-weight:400">${esc(e.matricule)}</small></div>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap"><button class="btn btn-sm btn-secondary" onclick="Reinscription.effacer()"><i class="fas fa-arrow-left"></i> Retour à la liste</button>
          <button class="btn btn-sm btn-secondary" onclick="Scolarite.ficheEleve(${e.id})"><i class="fas fa-user"></i> Fiche élève</button></div></div>
        <div style="display:flex;gap:1rem;align-items:center;flex-wrap:wrap">
          ${e.photo ? `<img class="eleve-photo square" src="${e.photo}" style="width:64px;height:78px" alt="">` : `<div class="profile-avatar" style="width:64px;height:64px">${App.getInitials(e.prenom, e.nom)}</div>`}
          <div style="flex:1;min-width:240px;display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:.25rem .9rem;font-size:.88rem">
            <div>Sexe : ${e.sexe === 'F' ? 'Féminin' : 'Masculin'}</div>
            <div>Né(e) le : ${e.date_naissance ? App.formatDate(e.date_naissance) : '—'}${e.lieu_naissance ? ' à ' + esc(e.lieu_naissance) : ''}</div>
            <div>Parent : ${esc(e.nom_parent || '—')} ${e.telephone_parent ? '· ' + esc(e.telephone_parent) : ''}</div>
            <div>${d.mode === 'retour' ? 'Dernière classe' : 'Classe actuelle'} : <strong>${d.source ? libCS(d.source.classe, d.source.salle) + ' (' + annee(d.source.annee) + ')' : '—'}</strong></div>
            <div>Dossier : ${e.actif ? '<span class="badge badge-green">actif</span>' : '<span class="badge badge-gray">archivé</span>'}</div>
          </div></div></div>
      ${historique(d)}
      ${resultats(d)}
      ${corps}`;
  }
  const blocMessages = d => d.messages.map(m => `<div class="alert alert-${({ success: 'success', warning: 'warning', danger: 'danger' })[m.type] || 'info'}" style="margin-bottom:.5rem"><i class="fas ${m.type === 'success' ? 'fa-check-circle' : m.type === 'info' ? 'fa-info-circle' : 'fa-exclamation-triangle'}"></i><div>${esc(m.texte)}</div></div>`).join('');

  function historique(d) {
    const lignes = d.historique.map(h => {
      const st = { inscrit: ['green', 'inscrit'], termine: ['gray', 'terminée'], transfere: ['purple', 'transféré'], abandon: ['red', 'abandon'] }[h.inscription.statut] || ['gray', h.inscription.statut];
      const dec = h.decision;
      return `<tr><td>${annee(h.annee)}</td><td><strong>${libCS(h.classe, h.salle)}</strong>${h.classe?.examen ? ' <span class="badge badge-purple">examen</span>' : ''}</td>
        <td><span class="badge badge-${st[0]}">${st[1]}</span></td>
        <td>${h.annuel?.moyenne !== null && h.annuel?.moyenne !== undefined ? `<strong>${fm(h.annuel.moyenne)}</strong>/${h.categorie.bareme}${h.utilisable ? '' : ' <span class="badge badge-orange" title="' + esc(h.manque) + '">incomplète</span>'}` : nd(h.manque)}</td>
        <td>${dec ? `<span class="badge badge-${COUL[dec.decision] || 'gray'}">${esc(DB.DECISIONS[dec.decision] || dec.decision)}</span>` : '<span style="color:var(--text-muted)">—</span>'}</td>
        <td>${h.inscription.sortie ? `${h.inscription.sortie.type === 'transfert' ? 'Transfert' : 'Fin de parcours'} le ${App.formatDate(h.inscription.sortie.date)}${h.inscription.sortie.etablissement ? ' → ' + esc(h.inscription.sortie.etablissement) : ''}` : '—'}</td></tr>`;
    }).join('');
    const absences = d.annees_absence?.length ? `<tr style="background:var(--bg)"><td colspan="6"><i class="fas fa-pause-circle"></i> Non inscrit(e) en ${d.annees_absence.map(a => esc(a.annee)).join(', ')}</td></tr>` : '';
    const decl = d.declarations.map(x => `<tr style="${x.statut === 'remplacee' ? 'opacity:.6' : ''}"><td>${App.formatDate(x.date, true)}</td><td>${x.type === 'retour' ? 'Retour' : 'Réinscription'}</td><td>${esc(x.annee_reference)}</td><td>${esc(x.classe_precedente || '—')}${x.etablissement ? `<br><small>${esc(x.etablissement)}</small>` : ''}</td>
      <td>${esc(DB.LIB_RESULTATS[x.resultat] || x.resultat)}${x.moyenne_annuelle !== null ? ` · ${fm(x.moyenne_annuelle)}/${x.bareme}` : ''}</td>
      <td>${x.examen ? `PV ${esc(x.examen.pv || '—')} · ${esc(x.examen.ecole_origine || '—')}<br><small>moy. ${x.examen.moyenne_nationale ?? '—'} · rang ${x.examen.rang_national ?? '—'}</small>` : '—'}</td>
      <td>${esc(DB.DECISIONS[x.decision] || x.decision_proposee || '—')}${x.id_classe_destination ? ` → ${libCS(DB.getClasseById(x.id_classe_destination), salleDe(x.id_salle_destination))}` : ''}</td>
      <td>${esc(x.par?.nom || '—')}${x.statut === 'remplacee' ? '<br><span class="badge badge-gray">remplacée</span>' : x.statut === 'annulee' ? '<br><span class="badge badge-red">annulée</span>' : ''}
        ${x.motif_correction ? `<br><small title="Motif de la correction"><i class="fas fa-pen"></i> ${esc(x.motif_correction)}</small>` : ''}
        ${x.statut === 'valide' && DB.peut('passages.modifier') && !DB.consultationSeule() ? `<br><button class="btn btn-sm btn-ghost" onclick="Reinscription.corrigerDeclaration(${x.id})"><i class="fas fa-pen"></i> Corriger</button>` : ''}</td></tr>`).join('');
    const ant = d.antecedents.map(a => `<tr><td>${esc(a.annee || '—')}</td><td>${esc(a.classe || '—')}</td><td>${esc(a.etablissement)}</td>
      <td>${a.moyenne === null ? nd('Non déclarée') : `${fm(a.moyenne)}/${a.bareme}`}</td><td>${esc(({ passage: 'Passage', redoublement: 'Redoublement', admis: 'Admis', autre: 'Autre' })[a.decision] || '—')}</td>
      <td>${esc(a.observations || '—')}</td></tr>`).join('');
    const annul = DB.getPassages({ id_eleve: d.eleve.id }).filter(p => p.statut === 'annule' && p.type === 'reinscription');
    const modifs = d.historique.flatMap(h => (h.inscription.historique_modifications || []).map(m => ({ ...m, annee: h.annee })));
    const mv = [...d.mouvements, ...annul].map(p => `<tr style="${p.statut === 'annule' ? 'opacity:.6' : ''}"><td>${App.formatDate(p.date_decision, true)}</td><td><span class="badge badge-${COUL[p.decision] || 'gray'}">${esc(DB.DECISIONS[p.decision] || p.decision)}</span></td>
      <td>${libCS(DB.getClasseById(p.id_classe_origine), salleDe(p.id_salle_origine))} <small style="color:var(--text-muted)">${annee(DB.getAnneeById(p.id_annee_origine))}</small></td>
      <td>${p.id_classe_destination ? `${libCS(DB.getClasseById(p.id_classe_destination), salleDe(p.id_salle_destination))} <small style="color:var(--text-muted)">${annee(DB.getAnneeById(p.id_annee_destination))}</small>` : '—'}</td>
      <td>${p.moyenne_annuelle !== null && p.moyenne_annuelle !== undefined ? fm(p.moyenne_annuelle) + (p.seuil ? ` <small>(seuil ${fm(p.seuil, 1)})</small>` : '') : '—'}</td>
      <td>${esc(p.valide_par?.nom || '—')}</td><td>${esc([p.motif, p.reference, p.transfert?.etablissement].filter(Boolean).join(' · ') || '—')}${p.statut === 'annule' ? ` <span class="badge badge-red" title="${esc(p.motif_refus || '')}">annulée</span>` : ''}</td></tr>`).join('')
      + modifs.map(m => `<tr><td>${App.formatDate(m.date, true)}</td><td><span class="badge badge-orange">correction d'inscription</span></td>
        <td>${libCS(DB.getClasseById(m.avant.id_classe), salleDe(m.avant.id_salle))} <small>(${esc(m.avant.statut)})</small></td><td>${libCS(DB.getClasseById(m.apres.id_classe), salleDe(m.apres.id_salle))} <small>(${esc(m.apres.statut)})</small></td>
        <td>—</td><td>${esc(m.par?.nom || m.par || '—')}</td><td>${esc(m.motif || '—')}</td></tr>`).join('');
    return `<div class="card" style="margin-bottom:1rem" id="ri-historique"><div class="card-header"><div class="card-title"><i class="fas fa-history"></i> Historique scolaire</div>
        ${DB.peut('eleves.modifier') ? `<button class="btn btn-sm btn-secondary" onclick="Reinscription.ajouterDeclare()"><i class="fas fa-plus"></i> Antécédent (autre établissement)</button>` : ''}</div>
      ${lignes ? `<div class="table-container"><table><thead><tr><th>Année</th><th>Classe — salle</th><th>Statut</th><th>Moyenne annuelle</th><th>Décision</th><th>Sortie</th></tr></thead><tbody>${lignes}${absences}</tbody></table></div>`
        : '<p style="color:var(--text-muted);font-size:.88rem">Aucune inscription dans l\'établissement.</p>'}
      ${decl ? `<div class="form-section-title" style="margin-top:1rem">Déclarations de résultats</div>
        <div class="table-container"><table><thead><tr><th>Date</th><th>Type</th><th>Année réf.</th><th>Classe précédente</th><th>Résultat</th><th>Examen national</th><th>Décision → destination</th><th>Par</th></tr></thead><tbody>${decl}</tbody></table></div>` : ''}
      ${ant ? `<div class="form-section-title" style="margin-top:1rem">Antécédents déclarés (autre établissement) — non vérifiés</div>
        <div class="table-container"><table><thead><tr><th>Année</th><th>Classe</th><th>Établissement</th><th>Moyenne</th><th>Décision</th><th>Observations</th></tr></thead><tbody>${ant}</tbody></table></div>` : ''}
      ${mv ? `<details style="margin-top:1rem"><summary style="cursor:pointer;font-weight:600">Traçabilité des opérations (${d.mouvements.length + annul.length + modifs.length})</summary>
        <div class="table-container" style="margin-top:.5rem"><table><thead><tr><th>Date</th><th>Décision</th><th>Origine</th><th>Destination</th><th>Moyenne utilisée</th><th>Par</th><th>Motif / référence</th></tr></thead><tbody>${mv}</tbody></table></div></details>` : ''}
    </div>`;
  }

  function resultats(d) {
    const s = d.source;
    if (!s || d.mode !== 'normal') return '';
    const b = s.categorie?.bareme;
    return `<div class="card" style="margin-bottom:1rem"><div class="card-header"><div><div class="card-title"><i class="fas fa-chart-line"></i> Résultats ${annee(s.annee)} — ${libCS(s.classe, s.salle)}</div>
        <div class="card-subtitle">${esc(s.categorie?.nom || '')} · notes sur ${b} · seuil de passage ${fm(d.seuil, 2)}${d.examen ? ' · <strong>classe d\'examen</strong> : la moyenne interne reste indicative' : ''}</div></div></div>
      <div class="table-container"><table><thead><tr><th>Période</th><th>Moyenne</th><th>Rang</th><th>Saisie</th></tr></thead><tbody>
        ${s.periodes.map(p => `<tr><td>${esc(p.periode.nom)}</td><td>${p.moyenne === null ? nd('Aucune note pour cette période') : `<strong>${fm(p.moyenne)}</strong>/${b}`}</td>
          <td>${p.rang ? DB.rangLabel(p.rang) + ' / ' + p.effectif : '—'}</td><td>${p.moyenne === null ? '—' : p.complet ? '<span class="badge badge-green">complète</span>' : `<span class="badge badge-orange">${p.manquantes} note(s) manquante(s)</span>`}</td></tr>`).join('')}
        <tr style="background:var(--bg)"><td><strong>Moyenne annuelle</strong></td><td>${s.annuel?.moyenne !== null && s.annuel?.moyenne !== undefined ? `<strong>${fm(s.annuel.moyenne)}</strong>/${b}` : nd(s.manque)}</td>
          <td>${s.annuel?.rang && s.utilisable ? DB.rangLabel(s.annuel.rang) + ' / ' + s.annuel.effectif : '—'}</td>
          <td>${s.utilisable ? `<span class="badge badge-${d.atteint ? 'green' : 'red'}">${d.atteint ? 'seuil atteint' : 'seuil non atteint'}</span>` : `<span class="badge badge-orange" title="${esc(s.manque)}">non exploitable</span>`}</td></tr>
      </tbody></table></div>
    </div>`;
  }

  /* ── Sélecteurs partagés ── */
  function choixClasses(l, sel, cle) {
    return `<div class="reco-grid">${l.map(c => `<label class="reco-item"><input type="radio" name="ri-cl-${cle}" ${sel === c.id ? 'checked' : ''} onchange="Reinscription.maj('${cle}.classe', ${c.id}, 1)">
      <span><strong>${esc(c.nom)}</strong>${c.examen ? ' <span class="badge badge-purple">examen</span>' : ''}<small>ordre ${c.ordre} · ${esc(DB.getCategorieById(c.id_categorie)?.nom || '')} · ${DB.getNbInscrits(c.id, c.id_annee)} inscrit(s)</small></span></label>`).join('')}</div>`;
  }
  function choixSalle(id_classe, sel, cle) {
    if (!id_classe) return '';
    const c = DB.getClasseById(id_classe), ss = DB.getSalles({ id_classe, actives: true });
    if (!ss.length) return `<p class="form-hint"><i class="fas fa-door-open"></i> ${esc(c.nom)} n'a pas de salle : l'élève est inscrit dans la classe.</p>`;
    return `<div class="form-group"><label>Salle de ${esc(c.nom)} <span class="required">*</span></label>
      <select class="form-control" onchange="Reinscription.maj('${cle}.salle', +this.value || null, 1)"><option value="">— Choisir la salle —</option>${ss.map(s => { const n = DB.getNbInscrits(c.id, c.id_annee, s.id), plein = s.capacite && n >= s.capacite;
        return `<option value="${s.id}" ${sel === s.id ? 'selected' : ''} ${plein ? 'disabled' : ''}>${esc(s.nom)} — ${n}${s.capacite ? '/' + s.capacite : ''} élève(s)${plein ? ' (complète)' : ''}</option>`; }).join('')}</select></div>`;
  }
  const champ = (cle, k, lib, val, attrs = '') => `<div class="form-group"><label>${lib}</label><input class="form-control" value="${esc(val ?? '')}" oninput="Reinscription.maj('${cle}.${k}', this.value)" ${attrs}></div>`;
  function champsExamen(cle, ex) {
    const obl = DB.optionsReinscription().examen_obligatoire, r = obl ? ' <span class="required">*</span>' : '';
    return `<div class="form-section-title">Examen national${obl ? ' (champs obligatoires)' : ' (facultatif)'}</div>
      <div class="form-grid form-grid-2">
        ${champ(cle, 'ex.pv', 'Numéro / référence du PV' + r, ex.pv, 'maxlength="40" placeholder="Ex. : PV 2026/154"')}
        ${champ(cle, 'ex.ecole_origine', 'École d\'origine' + r, ex.ecole_origine, 'maxlength="120"')}
        ${champ(cle, 'ex.moyenne_nationale', 'Moyenne à l\'examen national (sur 20)' + r, ex.moyenne_nationale, 'inputmode="decimal" placeholder="Ex. : 11,25"')}
        ${champ(cle, 'ex.rang_national', 'Rang à l\'examen national' + r, ex.rang_national, 'inputmode="numeric" placeholder="Ex. : 37"')}
      </div>`;
  }
  const ligneRecap = (k, v) => `<tr><td style="color:var(--text-muted);padding:.25rem .75rem .25rem 0;white-space:nowrap">${k}</td><td style="padding:.25rem 0"><strong>${v}</strong></td></tr>`;

  /* ── A. Formulaire de décision ── */
  function formOrdinaire(d) {
    const a = _s.a, src = d.source, gerer = DB.peut('inscriptions.creer'), valideur = DB.peut('passages.valider');
    const peut = k => d.actions.includes(k);
    if (a.decision && !peut(a.decision)) a.decision = null;
    const fin = a.decision === 'passage' && d.successeurs.fin_cycle;
    const permises = a.decision === 'passage' ? d.successeurs.classes : a.decision === 'redoublement' ? d.meme : [];
    if (a.classe && !permises.some(c => c.id === a.classe)) { a.classe = null; a.salle = null; }
    if (!a.classe && permises.length === 1) a.classe = permises[0].id;
    if (a.salle && !DB.getSalles({ id_classe: a.classe, actives: true }).some(s => s.id === a.salle)) a.salle = null;
    const conforme = !!d.proposition && d.proposition === a.decision;
    const btn = (k, ico, lib, coul) => {
      const prop = d.proposition === k;
      return `<button class="btn ${a.decision === k ? 'btn-primary' : coul}" style="flex:1;min-width:220px;padding:.8rem" ${!peut(k) || !gerer ? `disabled title="${!gerer ? 'Permission insuffisante' : 'Non disponible (voir les messages)'}"` : ''} onclick="Reinscription.maj('a.decision', '${k}', 1)">
        <i class="fas ${ico}"></i> ${lib}${prop ? ' <span class="badge badge-green" style="margin-left:.35rem">proposé</span>' : ''}</button>`;
    };
    const resOpts = d.examen ? ['admis', 'echec', 'autre'] : ['passage', 'redoublement', 'autre'];
    const salleOk = !a.classe || !DB.getSalles({ id_classe: a.classe, actives: true }).length || a.salle;
    const pret = a.decision && (fin || (a.classe && salleOk)) && (conforme || (valideur && a.motif.trim().length >= 5));
    const dest = fin ? '<span class="badge badge-blue">Fin de cycle — parcours clôturé</span>' : a.classe ? `${libCS(DB.getClasseById(a.classe), salleDe(a.salle))} (${annee(d.cible)})` : '—';
    const exOk = !d.examen || (!!a.resultat && (!DB.optionsReinscription().examen_obligatoire || !!(a.ex.pv && a.ex.ecole_origine && String(a.ex.moyenne_nationale).trim() && String(a.ex.rang_national).trim())));
    return `<div class="card" style="margin-bottom:1rem;border:2px solid var(--accent)"><div class="card-header"><div class="card-title"><i class="fas fa-gavel"></i> Décision et réinscription en ${annee(d.cible)}</div></div>
      ${fil([['Décision', !!a.decision], ['Classe', !!a.decision && (fin || !!a.classe)], ['Salle', !!a.decision && (fin || (!!a.classe && !!salleOk))], ['Déclaration', !!a.decision && exOk && (conforme || a.motif.trim().length >= 5)], ['Enregistrement', false]])}
      ${blocMessages(d)}
      <div style="display:flex;gap:.6rem;flex-wrap:wrap;margin:.75rem 0">
        ${btn('passage', 'fa-arrow-up', d.successeurs.fin_cycle ? 'Passer — fin de cycle' : 'Passer en classe supérieure', 'btn-success')}
        ${btn('redoublement', 'fa-redo', 'Redoubler', 'btn-warning')}
        ${peut('transfert') ? `<button class="btn btn-secondary" ${DB.peut('inscriptions.modifier') ? '' : 'disabled'} onclick="Reinscription.ouvrirTransfert()"><i class="fas fa-sign-out-alt"></i> Transférer</button>` : ''}
      </div>
      ${a.decision ? `
        ${!conforme ? `<div class="alert alert-${valideur ? 'warning' : 'danger'}"><i class="fas fa-${valideur ? 'exclamation-triangle' : 'lock'}"></i><div>${d.proposition ? 'Cette décision diffère de la situation proposée par la moyenne annuelle.' : 'Aucune situation n\'est proposée par le système.'}
          ${valideur ? 'Indiquez le motif (5 caractères minimum) : il est enregistré avec la décision.' : 'Seul un utilisateur autorisé à <strong>valider les décisions de passage</strong> peut l\'enregistrer.'}</div></div>` : ''}
        ${fin ? '' : `<div class="form-section-title">${a.decision === 'passage' ? 'Classe supérieure (règles de succession)' : 'Classe de redoublement'}</div>
          ${permises.length ? choixClasses(permises, a.classe, 'a') : `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>${esc(d.successeurs.message || 'Aucune classe disponible.')}</div></div>`}
          ${choixSalle(a.classe, a.salle, 'a')}`}
        <div class="form-section-title">Déclaration du résultat ${annee(src.annee)}</div>
        <div class="form-grid form-grid-2">
          <div class="form-group"><label>Résultat ${d.examen ? 'à l\'examen <span class="required">*</span>' : ''}</label><select class="form-control" onchange="Reinscription.maj('a.resultat', this.value)">
            ${d.examen ? '<option value="">— Choisir —</option>' : ''}${resOpts.map(k => `<option value="${k}" ${(a.resultat || (d.examen ? '' : a.decision)) === k ? 'selected' : ''}>${esc(DB.LIB_RESULTATS[k])}</option>`).join('')}</select></div>
          ${champ('a', 'motif', `Motif ${conforme ? '(facultatif)' : '<span class="required">*</span>'}`, a.motif, 'maxlength="300"')}
          <div class="form-group form-full"><label>Observations</label><textarea class="form-control" rows="2" oninput="Reinscription.maj('a.obs', this.value)">${esc(a.obs)}</textarea></div>
        </div>
        ${d.examen ? champsExamen('a', a.ex) : ''}
        <div class="form-section-title">Récapitulatif</div>
        <table style="font-size:.9rem;margin-bottom:.75rem">
          ${ligneRecap('Élève', `${nomEleve(d.eleve)} (${esc(d.eleve.matricule)})`)}
          ${ligneRecap('Origine', `${libCS(src.classe, src.salle)} — ${annee(src.annee)}`)}
          ${ligneRecap('Moyenne annuelle', src.utilisable ? `${fm(src.annuel.moyenne)}/${src.categorie.bareme}` : 'non exploitable')}
          ${ligneRecap('Situation proposée', d.proposition ? esc(DB.DECISIONS[d.proposition]) : 'aucune')}
          ${ligneRecap('Décision', esc(fin ? DB.DECISIONS.sortie : d.examen && a.decision === 'passage' ? DB.DECISIONS.admis : DB.DECISIONS[a.decision]))}
          ${ligneRecap('Destination', dest)}
          ${ligneRecap('Enregistré par', esc([App.user?.prenom, App.user?.nom].filter(Boolean).join(' ') || App.user?.login || '—'))}
        </table>
        <div class="form-actions"><button class="btn btn-secondary" onclick="Reinscription.maj('a.decision', null, 1)">Annuler</button>
          <button class="btn btn-primary" ${pret ? '' : 'disabled title="Complétez la décision, la classe, la salle et le motif si nécessaire"'} onclick="Reinscription.confirmer()"><i class="fas fa-check"></i> Enregistrer la réinscription</button></div>` : ''}
    </div>`;
  }

  function confirmer() {
    const d = DB.dossierReinscription(_s.id, DB.getAnneeVue()?.id), a = _s.a, e = d.eleve;
    const declaration = { observations: a.obs };
    if (a.resultat) declaration.resultat = a.resultat;
    if (d.examen) declaration.examen = { ...a.ex };
    App.confirmModal('Confirmer la réinscription', `<div style="text-align:left"><p><strong>${nomEleve(e)}</strong> (${esc(e.matricule)})</p>
      <p>${libCS(d.source.classe, d.source.salle)} ${annee(d.source.annee)} → ${a.classe ? `<strong>${libCS(DB.getClasseById(a.classe), salleDe(a.salle))} ${annee(d.cible)}</strong>` : '<strong>fin de parcours</strong>'}</p>
      <p style="font-size:.85rem;color:var(--text-muted)">Une nouvelle inscription annuelle est créée (même dossier, même matricule) ; l'année précédente, ses notes et bulletins restent intacts.</p></div>`, () => {
      if (App.uneFois('reinscrire-' + e.id, () => true) === undefined) return;     // double clic : une seule réinscription
      try {
        const r = DB.reinscrire({ id_eleve: e.id, id_annee: d.cible.id, decision: a.decision, id_classe: a.classe, id_salle: a.salle, motif: a.motif, declaration }, App.user);
        App.toast('success', DB.DECISIONS[r.decision] || 'Réinscription enregistrée', r.id_classe_destination ? `${e.prenom} ${e.nom} inscrit(e) en ${[DB.getClasseById(r.id_classe_destination)?.nom, salleDe(r.id_salle_destination)?.nom].filter(Boolean).join(' — ')} (${d.cible.annee}).` : 'Parcours clôturé.', 5000);
        effacer();
      } catch (err) { App.liberer('reinscrire-' + e.id); App.toast('error', 'Réinscription refusée', err.message + ' Aucune donnée n\'a été modifiée.', 8000); }
    });
  }

  /* ══════════ B. RÉINSCRIRE (RETOUR) ══════════ */
  function sectionRetour(d) {
    const ans = anneesRetour(), c = DB.getAnneeById(_s.anneeRetour);
    const choixAnnee = `<div class="form-group" style="margin:0;min-width:220px"><label>Année de retour</label><select class="form-control" onchange="Reinscription.anneeRetour(+this.value)">
      ${ans.map(a => `<option value="${a.id}" ${a.id === _s.anneeRetour ? 'selected' : ''}>${esc(a.annee)} (${({ ouverte: 'en cours', preparation: 'en préparation' })[a.statut] || a.statut})</option>`).join('')}</select></div>`;
    if (!c) return `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Aucune année ouverte ou en préparation.</div></div>`;
    if (d) return `<div class="card" style="margin-bottom:1rem"><div style="display:flex;gap:1rem;align-items:flex-end;flex-wrap:wrap">${choixAnnee}<p class="form-hint" style="margin:0">Le retour est enregistré dans l'année choisie.</p></div></div>${dossier(d, 'retour')}`;
    const q = _s.q.toLowerCase();
    const tousR = DB.elevesRetour(c.id), indR = DB.analyseRetours({ id_annee_retour: c.id, id_annee_cible: c.id }).indicateurs;
    const l = tousR.filter(x => !q || [x.eleve.matricule, x.eleve.nom + ' ' + x.eleve.prenom, x.eleve.prenom + ' ' + x.eleve.nom].some(t => String(t).toLowerCase().includes(q)));
    return cartes([['fa-user-clock', 'orange', tousR.length, 'Anciens élèves non réinscrits'], ['fa-undo', 'green', indR.enregistres, 'Retours enregistrés en ' + esc(c.annee)],
        ['fa-file-signature', 'blue', indR.completes, 'Déclarations complètes'], ['fa-exclamation-circle', 'red', indR.incompletes, 'Reprises sans déclaration']]) + `<div class="card" style="margin-bottom:1rem">
      <div class="card-header" style="flex-wrap:wrap;gap:.5rem"><div><div class="card-title"><i class="fas fa-undo"></i> Réinscrire (retour) en ${annee(c)}</div>
        <button class="btn btn-sm btn-outline" style="margin-left:auto" onclick="Rapports._f.type='retours';App.navigate('resultats','rapports')"><i class="fas fa-chart-line"></i> Rapport d'analyse des retours</button>
        <div class="card-subtitle">Anciens élèves non inscrits pendant au moins une année scolaire enregistrée entre leur dernière inscription et ${annee(c)}. Une déclaration de résultat complète est obligatoire.</div></div></div>
      <div class="table-toolbar"><div class="table-toolbar-left" style="flex-wrap:wrap;align-items:flex-end">${choixAnnee}
        <div class="search-box"><i class="fas fa-id-card"></i><input type="text" id="ri-q" placeholder="Matricule ou nom…" value="${esc(_s.q)}" oninput="Reinscription.filtrer('q', this.value)" autocomplete="off"></div></div></div>
      ${App.buildTable([
        { label: 'Élève', render: x => `<div style="display:flex;align-items:center;gap:.6rem">${App.avatar(x.eleve, 32)}<div><strong>${nomEleve(x.eleve)}</strong><br><small style="color:var(--text-muted)">${esc(x.eleve.matricule)}</small></div></div>` },
        { label: 'Dernière année', render: x => annee(x.annee) },
        { label: 'Dernière classe', render: x => libCS(x.classe, x.salle) },
        { label: 'Années sans inscription', render: x => x.annees_absence.map(a => `<span class="badge badge-gray">${esc(a.annee)}</span>`).join(' ') },
        { label: '', render: x => `<button class="btn btn-sm btn-primary" onclick="Reinscription.choisir(${x.eleve.id})"><i class="fas fa-undo"></i> Réinscrire</button>` }
      ], l, 'Aucun ancien élève à réintégrer pour cette année.')}
    </div>`;
  }

  function formRetour(d) {
    const b = _s.b, x = b.decl, gerer = DB.peut('inscriptions.creer'), src = d.source;
    // valeurs par défaut issues du dossier (modifiables)
    if (!b.eq) b.eq = d.equivalente?.id || null;
    if (!x.annee_reference) { const y = +((/\d{4}/.exec(d.cible.annee) || [])[0] || 0); if (y) x.annee_reference = `${y - 1}-${y}`; }
    const eq = d.classes_cible.find(c => c.id === b.eq) || null;
    const examen = !!eq?.examen || b.examen;
    const bareme = eq ? DB.getCategorieById(eq.id_categorie)?.bareme || 20 : 20;
    const dec = x.decision_proposee;
    let permises = [], message = '';
    if (eq && dec === 'passage') { const s = DB.classesSuivantes(eq.id, d.cible.id); permises = s.classes; message = s.message; }
    else if (eq && dec === 'redoublement') permises = DB.classesMemeNiveau(eq.id, d.cible.id);
    if (b.classe && !permises.some(c => c.id === b.classe)) { b.classe = null; b.salle = null; }
    if (!b.classe && permises.length === 1) b.classe = permises[0].id;
    if (b.salle && !DB.getSalles({ id_classe: b.classe, actives: true }).some(s => s.id === b.salle)) b.salle = null;
    const salleOk = !b.classe || !DB.getSalles({ id_classe: b.classe, actives: true }).length || b.salle;
    const exOk = !examen || !DB.optionsReinscription().examen_obligatoire || (b.ex.pv && b.ex.ecole_origine && String(b.ex.moyenne_nationale).trim() && String(b.ex.rang_national).trim());
    const declComplete = /^\d{4}-\d{4}$/.test(x.annee_reference) && x.classe_precedente.trim() && eq && x.resultat && dec && exOk;
    const pret = gerer && declComplete && b.classe && salleOk;
    const r = ' <span class="required">*</span>';
    return `<div class="card" style="margin-bottom:1rem;border:2px solid var(--accent)"><div class="card-header"><div class="card-title"><i class="fas fa-file-signature"></i> Déclaration des résultats (obligatoire)</div>
        <span class="badge badge-${declComplete ? 'green' : 'orange'}">${declComplete ? 'complète' : 'incomplète'}</span></div>
      ${fil([['Déclaration', !!declComplete], ['Classe', !!declComplete && !!b.classe], ['Salle', !!declComplete && !!b.classe && !!salleOk], ['Enregistrement', false]])}
      ${blocMessages(d)}
      <div class="form-grid form-grid-3">
        ${champ('b', 'decl.annee_reference', 'Année scolaire de référence' + r, x.annee_reference, 'placeholder="2025-2026" maxlength="9"')}
        ${champ('b', 'decl.classe_precedente', 'Classe précédemment fréquentée' + r, x.classe_precedente, `placeholder="Ex. : ${esc(src?.classe?.nom || '8ème Année')}"`)}
        ${champ('b', 'decl.etablissement', 'Établissement fréquenté', x.etablissement, 'placeholder="Si autre établissement"')}
        <div class="form-group"><label>Correspond à la classe${r}</label><select class="form-control" onchange="Reinscription.maj('b.eq', +this.value || null, 1)"><option value="">— Choisir —</option>
          ${d.classes_cible.map(c => `<option value="${c.id}" ${b.eq === c.id ? 'selected' : ''}>${esc(c.nom)} (ordre ${c.ordre})${c.examen ? ' — examen' : ''}</option>`).join('')}</select>
          <span class="form-hint">Classe de l'établissement équivalente à celle déclarée.</span></div>
        <div class="form-group"><label>Moyenne annuelle (si disponible)</label><div style="display:flex;gap:.35rem"><input class="form-control" value="${esc(x.moyenne_annuelle)}" inputmode="decimal" oninput="Reinscription.maj('b.decl.moyenne_annuelle', this.value)" placeholder="Ex. : 12,5">
          <span style="align-self:center;white-space:nowrap">/ ${bareme}</span></div></div>
        <div class="form-group"><label>Résultat ou décision de fin d'année${r}</label><select class="form-control" onchange="Reinscription.maj('b.decl.resultat', this.value, 1)"><option value="">— Choisir —</option>
          ${DB.RESULTATS_DECLARES.map(k => `<option value="${k}" ${x.resultat === k ? 'selected' : ''}>${esc(DB.LIB_RESULTATS[k])}</option>`).join('')}</select></div>
        <div class="form-group"><label>Décision proposée${r}</label><select class="form-control" onchange="Reinscription.maj('b.decl.decision_proposee', this.value, 1)"><option value="">— Choisir —</option>
          <option value="passage" ${dec === 'passage' ? 'selected' : ''}>Passer en classe supérieure</option><option value="redoublement" ${dec === 'redoublement' ? 'selected' : ''}>Redoubler</option></select></div>
        <div class="form-group form-full"><label>Observations</label><textarea class="form-control" rows="2" oninput="Reinscription.maj('b.decl.observations', this.value)">${esc(x.observations)}</textarea></div>
      </div>
      ${eq?.examen ? '' : `<label style="display:flex;gap:.5rem;align-items:center;margin:.25rem 0 .5rem"><input type="checkbox" ${b.examen ? 'checked' : ''} onchange="Reinscription.maj('b.examen', this.checked, 1)"> La classe déclarée est une classe d'examen</label>`}
      ${examen ? champsExamen('b', b.ex) : ''}
      ${x.resultat === 'echec' && dec === 'passage' && examen ? '<div class="alert alert-danger"><i class="fas fa-ban"></i><div>Échec à l\'examen : le passage n\'est pas possible.</div></div>' : ''}
      <div class="form-section-title">Classe et salle de retour en ${annee(d.cible)}</div>
      ${!eq || !dec ? '<p class="form-hint">Choisissez la classe correspondante et la décision proposée : seules les classes compatibles sont alors proposées.</p>'
        : permises.length ? choixClasses(permises, b.classe, 'b') + choixSalle(b.classe, b.salle, 'b')
        : `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>${esc(message || 'Aucune classe compatible disponible.')}</div></div>`}
      ${champ('b', 'motif', 'Motif / commentaire (facultatif)', b.motif, 'maxlength="300"')}
      <div class="form-section-title">Récapitulatif</div>
      <table style="font-size:.9rem;margin-bottom:.75rem">
        ${ligneRecap('Élève', `${nomEleve(d.eleve)} (${esc(d.eleve.matricule)})`)}
        ${ligneRecap('Dernière inscription', src ? `${libCS(src.classe, src.salle)} — ${annee(src.annee)}` : '—')}
        ${ligneRecap('Années sans inscription', d.annees_absence.map(a => esc(a.annee)).join(', '))}
        ${ligneRecap('Déclaration', declComplete ? `${esc(x.annee_reference)} · ${esc(x.classe_precedente)} · ${esc(DB.LIB_RESULTATS[x.resultat])}` : '<span style="color:var(--danger)">incomplète</span>')}
        ${ligneRecap('Décision', dec ? (dec === 'passage' ? 'Passer en classe supérieure' : 'Redoubler') : '—')}
        ${ligneRecap('Destination', b.classe ? `${libCS(DB.getClasseById(b.classe), salleDe(b.salle))} (${annee(d.cible)})` : '—')}
      </table>
      <div class="form-actions"><button class="btn btn-secondary" onclick="Reinscription.effacer()">Annuler</button>
        <button class="btn btn-primary" ${pret ? '' : 'disabled title="La déclaration complète, la classe et la salle sont obligatoires"'} onclick="Reinscription.confirmerRetour()"><i class="fas fa-check"></i> Enregistrer le retour</button></div>
    </div>`;
  }

  function confirmerRetour() {
    const d = DB.dossierReinscription(_s.id, _s.anneeRetour), b = _s.b, e = d.eleve;
    const eq = d.classes_cible.find(c => c.id === b.eq);
    const examen = !!eq?.examen || b.examen;
    const declaration = { ...b.decl, bareme: eq ? DB.getCategorieById(eq.id_categorie)?.bareme : 20, classe_examen: b.examen, examen: examen ? { ...b.ex } : undefined };
    App.confirmModal('Confirmer le retour', `<div style="text-align:left"><p><strong>${nomEleve(e)}</strong> (${esc(e.matricule)})</p>
      <p>Retour en <strong>${libCS(DB.getClasseById(b.classe), salleDe(b.salle))} ${annee(d.cible)}</strong> — ${b.decl.decision_proposee === 'passage' ? 'passage' : 'redoublement'} déclaré.</p>
      <p style="font-size:.85rem;color:var(--text-muted)">La déclaration est conservée dans le dossier ; l'historique n'est jamais modifié.</p></div>`, () => {
      if (App.uneFois('retour-' + e.id, () => true) === undefined) return;
      try {
        DB.reinscrireRetour({ id_eleve: e.id, id_annee: d.cible.id, id_classe_equivalente: b.eq, decision: b.decl.decision_proposee, id_classe: b.classe, id_salle: b.salle, motif: b.motif, declaration }, App.user);
        App.toast('success', 'Retour enregistré', `${e.prenom} ${e.nom} réinscrit(e) en ${d.cible.annee}.`, 5000);
        effacer();
      } catch (err) { App.liberer('retour-' + e.id); App.toast('error', 'Retour refusé', err.message + ' Aucune donnée n\'a été modifiée.', 8000); }
    });
  }

  /* ── Admission (élève jamais inscrit ici) ── */
  const champsAntecedent = (p = '') => `
    <div class="form-section-title">Établissement d'origine — résultats DÉCLARÉS (non vérifiés)</div>
    <div class="form-grid form-grid-3">
      <div class="form-group"><label>Ancien établissement <span class="required">*</span></label><input class="form-control" id="${p}ae-etab"></div>
      <div class="form-group"><label>Dernière année scolaire</label><input class="form-control" id="${p}ae-annee" placeholder="2025-2026"></div>
      <div class="form-group"><label>Dernière classe fréquentée</label><input class="form-control" id="${p}ae-classe" placeholder="Ex. : 8ème Année"></div>
      <div class="form-group"><label>Moyenne annuelle déclarée</label><div style="display:flex;gap:.35rem"><input class="form-control" id="${p}ae-moy" placeholder="Ex. : 12,5">
        <select class="form-control" id="${p}ae-bar" style="max-width:90px"><option value="20">/ 20</option><option value="10">/ 10</option></select></div></div>
      <div class="form-group"><label>Décision antérieure</label><select class="form-control" id="${p}ae-dec"><option value="">— Non communiquée —</option>
        <option value="passage">Passage</option><option value="redoublement">Redoublement</option><option value="admis">Admis (examen)</option><option value="autre">Autre</option></select></div>
      <div class="form-group"><label>Observations / justificatifs</label><input class="form-control" id="${p}ae-obs" placeholder="Ex. : bulletin original présenté"></div>
    </div>`;
  const lireAntecedent = (p = '') => {
    const v = id => document.getElementById(p + id)?.value?.trim() || '';
    return v('ae-etab') || v('ae-annee') || v('ae-classe') || v('ae-moy') ? { etablissement: v('ae-etab'), annee: v('ae-annee'), classe: v('ae-classe'), moyenne: v('ae-moy'), bareme: +v('ae-bar') || 20, decision: v('ae-dec'), observations: v('ae-obs') } : null;
  };
  const selectClasseSalle = (classes, id_annee, id) => `<select class="form-control" id="${id}"><option value="">— Choisir la classe et la salle —</option>${App.optionsClasseSalle(classes, id_annee)}</select>`;
  function formExterne(d) {
    return `<div class="card" style="margin-bottom:1rem;border:2px solid var(--accent)"><div class="card-header"><div class="card-title"><i class="fas fa-school"></i> Admission en ${annee(d.cible)}</div></div>
      ${blocMessages(d)}
      <label style="display:flex;gap:.5rem;align-items:center;margin-bottom:.5rem"><input type="checkbox" id="ri-ext-on" checked onchange="document.getElementById('ri-ext-ant').style.display=this.checked?'':'none'"> L'élève vient d'un autre établissement</label>
      <div id="ri-ext-ant">${champsAntecedent()}</div>
      <div class="form-group" style="margin-top:.5rem"><label>Classe et salle d'admission en ${annee(d.cible)} <span class="required">*</span></label>${selectClasseSalle(d.classes_cible, d.cible.id, 'ri-ext-cl')}
        <span class="form-hint">À choisir après vérification des justificatifs : les résultats déclarés ne déterminent pas la classe automatiquement.</span></div>
      <div class="form-group"><label>Observations</label><input class="form-control" id="ri-obs"></div>
      <div class="form-actions"><button class="btn btn-secondary" onclick="Reinscription.effacer()">Annuler</button><button class="btn btn-primary" onclick="Reinscription.confirmerExterne()"><i class="fas fa-check"></i> Valider l'admission…</button></div></div>`;
  }
  function confirmerExterne() {
    const [cl, sa] = App.lireClasseSalle(document.getElementById('ri-ext-cl').value);
    if (!cl) { App.toast('error', 'Classe', 'Choisissez la classe d\'admission.'); return; }
    const on = document.getElementById('ri-ext-on').checked, ant = on ? lireAntecedent() : null;
    if (on && !ant?.etablissement) { App.toast('error', 'Ancien établissement', 'Renseignez l\'ancien établissement (ou décochez « vient d\'un autre établissement »).'); return; }
    const e = DB.getEleveById(_s.id), c = DB.getClasseById(cl), obs = document.getElementById('ri-obs')?.value || '';
    App.confirmModal('Admission', `Inscrire <strong>${nomEleve(e)}</strong> en <strong>${libCS(c, salleDe(sa))}</strong> ? ${ant ? 'Les résultats saisis seront enregistrés comme <em>déclarés</em>.' : ''}`, () => {
      try {
        DB.inscrireEleveExterne({ id_eleve: e.id, antecedent: ant, id_annee: DB.getAnneeVue()?.id, id_classe: cl, id_salle: sa, observations: obs }, App.user);
        App.toast('success', 'Admission enregistrée', `${e.prenom} ${e.nom} inscrit(e) en ${c.nom}.`); effacer();
      } catch (err) { App.toast('error', 'Admission refusée', err.message, 7000); }
    });
  }
  function nouvelExterne() {
    const v = DB.getAnneeVue();
    if (!v || v.statut === 'cloturee') { App.toast('warning', 'Année', 'Sélectionnez une année ouverte ou en préparation.'); return; }
    const classes = DB.getClasses(v.id).filter(c => c.statut !== 'inactive').sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
    App.openModal(`Admission — élève venant d'un autre établissement (${esc(v.annee)})`, `
      <div class="form-section-title">Identité</div>
      <div class="form-grid form-grid-3">
        <div class="form-group"><label>Prénom <span class="required">*</span></label><input class="form-control" id="nx-prenom"></div>
        <div class="form-group"><label>Nom <span class="required">*</span></label><input class="form-control" id="nx-nom"></div>
        <div class="form-group"><label>Sexe <span class="required">*</span></label><select class="form-control" id="nx-sexe"><option value="">—</option><option value="M">Masculin</option><option value="F">Féminin</option></select></div>
        <div class="form-group"><label>Date de naissance</label><input type="date" class="form-control" id="nx-ddn"></div>
        <div class="form-group"><label>Lieu de naissance</label><input class="form-control" id="nx-lieu"></div>
        <div class="form-group"><label>Matricule</label><input class="form-control" id="nx-mat" placeholder="Généré si vide"></div>
        <div class="form-group"><label>Parent / tuteur</label><input class="form-control" id="nx-parent"></div>
        <div class="form-group"><label>Téléphone parent</label><input class="form-control" id="nx-tel"></div>
      </div>
      ${champsAntecedent('nx-')}
      <div class="form-group"><label>Classe et salle d'admission <span class="required">*</span></label>${selectClasseSalle(classes, v.id, 'nx-cl')}</div>
      <p class="form-hint">Vérifiez qu'un dossier n'existe pas déjà (recherche par matricule ou par nom) : un ancien élève doit être réinscrit, pas recréé.</p>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button><button class="btn btn-primary" onclick="Reinscription.validerNouvelExterne()"><i class="fas fa-check"></i> Créer le dossier et inscrire</button>`, 'lg');
  }
  function validerNouvelExterne() {
    const v = id => document.getElementById(id).value.trim();
    const ant = lireAntecedent('nx-'), [cl, sa] = App.lireClasseSalle(v('nx-cl'));
    if (!ant?.etablissement) { App.toast('error', 'Ancien établissement', 'Renseignez l\'ancien établissement.'); return; }
    try {
      const r = DB.inscrireEleveExterne({ eleve: { prenom: v('nx-prenom'), nom: v('nx-nom'), sexe: v('nx-sexe'), date_naissance: v('nx-ddn') || '', lieu_naissance: v('nx-lieu'), matricule: v('nx-mat'), nom_parent: v('nx-parent'), telephone_parent: v('nx-tel') },
        antecedent: ant, id_classe: cl, id_salle: sa }, App.user);
      App.closeModal(); App.toast('success', 'Élève admis', `${r.eleve.prenom} ${r.eleve.nom} — matricule ${r.eleve.matricule}.`, 6000);
      _s.onglet = 'ordinaire'; choisir(r.eleve.id);
    } catch (err) { App.toast('error', 'Admission refusée', err.message + ' Aucune donnée n\'a été enregistrée.', 7000); }
  }

  /* ── Transfert ── */
  function ouvrirTransfert() {
    const d = DB.dossierReinscription(_s.id, DB.getAnneeVue()?.id), e = d.eleve;
    App.openModal(`Transférer — ${nomEleve(e)}`, `
      <div class="alert alert-info"><i class="fas fa-info-circle"></i><div>${d.inscriptionCible ? `L'inscription ${annee(d.cible)} sera close (statut « transféré »).` : `Aucune inscription ne sera créée en ${annee(d.cible)}.`} Le dossier, le matricule, les notes, les bulletins et l'historique sont conservés.</div></div>
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Date du transfert <span class="required">*</span></label><input type="date" class="form-control" id="tr-date" value="${new Date().toISOString().slice(0, 10)}"></div>
        <div class="form-group"><label>Établissement de destination</label><input class="form-control" id="tr-etab" placeholder="Facultatif"></div>
        <div class="form-group form-full"><label>Motif <span class="required">*</span></label><input class="form-control" id="tr-motif" placeholder="Ex. : déménagement de la famille"></div>
        <div class="form-group form-full"><label>Observations</label><textarea class="form-control" id="tr-obs" rows="2"></textarea></div>
      </div>`, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button><button class="btn btn-danger" onclick="Reinscription.validerTransfert()"><i class="fas fa-sign-out-alt"></i> Confirmer le transfert</button>`);
  }
  function validerTransfert() {
    const v = id => document.getElementById(id).value.trim();
    try {
      const e = DB.getEleveById(_s.id);
      DB.transfererEleve({ id_eleve: _s.id, id_annee: DB.getAnneeVue()?.id, date: v('tr-date'), motif: v('tr-motif'), etablissement: v('tr-etab'), observations: v('tr-obs') }, App.user);
      App.closeModal(); App.toast('success', 'Transfert enregistré', `${e.prenom} ${e.nom} : départ enregistré, dossier conservé.`, 5000);
      effacer();
    } catch (err) { App.toast('error', 'Transfert refusé', err.message, 7000); }
  }

  /* ── Antécédents déclarés ── */
  function ajouterDeclare() {
    const e = DB.getEleveById(_s.id);
    App.openModal(`Antécédent déclaré — ${nomEleve(e)}`, `${champsAntecedent('ad-')}
      <p class="form-hint">Informations conservées comme <strong>déclarées</strong> : elles ne remplacent jamais les résultats officiels ni la déclaration exigée pour un retour.</p>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button><button class="btn btn-primary" onclick="Reinscription.validerDeclare()"><i class="fas fa-save"></i> Enregistrer</button>`, 'lg');
  }
  function validerDeclare() {
    try { DB.ajouterAntecedent(_s.id, lireAntecedent('ad-') || {}); App.closeModal(); App.toast('success', 'Antécédent enregistré'); render(); }
    catch (err) { App.toast('error', 'Enregistrement refusé', err.message); }
  }

  /* ── Correction tracée d'une déclaration (permission « Décisions de passage — Corriger ») ── */
  function corrigerDeclaration(id) {
    const x = DB.getDeclarations().find(d => d.id === id); if (!x) return;
    const ex = x.examen || {}, v = k => esc(x[k] ?? '');
    App.openModal(`Corriger la déclaration ${esc(x.annee_reference)}`, `
      <div class="alert alert-info"><i class="fas fa-history"></i><div>Une nouvelle version est enregistrée avec votre motif ; la version actuelle est conservée « remplacée ». La décision déjà appliquée (${x.decision_proposee === 'passage' ? 'passage' : 'redoublement'}) ne peut pas être modifiée ici : annulez l'inscription puis refaites la réinscription.</div></div>
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Classe précédemment fréquentée</label><input class="form-control" id="cd-classe" value="${v('classe_precedente')}"></div>
        <div class="form-group"><label>Établissement</label><input class="form-control" id="cd-etab" value="${v('etablissement')}"></div>
        <div class="form-group"><label>Moyenne annuelle (sur ${x.bareme})</label><input class="form-control" id="cd-moy" value="${x.moyenne_annuelle ?? ''}" inputmode="decimal"></div>
        <div class="form-group"><label>Résultat</label><select class="form-control" id="cd-res">${DB.RESULTATS_DECLARES.map(k => `<option value="${k}" ${x.resultat === k ? 'selected' : ''}>${esc(DB.LIB_RESULTATS[k])}</option>`).join('')}</select></div>
        ${x.examen ? `<div class="form-group"><label>PV</label><input class="form-control" id="cd-pv" value="${esc(ex.pv || '')}"></div>
          <div class="form-group"><label>École d'origine</label><input class="form-control" id="cd-ecole" value="${esc(ex.ecole_origine || '')}"></div>
          <div class="form-group"><label>Moyenne à l'examen national</label><input class="form-control" id="cd-mn" value="${ex.moyenne_nationale ?? ''}"></div>
          <div class="form-group"><label>Rang à l'examen national</label><input class="form-control" id="cd-rn" value="${ex.rang_national ?? ''}"></div>` : ''}
        <div class="form-group form-full"><label>Observations</label><textarea class="form-control" id="cd-obs" rows="2">${v('observations')}</textarea></div>
        <div class="form-group form-full"><label>Motif de la correction <span class="required">*</span></label><input class="form-control" id="cd-motif" maxlength="300" placeholder="Ex. : bulletin original vérifié"></div>
      </div>`, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button><button class="btn btn-primary" onclick="Reinscription.validerCorrection(${id})"><i class="fas fa-save"></i> Enregistrer la correction</button>`, 'lg');
  }
  function validerCorrection(id) {
    App.uneFois('corr-decl-' + id, () => {
      const g = k => document.getElementById(k)?.value?.trim() ?? '';
      const x = DB.getDeclarations().find(d => d.id === id);
      const data = { classe_precedente: g('cd-classe'), etablissement: g('cd-etab'), moyenne_annuelle: g('cd-moy'), resultat: g('cd-res'), observations: g('cd-obs') };
      if (x?.examen) data.examen = { pv: g('cd-pv'), ecole_origine: g('cd-ecole'), moyenne_nationale: g('cd-mn'), rang_national: g('cd-rn') };
      try { DB.corrigerDeclaration(id, data, g('cd-motif')); App.closeModal(); App.toast('success', 'Déclaration corrigée', 'La version précédente est conservée dans l\'historique.'); render(); }
      catch (err) { App.liberer('corr-decl-' + id); App.toast('error', 'Correction refusée', err.message, 7000); }
    });
  }

  /* ── Navigation et état ── */
  let _tq = null;
  function filtrer(k, v) {
    _s[k] = v;
    if (k !== 'q') return render();
    clearTimeout(_tq); _tq = setTimeout(() => { render(); const i = document.getElementById('ri-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 200);
  }
  function maj(k, v, re) {
    const p = k.split('.'); let o = _s; while (p.length > 1) o = o[p.shift()];
    o[p[0]] = v;
    if (k === 'a.decision') Object.assign(_s.a, { classe: null, salle: null, resultat: '' });
    if (k === 'a.classe' || k === 'b.classe') _s[k[0]].salle = null;
    if (k === 'b.eq' || k === 'b.decl.decision_proposee') Object.assign(_s.b, { classe: null, salle: null });
    if (re) render();
  }
  function choisir(id, silencieux) {
    Object.assign(_s, { id: +id, ...vide() });
    const v = DB.getAnneeVue();
    if (_s.onglet === 'ordinaire' && v) { const d = DB.dossierReinscription(+id, v.id); if (d?.mode === 'retour') { _s.onglet = 'retour'; _s.anneeRetour = v.id; } }
    if (!silencieux) { render(); host()?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); }
  }
  function rechercher(q) {
    const l = DB.rechercherEleves(String(q || '').trim());
    if (!l.length) { App.toast('warning', 'Aucun élève', `Aucun élève ne correspond à « ${q} ».`); return; }
    choisir(l[0].id);
  }
  function versRetour(id) { _s.onglet = 'retour'; _s.anneeRetour = DB.getAnneeVue()?.id; choisir(id); }
  function onglet(k, id) { _s.onglet = k; _s.q = ''; if (id) choisir(id); else { _s.id = null; render(); } }
  function anneeRetour(id) { _s.anneeRetour = id; Object.assign(_s, vide()); render(); }
  function effacer() { Object.assign(_s, { id: null, ...vide() }); render(); }

  return { corrigerDeclaration, validerCorrection, render, onglet, filtrer, maj, choisir, rechercher, versRetour, anneeRetour, effacer, confirmer, confirmerRetour, ouvrirTransfert, validerTransfert,
    confirmerExterne, nouvelExterne, validerNouvelExterne, ajouterDeclare, validerDeclare };
})();

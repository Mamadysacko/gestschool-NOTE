/* ═══════════════════════════════════════════════════════════
   MODULE ADMINISTRATION — Utilisateurs, Rôles, Journal, Sauvegardes
═══════════════════════════════════════════════════════════ */

const Administration = (() => {

  /* Les rôles et leurs permissions sont des DONNÉES (DB.getRoles) : créés, modifiés et supprimés ici, sans toucher au code */
  const COULEURS = { red: 'danger', purple: 'info', blue: 'accent', green: 'success', orange: 'warning', gray: 'text-muted' };
  const roleInfo = k => { const r = DB.getRole(k); return r ? { label: r.nom, color: r.couleur || 'gray', icon: r.icone || 'fa-user-shield' } : { label: k, color: 'gray', icon: 'fa-user' }; };
  const badgeCouleur = c => ({ red: 'red', purple: 'purple', blue: 'blue', green: 'green' }[c] || 'gray');
  const aPerm = (r, id) => r.permissions.includes('*') || r.permissions.includes(id);
  /** Comptes, rôles et droits : ajouter, modifier, supprimer ou attribuer est réservé au Super Administrateur (contrôlé aussi par la couche de données) */
  const SA = perm => DB.estSuperAdmin() && DB.peut(perm);

  /* ════════════════════════════════
     ROUTAGE
  ════════════════════════════════ */
  function render(tab, subtab) {
    const t = tab || 'utilisateurs';
    const tabs = [
      { id:'utilisateurs', icon:'fas fa-users-cog',  label:'Utilisateurs' },
      { id:'roles',        icon:'fas fa-user-tag',   label:'Rôles & Permissions' },
      { id:'journal',      icon:'fas fa-history',    label:'Journal d\'activité' },
      { id:'sauvegardes',  icon:'fas fa-database',   label:'Sauvegardes' },
      ...(DB.estSuperAdmin() ? [{ id:'licence', icon:'fas fa-key', label:'Licence' }] : [])
    ];
    document.getElementById('page-content').innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1><i class="fas fa-shield-alt" style="color:var(--accent)"></i> Administration</h1>
          <p>Gestion des accès, sécurité et maintenance</p>
        </div>
      </div>
      ${App.buildTabs(tabs, t, 'Administration.switchTab')}
      <div id="admin-content"></div>`;
    switchTab(t, subtab);
  }

  function switchTab(tab) {
    const perms = { utilisateurs: 'utilisateurs.voir', roles: 'roles.voir', journal: 'journal.voir', sauvegardes: 'sauvegardes.voir' };
    if (perms[tab] && !DB.peut(perms[tab])) { document.getElementById('admin-content').innerHTML = '<div class="alert alert-danger"><i class="fas fa-lock"></i> Accès refusé.</div>'; return; }
    document.querySelectorAll('#page-content > .tabs-nav .tab-btn').forEach(b => {
      const bTab = b.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
      b.classList.toggle('active', bTab === tab);
    });
    switch(tab) {
      case 'utilisateurs': renderUtilisateurs(); break;
      case 'roles':        renderRoles(); break;
      case 'journal':      renderJournal(); break;
      case 'sauvegardes':  renderSauvegardes(); break;
      case 'licence':      renderLicence(); break;
    }
  }

  /* ════════════════════════════════
     LICENCE — consultation : Super Administrateur ; gestion (ajouter, modifier, désactiver, révoquer, supprimer) : compte propriétaire.
     Aucune clé n'est stockée en clair : une clé créée n'est affichée qu'une seule fois. Toutes les règles sont appliquées par la couche de données.
  ════════════════════════════════ */
  const _lic = { q: '', statut: '' };
  const BADGE_LIC = { disponible: ['green', 'fa-key'], utilisee: ['blue', 'fa-check-circle'], suspendue: ['orange', 'fa-pause-circle'], revoquee: ['red', 'fa-ban'], expiree: ['gray', 'fa-hourglass-end'] };
  const badgeLic = x => `<span class="badge badge-${BADGE_LIC[x.statut][0]}"><i class="fas ${BADGE_LIC[x.statut][1]}"></i> ${esc(x.libelle_statut)}</span>`;
  const dateCourte = d => d ? App.formatDate(d) : '—';
  function renderLicence() {
    const host = document.getElementById('admin-content');
    if (!DB.estSuperAdmin()) { host.innerHTML = '<div class="alert alert-danger"><i class="fas fa-lock"></i><div>Réservé au Super Administrateur.</div></div>'; return; }
    const proprio = DB.estProprietaire(), toutes = DB.getLicences(), archives = DB.getArchivesLicences();
    const nb = k => toutes.filter(x => x.statut === k).length, rest = nb('disponible');
    const q = _lic.q.toLowerCase();
    const l = toutes.filter(x => (!_lic.statut || x.statut === _lic.statut)
      && (!q || [x.n, x.empreinte, x.libelle, x.etablissement, x.annee, x.ecole_nom, x.libelle_statut, x.notes].some(v => String(v || '').toLowerCase().includes(q))));
    const carte = (ico, coul, v, lib, statut) => `<div class="stat-card" style="cursor:pointer" onclick="Administration.filtreStatutLicence('${statut}')" title="Filtrer">
      <div class="stat-icon ${coul}"><i class="fas ${ico}"></i></div><div class="stat-info"><div class="stat-value">${v}</div><div class="stat-label">${lib}</div></div></div>`;
    host.innerHTML = `
      <div class="stats-grid" style="margin-bottom:1.25rem">
        ${carte('fa-key', 'green', `${rest} / ${toutes.length}`, 'Clés disponibles', 'disponible')}
        ${carte('fa-check-circle', 'blue', nb('utilisee'), 'Utilisées (années activées)', 'utilisee')}
        ${carte('fa-pause-circle', 'orange', nb('suspendue') + nb('expiree'), 'Désactivées ou expirées', nb('suspendue') ? 'suspendue' : 'expiree')}
        ${carte('fa-ban', 'red', nb('revoquee'), 'Révoquées', 'revoquee')}
      </div>
      ${!rest ? `<div class="alert alert-danger" style="margin-bottom:1rem"><i class="fas fa-ban"></i><div><strong>Aucune clé disponible</strong> : aucune nouvelle année scolaire ne peut être créée. Les années existantes restent entièrement utilisables.${proprio ? ' Ajoutez une clé pour continuer.' : ''}</div></div>`
        : rest <= 2 ? `<div class="alert alert-warning" style="margin-bottom:1rem"><i class="fas fa-exclamation-triangle"></i><div>Il ne reste que ${rest} clé(s) disponible(s).</div></div>` : ''}
      <div class="card" style="margin-bottom:1rem">
        <div class="card-header"><div><div class="card-title"><i class="fas fa-check-double"></i> Vérifier une clé</div>
          <div class="card-subtitle">La vérification ne consomme pas la clé : elle n'est utilisée qu'à la création d'une nouvelle année scolaire (Paramétrage → Années scolaires).</div></div></div>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap">
          <input class="form-control" id="lic-cle" placeholder="MKS-XXXXX-XXXXX-XXXXX-XXXXX" autocomplete="off" spellcheck="false" style="flex:1;min-width:240px;font-family:monospace;letter-spacing:.5px;text-transform:uppercase" onkeydown="if(event.key==='Enter')Administration.verifierLicence()">
          <button class="btn btn-primary" onclick="Administration.verifierLicence()"><i class="fas fa-search"></i> Vérifier</button>
          ${rest ? `<button class="btn btn-secondary" onclick="App.navigate('parametrage','annees')"><i class="fas fa-calendar-plus"></i> Créer une année</button>` : ''}
        </div>
        <div id="lic-resultat" style="margin-top:.75rem"></div>
      </div>
      <div class="table-container" id="licence-table-wrap">
        <div class="table-toolbar">
          <div class="table-toolbar-left" style="flex-wrap:wrap">
            <div class="search-box"><i class="fas fa-search"></i><input type="text" id="searchInput" placeholder="N°, établissement, libellé, année…" value="${esc(_lic.q)}" oninput="Administration.filtrerLicences(this.value)"></div>
            <select class="filter-select" onchange="Administration.filtreStatutLicence(this.value)"><option value="">Tous les statuts</option>
              ${Object.entries(DB.STATUTS_LICENCE).map(([k, v]) => `<option value="${k}" ${_lic.statut === k ? 'selected' : ''}>${v} (${nb(k)})</option>`).join('')}</select>
          </div>
          <div class="table-toolbar-right">${proprio ? `<button class="btn btn-primary btn-sm" id="btnAdd" onclick="Administration.ouvrirAjoutLicence()"><i class="fas fa-plus"></i> Ajouter une clé</button>` : ''}</div>
        </div>
        ${App.buildTable([
          { label: 'N°', render: x => `<span class="badge badge-blue">${x.n}</span>${x.origine === 'origine' ? '<br><small style="color:var(--text-muted)">d\'origine</small>' : ''}` },
          { label: 'Identifiant', render: x => `<code title="Empreinte non réversible de la clé">${esc(x.empreinte)}…</code>` },
          { label: 'Établissement / libellé', render: x => `${x.etablissement ? `<strong>${esc(x.etablissement)}</strong>` : '<span style="color:var(--text-muted)">—</span>'}${x.libelle ? `<br><small>${esc(x.libelle)}</small>` : ''}` },
          { label: 'Statut', render: badgeLic },
          { label: 'Création', render: x => `<small>${x.origine === 'origine' ? 'Livraison' : dateCourte(x.cree_le)}</small>` },
          { label: 'Expiration', render: x => x.expire_le ? `<small style="${x.statut === 'expiree' ? 'color:var(--danger);font-weight:700' : ''}">${dateCourte(x.expire_le)}</small>` : '<small style="color:var(--text-muted)">aucune</small>' },
          { label: 'Utilisation', render: x => x.utilisee ? `<small><strong>${esc(x.annee)}</strong><br>${dateCourte(x.date)} · ${esc(x.par)}</small>` : '<small style="color:var(--text-muted)">—</small>' },
          { label: 'Actions', render: x => `<div class="table-actions">
              <button class="btn btn-sm btn-ghost" title="Consulter" aria-label="Consulter la clé n° ${x.n}" onclick="Administration.consulterLicence(${x.n})"><i class="fas fa-eye"></i></button>
              ${proprio ? `<button class="btn btn-sm btn-ghost" title="Modifier" aria-label="Modifier la clé n° ${x.n}" onclick="Administration.ouvrirModifLicence(${x.n})"><i class="fas fa-edit"></i></button>
                ${['disponible', 'suspendue', 'expiree'].includes(x.statut) ? `<button class="btn btn-sm btn-ghost" style="color:var(--${x.statut === 'suspendue' ? 'success' : 'warning'})" title="${x.statut === 'suspendue' ? 'Réactiver' : 'Désactiver'}" aria-label="${x.statut === 'suspendue' ? 'Réactiver' : 'Désactiver'} la clé n° ${x.n}" onclick="Administration.basculerLicence(${x.n})"><i class="fas fa-${x.statut === 'suspendue' ? 'play-circle' : 'pause-circle'}"></i></button>` : ''}
                ${!x.utilisee && x.statut !== 'revoquee' ? `<button class="btn btn-sm btn-ghost" style="color:var(--danger)" title="Révoquer (définitif)" aria-label="Révoquer la clé n° ${x.n}" onclick="Administration.ouvrirRevocationLicence(${x.n})"><i class="fas fa-ban"></i></button>` : ''}
                <button class="btn btn-sm btn-danger" title="Supprimer la clé n° ${x.n}" aria-label="Supprimer la clé n° ${x.n}" onclick="Administration.ouvrirSuppressionLicence(${x.n})"><i class="fas fa-trash"></i> Supprimer</button>` : ''}
            </div>` }
        ], l, toutes.length ? 'Aucune clé ne correspond aux filtres.' : 'Aucune clé dans le catalogue.')}
        <div class="table-footer"><span>${l.length} clé(s) affichée(s) sur ${toutes.length}</span></div>
      </div>
      ${archives.length ? `<details class="card" style="margin-top:1rem"><summary style="cursor:pointer;font-weight:700"><i class="fas fa-archive"></i> Licences supprimées — archives de traçabilité (${archives.length})</summary>
        <p class="form-hint" style="margin:.5rem 0">Une clé supprimée est retirée du catalogue et placée en liste noire : elle ne peut plus jamais activer l'application. Les années scolaires créées avec elle sont conservées.</p>
        <div class="table-container">${App.buildTable([
          { label: 'N°', render: a => `<span class="badge badge-gray">${a.n}</span>` },
          { label: 'Identifiant', render: a => `<code>${esc(a.empreinte)}…</code>` },
          { label: 'Établissement / libellé', render: a => esc([a.etablissement, a.libelle].filter(Boolean).join(' — ') || '—') },
          { label: 'État avant suppression', render: a => esc(DB.STATUTS_LICENCE[a.statut_avant] || a.statut_avant || '—') + (a.utilisation ? `<br><small>année ${esc(a.utilisation.annee)}</small>` : '') },
          { label: 'Supprimée le', render: a => `<small>${App.formatDate(a.supprimee_le, true)}</small>` },
          { label: 'Par', render: a => esc(a.par || '—') },
          { label: 'Motif', render: a => esc(a.motif || '—') }
        ], archives, '')}</div></details>` : ''}
      <div class="alert alert-info" style="margin-top:1rem"><i class="fas fa-shield-alt"></i><div>
        ${proprio ? '<strong>Compte propriétaire</strong> : vous gérez le catalogue des clés.' : '<strong>Consultation seule</strong> : la gestion des clés est réservée au compte propriétaire.'}<br>
        • <strong>Désactiver</strong> : suspension réversible. • <strong>Révoquer</strong> : définitif, la clé reste visible. • <strong>Supprimer</strong> : retirée du catalogue, archivée, jamais réacceptée.<br>
        • Chaque nouvelle année scolaire consomme une clé, qui ne sert qu'une seule fois. Toutes les opérations sont inscrites au journal (module LICENCE).</div></div>`;
  }
  function filtrerLicences(terme) {
    _lic.q = String(terme || '');
    clearTimeout(filtrerLicences._t);
    filtrerLicences._t = setTimeout(() => { renderLicence(); const i = document.getElementById('searchInput'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 200);
  }
  function filtreStatutLicence(s) { _lic.statut = _lic.statut === s && s ? '' : (s || ''); renderLicence(); }
  const licence = n => DB.getLicences().find(x => x.n === +n);
  function apresOperation(titre, detail) { App.closeModal(); renderLicence(); App.toast('success', titre, detail); }

  function consulterLicence(n) {
    const x = licence(n); if (!x) return;
    const ligne = (k, v) => `<tr><td style="color:var(--text-muted);padding:.3rem .9rem .3rem 0;white-space:nowrap">${k}</td><td style="padding:.3rem 0">${v}</td></tr>`;
    const hist = DB.peut('journal.voir') ? DB.getJournal({ module: 'LICENCE' }).filter(j => new RegExp(`n° ${x.n}\\b`).test(j.description || '')).slice(0, 15) : [];
    App.openModal(`Licence n° ${x.n}`, `
      <table style="font-size:.9rem;margin-bottom:1rem">
        ${ligne('Statut', badgeLic(x))}
        ${ligne('Identifiant (empreinte)', `<code>${esc(x.empreinte)}…</code>`)}
        ${ligne('Origine', x.origine === 'origine' ? 'Clé d\'origine (livrée avec l\'application)' : 'Clé ajoutée par le compte propriétaire')}
        ${ligne('Établissement associé', esc(x.etablissement || '—'))}
        ${ligne('Libellé', esc(x.libelle || '—'))}
        ${ligne('Création', x.origine === 'origine' ? 'Livraison' : App.formatDate(x.cree_le, true))}
        ${ligne('Expiration', x.expire_le ? dateCourte(x.expire_le) : 'aucune')}
        ${ligne('Renouvellement / notes', esc(x.notes || '—'))}
        ${x.utilisee ? ligne('Utilisée pour', `<strong>${esc(x.annee)}</strong> — ${App.formatDate(x.date, true)} par ${esc(x.par)}${x.ecole_nom ? ' (' + esc(x.ecole_nom) + ')' : ''}`) : ''}
        ${x.statut === 'revoquee' ? ligne('Révoquée le', `${App.formatDate(x.revoquee_le, true)} — ${esc(x.motif_revocation)}`) : ''}
        ${x.modifie_le ? ligne('Dernière modification', `${App.formatDate(x.modifie_le, true)} par ${esc(x.modifie_par || '—')}`) : ''}
      </table>
      ${hist.length ? `<div class="form-section-title">Historique (journal)</div><ul style="margin:0;padding-left:1.1rem;font-size:.84rem">${hist.map(j => `<li>${App.formatDate(j.date, true)} — ${esc(j.description)}</li>`).join('')}</ul>` : ''}`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>${DB.estProprietaire() ? `<button class="btn btn-primary" onclick="Administration.ouvrirModifLicence(${x.n})"><i class="fas fa-edit"></i> Modifier</button>` : ''}`, 'lg');
  }

  function champsLicenceForm(x, verrouExp) {
    return `<div class="form-grid form-grid-2">
      <div class="form-group"><label for="lic-etab">Établissement associé</label><input class="form-control" id="lic-etab" maxlength="120" value="${esc(x?.etablissement || '')}" placeholder="Client destinataire de la clé"></div>
      <div class="form-group"><label for="lic-libelle">Libellé</label><input class="form-control" id="lic-libelle" maxlength="80" value="${esc(x?.libelle || '')}" placeholder="Ex. : Licence année 2027-2028"></div>
      <div class="form-group"><label for="lic-exp">Date d'expiration (facultative)</label><input type="date" class="form-control" id="lic-exp" value="${esc(x?.expire_le || '')}" ${verrouExp ? 'disabled title="Non modifiable pour une clé utilisée ou révoquée"' : ''}>
        <span class="form-hint">Après cette date, la clé n'est plus acceptée.</span></div>
      <div class="form-group"><label for="lic-notes">Renouvellement / notes</label><input class="form-control" id="lic-notes" maxlength="300" value="${esc(x?.notes || '')}" placeholder="Ex. : facture, contrat, date de renouvellement"></div>
    </div>`;
  }
  const lireChampsLicence = () => ({ etablissement: document.getElementById('lic-etab').value, libelle: document.getElementById('lic-libelle').value, notes: document.getElementById('lic-notes').value,
    ...(document.getElementById('lic-exp').disabled ? {} : { expire_le: document.getElementById('lic-exp').value }) });

  function ouvrirAjoutLicence() {
    if (!DB.estProprietaire()) { App.toast('error', 'Accès refusé', 'Seul le compte propriétaire peut ajouter une clé.'); return; }
    App.openModal('Ajouter une clé de licence', `
      <div class="form-group"><label for="lic-nouvelle-cle">Clé</label>
        <input class="form-control" id="lic-nouvelle-cle" placeholder="Laissez vide pour générer une clé sécurisée" autocomplete="off" spellcheck="false" style="font-family:monospace;text-transform:uppercase">
        <span class="form-hint">12 à 40 lettres ou chiffres. La clé ne sera affichée qu'une seule fois : seule son empreinte est enregistrée.</span></div>
      ${champsLicenceForm(null, false)}`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-primary" onclick="Administration.ajouterLicence()"><i class="fas fa-key"></i> Créer la clé</button>`, 'lg');
  }
  function ajouterLicence() {
    App.uneFois('lic-ajout', () => {
      try {
        const result = DB.ajouterCleLicence({ cle: document.getElementById('lic-nouvelle-cle').value.trim() || undefined, ...lireChampsLicence() });
        App.closeModal(); renderLicence();
        App.openModal(`Clé n° ${result.n} créée — à conserver`, `
          <div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Copiez cette clé maintenant : <strong>elle ne pourra plus jamais être affichée</strong>.</div></div>
          <div style="display:flex;gap:.5rem"><input class="form-control" id="lic-cle-creee" value="${esc(result.cle)}" readonly onclick="this.select()" style="font-family:monospace;font-weight:700;font-size:1.05rem">
            <button class="btn btn-secondary" onclick="Administration.copierCle()"><i class="fas fa-copy"></i> Copier</button></div>`,
          `<button class="btn btn-primary" onclick="App.closeModal()">J'ai enregistré la clé</button>`);
        App.toast('success', 'Clé créée', `Clé n° ${result.n} ajoutée au catalogue.`);
      } catch (err) { App.liberer('lic-ajout'); App.toast('error', 'Création impossible', err.message, 7000); }
    });
  }
  function copierCle() {
    const i = document.getElementById('lic-cle-creee'); if (!i) return;
    i.select();
    const ok = () => App.toast('success', 'Clé copiée', 'Collez-la dans votre document de licences.');
    try { navigator.clipboard.writeText(i.value).then(ok, () => { document.execCommand('copy'); ok(); }); } catch { document.execCommand('copy'); ok(); }
  }
  function ouvrirModifLicence(n) {
    const x = licence(n); if (!x || !DB.estProprietaire()) return;
    const verrou = x.utilisee || x.statut === 'revoquee';
    App.openModal(`Modifier la clé n° ${x.n}`, `
      ${champsLicenceForm(x, verrou)}
      ${verrou ? `<p class="form-hint"><i class="fas fa-lock"></i> Clé ${x.utilisee ? 'utilisée' : 'révoquée'} : seuls l'établissement, le libellé et les notes sont modifiables.</p>`
        : `<div class="form-group"><label for="lic-remplacer">Remplacer la valeur de la clé (facultatif)</label>
            <input class="form-control" id="lic-remplacer" placeholder="Nouvelle clé : l'ancienne ne sera plus acceptée" autocomplete="off" spellcheck="false" style="font-family:monospace;text-transform:uppercase"></div>`}`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-primary" onclick="Administration.enregistrerModifLicence(${x.n})"><i class="fas fa-save"></i> Enregistrer</button>`, 'lg');
  }
  function enregistrerModifLicence(n) {
    App.uneFois('lic-modif-' + n, () => {
      try {
        const r = document.getElementById('lic-remplacer')?.value?.trim();
        DB.modifierCleLicence(n, { ...lireChampsLicence(), ...(r ? { cle: r } : {}) });
        apresOperation('Clé modifiée', `La clé n° ${n} a été mise à jour.`);
      } catch (err) { App.liberer('lic-modif-' + n); App.toast('error', 'Modification impossible', err.message, 7000); }
    });
  }
  function basculerLicence(n) {
    const x = licence(n); if (!x) return;
    const reactiver = x.statut === 'suspendue';
    App.confirmModal(reactiver ? 'Réactiver la clé' : 'Désactiver la clé', reactiver
      ? `Réactiver la clé n° ${x.n} ? Elle pourra de nouveau servir à créer une année scolaire.`
      : `Désactiver temporairement la clé n° ${x.n} ? Elle sera refusée jusqu'à sa réactivation.`, () => {
      try { reactiver ? DB.reactiverCleLicence(n) : DB.desactiverCleLicence(n); apresOperation(reactiver ? 'Clé réactivée' : 'Clé désactivée', `Clé n° ${n}.`); }
      catch (err) { App.toast('error', 'Opération impossible', err.message, 7000); }
    });
  }
  function ouvrirRevocationLicence(n) {
    const x = licence(n); if (!x) return;
    App.openModal(`Révoquer la clé n° ${x.n}`, `
      <div class="alert alert-danger"><i class="fas fa-ban"></i><div><strong>Révocation définitive.</strong> La clé restera visible dans le catalogue (traçabilité) mais ne sera plus jamais acceptée pour créer une année scolaire. Cette action ne peut pas être annulée.</div></div>
      <div class="form-group"><label for="lic-motif-revocation">Motif <span class="required">*</span></label><input class="form-control" id="lic-motif-revocation" maxlength="200" placeholder="Ex. : contrat résilié, clé divulguée"></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-danger" onclick="Administration.revoquerLicence(${x.n})"><i class="fas fa-ban"></i> Révoquer définitivement</button>`);
  }
  function revoquerLicence(n) {
    App.uneFois('lic-rev-' + n, () => {
      try { DB.revoquerCleLicence(n, document.getElementById('lic-motif-revocation').value); apresOperation('Clé révoquée', `La clé n° ${n} n'est plus acceptée.`); }
      catch (err) { App.liberer('lic-rev-' + n); App.toast('error', 'Révocation impossible', err.message, 7000); }
    });
  }
  function ouvrirSuppressionLicence(n) {
    if (!DB.estProprietaire()) { App.toast('error', 'Accès refusé', 'Seul le compte propriétaire peut supprimer une clé.'); return; }
    const x = licence(n); if (!x) { App.toast('error', 'Suppression impossible', 'Clé introuvable ou déjà supprimée.'); return; }
    App.openModal(`Supprimer la clé n° ${x.n}`, `
      <div class="alert alert-danger"><i class="fas fa-exclamation-triangle"></i><div><strong>Conséquences de la suppression :</strong><br>
        • la clé est retirée du catalogue des licences${x.utilisee ? ` et l'enregistrement de son utilisation (année ${esc(x.annee)}) est archivé` : ''} ;<br>
        • elle est placée en liste noire : <strong>elle ne pourra plus jamais activer l'application</strong>, ni être réintroduite ;<br>
        • une trace est conservée dans les archives et le journal d'audit ;<br>
        • les années scolaires, élèves et notes de l'établissement <strong>ne sont pas touchés</strong>.</div></div>
      <div class="form-group"><label for="lic-motif-suppression">Motif</label><textarea class="form-control" id="lic-motif-suppression" maxlength="200" rows="2"></textarea></div>
      <div class="form-group"><label for="lic-confirm">Pour confirmer, saisissez <strong>SUPPRIMER</strong></label><input class="form-control" id="lic-confirm" autocomplete="off"></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-danger" onclick="Administration.supprimerLicence(${x.n})"><i class="fas fa-trash"></i> Supprimer définitivement</button>`);
  }
  function supprimerLicence(n) {
    if (String(document.getElementById('lic-confirm')?.value || '').trim().toUpperCase() !== 'SUPPRIMER') { App.toast('warning', 'Confirmation requise', 'Saisissez SUPPRIMER pour confirmer.'); return; }
    App.uneFois('lic-sup-' + n, () => {
      try { DB.supprimerCleLicence(n, document.getElementById('lic-motif-suppression').value.trim()); apresOperation('Clé supprimée', `La clé n° ${n} a été supprimée et archivée.`); }
      catch (err) { App.liberer('lic-sup-' + n); App.toast('error', 'Suppression impossible', err.message, 7000); }
    });
  }
  function verifierLicence() {
    const box = document.getElementById('lic-resultat');
    try {
      const r = DB.verifierCleLicence(document.getElementById('lic-cle').value);
      box.innerHTML = `<div class="alert alert-${r.valide ? 'success' : 'danger'}"><i class="fas fa-${r.valide ? 'check-circle' : 'times-circle'}"></i><div>${esc(r.message)}</div></div>`;
    } catch (err) { box.innerHTML = `<div class="alert alert-danger"><i class="fas fa-lock"></i><div>${esc(err.message)}</div></div>`; }
  }


  /* ════════════════════════════════
     UTILISATEURS — chacun ne voit en détail et n'administre que SES SUBORDONNÉS (comptes qu'il a créés, directement ou non).
     Les supérieurs et les pairs n'apparaissent qu'avec leur nom et leur rôle ; le Super Administrateur racine est intouchable.
     Toutes les règles sont appliquées par la couche de données (DB.createAdmin / updateAdmin / supprimerAdmin) : l'écran ne fait que les refléter.
  ════════════════════════════════ */
  const esc = s => App.esc(s);
  function carteCompte(a, current) {
    const role = roleInfo(a.role), isMe = current?.id === a.id;
    const g = a.gerable, mod = g && SA('utilisateurs.modifier'), sup = g && SA('utilisateurs.supprimer');
    return `
      <div class="card" style="${isMe ? 'border-color:var(--accent);border-width:2px;' : ''}">
        <div style="display:flex;align-items:center;gap:.85rem;margin-bottom:1rem;">
          <div style="width:50px;height:50px;border-radius:50%;background:linear-gradient(135deg,var(--accent),#6366f1);display:flex;align-items:center;justify-content:center;font-size:1rem;font-weight:700;color:#fff;">${App.getInitials(a.prenom, a.nom)}</div>
          <div style="flex:1;min-width:0">
            <div style="font-weight:700;">${esc(a.prenom)} ${esc(a.nom)} ${isMe ? '<span style="font-size:.75rem;color:var(--accent)">(vous)</span>' : ''}</div>
            <div style="font-size:.8rem;color:var(--text-muted)">@${esc(a.utilisateur)}</div>
          </div>
          <span class="badge badge-${badgeCouleur(role.color)}"><i class="fas ${role.icon}"></i> ${esc(role.label)}</span>${a.proprietaire ? ' <span class="badge badge-purple" title="Compte propriétaire intégré : sommet de la hiérarchie, ne peut être ni supprimé ni modifié par un autre compte"><i class="fas fa-crown"></i> Propriétaire</span>' : ''}
        </div>
        <div style="font-size:.82rem;color:var(--text-muted);margin-bottom:.75rem;">
          <div><i class="fas fa-envelope" style="width:16px"></i> ${esc(a.email || '—')}</div>
          <div><i class="fas fa-phone" style="width:16px"></i> ${esc(a.tel || '—')}</div>
          ${a.cree_par_nom && !isMe ? `<div><i class="fas fa-sitemap" style="width:16px"></i> Créé par ${esc(a.cree_par_nom)}</div>` : ''}
          ${a.derniere_connexion ? `<div><i class="fas fa-clock" style="width:16px"></i> Dernière connexion : ${App.formatDate(a.derniere_connexion, true)}</div>` : ''}
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <span class="badge ${a.actif ? 'badge-green' : 'badge-red'}"><i class="fas ${a.actif ? 'fa-check-circle' : 'fa-times-circle'}"></i> ${a.actif ? 'Actif' : 'Inactif'}</span>
          <div style="display:flex;gap:.35rem;">
            ${isMe ? `<button class="btn btn-sm btn-ghost" onclick="App.monCompte()" title="Mon compte"><i class="fas fa-user-lock"></i></button>` : ''}
            ${mod ? `<button class="btn btn-sm btn-ghost" onclick="Administration.ouvrirFormUser(${a.id})" title="Modifier"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-ghost" onclick="Administration.reinitialiserMDP(${a.id})" title="Réinitialiser le mot de passe"><i class="fas fa-key"></i></button>` : ''}
            ${sup ? `<button class="btn btn-sm btn-ghost" style="color:var(--${a.actif ? 'warning' : 'success'})" onclick="Administration.toggleUserActif(${a.id},${a.actif})" title="${a.actif ? 'Désactiver' : 'Activer'}"><i class="fas fa-${a.actif ? 'user-slash' : 'user-check'}"></i></button>
              <button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Administration.supprimerUser(${a.id})" title="Supprimer"><i class="fas fa-trash"></i></button>` : ''}
          </div>
        </div>
      </div>`;
  }
  function renderUtilisateurs() {
    const comptes = DB.getAdmins(), current = App.user;
    const moi = comptes.filter(a => a.soi), subs = comptes.filter(a => a.gerable), autres = comptes.filter(a => a.prive);
    document.getElementById('admin-content').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;flex-wrap:wrap;gap:.75rem;">
        <div>
          <h3 style="font-size:1rem;font-weight:700;">Gestion des utilisateurs</h3>
          <p style="font-size:.85rem;color:var(--text-muted)">Vous administrez <strong>${subs.length}</strong> compte(s) placé(s) sous votre responsabilité${autres.length ? ` · ${autres.length} autre(s) compte(s) hors de votre périmètre (informations privées masquées)` : ''}.</p>
        </div>
        ${SA('utilisateurs.creer') ? `<button class="btn btn-primary" onclick="Administration.ouvrirFormUser(null)"><i class="fas fa-user-plus"></i> Nouvel utilisateur</button>` : ''}
      </div>
      <div class="alert alert-info" style="margin-bottom:1rem"><i class="fas fa-sitemap"></i><div><strong>Seul le Super Administrateur</strong> ajoute, modifie, supprime les comptes et attribue les droits. Un compte est subordonné à celui qui l'a créé : un Super Administrateur n'administre que ses subordonnés ; le compte propriétaire est au sommet de la hiérarchie.${DB.estSuperAdmin() ? '' : ' <br><i class="fas fa-lock"></i> Votre compte peut consulter cette page mais pas la modifier.'}</div></div>
      <div class="form-section-title">Mon compte</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:1rem;margin-bottom:1.25rem">${moi.map(a => carteCompte(a, current)).join('')}</div>
      <div class="form-section-title">Mes subordonnés</div>
      ${subs.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:1rem;margin-bottom:1.25rem">${subs.map(a => carteCompte(a, current)).join('')}</div>`
        : '<p style="color:var(--text-muted);font-size:.88rem;margin-bottom:1.25rem">Aucun compte sous votre responsabilité.</p>'}
      ${autres.length ? `<div class="form-section-title">Hors de votre périmètre</div>
        <div class="table-container">${App.buildTable([
          { label: 'Utilisateur', render: a => `<strong>${esc(a.prenom)} ${esc(a.nom)}</strong>` },
          { label: 'Rôle', render: a => `<span class="badge badge-${badgeCouleur(roleInfo(a.role).color)}">${esc(roleInfo(a.role).label)}</span>` },
          { label: 'Informations', render: () => '<span class="badge badge-gray"><i class="fas fa-lock"></i> privées</span>' }
        ], autres)}</div>` : ''}`;
  }

  function ouvrirFormUser(id) {
    const a = id ? DB.getAdminById(id) : null;
    if (a && !a.gerable) { App.toast('error', 'Accès refusé', 'Ce compte n\'est pas sous votre responsabilité.'); return; }
    const roles = DB.rolesAttribuables();
    App.openModal(a ? `Modifier : ${esc(a.prenom)} ${esc(a.nom)}` : 'Nouvel utilisateur', `
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Prénom <span class="required">*</span></label><input class="form-control" id="uf-prenom" value="${esc(a?.prenom || '')}" /></div>
        <div class="form-group"><label>Nom <span class="required">*</span></label><input class="form-control" id="uf-nom" value="${esc(a?.nom || '')}" /></div>
        <div class="form-group"><label>E-mail</label><input type="email" class="form-control" id="uf-email" value="${esc(a?.email || '')}" /></div>
        <div class="form-group"><label>Téléphone</label><input class="form-control" id="uf-tel" value="${esc(a?.tel || '')}" /></div>
        <div class="form-group"><label>Identifiant (login) <span class="required">*</span></label><input class="form-control" id="uf-user" value="${esc(a?.utilisateur || '')}" ${a ? 'readonly' : ''} autocomplete="off" /></div>
        <div class="form-group"><label>Rôle <span class="required">*</span></label>
          <select class="form-control" id="uf-role">${roles.map(r => `<option value="${r.code}" ${a?.role === r.code ? 'selected' : ''}>${esc(r.nom)}</option>`).join('')}
            ${a && !roles.some(r => r.code === a.role) ? `<option value="${a.role}" selected disabled>${esc(roleInfo(a.role).label)} (au-delà de vos droits)</option>` : ''}</select>
          <span class="form-hint">Seuls les rôles dont vous possédez toutes les permissions sont proposés.</span></div>
        ${!a ? `
          <div class="form-group"><label>Mot de passe <span class="required">*</span></label><input type="password" class="form-control" id="uf-mdp" placeholder="8 caractères min., lettres et chiffres" autocomplete="new-password" /></div>
          <div class="form-group"><label>Confirmer le mot de passe</label><input type="password" class="form-control" id="uf-mdp2" autocomplete="new-password" /></div>` : ''}
      </div>
      ${!a ? '<p class="form-hint"><i class="fas fa-sitemap"></i> Le nouveau compte sera placé sous votre responsabilité : il ne pourra ni voir vos informations privées ni administrer votre compte.</p>' : ''}`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-primary" onclick="Administration.saveUser(${id || 'null'})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }

  function saveUser(id) {
    const v = k => document.getElementById(k)?.value?.trim() ?? '';
    const data = { prenom: v('uf-prenom'), nom: v('uf-nom'), email: v('uf-email'), tel: v('uf-tel') };
    const role = document.getElementById('uf-role').value;
    try {
      if (id) {
        const a = DB.getAdminById(id);
        DB.updateAdmin(id, { ...data, ...(role && role !== a.role ? { role } : {}) });
        App.toast('success', 'Utilisateur mis à jour');
      } else {
        if (document.getElementById('uf-mdp').value !== document.getElementById('uf-mdp2').value) { App.toast('error', 'Mots de passe différents', 'La confirmation ne correspond pas.'); return; }
        DB.createAdmin({ ...data, utilisateur: v('uf-user'), mot_de_passe: document.getElementById('uf-mdp').value, role });
        App.toast('success', 'Utilisateur créé', `@${v('uf-user')}`);
      }
      App.closeModal(); renderUtilisateurs();
    } catch (err) { App.toast('error', 'Enregistrement refusé', err.message, 6000); }
  }

  function toggleUserActif(id, actuel) {
    const action = actuel ? 'Désactiver' : 'Activer';
    App.confirmModal(`${action} l'utilisateur`, `Confirmer : ${action.toLowerCase()} ce compte ?`, () => {
      try { DB.updateAdmin(id, { actif: actuel ? 0 : 1 }); App.toast('success', `Compte ${actuel ? 'désactivé' : 'activé'}`); renderUtilisateurs(); }
      catch (err) { App.toast('error', 'Action refusée', err.message, 6000); }
    }, actuel);
  }
  function supprimerUser(id) {
    const a = DB.getAdminById(id);
    App.confirmModal('Supprimer l\'utilisateur', `Supprimer le compte <strong>${esc(a?.prenom)} ${esc(a?.nom)}</strong> ? Il ne pourra plus se connecter ; son historique reste dans le journal et ses éventuels subordonnés passent sous votre responsabilité.`, () => {
      try { DB.supprimerAdmin(id); App.toast('success', 'Compte supprimé'); renderUtilisateurs(); }
      catch (err) { App.toast('error', 'Suppression refusée', err.message, 6000); }
    }, true);
  }

  function reinitialiserMDP(id) {
    App.openModal('Réinitialiser le mot de passe', `
      <div class="form-group"><label>Nouveau mot de passe <span class="required">*</span></label><input type="password" class="form-control" id="rmdp-1" placeholder="8 caractères min., lettres et chiffres" autocomplete="new-password" /></div>
      <div class="form-group" style="margin-top:.75rem;"><label>Confirmer</label><input type="password" class="form-control" id="rmdp-2" autocomplete="new-password" /></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-warning" onclick="Administration.confirmerResetMDP(${id})"><i class="fas fa-key"></i> Réinitialiser</button>`);
  }
  function confirmerResetMDP(id) {
    const mdp = document.getElementById('rmdp-1').value, mdp2 = document.getElementById('rmdp-2').value;
    if (mdp !== mdp2) { App.toast('error', 'Non identiques', 'La confirmation ne correspond pas.'); return; }
    try { DB.updateAdmin(id, { mot_de_passe: mdp }); App.toast('success', 'Mot de passe réinitialisé'); App.closeModal(); }
    catch (err) { App.toast('error', 'Réinitialisation refusée', err.message, 6000); }
  }

  /* ════════════════════════════════
     RÔLES & PERMISSIONS — matrice ressources × actions (consulter, créer, modifier, supprimer, valider, imprimer, exporter).
     On ne peut accorder que des permissions que l'on possède, et ne modifier que les rôles portés par ses subordonnés.
  ════════════════════════════════ */
  const ACTIONS_ORDRE = ['voir', 'creer', 'modifier', 'supprimer', 'valider', 'imprimer', 'exporter'];
  function renderRoles() {
    const roles = DB.getRoles(), admins = DB.getAdmins();
    const catalogue = DB.getPermissions(), A = DB.ACTIONS_PERM, tot = catalogue.reduce((a, m) => a + m.items.length, 0);
    document.getElementById('admin-content').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;flex-wrap:wrap;gap:.75rem;">
        <div><h3 style="font-size:1rem;font-weight:700;">Rôles et permissions</h3>
          <p style="font-size:.85rem;color:var(--text-muted)">Permissions par module et par action. Chaque modification s'applique immédiatement et est enregistrée dans le journal d'audit.</p></div>
        ${SA('roles.creer') ? '<button class="btn btn-primary" onclick="Administration.ouvrirFormRole(null)"><i class="fas fa-plus"></i> Nouveau rôle</button>' : ''}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:1rem;margin-bottom:1.75rem;">
        ${roles.map(r => {
          const c = COULEURS[r.couleur] || 'text-muted', nb = admins.filter(a => a.role === r.code).length, n = r.permissions.includes('*') ? tot : r.permissions.length;
          const modifiable = SA('roles.modifier') && DB.peutModifierRole(r.code), supprimable = SA('roles.supprimer') && DB.peutModifierRole(r.code);
          return `<div class="card">
            <div style="display:flex;align-items:center;gap:.75rem;margin-bottom:.6rem;">
              <div style="width:44px;height:44px;border-radius:var(--radius-sm);background:var(--${c === 'text-muted' ? 'bg' : c + '-light'});display:flex;align-items:center;justify-content:center;font-size:1.1rem;color:var(--${c})"><i class="fas ${r.icone || 'fa-user-shield'}"></i></div>
              <div><div style="font-weight:700;">${esc(r.nom)}</div><div style="font-size:.75rem;color:var(--text-muted)">${r.systeme ? 'Rôle système' : 'Rôle personnalisé'}</div></div>
            </div>
            <div style="font-size:.8rem;color:var(--text-muted);min-height:2.4em">${esc(r.description || '')}</div>
            <div style="font-size:.8rem;margin:.5rem 0"><strong>${nb}</strong> utilisateur(s) · <strong>${n}</strong>/${tot} permission(s)</div>
            <div style="display:flex;gap:.4rem;flex-wrap:wrap;align-items:center">
              <button class="btn btn-sm btn-secondary" onclick="Administration.ouvrirFormRole('${r.code}')"><i class="fas ${modifiable ? 'fa-edit' : 'fa-eye'}"></i> ${modifiable ? 'Modifier' : 'Voir'}</button>
              ${supprimable ? `<button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Administration.supprimerRole('${r.code}')" title="Supprimer"><i class="fas fa-trash"></i></button>` : ''}
              ${!modifiable && r.code !== 'superadmin' && SA('roles.modifier') ? '<span class="badge badge-gray" title="Rôle au-delà de vos droits, ou porté par vous-même ou par un compte hors de votre responsabilité"><i class="fas fa-lock"></i> protégé</span>' : ''}
            </div>
          </div>`; }).join('')}
      </div>
      <div class="card"><div class="card-header"><div class="card-title"><i class="fas fa-table"></i> Matrice des permissions</div>
        <div class="card-subtitle">✓ accordé · — non accordé · cases vides : action sans objet pour la ressource</div></div>
        <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:.8rem;">
          <thead><tr style="background:var(--bg);"><th style="padding:.6rem;text-align:left;border:1px solid var(--border);min-width:200px;">Ressource</th>
            ${roles.map(r => `<th colspan="${ACTIONS_ORDRE.length}" style="padding:.5rem;text-align:center;border:1px solid var(--border);"><i class="fas ${r.icone || 'fa-user-shield'}"></i> ${esc(r.nom)}</th>`).join('')}</tr>
            <tr style="background:var(--bg)"><th style="border:1px solid var(--border)"></th>${roles.map(() => ACTIONS_ORDRE.map(a => `<th title="${A[a]}" style="border:1px solid var(--border);padding:.2rem;font-size:.66rem;writing-mode:vertical-rl;transform:rotate(180deg);height:70px">${A[a]}</th>`).join('')).join('')}</tr></thead>
          <tbody>${catalogue.map(m => `
            <tr><td colspan="${1 + roles.length * ACTIONS_ORDRE.length}" style="padding:.45rem .6rem;background:var(--bg);border:1px solid var(--border);font-weight:700;color:var(--text-muted);font-size:.72rem;text-transform:uppercase;letter-spacing:.05em;"><i class="fas ${m.icone}" style="margin-right:.4rem;color:var(--accent)"></i>${m.module}</td></tr>
            ${m.ressources.map(res => `<tr><td style="padding:.4rem .6rem;border:1px solid var(--border);">${esc(res.libelle)}</td>
              ${roles.map(r => ACTIONS_ORDRE.map(a => !res.actions.includes(a) ? '<td style="border:1px solid var(--border);background:var(--bg)"></td>'
                : `<td style="text-align:center;border:1px solid var(--border);" title="${esc(res.libelle)} — ${esc(res.precis?.[a] || A[a])}">${aPerm(r, res.cle + '.' + a) ? '<i class="fas fa-check" style="color:var(--success)"></i>' : '<span style="color:var(--text-light)">—</span>'}</td>`).join('')).join('')}</tr>`).join('')}`).join('')}
          </tbody></table></div></div>`;
  }

  /** Formulaire de rôle : grille ressources × actions ; les permissions que vous ne possédez pas sont verrouillées (anti-élévation) */
  function ouvrirFormRole(code) {
    const r = code ? DB.getRole(code) : null;
    const lecture = r ? !(SA('roles.modifier') && DB.peutModifierRole(code)) : !SA('roles.creer');
    const A = DB.ACTIONS_PERM, detenue = p => DB.peut(p);
    App.openModal(r ? (lecture ? 'Rôle : ' : 'Modifier le rôle : ') + esc(r.nom) : 'Nouveau rôle', `
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Nom du rôle <span class="required">*</span></label><input class="form-control" id="rf-nom" value="${esc(r?.nom || '')}" ${lecture ? 'disabled' : ''}></div>
        <div class="form-group"><label>Couleur</label><select class="form-control" id="rf-couleur" ${lecture ? 'disabled' : ''}>${Object.keys(COULEURS).map(c => `<option value="${c}" ${(r?.couleur || 'blue') === c ? 'selected' : ''}>${{ red: 'Rouge', purple: 'Violet', blue: 'Bleu', green: 'Vert', orange: 'Orange', gray: 'Gris' }[c]}</option>`).join('')}</select></div>
      </div>
      <div class="form-group" style="margin-top:.5rem"><label>Description</label><input class="form-control" id="rf-desc" value="${esc(r?.description || '')}" ${lecture ? 'disabled' : ''}></div>
      ${r?.code === 'superadmin' ? '<div class="alert alert-info" style="margin:.75rem 0"><i class="fas fa-crown"></i><div>Le Super Administrateur dispose toujours de toutes les permissions et n\'est pas modifiable.</div></div>' : ''}
      ${!lecture ? '<p class="form-hint" style="margin:.5rem 0"><i class="fas fa-lock"></i> Les cases grisées correspondent à des permissions que vous ne possédez pas : vous ne pouvez pas les accorder.</p>' : ''}
      <div style="max-height:380px;overflow:auto;margin-top:.5rem;border:1px solid var(--border);border-radius:var(--radius-sm)">
        <table style="width:100%;border-collapse:collapse;font-size:.82rem">
          <thead style="position:sticky;top:0;background:var(--bg-card)"><tr><th style="text-align:left;padding:.4rem .6rem">Ressource</th>${ACTIONS_ORDRE.map(a => `<th style="padding:.4rem .2rem;font-size:.72rem">${A[a]}</th>`).join('')}</tr></thead>
          <tbody>${DB.getPermissions().map((m, i) => `
            <tr><td colspan="${ACTIONS_ORDRE.length + 1}" style="background:var(--bg);padding:.35rem .6rem;font-weight:700"><i class="fas ${m.icone}" style="color:var(--accent);margin-right:.4rem"></i>${m.module}
              ${lecture ? '' : `<span style="float:right;font-weight:400;font-size:.74rem"><a href="#" onclick="Administration.cocherModule(${i},true);return false">tout</a> · <a href="#" onclick="Administration.cocherModule(${i},false);return false">rien</a></span>`}</td></tr>
            ${m.ressources.map(res => `<tr style="border-top:1px solid var(--border)"><td style="padding:.3rem .6rem">${esc(res.libelle)}</td>
              ${ACTIONS_ORDRE.map(a => { if (!res.actions.includes(a)) return '<td></td>'; const id = res.cle + '.' + a, bloque = lecture || !detenue(id);
                return `<td style="text-align:center"><input type="checkbox" class="rf-perm rf-m${i}" value="${id}" title="${esc(res.precis?.[a] || A[a])}" ${r && aPerm(r, id) ? 'checked' : ''} ${bloque ? 'disabled' : ''}></td>`; }).join('')}</tr>`).join('')}`).join('')}
          </tbody></table></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">${lecture ? 'Fermer' : 'Annuler'}</button>
       ${lecture ? '' : `<button class="btn btn-primary" onclick="Administration.enregistrerRole(${code ? `'${code}'` : 'null'})"><i class="fas fa-save"></i> Enregistrer</button>`}`, 'xl');
  }
  function cocherModule(i, etat) { document.querySelectorAll('.rf-m' + i + ':not(:disabled)').forEach(c => { c.checked = etat; }); }
  function enregistrerRole(code) {
    const data = { nom: document.getElementById('rf-nom').value.trim(), description: document.getElementById('rf-desc').value.trim(), couleur: document.getElementById('rf-couleur').value,
      permissions: [...document.querySelectorAll('.rf-perm:checked')].map(c => c.value) };
    try {
      if (code) DB.updateRole(code, data); else DB.createRole(data);
      App.closeModal(); App.toast('success', code ? 'Rôle mis à jour' : 'Rôle créé', 'Les droits s\'appliquent immédiatement.');
      App.filtrerMenu(); renderRoles();
    } catch (err) { App.toast('error', 'Rôle non enregistré', err.message, 6000); }
  }
  function supprimerRole(code) {
    const r = DB.getRole(code); if (!r) return;
    App.confirmModal('Supprimer le rôle', `Supprimer le rôle « ${esc(r.nom)} » ? Cette action est tracée dans le journal.`, () => {
      try { DB.deleteRole(code); App.toast('success', 'Rôle supprimé'); renderRoles(); } catch (err) { App.toast('error', 'Suppression impossible', err.message); }
    }, true);
  }
  const voirPermissions = ouvrirFormRole;

  /* ════════════════════════════════
     JOURNAL D'ACTIVITÉ
  ════════════════════════════════ */
  function renderJournal(page = 1) {
    const journal = DB.getJournal();
    const { items, pages, total } = App.paginate(journal, page, 15);

    const modulesUniq = [...new Set(journal.map(j => j.module))];
    const actionsUniq = [...new Set(journal.map(j => j.action))];

    const actionColors = { LOGIN:'green', LOGOUT:'gray', CREATE:'blue', UPDATE:'orange', DELETE:'red', ERROR:'red' };
    const actionIcons  = { LOGIN:'fa-sign-in-alt', LOGOUT:'fa-sign-out-alt', CREATE:'fa-plus', UPDATE:'fa-edit', DELETE:'fa-trash', ERROR:'fa-exclamation-circle' };

    document.getElementById('admin-content').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;flex-wrap:wrap;gap:.75rem;">
        <div>
          <h3 style="font-size:1rem;font-weight:700;">Journal d'activité et d'audit</h3>
          <p style="font-size:.85rem;color:var(--text-muted)">${total} entrée(s) — Ordre chronologique inversé</p>
        </div>
        <div style="display:flex;gap:.75rem;flex-wrap:wrap;">
          ${DB.peut('journal.exporter') ? `<button class="btn btn-sm btn-secondary" onclick="Administration.exportJournal()"><i class="fas fa-file-csv"></i> Export CSV</button>` : ''}
          ${DB.peut('journal.supprimer') ? `<button class="btn btn-sm btn-danger" onclick="Administration.viderJournal()"><i class="fas fa-trash"></i> Vider</button>` : ''}
        </div>
      </div>

      <div class="table-container">
        <div class="table-toolbar">
          <div class="table-toolbar-left">
            <select class="filter-select" onchange="Administration.filtrerJournal(this.value,'module')">
              <option value="">Tous les modules</option>
              ${modulesUniq.map(m => `<option value="${m}">${m}</option>`).join('')}
            </select>
            <select class="filter-select" onchange="Administration.filtrerJournal(this.value,'action')">
              <option value="">Toutes les actions</option>
              ${actionsUniq.map(a => `<option value="${a}">${a}</option>`).join('')}
            </select>
          </div>
        </div>
        ${App.buildTable([
          { label:'Date', render: j => `<span style="font-size:.8rem;white-space:nowrap">${App.formatDate(j.date, true)}</span>` },
          { label:'Action', render: j => {
            const c = actionColors[j.action] || 'gray';
            const i = actionIcons[j.action] || 'fa-circle';
            return `<span class="badge badge-${c}"><i class="fas ${i}"></i> ${j.action}</span>`;
          }},
          { label:'Module', render: j => `<span class="badge badge-blue">${j.module}</span>` },
          { label:'Description', render: j => `<span style="font-size:.85rem;">${App.esc(j.description)}</span>` },
          { label:'Utilisateur', render: j => j.id_admin ? `<strong style="font-size:.82rem">${App.esc(DB.nomCompte(j.id_admin))}</strong>` : `<span style="color:var(--text-muted)">Système</span>` },
          { label:'IP', render: j => `<code style="font-size:.75rem;background:var(--bg);padding:.15rem .4rem;border-radius:3px;">${j.ip||'—'}</code>` }
        ], items, 'Journal vide')}
        <div class="table-footer">
          <span>${total} entrée(s)</span>
          ${App.buildPagination(page, pages, 'Administration.renderJournal')}
        </div>
      </div>`;
  }

  let _journalFilter = {};
  function filtrerJournal(val, type) {
    _journalFilter[type] = val;
    const journal = DB.getJournal(_journalFilter);
    renderJournalFiltered(journal);
  }

  function renderJournalFiltered(journal) {
    const admins = DB.getAdmins();
    const actionColors = { LOGIN:'green', LOGOUT:'gray', CREATE:'blue', UPDATE:'orange', DELETE:'red' };
    const actionIcons  = { LOGIN:'fa-sign-in-alt', LOGOUT:'fa-sign-out-alt', CREATE:'fa-plus', UPDATE:'fa-edit', DELETE:'fa-trash' };
    const tableDiv = document.querySelector('#admin-content .table-container table');
    // Simple re-render — on relance le rendu complet
    renderJournal(1);
  }

  function exportJournal() {
    if (!App.autoriser('journal.exporter')) return;
    const j = DB.getJournal();
    const data = j.map(x => ({
      date: x.date, action: x.action, module: x.module,
      description: x.description, ip: x.ip||'',
      utilisateur: x.id_admin ? DB.nomCompte(x.id_admin) : 'systeme'
    }));
    DB.exportCSV(data, `journal_activite_${new Date().toISOString().slice(0,10)}`);
    App.toast('success','Journal exporté');
  }

  function viderJournal() {
    App.confirmModal('Vider le journal', 'Cette action est irréversible. Confirmer ?', () => {
      try { DB.viderJournal(); App.toast('warning','Journal vidé', "L'opération reste tracée."); renderJournal(); }
      catch (err) { App.toast('error', 'Action refusée', err.message); }
    }, true);
  }

  /* ════════════════════════════════
     SAUVEGARDES PERMANENTES · STOCKAGE · RÉINITIALISATION SÉCURISÉE
     • chaque sauvegarde porte un nom unique daté (GESTSCHOOL_sauvegarde_<école>_<date>_<heure>_<raison>.txt), est vérifiée après écriture et n'est jamais écrasée
     • les sauvegardes sont conservées à part des données courantes : la réinitialisation ne les supprime pas
  ════════════════════════════════ */
  function telechargerTexte(nom, texte) {
    const url = URL.createObjectURL(new Blob([texte], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = nom; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function renderSauvegardes() {
    const el = document.getElementById('admin-content');
    const info = DB.infoStockage(), peutS = DB.peut('sauvegardes.creer'), peutR = DB.peut('systeme.supprimer');
    let liste = []; try { liste = await DB.getSauvegardesDurables(); } catch { /* lecture impossible */ }
    if (!document.getElementById('admin-content')) return;
    el.innerHTML = `
      <div class="alert alert-info" style="margin-bottom:1.25rem"><i class="fas fa-database"></i><div>
        <strong>Stockage des données</strong> — enregistrement <strong>automatique</strong> à chaque modification (navigateur + copie durable).
        Fichier lié : ${info.conflit ? `<strong>${App.esc(info.fichier)}</strong> <span class="badge badge-red">autre base — choix en attente</span> <a href="#" onclick="App.afficherConflitBase();return false" style="text-decoration:underline">Choisir</a>`
          : info.lie ? `<strong>${App.esc(info.fichier)}</strong> <span class="badge badge-green">actif</span>${info.portable ? ` <span class="badge badge-blue">portable</span>` : ''}` : '<strong>aucun</strong> <span class="badge badge-orange">à lier</span>'}
        ${info.lie || info.conflit ? '' : ' <a href="#" onclick="App.lierBaseDeDonnees();return false" style="text-decoration:underline">Créer / lier le fichier de données</a>'}
        ${info.portable ? `<div style="font-size:.8rem;margin-top:.25rem">Mode portable : dossier <strong>${App.esc(info.dossier)}</strong> (base, photos/ et logo voyagent avec le programme).</div>` : ''}
        <div style="font-size:.8rem;margin-top:.25rem">La liaison est conservée après fermeture, redémarrage et réinitialisation. Une réinitialisation ne supprime jamais ce fichier ni les sauvegardes.</div></div></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:1rem;margin-bottom:1.75rem;">
        <div class="card" style="text-align:center;border-color:var(--accent);">
          <div style="font-size:2.5rem;color:var(--accent);margin-bottom:.75rem;"><i class="fas fa-shield-halved"></i></div>
          <h4 style="font-weight:700;margin-bottom:.5rem;">Sauvegarde permanente</h4>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">Copie complète, vérifiée, avec téléchargement du fichier</p>
          <button class="btn btn-primary" ${peutS ? '' : 'disabled'} onclick="Administration.creerSauvegarde()"><i class="fas fa-save"></i> Sauvegarder maintenant</button>
        </div>
        <div class="card" style="text-align:center;">
          <div style="font-size:2.5rem;color:var(--success);margin-bottom:.75rem;"><i class="fas fa-file-export"></i></div>
          <h4 style="font-weight:700;margin-bottom:.5rem;">Export database.txt</h4>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">Télécharger toutes les données</p>
          <button class="btn btn-success" onclick="DB.exportToTxt();App.toast('success','database.txt téléchargé','Toutes les données exportées.');"><i class="fas fa-download"></i> Télécharger database.txt</button>
        </div>
        <div class="card" style="text-align:center;">
          <div style="font-size:2.5rem;color:#0891b2;margin-bottom:.75rem;"><i class="fas fa-folder-open"></i></div>
          <h4 style="font-weight:700;margin-bottom:.5rem;">Ouvrir une autre base</h4>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">Clé USB, autre poste : lecture automatique de toutes les données, licences comprises</p>
          <button class="btn btn-secondary" ${DB.peut('sauvegardes.modifier') ? '' : 'disabled'} onclick="App.ouvrirBaseExistante()"><i class="fas fa-file-import"></i> Ouvrir une base…</button>
        </div>
        <div class="card" style="text-align:center;">
          <div style="font-size:2.5rem;color:#db2777;margin-bottom:.75rem;"><i class="fas fa-images"></i></div>
          <h4 style="font-weight:700;margin-bottom:.5rem;">Photos de la machine</h4>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">Dossier de photos nommées par matricule (+ logo.png), relu à chaque démarrage</p>
          <div style="display:flex;gap:.4rem;justify-content:center;flex-wrap:wrap">
            ${info.portable ? '' : `<button class="btn btn-secondary" ${DB.peut('eleves.modifier') ? '' : 'disabled'} onclick="App.lierDossierImages()"><i class="fas fa-folder-plus"></i> Lier un dossier</button>`}
            <button class="btn btn-secondary" ${DB.peut('eleves.modifier') ? '' : 'disabled'} onclick="App.associerImages({ demander: true })" title="Ajoute les photos manquantes"><i class="fas fa-rotate"></i> Actualiser</button>
          </div>
        </div>
        ${peutR ? `
        <div class="card" style="text-align:center;border-color:var(--danger);">
          <div style="font-size:2.5rem;color:var(--danger);margin-bottom:.75rem;"><i class="fas fa-exclamation-triangle"></i></div>
          <h4 style="font-weight:700;margin-bottom:.5rem;">Réinitialiser les données</h4>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">Une sauvegarde automatique est créée d'abord ; les comptes sont conservés</p>
          <button class="btn btn-danger" onclick="Administration.reinitialiserApp()"><i class="fas fa-trash-alt"></i> Réinitialiser</button>
        </div>` : ''}
        ${DB.estProprietaire() ? `
        <div class="card" style="text-align:center;border-color:#7c3aed;">
          <div style="font-size:2.5rem;color:#7c3aed;margin-bottom:.75rem;"><i class="fas fa-box-open"></i></div>
          <h4 style="font-weight:700;margin-bottom:.5rem;">Remise en état commerciale</h4>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">Compte propriétaire : installation vierge, comme à la livraison (licences conservées)</p>
          <button class="btn btn-secondary" style="border-color:#7c3aed;color:#7c3aed" onclick="Administration.ouvrirRemiseCommerciale()"><i class="fas fa-box-open"></i> Remettre à zéro</button>
        </div>` : ''}
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title"><i class="fas fa-history"></i> Sauvegardes conservées</div><span class="badge badge-blue">${liste.length} sauvegarde(s)</span></div>
        ${liste.length === 0
          ? '<div class="empty-state" style="padding:2rem;"><div class="empty-state-icon"><i class="fas fa-database"></i></div><h3>Aucune sauvegarde</h3><p>Une sauvegarde est créée automatiquement avant chaque réinitialisation ou restauration.</p></div>'
          : App.buildTable([
              { label: 'Fichier', render: s => `<span style="font-size:.8rem;word-break:break-all">${App.esc(s.nom)}</span>` },
              { label: 'Motif', render: s => `<span class="badge ${s.raison === 'reinitialisation' ? 'badge-red' : s.raison === 'manuelle' ? 'badge-blue' : 'badge-orange'}">${App.esc(s.raison)}</span>` },
              { label: 'Date', render: s => App.formatDate(s.date, true) },
              { label: 'Contenu', render: s => `${s.eleves} élève(s) · ${s.notes} note(s) · ${formatTaille(s.taille)}` },
              { label: 'Actions', render: s => `<div class="table-actions">
                  <button class="btn btn-sm btn-success" ${peutS ? '' : 'disabled'} onclick="Administration.restaurerSauvegarde('${s.id}')"><i class="fas fa-undo"></i> Restaurer</button>
                  <button class="btn btn-sm btn-secondary" ${peutS ? '' : 'disabled'} onclick="Administration.telechargerSauvegarde('${s.id}')" title="Télécharger"><i class="fas fa-download"></i></button></div>` }
            ], liste, 'Aucune sauvegarde')}
      </div>`;
  }

  function formatTaille(bytes) {
    if (!bytes) return '—';
    if (bytes < 1024) return bytes + ' o';
    if (bytes < 1024*1024) return (bytes/1024).toFixed(1) + ' Ko';
    return (bytes/1024/1024).toFixed(2) + ' Mo';
  }

  async function creerSauvegarde() {
    const r = await App.busy('Création de la sauvegarde…', () => DB.creerSauvegardeDurable('manuelle'));
    if (!r) return;
    telechargerTexte(r.nom, (await DB.lireSauvegardeDurable(r.id)).texte);
    App.toast('success', 'Sauvegarde créée et vérifiée', r.nom, 6000);
    renderSauvegardes();
  }

  function restaurerSauvegarde(id) {
    App.confirmModal('Restaurer cette sauvegarde',
      'Les données actuelles seront remplacées par celles de la sauvegarde. Une sauvegarde de l\'état actuel est créée automatiquement avant la restauration. Continuer ?',
      async () => {
        const r = await App.busy('Restauration…', () => DB.restaurerSauvegardeDurable(id));
        if (!r) return;
        App.toast('success', 'Données restaurées', `${r.eleves} élève(s), ${r.notes} note(s). La page va se recharger.`);
        setTimeout(() => location.reload(), 1500);
      }, true);
  }

  async function telechargerSauvegarde(id) {
    try { const r = await DB.lireSauvegardeDurable(id); telechargerTexte(r.nom, r.texte); }
    catch (err) { App.toast('error', 'Téléchargement impossible', err.message); }
  }

  function reinitialiserApp() {
    if (!DB.peut('administration.reinitialiser')) { App.toast('error', 'Accès refusé', 'Votre rôle n\'a pas la permission de réinitialiser les données.'); return; }
    App.openModal('⚠️ Réinitialiser l\'établissement', `
      <div class="alert alert-danger"><i class="fas fa-exclamation-triangle"></i><div><strong>Toutes les données seront remises à zéro</strong> pour <strong>${App.esc(DB.getEcole().nom || '')}</strong>.</div></div>
      <div class="alert alert-info" style="margin-top:.75rem"><i class="fas fa-shield-halved"></i><div><strong>Sauvegarde automatique :</strong> une copie complète, datée et vérifiée est créée avant toute suppression (et téléchargée). Si elle échoue, la réinitialisation est annulée et rien n'est supprimé. Elle pourra être restaurée à tout moment.</div></div>
      <p style="margin:.75rem 0 .35rem"><strong>Supprimé :</strong> années scolaires, classes, salles, élèves, inscriptions, décisions de passage et déclarations de résultats, matières, affectations, évaluations, notes, résultats validés et journal d'activité.</p>
      <p style="margin:.35rem 0"><strong>Conservé :</strong> comptes utilisateurs, rôles et permissions, identité de l'établissement, modèles de documents, catégories, périodes, types d'évaluation, sauvegardes et liaison du fichier de données.</p>
      <div class="form-group" style="margin-top:1rem"><label>Pour confirmer, tapez <strong>REINITIALISER</strong></label>
        <input class="form-control" id="reset-confirm" autocomplete="off" oninput="document.getElementById('reset-go').disabled = this.value.trim().toUpperCase() !== 'REINITIALISER'"></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-danger" id="reset-go" disabled onclick="Administration.confirmerReinitialisation()"><i class="fas fa-trash"></i> Sauvegarder puis tout supprimer</button>`);
  }
  async function confirmerReinitialisation() {
    if (document.getElementById('reset-confirm')?.value.trim().toUpperCase() !== 'REINITIALISER') return;
    App.closeModal();
    try {
      const sv = await App.busy('Sauvegarde de sécurité puis réinitialisation…', () => DB.reinitialiser());
      if (!sv) return;
      try { telechargerTexte(sv.nom, (await DB.lireSauvegardeDurable(sv.id)).texte); } catch { /* la copie durable existe déjà */ }
      App.toast('warning', 'Établissement réinitialisé', `Sauvegarde : ${sv.nom}. La page va se recharger.`, 6000);
      setTimeout(() => location.reload(), 2200);
    } catch (err) { App.toast('error', 'Réinitialisation interrompue', err.message, 9000); }
  }

  /** Remise en état commerciale (compte propriétaire) : sauvegarde préalable obligatoire, confirmation explicite, jamais automatique */
  function ouvrirRemiseCommerciale() {
    if (!DB.estProprietaire()) { App.toast('error', 'Accès refusé', 'Réservé au compte propriétaire.'); return; }
    App.openModal('Remise en état commerciale', `
      <div class="alert alert-danger"><i class="fas fa-exclamation-triangle"></i><div><strong>L'installation redeviendra vierge</strong>, comme à la livraison de GEST SCHOOL.</div></div>
      <p style="margin:.75rem 0 .35rem"><strong>Supprimé :</strong> identité et logo de l'établissement, modèles de documents, années scolaires, configuration pédagogique, classes, salles, élèves, inscriptions, notes, bulletins, tous les comptes sauf le vôtre, journal.</p>
      <p style="margin:.35rem 0"><strong>Conservé :</strong> votre compte propriétaire (avec son mot de passe actuel), le catalogue, les utilisations et les archives des licences, les sauvegardes durables et la liaison du fichier de données.</p>
      <div class="alert alert-info" style="margin-top:.75rem"><i class="fas fa-shield-halved"></i><div>Une <strong>sauvegarde complète vérifiée</strong> est créée et téléchargée avant toute suppression. Si elle échoue, rien n'est supprimé. Cette opération n'est jamais exécutée automatiquement (ni lors d'une mise à jour).</div></div>
      <div class="form-group" style="margin-top:1rem"><label for="rc-confirm">Pour confirmer, saisissez <strong>REMISE A ZERO</strong></label>
        <input class="form-control" id="rc-confirm" autocomplete="off" oninput="document.getElementById('rc-go').disabled = this.value.trim() !== 'REMISE A ZERO'"></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-danger" id="rc-go" disabled onclick="Administration.confirmerRemiseCommerciale()"><i class="fas fa-box-open"></i> Sauvegarder puis remettre à zéro</button>`);
  }
  async function confirmerRemiseCommerciale() {
    const conf = document.getElementById('rc-confirm')?.value.trim(); if (conf !== 'REMISE A ZERO') return;
    App.closeModal();
    try {
      const sv = await App.busy('Sauvegarde de sécurité puis remise à zéro…', () => DB.reinitialiserCommercial(conf));
      if (!sv) return;
      try { telechargerTexte(sv.nom, (await DB.lireSauvegardeDurable(sv.id)).texte); } catch { /* la copie durable existe déjà */ }
      App.toast('warning', 'Installation remise à zéro', `Sauvegarde : ${sv.nom}. La page va se recharger.`, 6000);
      setTimeout(() => location.reload(), 2200);
    } catch (err) { App.toast('error', 'Remise à zéro interrompue', err.message, 9000); }
  }

  /** Droits de la matrice des rôles (référence unique, réutilisée par le centre d'aide) */
  const peut = (role, action) => DB.peutRole(role, DB.idPerm(action));
  const rolesAutorises = action => DB.getRoles().map(r => r.code).filter(k => peut(k, action));
  const libelleRole = k => DB.getRole(k)?.nom || k;

  return { ouvrirRemiseCommerciale, confirmerRemiseCommerciale, renderLicence, verifierLicence, filtrerLicences, filtreStatutLicence, ouvrirAjoutLicence, ajouterLicence, copierCle, consulterLicence,
    ouvrirModifLicence, enregistrerModifLicence, basculerLicence, ouvrirRevocationLicence, revoquerLicence, ouvrirSuppressionLicence, supprimerLicence,
    render, switchTab,
    peut, rolesAutorises, libelleRole,
    renderUtilisateurs, ouvrirFormUser, saveUser, toggleUserActif, supprimerUser,
    reinitialiserMDP, confirmerResetMDP,
    renderRoles, voirPermissions, ouvrirFormRole, cocherModule, enregistrerRole, supprimerRole,
    renderJournal, filtrerJournal, exportJournal, viderJournal,
    renderSauvegardes, creerSauvegarde, restaurerSauvegarde,
    telechargerSauvegarde, reinitialiserApp, confirmerReinitialisation
  };
})();

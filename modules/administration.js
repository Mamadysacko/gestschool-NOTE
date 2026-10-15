/* ═══════════════════════════════════════════════════════════
   MODULE ADMINISTRATION — Utilisateurs, Rôles, Journal, Sauvegardes
═══════════════════════════════════════════════════════════ */

const Administration = (() => {

  const ROLES = {
    superadmin: { label:'Super Administrateur', color:'red',    icon:'fa-crown',     permissions:['all'] },
    directeur:  { label:'Directeur',            color:'purple', icon:'fa-user-tie',   permissions:['read_all','write_all','no_admin'] },
    enseignant: { label:'Enseignant',            color:'blue',   icon:'fa-chalkboard-teacher', permissions:['read_eleves','write_notes'] },
    secretaire: { label:'Secrétaire',            color:'green',  icon:'fa-user-edit',  permissions:['read_all','write_inscriptions'] }
  };

  const PERMISSIONS_MATRIX = [
    { module:'Scolarité',     actions:['Voir élèves','Créer élèves','Modifier élèves','Archiver élèves','Voir classes','Créer classes','Gérer inscriptions'] },
    { module:'Pédagogie',     actions:['Voir matières','Créer matières','Voir évaluations','Créer évaluations','Saisir notes','Voir notes'] },
    { module:'Résultats',     actions:['Voir bulletins','Imprimer bulletins','Voir statistiques','Voir palmarès'] },
    { module:'Paramétrage',   actions:['Modifier école','Gérer années','Gérer catégories'] },
    { module:'Administration',actions:['Gérer utilisateurs','Voir journal','Gérer sauvegardes','Réinitialiser données'] }
  ];

  const ACCES = {
    superadmin: { all: true },
    directeur:  { 'Voir élèves':true,'Créer élèves':true,'Modifier élèves':true,'Archiver élèves':true,'Voir classes':true,'Créer classes':true,'Gérer inscriptions':true,'Voir matières':true,'Créer matières':true,'Voir évaluations':true,'Créer évaluations':true,'Saisir notes':true,'Voir notes':true,'Voir bulletins':true,'Imprimer bulletins':true,'Voir statistiques':true,'Voir palmarès':true,'Modifier école':true,'Gérer années':true },
    enseignant: { 'Voir élèves':true,'Voir matières':true,'Voir évaluations':true,'Saisir notes':true,'Voir notes':true,'Voir bulletins':true,'Voir statistiques':true },
    secretaire: { 'Voir élèves':true,'Créer élèves':true,'Modifier élèves':true,'Voir classes':true,'Gérer inscriptions':true,'Voir matières':true,'Voir bulletins':true,'Imprimer bulletins':true,'Voir statistiques':true }
  };

  /* ════════════════════════════════
     ROUTAGE
  ════════════════════════════════ */
  function render(tab, subtab) {
    const t = tab || 'utilisateurs';
    const tabs = [
      { id:'utilisateurs', icon:'fas fa-users-cog',  label:'Utilisateurs' },
      ...(estPlateforme() ? [{ id:'etablissements', icon:'fas fa-school', label:'Établissements' }] : []),
      { id:'roles',        icon:'fas fa-user-tag',   label:'Rôles & Permissions' },
      { id:'journal',      icon:'fas fa-history',    label:'Journal d\'activité' },
      { id:'sauvegardes',  icon:'fas fa-database',   label:'Sauvegardes' }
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
    document.querySelectorAll('#page-content > .tabs-nav .tab-btn').forEach(b => {
      const bTab = b.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
      b.classList.toggle('active', bTab === tab);
    });
    switch(tab) {
      case 'utilisateurs': renderUtilisateurs(); break;
      case 'etablissements': renderEtablissements(); break;
      case 'roles':        renderRoles(); break;
      case 'journal':      renderJournal(); break;
      case 'sauvegardes':  renderSauvegardes(); break;
    }
  }

  /* ════════════════════════════════
     ÉTABLISSEMENTS (multi-écoles) — réservé au super administrateur de la plateforme
  ════════════════════════════════ */
  const estPlateforme = () => DB.ecoleId() === 1 && App.isSuperAdmin() && DB.accesAutorise(App.user);

  function renderEtablissements() {
    if (!estPlateforme()) { document.getElementById('admin-content').innerHTML = '<div class="alert alert-danger"><i class="fas fa-ban"></i> Accès refusé.</div>'; return; }
    const l = DB.getEtablissements();
    const actif = id => id === DB.ecoleId() ? '<span class="badge badge-green">actif</span>' : '';
    document.getElementById('admin-content').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;flex-wrap:wrap;gap:.75rem;">
        <div><h3 style="font-size:1rem;font-weight:700;">Établissements</h3>
          <p style="font-size:.85rem;color:var(--text-muted)">Chaque établissement a sa propre base de données et ses propres comptes. Un utilisateur ne voit jamais les données d'un autre établissement.</p></div>
        <button class="btn btn-primary" onclick="Administration.ouvrirFormEtablissement()"><i class="fas fa-plus"></i> Nouvel établissement</button>
      </div>
      <div class="table-container">${App.buildTable([
        { label: '#', render: e => `<span class="badge badge-blue">${e.id}</span>` },
        { label: 'Établissement', render: e => `<strong>${App.esc(e.nom)}</strong> ${actif(e.id)}${e.id === 1 ? ' <span class="badge badge-gray">plateforme</span>' : ''}` },
        { label: 'Accès', render: e => e.id === DB.ecoleId() ? '—' : `<button class="btn btn-sm btn-secondary" onclick="Administration.ouvrirEtablissement(${e.id})"><i class="fas fa-sign-in-alt"></i> Se connecter à cet établissement</button>` }
      ], l, 'Aucun établissement')}</div>
      <div class="alert alert-info" style="margin-top:1rem"><i class="fas fa-info-circle"></i><div>Pour ouvrir un autre établissement, vous êtes déconnecté puis vous vous authentifiez avec un compte <strong>de cet établissement</strong>.</div></div>`;
  }
  function ouvrirFormEtablissement() {
    App.openModal('Nouvel établissement', `
      <div class="form-group"><label>Nom de l'établissement <span class="required">*</span></label><input class="form-control" id="et-nom" placeholder="Ex : Groupe scolaire …"></div>
      <div class="form-section-title">Administrateur de l'établissement</div>
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Prénom <span class="required">*</span></label><input class="form-control" id="et-prenom"></div>
        <div class="form-group"><label>Nom <span class="required">*</span></label><input class="form-control" id="et-anom"></div>
        <div class="form-group"><label>Identifiant <span class="required">*</span></label><input class="form-control" id="et-user" autocomplete="off"></div>
        <div class="form-group"><label>Mot de passe (8 caractères min.) <span class="required">*</span></label><input type="password" class="form-control" id="et-mdp" autocomplete="new-password"></div>
        <div class="form-group form-full"><label>E-mail</label><input type="email" class="form-control" id="et-mail"></div>
      </div>
      <p class="form-hint">L'établissement démarre vide (catégories, périodes et règles par défaut) : renseignez-le ensuite dans Paramétrage.</p>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button><button class="btn btn-primary" onclick="Administration.creerEtablissement()"><i class="fas fa-save"></i> Créer</button>`);
  }
  function creerEtablissement() {
    const g = id => document.getElementById(id).value.trim();
    try {
      const r = DB.creerEtablissement({ nom: g('et-nom'), admin: { prenom: g('et-prenom'), nom: g('et-anom'), utilisateur: g('et-user'), mot_de_passe: document.getElementById('et-mdp').value, email: g('et-mail') } }, App.user);
      App.logAction('CREATE', 'ETABLISSEMENT', `Création de l'établissement « ${r.nom} »`);
      App.closeModal(); App.toast('success', 'Établissement créé', r.nom); App.remplirEcoles(); renderEtablissements();
    } catch (err) { App.toast('error', 'Création impossible', err.message); }
  }
  function ouvrirEtablissement(id) {
    App.confirmModal('Changer d\'établissement', 'Vous allez être déconnecté. Connectez-vous ensuite avec un compte de l\'autre établissement.', () => { App.logout(); App.choisirEcole(id); App.remplirEcoles(); });
  }

  /* ════════════════════════════════
     UTILISATEURS
  ════════════════════════════════ */
  function renderUtilisateurs() {
    const admins = DB.getAdmins();
    const current = App.user;

    document.getElementById('admin-content').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;flex-wrap:wrap;gap:.75rem;">
        <div>
          <h3 style="font-size:1rem;font-weight:700;">Gestion des utilisateurs</h3>
          <p style="font-size:.85rem;color:var(--text-muted)">${admins.length} compte(s) enregistré(s)</p>
        </div>
        <button class="btn btn-primary" onclick="Administration.ouvrirFormUser(null)">
          <i class="fas fa-user-plus"></i> Nouvel utilisateur
        </button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:1rem;">
        ${admins.map(a => {
          const role = ROLES[a.role] || { label: a.role, color:'gray', icon:'fa-user' };
          const isMe = current?.id === a.id;
          return `
            <div class="card" style="${isMe?'border-color:var(--accent);border-width:2px;':''}">
              <div style="display:flex;align-items:center;gap:.85rem;margin-bottom:1rem;">
                <div style="width:50px;height:50px;border-radius:50%;background:linear-gradient(135deg,var(--accent),#6366f1);display:flex;align-items:center;justify-content:center;font-size:1rem;font-weight:700;color:#fff;">
                  ${App.getInitials(a.prenom, a.nom)}
                </div>
                <div style="flex:1;">
                  <div style="font-weight:700;">${a.prenom} ${a.nom} ${isMe?'<span style="font-size:.75rem;color:var(--accent)">(vous)</span>':''}</div>
                  <div style="font-size:.8rem;color:var(--text-muted)">@${a.utilisateur}</div>
                </div>
                <span class="badge badge-${role.color==='red'?'red':role.color==='purple'?'purple':role.color==='blue'?'blue':role.color==='green'?'green':'gray'}">
                  <i class="fas ${role.icon}"></i> ${role.label}
                </span>
              </div>
              <div style="font-size:.82rem;color:var(--text-muted);margin-bottom:.75rem;">
                <div><i class="fas fa-envelope" style="width:16px"></i> ${a.email}</div>
                <div><i class="fas fa-phone" style="width:16px"></i> ${a.tel}</div>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;">
                <span class="badge ${a.actif ? 'badge-green' : 'badge-red'}">
                  <i class="fas ${a.actif?'fa-check-circle':'fa-times-circle'}"></i>
                  ${a.actif ? 'Actif' : 'Inactif'}
                </span>
                <div style="display:flex;gap:.35rem;">
                  <button class="btn btn-sm btn-ghost" onclick="Administration.ouvrirFormUser(${a.id})" title="Modifier"><i class="fas fa-edit"></i></button>
                  <button class="btn btn-sm btn-ghost" onclick="Administration.reinitialiserMDP(${a.id})" title="Réinitialiser MDP"><i class="fas fa-key"></i></button>
                  ${!isMe ? `<button class="btn btn-sm btn-ghost" style="color:var(--${a.actif?'danger':'success'})" onclick="Administration.toggleUserActif(${a.id},${a.actif})" title="${a.actif?'Désactiver':'Activer'}">
                    <i class="fas fa-${a.actif?'user-slash':'user-check'}"></i></button>` : ''}
                </div>
              </div>
            </div>`;
        }).join('')}
      </div>`;
  }

  function ouvrirFormUser(id) {
    const a = id ? DB.getAdminById(id) : null;
    App.openModal(a ? `Modifier : ${a.prenom} ${a.nom}` : 'Nouvel utilisateur', `
      <div class="form-grid form-grid-2">
        <div class="form-group">
          <label>Prénom <span class="required">*</span></label>
          <input class="form-control" id="uf-prenom" value="${a?.prenom||''}" />
        </div>
        <div class="form-group">
          <label>Nom <span class="required">*</span></label>
          <input class="form-control" id="uf-nom" value="${a?.nom||''}" />
        </div>
        <div class="form-group">
          <label>Email <span class="required">*</span></label>
          <input type="email" class="form-control" id="uf-email" value="${a?.email||''}" />
        </div>
        <div class="form-group">
          <label>Téléphone</label>
          <input class="form-control" id="uf-tel" value="${a?.tel||''}" />
        </div>
        <div class="form-group">
          <label>Identifiant (login) <span class="required">*</span></label>
          <input class="form-control" id="uf-user" value="${a?.utilisateur||''}" ${a?'readonly':''} />
        </div>
        <div class="form-group">
          <label>Rôle <span class="required">*</span></label>
          <select class="form-control" id="uf-role">
            ${Object.entries(ROLES).map(([k, v]) =>
              `<option value="${k}" ${a?.role===k?'selected':''}>${v.label}</option>`).join('')}
          </select>
        </div>
        ${!a ? `
          <div class="form-group">
            <label>Mot de passe <span class="required">*</span></label>
            <input type="password" class="form-control" id="uf-mdp" placeholder="Minimum 6 caractères" />
          </div>
          <div class="form-group">
            <label>Confirmer mot de passe</label>
            <input type="password" class="form-control" id="uf-mdp2" placeholder="Retaper le mot de passe" />
          </div>` : ''}
      </div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
        <button class="btn btn-primary" onclick="Administration.saveUser(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }

  function saveUser(id) {
    const prenom = document.getElementById('uf-prenom').value.trim();
    const nom    = document.getElementById('uf-nom').value.trim();
    const email  = document.getElementById('uf-email').value.trim();
    const tel    = document.getElementById('uf-tel').value.trim();
    const user   = document.getElementById('uf-user').value.trim();
    const role   = document.getElementById('uf-role').value;
    if (!prenom || !nom || !email || !user) {
      App.toast('error','Requis','Prénom, nom, email et identifiant sont obligatoires.'); return;
    }
    try {
      if (id) {
        DB.updateAdmin(id, { prenom, nom, email, tel, role });
        App.logAction('UPDATE','ADMIN',`Modification utilisateur #${id} : ${prenom} ${nom}`);
        App.toast('success','Utilisateur mis à jour');
      } else {
        const mdp  = document.getElementById('uf-mdp')?.value;
        const mdp2 = document.getElementById('uf-mdp2')?.value;
        if (!mdp || mdp.length < 6) { App.toast('error','MDP trop court','Minimum 6 caractères.'); return; }
        if (mdp !== mdp2) { App.toast('error','MDP différents','Les mots de passe ne correspondent pas.'); return; }
        DB.createAdmin({ prenom, nom, email, tel, utilisateur: user, mot_de_passe: mdp, role });
        App.logAction('CREATE','ADMIN',`Création utilisateur : ${prenom} ${nom} (${role})`);
        App.toast('success','Utilisateur créé', `@${user}`);
      }
      App.closeModal();
      renderUtilisateurs();
    } catch(err) { App.toast('error','Erreur',err.message); }
  }

  function toggleUserActif(id, actuel) {
    const action = actuel ? 'Désactiver' : 'Activer';
    App.confirmModal(`${action} l'utilisateur`, `Confirmer : ${action} ce compte ?`, () => {
      DB.updateAdmin(id, { actif: actuel ? 0 : 1 });
      App.logAction('UPDATE','ADMIN',`${action} compte #${id}`);
      App.toast('success',`Compte ${actuel?'désactivé':'activé'}`);
      renderUtilisateurs();
    }, actuel);
  }

  function reinitialiserMDP(id) {
    App.openModal('Réinitialiser le mot de passe', `
      <div class="form-group">
        <label>Nouveau mot de passe <span class="required">*</span></label>
        <input type="password" class="form-control" id="rmdp-1" placeholder="Minimum 6 caractères" />
      </div>
      <div class="form-group" style="margin-top:.75rem;">
        <label>Confirmer</label>
        <input type="password" class="form-control" id="rmdp-2" />
      </div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
        <button class="btn btn-warning" onclick="Administration.confirmerResetMDP(${id})"><i class="fas fa-key"></i> Réinitialiser</button>`);
  }

  function confirmerResetMDP(id) {
    const mdp  = document.getElementById('rmdp-1').value;
    const mdp2 = document.getElementById('rmdp-2').value;
    if (!mdp || mdp.length < 6) { App.toast('error','MDP trop court','Minimum 6 caractères.'); return; }
    if (mdp !== mdp2) { App.toast('error','Non identiques'); return; }
    DB.updateAdmin(id, { mot_de_passe: mdp, tentatives: 0, bloque_jusqu: null });
    App.logAction('UPDATE','ADMIN',`Réinitialisation MDP utilisateur #${id}`);
    App.toast('success','Mot de passe réinitialisé');
    App.closeModal();
  }

  /* ════════════════════════════════
     RÔLES & PERMISSIONS
  ════════════════════════════════ */
  function renderRoles() {
    document.getElementById('admin-content').innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:1rem;margin-bottom:1.75rem;">
        ${Object.entries(ROLES).map(([k, r]) => `
          <div class="card">
            <div style="display:flex;align-items:center;gap:.75rem;margin-bottom:.75rem;">
              <div style="width:44px;height:44px;border-radius:var(--radius-sm);background:var(--${r.color==='red'?'danger':r.color==='purple'?'info':r.color==='blue'?'accent':'success'}-light);display:flex;align-items:center;justify-content:center;font-size:1.1rem;color:var(--${r.color==='red'?'danger':r.color==='purple'?'info':r.color==='blue'?'accent':'success'})">
                <i class="fas ${r.icon}"></i>
              </div>
              <div style="font-weight:700;">${r.label}</div>
            </div>
            <div style="font-size:.8rem;color:var(--text-muted);">
              <strong>${DB.getAdmins().filter(a=>a.role===k).length}</strong> utilisateur(s)
            </div>
            <button class="btn btn-sm btn-secondary" style="margin-top:.75rem;" onclick="Administration.voirPermissions('${k}')">
              <i class="fas fa-eye"></i> Voir les permissions
            </button>
          </div>`).join('')}
      </div>

      <!-- Matrice des permissions -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fas fa-table"></i> Matrice des permissions</div>
        </div>
        <div style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:.82rem;">
            <thead>
              <tr style="background:var(--bg);">
                <th style="padding:.75rem;text-align:left;border:1px solid var(--border);min-width:180px;">Module / Action</th>
                ${Object.entries(ROLES).map(([k,r]) => `
                  <th style="padding:.75rem;text-align:center;border:1px solid var(--border);min-width:120px;">
                    <i class="fas ${r.icon}"></i><br>${r.label}
                  </th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${PERMISSIONS_MATRIX.map(mod => `
                <tr>
                  <td colspan="${Object.keys(ROLES).length + 1}" style="padding:.5rem .75rem;background:var(--bg);border:1px solid var(--border);font-weight:700;color:var(--text-muted);font-size:.75rem;text-transform:uppercase;letter-spacing:.05em;">
                    <i class="fas fa-folder" style="margin-right:.4rem;color:var(--accent)"></i>${mod.module}
                  </td>
                </tr>
                ${mod.actions.map(action => `
                  <tr>
                    <td style="padding:.5rem .75rem;border:1px solid var(--border);">${action}</td>
                    ${Object.keys(ROLES).map(k => {
                      const ok = ACCES[k]?.all || ACCES[k]?.[action];
                      return `<td style="text-align:center;border:1px solid var(--border);">
                        <i class="fas ${ok?'fa-check-circle':'fa-times-circle'}" style="color:${ok?'var(--success)':'var(--danger)'};font-size:1rem;"></i>
                      </td>`;
                    }).join('')}
                  </tr>`).join('')}
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  function voirPermissions(role) {
    const r = ROLES[role];
    const acces = ACCES[role];
    const toutes = PERMISSIONS_MATRIX.flatMap(m => m.actions);
    App.openModal(`Permissions — ${r?.label}`, `
      <div style="display:flex;align-items:center;gap:.75rem;margin-bottom:1rem;padding:.75rem;background:var(--bg);border-radius:var(--radius-sm);">
        <i class="fas ${r?.icon}" style="font-size:1.5rem;color:var(--accent)"></i>
        <strong style="font-size:1rem;">${r?.label}</strong>
      </div>
      <div style="display:flex;flex-direction:column;gap:.5rem;max-height:400px;overflow-y:auto;">
        ${PERMISSIONS_MATRIX.map(mod => `
          <div style="font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--text-muted);padding:.4rem 0;">${mod.module}</div>
          ${mod.actions.map(action => {
            const ok = acces?.all || acces?.[action];
            return `<div style="display:flex;align-items:center;gap:.65rem;padding:.4rem .5rem;border-radius:var(--radius-sm);background:var(--${ok?'success':'danger'}-light);">
              <i class="fas ${ok?'fa-check':'fa-times'}" style="color:var(--${ok?'success':'danger'})"></i>
              <span style="font-size:.85rem;">${action}</span>
            </div>`;
          }).join('')}
        `).join('')}
      </div>
    `);
  }

  /* ════════════════════════════════
     JOURNAL D'ACTIVITÉ
  ════════════════════════════════ */
  function renderJournal(page = 1) {
    const journal = DB.getJournal();
    const admins  = DB.getAdmins();
    const { items, pages, total } = App.paginate(journal, page, 15);

    const modulesUniq = [...new Set(journal.map(j => j.module))];
    const actionsUniq = [...new Set(journal.map(j => j.action))];

    const actionColors = { LOGIN:'green', LOGOUT:'gray', CREATE:'blue', UPDATE:'orange', DELETE:'red', ERROR:'red' };
    const actionIcons  = { LOGIN:'fa-sign-in-alt', LOGOUT:'fa-sign-out-alt', CREATE:'fa-plus', UPDATE:'fa-edit', DELETE:'fa-trash', ERROR:'fa-exclamation-circle' };

    document.getElementById('admin-content').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;flex-wrap:wrap;gap:.75rem;">
        <div>
          <h3 style="font-size:1rem;font-weight:700;">Journal d'activité</h3>
          <p style="font-size:.85rem;color:var(--text-muted)">${total} entrée(s) — Ordre chronologique inversé</p>
        </div>
        <div style="display:flex;gap:.75rem;flex-wrap:wrap;">
          <button class="btn btn-sm btn-secondary" onclick="Administration.exportJournal()">
            <i class="fas fa-file-csv"></i> Export CSV
          </button>
          ${App.isSuperAdmin() ? `<button class="btn btn-sm btn-danger" onclick="Administration.viderJournal()"><i class="fas fa-trash"></i> Vider</button>` : ''}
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
          { label:'Description', render: j => `<span style="font-size:.85rem;">${j.description}</span>` },
          { label:'Utilisateur', render: j => {
            const a = admins.find(x => x.id === j.id_admin);
            return a ? `<div style="font-size:.82rem;"><strong>${a.prenom} ${a.nom}</strong><br><span style="color:var(--text-muted)">@${a.utilisateur}</span></div>` : `<span style="color:var(--text-muted)">Système</span>`;
          }},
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
    const j = DB.getJournal();
    const admins = DB.getAdmins();
    const data = j.map(x => ({
      date: x.date, action: x.action, module: x.module,
      description: x.description, ip: x.ip||'',
      utilisateur: admins.find(a => a.id === x.id_admin)?.utilisateur || 'systeme'
    }));
    DB.exportCSV(data, `journal_activite_${new Date().toISOString().slice(0,10)}`);
    App.toast('success','Journal exporté');
  }

  function viderJournal() {
    App.confirmModal('Vider le journal', 'Cette action est irréversible. Confirmer ?', () => {
      const db = DB.load();
      db.journal = [];
      DB.save(db);
      App.toast('warning','Journal vidé');
      renderJournal();
    }, true);
  }

  /* ════════════════════════════════
     SAUVEGARDES
  ════════════════════════════════ */
  function renderSauvegardes() {
    const sauvegardes = DB.getSauvegardes().slice().reverse();

    document.getElementById('admin-content').innerHTML = `
      <!-- Panneau d'action -->
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:1rem;margin-bottom:1.75rem;">
        <div class="card" style="text-align:center;border-color:var(--accent);">
          <div style="font-size:2.5rem;color:var(--accent);margin-bottom:.75rem;"><i class="fas fa-download"></i></div>
          <h4 style="font-weight:700;margin-bottom:.5rem;">Sauvegarde manuelle</h4>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">Créer un point de restauration maintenant</p>
          <button class="btn btn-primary" onclick="Administration.creerSauvegarde()">
            <i class="fas fa-save"></i> Sauvegarder maintenant
          </button>
        </div>

        <div class="card" style="text-align:center;">
          <div style="font-size:2.5rem;color:var(--success);margin-bottom:.75rem;"><i class="fas fa-file-export"></i></div>
          <h4 style="font-weight:700;margin-bottom:.5rem;">Export database.txt</h4>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">Télécharger toutes les données vers database.txt</p>
          <button class="btn btn-success" onclick="DB.exportToTxt();App.toast('success','database.txt téléchargé','Toutes les données exportées.');">
            <i class="fas fa-download"></i> Télécharger database.txt
          </button>
        </div>

        <div class="card" style="text-align:center;">
          <div style="font-size:2.5rem;color:var(--warning);margin-bottom:.75rem;"><i class="fas fa-upload"></i></div>
          <h4 style="font-weight:700;margin-bottom:.5rem;">Importer des données</h4>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">Restaurer depuis un fichier JSON</p>
          <label class="btn btn-warning" style="cursor:pointer;">
            <i class="fas fa-folder-open"></i> Choisir un fichier
            <input type="file" accept=".json" style="display:none" onchange="Administration.importerJSON(event)" />
          </label>
        </div>

        ${App.isSuperAdmin() ? `
        <div class="card" style="text-align:center;border-color:var(--danger);">
          <div style="font-size:2.5rem;color:var(--danger);margin-bottom:.75rem;"><i class="fas fa-exclamation-triangle"></i></div>
          <h4 style="font-weight:700;margin-bottom:.5rem;">Réinitialiser les données</h4>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">Supprimer toutes les données (les comptes utilisateurs sont conservés)</p>
          <button class="btn btn-danger" onclick="Administration.reinitialiserApp()">
            <i class="fas fa-trash-alt"></i> Réinitialiser
          </button>
        </div>` : ''}
      </div>

      <!-- Historique des sauvegardes -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fas fa-history"></i> Historique des sauvegardes</div>
          <span class="badge badge-blue">${sauvegardes.length} sauvegarde(s)</span>
        </div>
        ${sauvegardes.length === 0
          ? `<div class="empty-state" style="padding:2rem;">
               <div class="empty-state-icon"><i class="fas fa-database"></i></div>
               <h3>Aucune sauvegarde</h3>
               <p>Créez votre première sauvegarde pour protéger vos données.</p>
             </div>`
          : App.buildTable([
              { label:'#', render: s => `<span class="badge badge-blue">#${s.id}</span>` },
              { label:'Type', render: s => `<span class="badge ${s.type==='auto'?'badge-green':'badge-blue'}">${s.type==='auto'?'Automatique':'Manuelle'}</span>` },
              { label:'Date', render: s => App.formatDate(s.date, true) },
              { label:'Taille', render: s => formatTaille(s.taille) },
              { label:'Actions', render: s => `
                <div class="table-actions">
                  <button class="btn btn-sm btn-success" onclick="Administration.restaurerSauvegarde(${s.id})" title="Restaurer">
                    <i class="fas fa-undo"></i> Restaurer
                  </button>
                  <button class="btn btn-sm btn-secondary" onclick="Administration.telechargerSauvegarde(${s.id})" title="Télécharger">
                    <i class="fas fa-download"></i>
                  </button>
                </div>` }
            ], sauvegardes, 'Aucune sauvegarde')}
      </div>`;
  }

  function formatTaille(bytes) {
    if (!bytes) return '—';
    if (bytes < 1024) return bytes + ' o';
    if (bytes < 1024*1024) return (bytes/1024).toFixed(1) + ' Ko';
    return (bytes/1024/1024).toFixed(2) + ' Mo';
  }

  function creerSauvegarde() {
    try {
      const sv = DB.creerSauvegarde('manuelle');
      App.logAction('CREATE','SAUVEGARDE',`Sauvegarde manuelle créée (${formatTaille(sv.taille)})`);
      App.toast('success','Sauvegarde créée', formatTaille(sv.taille));
      renderSauvegardes();
    } catch(err) { App.toast('error','Erreur',err.message); }
  }

  function restaurerSauvegarde(id) {
    App.confirmModal('Restaurer cette sauvegarde',
      '⚠️ Cette action remplacera TOUTES les données actuelles. Assurez-vous d\'avoir une sauvegarde récente. Continuer ?',
      () => {
        try {
          DB.restaurerSauvegarde(id);
          App.toast('success','Base restaurée','La page va se recharger.');
          setTimeout(() => location.reload(), 1500);
        } catch(err) { App.toast('error','Erreur',err.message); }
      }, true);
  }

  function telechargerSauvegarde(id) {
    const db = DB.load();
    const sv = db.sauvegardes.find(s => s.id === +id);
    if (!sv) return;
    const blob = new Blob([sv.data], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = `sauvegarde_ibk_${sv.date.slice(0,10)}.json`; a.click();
    URL.revokeObjectURL(url);
  }

  function importerJSON(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        App.confirmModal('Importer les données',
          `Importer le fichier <strong>${file.name}</strong> ? Toutes les données actuelles seront remplacées.`,
          () => {
            DB.save(data);
            App.toast('success','Import réussi','La page va se recharger.');
            setTimeout(() => location.reload(), 1500);
          }, true);
      } catch(err) { App.toast('error','Fichier invalide','Le fichier JSON est corrompu.'); }
    };
    reader.readAsText(file);
  }

  function reinitialiserApp() {
    if (!App.isSuperAdmin()) { App.toast('error', 'Accès refusé', 'Seul le super administrateur peut réinitialiser les données.'); return; }
    App.openModal('⚠️ Réinitialiser l\'établissement', `
      <div class="alert alert-danger"><i class="fas fa-exclamation-triangle"></i><div><strong>Action irréversible.</strong> Tout sera remis à zéro pour <strong>${App.esc(DB.getEcole().nom || '')}</strong>.</div></div>
      <p style="margin:.75rem 0 .35rem"><strong>Supprimé :</strong> années scolaires, classes, élèves, inscriptions, passages, matières, affectations, évaluations, notes, journal d'activité et sauvegardes.</p>
      <p style="margin:.35rem 0"><strong>Conservé :</strong> les comptes utilisateurs, l'identité de l'établissement, les modèles de documents, les catégories, les périodes et les types d'évaluation.</p>
      <div class="form-group" style="margin-top:1rem"><label>Pour confirmer, tapez <strong>REINITIALISER</strong></label>
        <input class="form-control" id="reset-confirm" autocomplete="off" oninput="document.getElementById('reset-go').disabled = this.value.trim().toUpperCase() !== 'REINITIALISER'"></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-danger" id="reset-go" disabled onclick="Administration.confirmerReinitialisation()"><i class="fas fa-trash"></i> Tout supprimer</button>`);
  }
  function confirmerReinitialisation() {
    if (document.getElementById('reset-confirm')?.value.trim().toUpperCase() !== 'REINITIALISER') return;
    try { DB.reset(App.user); } catch (err) { App.toast('error', 'Réinitialisation refusée', err.message); return; }
    App.logAction('DELETE', 'SYSTEME', 'Réinitialisation complète de l\'établissement');
    App.closeModal();
    App.toast('warning', 'Établissement réinitialisé', 'La page va se recharger.');
    setTimeout(() => location.reload(), 1200);
  }

  /** Droits de la matrice des rôles (référence unique, réutilisée par le centre d'aide) */
  const peut = (role, action) => !!(ACCES[role]?.all || ACCES[role]?.[action]);
  const rolesAutorises = action => Object.keys(ROLES).filter(k => peut(k, action));
  const libelleRole = k => ROLES[k]?.label || k;

  return {
    render, switchTab,
    peut, rolesAutorises, libelleRole,
    renderUtilisateurs, ouvrirFormUser, saveUser, toggleUserActif,
    reinitialiserMDP, confirmerResetMDP,
    renderEtablissements, ouvrirFormEtablissement, creerEtablissement, ouvrirEtablissement,
    renderRoles, voirPermissions,
    renderJournal, filtrerJournal, exportJournal, viderJournal,
    renderSauvegardes, creerSauvegarde, restaurerSauvegarde,
    telechargerSauvegarde, importerJSON, reinitialiserApp, confirmerReinitialisation
  };
})();

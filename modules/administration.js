/* ═══════════════════════════════════════════════════════════
   MODULE ADMINISTRATION — Utilisateurs, Rôles, Journal, Sauvegardes
═══════════════════════════════════════════════════════════ */

const Administration = (() => {

  /* Les rôles et leurs permissions sont des DONNÉES (DB.getRoles) : créés, modifiés et supprimés ici, sans toucher au code */
  const COULEURS = { red: 'danger', purple: 'info', blue: 'accent', green: 'success', orange: 'warning', gray: 'text-muted' };
  const roleInfo = k => { const r = DB.getRole(k); return r ? { label: r.nom, color: r.couleur || 'gray', icon: r.icone || 'fa-user-shield' } : { label: k, color: 'gray', icon: 'fa-user' }; };
  const badgeCouleur = c => ({ red: 'red', purple: 'purple', blue: 'blue', green: 'green' }[c] || 'gray');
  const aPerm = (r, id) => r.permissions.includes('*') || r.permissions.includes(id);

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
          const role = roleInfo(a.role);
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
                <span class="badge badge-${badgeCouleur(role.color)}">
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
            ${DB.getRoles().map(r =>
              `<option value="${r.code}" ${a?.role===r.code?'selected':''}>${App.esc(r.nom)}</option>`).join('')}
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
     RÔLES & PERMISSIONS (gérés par l'administrateur ; vérifiés dans la couche de données)
  ════════════════════════════════ */
  function renderRoles() {
    const roles = DB.getRoles(), admins = DB.getAdmins(), peutGerer = DB.peut('administration.roles');
    const catalogue = DB.getPermissions();
    document.getElementById('admin-content').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;flex-wrap:wrap;gap:.75rem;">
        <div><h3 style="font-size:1rem;font-weight:700;">Rôles et permissions</h3>
          <p style="font-size:.85rem;color:var(--text-muted)">Chaque modification s'applique immédiatement aux comptes concernés et est enregistrée dans le journal.</p></div>
        ${peutGerer ? '<button class="btn btn-primary" onclick="Administration.ouvrirFormRole(null)"><i class="fas fa-plus"></i> Nouveau rôle</button>' : ''}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:1rem;margin-bottom:1.75rem;">
        ${roles.map(r => {
          const c = COULEURS[r.couleur] || 'text-muted', nb = admins.filter(a => a.role === r.code).length, tot = catalogue.reduce((a, m) => a + m.items.length, 0);
          const n = r.permissions.includes('*') ? tot : r.permissions.length;
          return `<div class="card">
            <div style="display:flex;align-items:center;gap:.75rem;margin-bottom:.6rem;">
              <div style="width:44px;height:44px;border-radius:var(--radius-sm);background:var(--${c === 'text-muted' ? 'bg' : c + '-light'});display:flex;align-items:center;justify-content:center;font-size:1.1rem;color:var(--${c})"><i class="fas ${r.icone || 'fa-user-shield'}"></i></div>
              <div><div style="font-weight:700;">${App.esc(r.nom)}</div><div style="font-size:.75rem;color:var(--text-muted)">${r.systeme ? 'Rôle système' : 'Rôle personnalisé'}</div></div>
            </div>
            <div style="font-size:.8rem;color:var(--text-muted);min-height:2.4em">${App.esc(r.description || '')}</div>
            <div style="font-size:.8rem;margin:.5rem 0"><strong>${nb}</strong> utilisateur(s) · <strong>${n}</strong>/${tot} permission(s)</div>
            <div style="display:flex;gap:.4rem;flex-wrap:wrap">
              <button class="btn btn-sm btn-secondary" onclick="Administration.ouvrirFormRole('${r.code}')"><i class="fas ${peutGerer && r.code !== 'superadmin' ? 'fa-edit' : 'fa-eye'}"></i> ${peutGerer && r.code !== 'superadmin' ? 'Modifier' : 'Voir'}</button>
              ${peutGerer && r.code !== 'superadmin' ? `<button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Administration.supprimerRole('${r.code}')" title="Supprimer"><i class="fas fa-trash"></i></button>` : ''}
            </div>
          </div>`; }).join('')}
      </div>
      <div class="card"><div class="card-header"><div class="card-title"><i class="fas fa-table"></i> Matrice des permissions</div></div>
        <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:.82rem;">
          <thead><tr style="background:var(--bg);"><th style="padding:.75rem;text-align:left;border:1px solid var(--border);min-width:220px;">Module / Permission</th>
            ${roles.map(r => `<th style="padding:.75rem;text-align:center;border:1px solid var(--border);min-width:110px;"><i class="fas ${r.icone || 'fa-user-shield'}"></i><br>${App.esc(r.nom)}</th>`).join('')}</tr></thead>
          <tbody>${catalogue.map(m => `
            <tr><td colspan="${roles.length + 1}" style="padding:.5rem .75rem;background:var(--bg);border:1px solid var(--border);font-weight:700;color:var(--text-muted);font-size:.75rem;text-transform:uppercase;letter-spacing:.05em;"><i class="fas fa-folder" style="margin-right:.4rem;color:var(--accent)"></i>${m.module}</td></tr>
            ${m.items.map(([id, lib]) => `<tr><td style="padding:.5rem .75rem;border:1px solid var(--border);">${lib}</td>
              ${roles.map(r => { const ok = aPerm(r, id); return `<td style="text-align:center;border:1px solid var(--border);"><i class="fas ${ok ? 'fa-check-circle' : 'fa-times-circle'}" style="color:${ok ? 'var(--success)' : 'var(--danger)'};font-size:1rem;"></i></td>`; }).join('')}</tr>`).join('')}`).join('')}
          </tbody></table></div></div>`;
  }

  /** Formulaire de rôle : nom, description et cases à cocher groupées par module (lecture seule pour le rôle système) */
  function ouvrirFormRole(code) {
    const r = code ? DB.getRole(code) : null, lecture = (r && r.code === 'superadmin') || !DB.peut('administration.roles');
    const dis = lecture ? 'disabled' : '';
    App.openModal(r ? (lecture ? 'Rôle : ' : 'Modifier le rôle : ') + r.nom : 'Nouveau rôle', `
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Nom du rôle <span class="required">*</span></label><input class="form-control" id="rf-nom" value="${App.esc(r?.nom || '')}" ${dis}></div>
        <div class="form-group"><label>Couleur</label><select class="form-control" id="rf-couleur" ${dis}>${Object.keys(COULEURS).map(c => `<option value="${c}" ${(r?.couleur || 'blue') === c ? 'selected' : ''}>${{ red: 'Rouge', purple: 'Violet', blue: 'Bleu', green: 'Vert', orange: 'Orange', gray: 'Gris' }[c]}</option>`).join('')}</select></div>
      </div>
      <div class="form-group" style="margin-top:.5rem"><label>Description</label><input class="form-control" id="rf-desc" value="${App.esc(r?.description || '')}" ${dis}></div>
      ${r?.code === 'superadmin' ? '<div class="alert alert-info" style="margin:.75rem 0"><i class="fas fa-info-circle"></i><div>Le Super Administrateur dispose toujours de toutes les permissions ; ce rôle garantit qu\'un accès complet reste possible.</div></div>' : ''}
      <div style="max-height:340px;overflow:auto;margin-top:.75rem;border:1px solid var(--border);border-radius:var(--radius-sm);padding:.5rem .75rem">
        ${DB.getPermissions().map((m, i) => `
          <div style="display:flex;align-items:center;justify-content:space-between;margin-top:${i ? '.6rem' : '0'};padding:.3rem 0;border-bottom:1px solid var(--border)">
            <strong style="font-size:.82rem"><i class="fas ${m.icone}" style="color:var(--accent);margin-right:.4rem"></i>${m.module}</strong>
            ${lecture ? '' : `<span style="font-size:.74rem"><a href="#" onclick="Administration.cocherModule(${i},true);return false">tout</a> · <a href="#" onclick="Administration.cocherModule(${i},false);return false">rien</a></span>`}</div>
          ${m.items.map(([id, lib]) => `<label style="display:flex;gap:.55rem;align-items:center;padding:.28rem 0;font-size:.84rem;cursor:${lecture ? 'default' : 'pointer'}">
            <input type="checkbox" class="rf-perm rf-m${i}" value="${id}" ${r && aPerm(r, id) ? 'checked' : ''} ${dis}> ${lib}</label>`).join('')}`).join('')}
      </div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">${lecture ? 'Fermer' : 'Annuler'}</button>
       ${lecture ? '' : `<button class="btn btn-primary" onclick="Administration.enregistrerRole(${code ? `'${code}'` : 'null'})"><i class="fas fa-save"></i> Enregistrer</button>`}`, 'lg');
  }
  function cocherModule(i, etat) { document.querySelectorAll('.rf-m' + i).forEach(c => { c.checked = etat; }); }
  function enregistrerRole(code) {
    const data = { nom: document.getElementById('rf-nom').value.trim(), description: document.getElementById('rf-desc').value.trim(), couleur: document.getElementById('rf-couleur').value,
      permissions: [...document.querySelectorAll('.rf-perm:checked')].map(c => c.value) };
    try {
      if (code) DB.updateRole(code, data); else DB.createRole(data);
      App.closeModal(); App.toast('success', code ? 'Rôle mis à jour' : 'Rôle créé', 'Les droits s\'appliquent immédiatement.');
      App.filtrerMenu(); renderRoles();
    } catch (err) { App.toast('error', 'Rôle non enregistré', err.message); }
  }
  function supprimerRole(code) {
    const r = DB.getRole(code); if (!r) return;
    App.confirmModal('Supprimer le rôle', `Supprimer le rôle « ${App.esc(r.nom)} » ? Cette action est tracée dans le journal.`, () => {
      try { DB.deleteRole(code); App.toast('success', 'Rôle supprimé'); renderRoles(); } catch (err) { App.toast('error', 'Suppression impossible', err.message); }
    }, true);
  }
  const voirPermissions = ouvrirFormRole;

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
     SAUVEGARDES PERMANENTES · STOCKAGE · RÉINITIALISATION SÉCURISÉE
     • chaque sauvegarde porte un nom unique daté (IBK_sauvegarde_<école>_<date>_<heure>_<raison>.txt), est vérifiée après écriture et n'est jamais écrasée
     • les sauvegardes sont conservées à part des données courantes : la réinitialisation ne les supprime pas
  ════════════════════════════════ */
  function telechargerTexte(nom, texte) {
    const url = URL.createObjectURL(new Blob([texte], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = nom; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function renderSauvegardes() {
    const el = document.getElementById('admin-content');
    const info = DB.infoStockage(), peutS = DB.peut('administration.sauvegardes'), peutR = DB.peut('administration.reinitialiser');
    let liste = []; try { liste = await DB.getSauvegardesDurables(); } catch { /* lecture impossible */ }
    if (!document.getElementById('admin-content')) return;
    el.innerHTML = `
      <div class="alert alert-info" style="margin-bottom:1.25rem"><i class="fas fa-database"></i><div>
        <strong>Stockage des données</strong> — enregistrement <strong>automatique</strong> à chaque modification (navigateur + copie durable).
        Fichier lié : ${info.lie ? `<strong>${App.esc(info.fichier)}</strong> <span class="badge badge-green">actif</span>` : '<strong>aucun</strong> <span class="badge badge-orange">à lier</span>'}
        ${info.lie ? '' : ' <a href="#" onclick="App.lierBaseDeDonnees();return false" style="text-decoration:underline">Créer / lier le fichier de données</a>'}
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
        ${peutR ? `
        <div class="card" style="text-align:center;border-color:var(--danger);">
          <div style="font-size:2.5rem;color:var(--danger);margin-bottom:.75rem;"><i class="fas fa-exclamation-triangle"></i></div>
          <h4 style="font-weight:700;margin-bottom:.5rem;">Réinitialiser les données</h4>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">Une sauvegarde automatique est créée d'abord ; les comptes sont conservés</p>
          <button class="btn btn-danger" onclick="Administration.reinitialiserApp()"><i class="fas fa-trash-alt"></i> Réinitialiser</button>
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
      <p style="margin:.75rem 0 .35rem"><strong>Supprimé :</strong> années scolaires, classes, élèves, inscriptions, passages, matières, affectations, évaluations, notes, résultats validés et journal d'activité.</p>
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

  /** Droits de la matrice des rôles (référence unique, réutilisée par le centre d'aide) */
  const peut = (role, action) => DB.peutRole(role, DB.idPerm(action));
  const rolesAutorises = action => DB.getRoles().map(r => r.code).filter(k => peut(k, action));
  const libelleRole = k => DB.getRole(k)?.nom || k;

  return {
    render, switchTab,
    peut, rolesAutorises, libelleRole,
    renderUtilisateurs, ouvrirFormUser, saveUser, toggleUserActif,
    reinitialiserMDP, confirmerResetMDP,
    renderEtablissements, ouvrirFormEtablissement, creerEtablissement, ouvrirEtablissement,
    renderRoles, voirPermissions, ouvrirFormRole, cocherModule, enregistrerRole, supprimerRole,
    renderJournal, filtrerJournal, exportJournal, viderJournal,
    renderSauvegardes, creerSauvegarde, restaurerSauvegarde,
    telechargerSauvegarde, reinitialiserApp, confirmerReinitialisation
  };
})();

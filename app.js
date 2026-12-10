/* ═══════════════════════════════════════════════════════════
   GEST SCHOOL — MOTEUR PRINCIPAL (Routeur, Auth, UI)
═══════════════════════════════════════════════════════════ */

const App = (() => {
  /* ── État global ── */
  let state = {
    user: null,
    module: 'dashboard',
    tab: null,
    subtab: null,
    sidebarOpen: true,
    theme: localStorage.getItem('ibkschool_theme') || 'light',
    dash: { periode: null, categorie: '' }
  };

  /* ════════════════════════════════════════════════════
     INITIALISATION
  ════════════════════════════════════════════════════ */
  function init() {
    // stockage durable : le miroir IndexedDB est relu avant toute chose (aucune donnée perdue si le stockage léger a été vidé)
    const stockage = DB.initStockage().catch(e => { console.warn('[GEST SCHOOL] stockage', e); return null; });
    stockage.then(() => appliquerMarque());
    appliquerMarque();
    // Appliquer le thème sauvegardé
    document.documentElement.setAttribute('data-theme', state.theme);
    updateThemeIcon();

    // Splash screen → 2.2s
    setTimeout(async () => {
      await Promise.race([stockage, new Promise(r => setTimeout(r, window.gestStockage ? 6000 : 1500))]);   // ne jamais bloquer le démarrage (dossier portable : base lue avant la connexion)
      const splash = document.getElementById('splash-screen');
      splash.classList.add('fade-out');
      setTimeout(() => {
        splash.classList.add('hidden');
        // Vérifier session
        const session = sessionStorage.getItem('ibkschool_session');
        if (session) {
          try {
            const u = JSON.parse(session);
            if (!DB.accesAutorise(u)) throw new Error('session incompatible avec cet établissement');
            DB.setSession({ ...u, ecole_id: u.ecole_id ?? DB.ecoleId() });
            if (!DB.peut('eleves.voir') && !DB.getRole(u.role)) throw new Error('compte sans rôle');
            state.user = u;
            showApp();
          } catch {
            showAuth();
          }
        } else {
          showAuth();
        }
      }, 500);
    }, 2200);

    // Formulaire de connexion
    document.getElementById('login-form').addEventListener('submit', handleLogin);

    // Fermer les dropdowns au clic extérieur
    document.addEventListener('click', handleOutsideClick);

    // Raccourcis clavier
    document.addEventListener('keydown', handleKeyDown);

    // Tableau de bord actualisé automatiquement après toute modification de données
    DB.onChange(scheduleDashRefresh);
    DB.onChange(info => { if (info?.externe) actualiserApresChangementExterne(); });   // données modifiées dans un autre onglet : écran courant actualisé
    DB.onChange(() => appliquerCouleurs());                // couleurs restaurées / importées avec la base
    DB.onAnneeChange(surChangementAnnee);
  }

  /* ════════════════════════════════════════════════════
     AUTHENTIFICATION
  ════════════════════════════════════════════════════ */
  function handleLogin(e) {
    e.preventDefault();
    const utilisateur = document.getElementById('login-user').value.trim();
    const motDePasse  = document.getElementById('login-pass').value;
    const errEl = document.getElementById('login-error');
    const btn   = document.getElementById('btn-login');
    const btnText   = btn.querySelector('.btn-text');
    const btnLoader = btn.querySelector('.btn-loader');

    // Animation loader
    btnText.classList.add('hidden');
    btnLoader.classList.remove('hidden');
    btn.disabled = true;
    errEl.classList.add('hidden');

    setTimeout(() => {
      const result = DB.loginAttempt(utilisateur, motDePasse);
      btnText.classList.remove('hidden');
      btnLoader.classList.add('hidden');
      btn.disabled = false;

      if (result.ok) {
        state.user = result.admin;
        sessionStorage.setItem('ibkschool_session', JSON.stringify(result.admin));
        DB.addJournal({ id_admin: result.admin.id, action: 'LOGIN', module: 'AUTH', description: 'Connexion réussie', ip: '—' });
        showApp();
        toast('success', 'Connexion réussie', `Bienvenue, ${result.admin.prenom} !`);
      } else {
        errEl.innerHTML = `<i class="fas fa-exclamation-triangle"></i> ${result.msg}`;
        errEl.classList.remove('hidden');
        // Shake animation
        const card = document.querySelector('.auth-card');
        card.style.animation = 'none';
        card.offsetHeight;
        card.style.animation = '';
      }
    }, 600);
  }

  /** Indicateur de chargement pour les opérations longues : busy('Génération…', () => travail()) */
  function busy(label, fn) {
    let o = document.getElementById('busy-overlay');
    if (!o) { o = document.createElement('div'); o.id = 'busy-overlay'; o.setAttribute('role', 'status'); document.body.appendChild(o); }
    o.innerHTML = '<div class="busy-box"><div class="spinner"></div><span>' + esc(label || 'Chargement…') + '</span></div>';
    o.classList.add('show');
    return new Promise(res => setTimeout(async () => {
      try { res(await fn()); } catch (err) { console.error(err); toast('error', 'Erreur', err.message || String(err)); res(null); }
      finally { o.classList.remove('show'); }
    }, 40));
  }

  /* ── Marque de l'établissement (nom, logo) : rien n'est codé en dur ── */
  /* ── Couleurs de l'interface (Paramétrage → Couleurs) : enregistrées avec l'établissement, appliquées à l'écran uniquement.
        Les documents officiels (bulletins, fiches, rapports, attestations) ont leurs propres couleurs et ne sont pas concernés. ── */
  const COULEURS_DEFAUT = { principale: '#1e3a5f', secondaire: '#132843', boutons: '#3b82f6', menu_actif: '#3b82f6', accent: '#3b82f6' };
  const hexRgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  /** Éclaircit (k > 0) ou assombrit (k < 0) une couleur hexadécimale */
  function nuance(h, k) {
    const c = hexRgb(h); if (!c) return h;
    return '#' + c.map(v => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))).map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
  }
  const rgba = (h, a) => { const c = hexRgb(h); return c ? `rgba(${c.join(',')},${a})` : h; };
  /** Variables CSS correspondant à une palette (utilisé pour l'écran et pour l'aperçu) */
  function variablesCouleurs(c) {
    const p = { ...COULEURS_DEFAUT, ...(c || {}) };
    return {
      '--primary': p.principale, '--primary-light': nuance(p.principale, .18), '--primary-dark': p.secondaire,
      '--accent': p.accent, '--accent-hover': nuance(p.accent, -.15), '--accent-light': nuance(p.accent, .82), '--border-focus': p.accent,
      '--btn-primary': p.boutons, '--btn-primary-hover': nuance(p.boutons, -.15), '--btn-primary-shadow': rgba(p.boutons, .3),
      '--menu-active': p.menu_actif, '--menu-active-bg': rgba(p.menu_actif, .22)
    };
  }
  function appliquerCouleurs(c) {
    let pal = c; if (pal === undefined) { try { pal = DB.getEcole().interface; } catch { pal = null; } }
    const root = document.documentElement, vars = variablesCouleurs(pal);
    if (!pal) { Object.keys(vars).forEach(k => root.style.removeProperty(k)); return; }    // palette par défaut : celle de la feuille de style (thèmes clair et sombre)
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', vars['--primary']);
  }

  /**
   * Identité visuelle : le LOGICIEL est toujours GEST SCHOOL (logo officiel) ; l'ÉTABLISSEMENT connecté (nom, sigle, logo)
   * est affiché séparément, sous la marque, une fois configuré.
   */
  const MARQUE = 'GEST SCHOOL', VERSION = '4.1';
  function appliquerMarque() {
    appliquerCouleurs();
    let e; try { e = DB.getEcole(); } catch { return; }
    const nom = String(e.nom || '').trim();
    document.title = (nom ? nom + ' — ' : '') + MARQUE;
    const etab = document.getElementById('auth-etab');
    if (etab) {
      etab.classList.toggle('hidden', !nom);
      document.getElementById('auth-etab-nom').textContent = nom;
      document.getElementById('auth-etab-logo').innerHTML = e.logo ? `<img src="${esc(e.logo)}" alt="">` : '<i class="fas fa-school"></i>';
    }
    const se = document.getElementById('sidebar-etab'); if (se) se.textContent = e.sigle || nom || 'Établissement à configurer';
    const sp = document.getElementById('splash-etab'); if (sp) sp.textContent = nom;
  }
  /** Fenêtre « À propos de GEST SCHOOL » : version, licence (résumé non sensible), établissement */
  function aPropos() {
    let e = {}, lic = null; try { e = DB.getEcole(); lic = DB.etatLicence(); } catch { /* base indisponible */ }
    openModal('À propos de GEST SCHOOL', `
      <div style="text-align:center">
        <div class="gs-carte-logo" style="max-width:320px;margin:0 auto 1rem"><img src="assets/gest-school-logo.png" alt="GEST SCHOOL — La gestion scolaire, plus simple"></div>
        <p style="font-size:.95rem;color:var(--text-secondary)">Logiciel de gestion scolaire — version <strong>${VERSION}</strong></p>
      </div>
      <table style="width:100%;font-size:.9rem;margin-top:1rem">
        <tr><td style="color:var(--text-muted);padding:.3rem 0">Établissement</td><td style="text-align:right"><strong>${esc(e.nom || 'non configuré')}</strong></td></tr>
        ${lic ? `<tr><td style="color:var(--text-muted);padding:.3rem 0">Licence</td><td style="text-align:right">${lic.annees_activees} année(s) activée(s) · ${lic.disponibles} clé(s) disponible(s)</td></tr>` : ''}
        <tr><td style="color:var(--text-muted);padding:.3rem 0">Données</td><td style="text-align:right">Stockées localement (navigateur et fichier database.txt)</td></tr>
      </table>
      ${Editeur.resumeHtml()}
      <p style="font-size:.8rem;color:var(--text-muted);text-align:center;margin-top:1rem">© ${new Date().getFullYear()} ${esc(Editeur.EDITEUR.nom)} — GEST SCHOOL. Tous droits réservés.</p>`,
      `<button class="btn btn-primary" onclick="App.closeModal()">Fermer</button>`);
  }

  function logout() {
    if (state.user) {
      DB.addJournal({ id_admin: state.user.id, action: 'LOGOUT', module: 'AUTH', description: 'Déconnexion', ip: '—' });
    }
    state.user = null; DB.setSession(null);
    sessionStorage.removeItem('ibkschool_session');
    appliquerMarque();
    document.getElementById('app').classList.add('hidden');
    document.getElementById('auth-screen').classList.remove('hidden');
    document.getElementById('login-form').reset();
    document.getElementById('login-error').classList.add('hidden');
    toast('info', 'Déconnexion', 'Vous avez été déconnecté.');
  }

  function togglePassword() {
    const input = document.getElementById('login-pass');
    const icon  = document.getElementById('pass-icon');
    if (input.type === 'password') {
      input.type = 'text';
      icon.className = 'fas fa-eye-slash';
    } else {
      input.type = 'password';
      icon.className = 'fas fa-eye';
    }
  }
  window.togglePassword = togglePassword;

  /* ════════════════════════════════════════════════════
     AFFICHAGE APP
  ════════════════════════════════════════════════════ */
  function showAuth() {
    document.getElementById('auth-screen').classList.remove('hidden');
    document.getElementById('app').classList.add('hidden');
  }

  function showApp() {
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
    appliquerMarque();
    updateUserUI();
    filtrerMenu(); updateYearUI();
    const ouvrirLicences = location.hash === '#licence' && DB.estSuperAdmin();
    navigate(ouvrirLicences ? 'administration' : 'dashboard', ouvrirLicences ? 'licence' : null);
    checkStorage();
    // première mise en service : l'assistant de configuration est proposé tant que l'établissement n'est pas configuré
    if (!ouvrirLicences && !DB.etablissementConfigure() && DB.peut('ecole.modifier') && typeof Assistant !== 'undefined') setTimeout(() => Assistant.ouvrir(), 600);
  }

  function updateUserUI() {
    if (!state.user) return;
    const initials = getInitials(state.user.prenom, state.user.nom);
    const fullName = `${state.user.prenom} ${state.user.nom}`;
    const roleLabel = getRoleLabel(state.user.role);

    setTextAll(['user-name', 'ud-name'], fullName);
    setTextAll(['user-role', 'ud-role'], roleLabel);
    setTextAll(['user-avatar', 'topbar-avatar', 'ud-avatar'], initials);
    setText('topbar-username', state.user.prenom);
    const mt = document.getElementById('menu-tests'); if (mt) mt.style.display = DB.estProprietaire() && !/Electron/.test(navigator.userAgent) ? '' : 'none';   // outil de test : compte propriétaire uniquement, absent de l'application de bureau (non livré)
  }

  /** Année affichée : l'année active par défaut ; un sélecteur permet de consulter une autre année (lecture seule si clôturée) */
  function updateYearUI() {
    const active = DB.getAnneeActive(), vue = DB.getAnneeVue();
    const label = vue ? vue.annee : 'Aucune année';
    setText('sidebar-year-label', label);
    const badge = document.getElementById('topbar-year');
    if (!badge) return;
    const annees = DB.getAnnees ? DB.getAnnees() : [];
    const consult = DB.consultationSeule();
    const prepa = !!vue && vue.statut === 'preparation' && (!active || vue.id !== active.id);
    badge.style.background = !vue || consult ? 'var(--warning-light)' : prepa ? 'var(--info-light)' : '';
    badge.style.color = !vue || consult ? 'var(--warning)' : prepa ? 'var(--info)' : '';
    badge.title = consult ? 'Consultation d\'une année clôturée — lecture seule' : prepa ? 'Année en préparation — configuration en cours' : 'Année scolaire sélectionnée : toutes les données affichées la concernent';
    badge.innerHTML = `<i class="fas ${consult ? 'fa-clock-rotate-left' : 'fa-calendar-alt'}"></i>` + (annees.length > 1
      ? `<select id="topbar-year-select" onchange="App.changerAnneeVue(this.value)" aria-label="Année scolaire affichée" style="border:0;background:transparent;color:inherit;font:inherit;font-weight:600;cursor:pointer;outline:none">
          ${annees.slice().sort((a, b) => b.annee.localeCompare(a.annee)).map(a => `<option value="${a.id}" ${vue && a.id === vue.id ? 'selected' : ''}>${esc(a.annee)}${active && a.id === active.id ? ' (en cours)' : a.statut === 'cloturee' ? ' (clôturée)' : ''}</option>`).join('')}</select>`
      : `<span id="topbar-year-text">${esc(label)}</span>`);
    let b = document.getElementById('consult-banner');
    if ((consult || prepa) && state.user) {
      if (!b) { b = document.createElement('div'); b.id = 'consult-banner'; b.style.cssText = 'margin:0 0 1rem;display:flex;align-items:center;gap:.6rem;flex-wrap:wrap'; const pc = document.getElementById('page-content'); pc.parentNode.insertBefore(b, pc); }
      b.className = 'alert ' + (consult ? 'alert-warning' : 'alert-info');
      b.innerHTML = consult
        ? `<i class="fas fa-eye"></i><div style="flex:1"><strong>Consultation de l'année ${esc(vue.annee)}</strong> — année clôturée, lecture seule : les autres années ne sont pas touchées.</div>`
        : `<i class="fas fa-hourglass-start"></i><div style="flex:1"><strong>Année ${esc(vue.annee)} en préparation</strong> — vous configurez cette année (classes, matières, affectations…) ; ${active ? `l'année en cours ${esc(active.annee)} n'est pas modifiée` : 'ouvrez-la dans Paramétrage → Années scolaires quand elle est prête'}.</div>`;
      if (active && vue.id !== active.id) b.innerHTML += `<button class="btn btn-sm btn-primary" onclick="App.changerAnneeVue('')"><i class="fas fa-rotate-left"></i> Revenir à ${esc(active.annee)}</button>`;
    } else b?.remove();
  }
  function changerAnneeVue(id) {
    DB.setAnneeVue(id ? +id : null);
    const v = DB.getAnneeVue();
    toast('info', 'Année sélectionnée', DB.consultationSeule() ? `Consultation de ${v.annee} (lecture seule).` : v?.statut === 'preparation' ? `${v.annee} — année en préparation.` : `Année en cours : ${v?.annee || '—'}.`);
  }
  /** Toute modification de l'année affichée ou activée rafraîchit l'écran courant (fiches, bulletins, statistiques, rapports…) */
  function surChangementAnnee(type) {
    if (!state.user) return;
    ['Scolarite', 'Pedagogie', 'Resultats', 'Rapports', 'Fiches', 'Reinscription', 'Affectations', 'Attestations'].forEach(n => { try { window[n]?.resetAnnee?.(); } catch { /* module non chargé */ } });
    updateYearUI();
    if (type === 'activation') toast('success', 'Nouvelle année scolaire active', `Les écrans affichent maintenant ${DB.getAnneeVue()?.annee || ''} ; l'historique reste consultable.`, 6000);
    navigate(state.module, state.tab, state.subtab);
  }

  /* Permissions de navigation : module/onglet → permission de consultation (le rôle est géré dans Administration → Rôles & permissions) */
  const PERM_ROUTES = {
    'scolarite:eleves': 'eleves.voir', 'scolarite:inscriptions': 'inscriptions.voir', 'scolarite:reinscription': 'inscriptions.voir',
    'pedagogie:evaluations': 'evaluations.voir', 'pedagogie:notes': 'notes.voir', 'pedagogie:fiches': 'notes.voir', 'pedagogie:historique': 'notes.voir', 'resultats:retours': 'rapports.voir',
    'parametrage:classes': 'classes.voir', 'parametrage:salles': 'classes.voir', 'parametrage:matieres': 'matieres.voir', 'parametrage:couleurs': 'ecole.voir', 'parametrage:bulletins': 'ecole.voir',
    'resultats:bulletins': 'bulletins.voir', 'resultats:rapports': 'rapports.voir', 'resultats:statistiques': 'statistiques.voir', 'resultats:palmares': 'palmares.voir',
    'documents:certificat': 'documents.voir', 'documents:attestation': 'documents.voir',
    'parametrage:ecole': 'ecole.voir', 'parametrage:modeles': 'ecole.voir', 'parametrage:annees': 'annees.voir',
    'parametrage:categories': 'configuration.voir', 'parametrage:periodes': 'configuration.voir', 'parametrage:types-eval': 'configuration.voir',
    'administration:utilisateurs': 'utilisateurs.voir', 'administration:roles': 'roles.voir', 'administration:journal': 'journal.voir', 'administration:sauvegardes': 'sauvegardes.voir'
  };
  /** Contrôle d'une action d'interface (imprimer, exporter…) : vérifié par la couche de données, refus tracé et expliqué */
  function autoriser(perm) {
    try { DB.exiger(perm); return true; }
    catch (err) { toast('error', 'Action non autorisée', err.message, 6000); return false; }
  }

  /** Mon compte : profil et changement de mot de passe (accessible à tout utilisateur connecté, pour son propre compte uniquement) */
  function monCompte() {
    const a = state.user && DB.getAdminById(state.user.id); if (!a) return;
    openModal('Mon compte', `
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Prénom</label><input class="form-control" id="mc-prenom" value="${esc(a.prenom)}"></div>
        <div class="form-group"><label>Nom</label><input class="form-control" id="mc-nom" value="${esc(a.nom)}"></div>
        <div class="form-group"><label>E-mail</label><input class="form-control" id="mc-email" value="${esc(a.email || '')}"></div>
        <div class="form-group"><label>Téléphone</label><input class="form-control" id="mc-tel" value="${esc(a.tel || '')}"></div>
        <div class="form-group"><label>Identifiant</label><input class="form-control" value="${esc(a.utilisateur)}" disabled></div>
        <div class="form-group"><label>Rôle</label><input class="form-control" value="${esc(getRoleLabel(a.role))}" disabled></div>
      </div>
      <div class="form-section-title">Changer mon mot de passe</div>
      <div class="form-grid form-grid-3">
        <div class="form-group"><label>Mot de passe actuel</label><input type="password" class="form-control" id="mc-ancien" autocomplete="current-password"></div>
        <div class="form-group"><label>Nouveau</label><input type="password" class="form-control" id="mc-n1" autocomplete="new-password" placeholder="8 caractères, lettres et chiffres"></div>
        <div class="form-group"><label>Confirmation</label><input type="password" class="form-control" id="mc-n2" autocomplete="new-password"></div>
      </div>
      <p class="form-hint"><i class="fas fa-shield-alt"></i> Votre rôle et vos permissions ne peuvent être modifiés que par un responsable placé au-dessus de vous.</p>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button><button class="btn btn-primary" onclick="App.enregistrerMonCompte()"><i class="fas fa-save"></i> Enregistrer</button>`, 'lg');
  }
  function enregistrerMonCompte() {
    const v = id => document.getElementById(id).value;
    try {
      DB.updateAdmin(state.user.id, { prenom: v('mc-prenom').trim(), nom: v('mc-nom').trim(), email: v('mc-email').trim(), tel: v('mc-tel').trim() });
      if (v('mc-n1') || v('mc-ancien')) {
        if (v('mc-n1') !== v('mc-n2')) { toast('error', 'Mot de passe', 'La confirmation ne correspond pas.'); return; }
        DB.changerMonMotDePasse(v('mc-ancien'), v('mc-n1'));
      }
      const a = DB.getAdminById(state.user.id); Object.assign(state.user, { prenom: a.prenom, nom: a.nom, email: a.email, tel: a.tel });
      sessionStorage.setItem('ibkschool_session', JSON.stringify(state.user)); updateUserUI();
      closeModal(); toast('success', 'Compte mis à jour', v('mc-n1') ? 'Mot de passe changé.' : '');
    } catch (err) { toast('error', 'Enregistrement refusé', err.message); }
  }
  const permRoute = (module, tab) => PERM_ROUTES[module + ':' + tab] || null;
  function filtrerMenu() {
    document.querySelectorAll('.nav-sub-item').forEach(el => { const p = permRoute(el.dataset.module, el.dataset.tab); el.style.display = (p && !DB.peut(p)) || (el.dataset.superadmin && !DB.estSuperAdmin()) ? 'none' : ''; });
    document.querySelectorAll('.nav-sub-label').forEach(l => { let n = l.nextElementSibling, vis = false; while (n && !n.classList.contains('nav-sub-label')) { if (n.style.display !== 'none') vis = true; n = n.nextElementSibling; } l.style.display = vis ? '' : 'none'; });
    document.querySelectorAll('.nav-group').forEach(g => { const subs = g.querySelectorAll('.nav-sub-item'); if (subs.length) g.style.display = [...subs].every(s => s.style.display === 'none') ? 'none' : ''; });
  }

  /* ════════════════════════════════════════════════════
     ROUTEUR DE NAVIGATION
  ════════════════════════════════════════════════════ */
  /** Anciennes adresses (avant le regroupement dans Paramétrage) → nouvelle rubrique */
  const ROUTES_DEPLACEES = {
    'scolarite:classes': ['parametrage', 'classes'],
    'pedagogie:matieres': ['parametrage', 'matieres'],
    'pedagogie:affectations': ['parametrage', 'matieres', 'affectations'],
    'scolarite:passages': ['scolarite', 'reinscription']
  };
  function navigate(module, tab = null, subtab = null) {
    const dep = ROUTES_DEPLACEES[module + ':' + tab];
    if (dep) { const s = dep[2] && subtab ? `${dep[2]}:${subtab}` : (dep[2] || subtab); [module, tab, subtab] = [dep[0], dep[1], s]; }
    if (typeof Pedagogie !== 'undefined') Pedagogie.flushNow();      // ne jamais perdre une note en attente
    state.module = module;
    state.tab    = tab;
    state.subtab = subtab;

    updateActiveNav(module, tab);
    updateBreadcrumb(module, tab, subtab);

    const content = document.getElementById('page-content');
    content.innerHTML = '<div class="loader-wrap"><div class="spinner"></div></div>';

    // Fermer les dropdowns
    closeAllDropdowns();

    // Sur mobile : fermer la sidebar
    if (window.innerWidth <= 768) {
      document.getElementById('sidebar').classList.remove('mobile-open');
      const overlay = document.getElementById('sidebar-overlay');
      if (overlay) overlay.classList.remove('show');
    }

    setTimeout(() => {
      try {
        const requis = permRoute(module, tab);
        if (requis && !DB.peut(requis)) {
          content.innerHTML = `<div class="alert alert-danger" style="max-width:640px;margin:2rem auto"><i class="fas fa-lock"></i><div><strong>Accès refusé</strong><br>
            Votre rôle (${esc(getRoleLabel(state.user?.role))}) n'a pas la permission « ${esc(DB.PERM_LIBELLES[requis] || requis)} ». Un administrateur peut vous l'accorder dans Administration → Rôles &amp; permissions.</div></div>`;
          return;
        }
        if (module === 'scolarite' && tab === 'reinscription' && typeof Reinscription === 'undefined') { content.innerHTML = '<div class="alert alert-danger"><i class="fas fa-exclamation-circle"></i> Le module modules/reinscription.js n\'a pas pu se charger (Ctrl+F5).</div>'; return; }
        const loaded = { documents: typeof Attestations, aide: typeof Aide, scolarite: typeof Scolarite, pedagogie: typeof Pedagogie, resultats: typeof Resultats, parametrage: typeof Parametrage, administration: typeof Administration };
        if (loaded[module] === 'undefined') {
          content.innerHTML = `<div class="alert alert-danger"><i class="fas fa-exclamation-circle"></i><div><strong>Le module « ${module} » n'a pas pu se charger.</strong><br>
            Actualisez la page en vidant le cache (<kbd>Ctrl</kbd>+<kbd>F5</kbd>). Si le message persiste, ouvrez la console (F12) pour voir l'erreur du fichier modules/${module}.js.</div></div>`;
          return;
        }
        switch (module) {
          case 'dashboard':     renderDashboard(); break;
          case 'aide':          Aide.render(tab, subtab); break;
          case 'documents':     Attestations.render(tab); break;
          case 'scolarite':     Scolarite.render(tab, subtab); break;
          case 'pedagogie':     Pedagogie.render(tab, subtab); break;
          case 'resultats':     Resultats.render(tab, subtab); break;
          case 'parametrage':   Parametrage.render(tab, subtab); break;
          case 'administration':Administration.render(tab, subtab); break;
          default:              renderDashboard();
        }
      } catch(err) {
        content.innerHTML = `<div class="alert alert-danger"><i class="fas fa-exclamation-circle"></i> Erreur: ${err.message}</div>`;
        console.error(err);
      }
    }, 80);
  }

  function updateActiveNav(module, tab) {
    document.querySelectorAll('.nav-item, .nav-sub-item').forEach(el => el.classList.remove('active'));
    if (module === 'dashboard' || module === 'aide') {
      document.querySelector(`.nav-item[data-module="${module}"]`)?.classList.add('active');
    } else {
      const subEl = document.querySelector(`.nav-sub-item[data-module="${module}"][data-tab="${tab}"]`);
      if (subEl) {
        subEl.classList.add('active');
        const group = subEl.closest('.nav-group');
        if (group && !group.classList.contains('open')) {
          group.classList.add('open');
        }
      }
    }
  }

  function updateBreadcrumb(module, tab, subtab) {
    const bc = document.getElementById('breadcrumb');
    const moduleNames = {
      dashboard: 'Tableau de bord', aide: 'Centre d\'aide', documents: 'Documents scolaires', scolarite: 'Scolarité',
      pedagogie: 'Pédagogie', resultats: 'Résultats',
      parametrage: 'Paramétrage', administration: 'Administration'
    };
    const tabNames = {
      eleves:'Élèves', classes:'Classes', inscriptions:'Inscriptions', reinscription:'Réinscription',
      matieres:'Matières', evaluations:'Évaluations', notes:'Notes', fiches:'Fiches de notes', affectations:'Affectation des matières',
      bulletins:'Bulletins', rapports:'Rapports', statistiques:'Statistiques', palmares:'Palmarès',
      ecole:'École', annees:'Années scolaires', couleurs:'Couleurs de l\'interface', bulletins:'Bulletins', categories:'Catégories', periodes:'Périodes', 'types-eval':'Types d\'évaluation', modeles:'Modèles de documents', certificat:'Certificat de scolarité', attestation:'Attestation de niveau', fiche:'Fiche d\'aide', categorie:'Catégorie', recherche:'Recherche',
      utilisateurs:'Utilisateurs', roles:'Rôles & Permissions', journal:'Journal', sauvegardes:'Sauvegardes', licence:'Licence', historique:'Historique des notes', retours:'Retours et interruptions'
    };
    if (module === 'parametrage') Object.assign(tabNames, { classes: 'Classes et niveaux', matieres: 'Matières et affectations', bulletins: 'Configuration des bulletins' });
    let html = `<span class="breadcrumb-item ${!tab?'active':''}">
      <i class="fas fa-home"></i> ${moduleNames[module]||module}
    </span>`;
    if (tab) {
      html += `<span class="breadcrumb-sep"><i class="fas fa-chevron-right"></i></span>
               <span class="breadcrumb-item active">${tabNames[tab]||tab}</span>`;
    }
    bc.innerHTML = html;
  }

  function toggleNavGroup(groupName) {
    const el = document.getElementById(`nav-${groupName}`);
    if (el) el.classList.toggle('open');
  }

  function toggleSidebar() {
    if (window.innerWidth <= 768) {
      const sidebar = document.getElementById('sidebar');
      sidebar.classList.toggle('mobile-open');
      let overlay = document.getElementById('sidebar-overlay');
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'sidebar-overlay';
        overlay.className = 'sidebar-overlay';
        overlay.onclick = () => {
          sidebar.classList.remove('mobile-open');
          overlay.classList.remove('show');
        };
        document.getElementById('app').appendChild(overlay);
      }
      overlay.classList.toggle('show');
    } else {
      document.getElementById('sidebar').classList.toggle('collapsed');
      state.sidebarOpen = !document.getElementById('sidebar').classList.contains('collapsed');
    }
  }

  /* ════════════════════════════════════════════════════
     TABLEAU DE BORD
  ════════════════════════════════════════════════════ */
  function renderDashboard() {
    const annee  = DB.getAnneeVue();
    const prenom = state.user?.prenom || 'Administrateur';
    const heure  = new Date().getHours();
    const salut  = heure < 12 ? 'Bonjour' : heure < 18 ? 'Bon après-midi' : 'Bonsoir';
    const content = document.getElementById('page-content');

    const ecole = DB.getEcole(), configure = DB.etablissementConfigure(), gerant = DB.peut('ecole.modifier');
    const banniere = sous => `<div class="welcome-banner"><div class="welcome-text"><h2>${salut}, ${esc(prenom)} !</h2><p>${sous}</p></div>
      <div class="welcome-icon gs-welcome-embleme"><img src="assets/gest-school-embleme-180.png" alt=""></div></div>`;
    if (!configure || !annee) {
      const etapes = [
        ['Identité de l\'établissement', configure || String(ecole.nom || '').trim().length >= 2, 1],
        ['Année scolaire et clé de licence', !!annee, 2],
        ['Classes et niveaux', !!annee && DB.getClasses(annee.id).length > 0, 3]
      ];
      content.innerHTML = `${banniere(configure ? 'Aucune année scolaire active' : 'Bienvenue dans GEST SCHOOL')}
        <div class="gs-vide">
          <div class="gs-vide-icone"><i class="fas fa-${configure ? 'calendar-plus' : 'school'}"></i></div>
          <h3>${configure ? 'Aucune année scolaire active' : 'Configurez votre établissement pour commencer'}</h3>
          <p>${configure ? 'Créez ou ouvrez une année scolaire pour enregistrer les classes, les élèves, les notes et les bulletins.'
            : 'Aucune donnée n\'est encore enregistrée. L\'assistant de configuration vous guide pas à pas : identité, année scolaire et classes.'}</p>
          ${gerant ? `<div class="gs-vide-actions">${configure
            ? `<button class="btn btn-primary" onclick="App.navigate('parametrage','annees')"><i class="fas fa-calendar-plus"></i> Créer une année scolaire</button>`
            : `<button class="btn btn-primary" onclick="Assistant.ouvrir()"><i class="fas fa-magic"></i> Lancer l'assistant de configuration</button>`}
            <a class="btn btn-secondary" href="GUIDE-PROCEDURES.html" target="_blank" rel="noopener"><i class="fas fa-book"></i> Guide de démarrage</a></div>`
          : '<div class="alert alert-info" style="max-width:520px;margin:1rem auto 0"><i class="fas fa-info-circle"></i><div>La configuration est réservée à l\'administrateur de l\'établissement.</div></div>'}
          ${!configure ? `<div class="gs-vide-etapes">${etapes.map(([lib, ok, k]) => `<div class="${ok ? 'ok' : ''}" ${gerant ? `onclick="Assistant.ouvrir(${k})" style="cursor:pointer"` : ''}><i class="fas ${ok ? 'fa-check-circle' : 'fa-circle'}"></i> ${lib}</div>`).join('')}</div>` : ''}
        </div>`;
      return;
    }

    const cats = DB.getCategories(annee.id);
    if (state.dash.categorie && !cats.some(c => c.id === +state.dash.categorie)) state.dash.categorie = '';       // niveau d'une autre année
    const periodes = DB.getPeriodesParNumero(state.dash.categorie || null, annee.id);
    if (!periodes.length) {
      content.innerHTML = `<div class="welcome-banner"><div class="welcome-text"><h2>${salut}, ${prenom} !</h2><p>Année scolaire <strong>${esc(annee.annee)}</strong></p></div>
        <div class="welcome-icon"><i class="fas fa-graduation-cap"></i></div></div>
        <div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div><strong>Aucune période configurée pour ${esc(annee.annee)}</strong><br>
        Configurez l'année dans <a href="#" onclick="App.navigate('parametrage','periodes')" style="text-decoration:underline">Paramétrage → Périodes</a>.</div></div>`;
      return;
    }
    if (!state.dash.periode || DB.getPeriodeById(state.dash.periode)?.id_annee !== annee.id || !periodes.some(p => p.numero === DB.getPeriodeById(state.dash.periode)?.numero)) {                       // par défaut : dernière période contenant des notes
      state.dash.periode = [...periodes].reverse().find(p => DB.indicateursDashboard(annee.id, p.id).avec_resultat > 0)?.id || periodes[0].id;
    }
    // aucun élève inscrit : pas de graphiques ni de statistiques vides — un état vide avec les actions utiles
    if (!DB.getInscriptions({ id_annee: annee.id }).length) {
      content.innerHTML = `${banniere(`Année scolaire <strong>${esc(annee.annee)}</strong>`)}
        ${miseEnRoute(annee)}
        <div class="gs-vide">
          <div class="gs-vide-icone"><i class="fas fa-user-graduate"></i></div>
          <h3>Aucun élève inscrit pour ${esc(annee.annee)}</h3>
          <p>Les statistiques et résultats apparaîtront dès les premières inscriptions.</p>
          <div class="gs-vide-actions">
            ${DB.peut('eleves.creer') ? `<button class="btn btn-primary" onclick="App.navigate('scolarite','eleves','nouveau')"><i class="fas fa-user-plus"></i> Nouvel élève</button>` : ''}
            ${DB.peut('inscriptions.creer') ? `<button class="btn btn-secondary" onclick="App.navigate('scolarite','inscriptions','nouvelle')"><i class="fas fa-clipboard-check"></i> Inscrire</button>
              <button class="btn btn-secondary" onclick="App.navigate('scolarite','reinscription')"><i class="fas fa-user-check"></i> Réinscrire</button>` : ''}
            ${DB.peut('classes.voir') ? `<button class="btn btn-secondary" onclick="App.navigate('parametrage','classes')"><i class="fas fa-chalkboard"></i> Classes</button>` : ''}
          </div>
        </div>`;
      return;
    }
    const D = DB.indicateursDashboard(annee.id, state.dash.periode, state.dash.categorie || null);
    const per = periodes.find(p => p.numero === DB.getPeriodeById(state.dash.periode)?.numero) || periodes[0];
    const fmt1 = v => v === null || v === undefined ? '—' : v.toFixed(1).replace('.', ',');
    const nbEvals = DB.getEvaluations({ id_annee: annee.id }).filter(e => per.ids.includes(e.id_periode)).length;
    const journal = DB.peut('journal.voir') ? DB.getJournal().slice(0, 6) : [];      // activité récente : réservée aux comptes autorisés à consulter le journal
    const colorOf = p => p === null ? 'var(--text-muted)' : p >= 50 ? 'var(--success)' : 'var(--danger)';
    const hasData = D.avec_resultat > 0;

    /* ── graphiques ── */
    const barsClasses = D.classes.length ? D.classes.map(c => hbar(c.nom, c.pct, c.pct === null ? 'pas de notes' : `${fmt1(c.moyenne)}/${c.bareme}`, colorOf(c.pct))).join('')
      : '<div class="table-empty"><p>Aucune classe</p></div>';
    const barsMatieres = D.matieres.length ? D.matieres.map(m => hbar(m.nom, m.pct, fmt1(m.pct) + ' %', 'var(--accent)')).join('')
      : '<div class="table-empty"><i class="fas fa-inbox"></i><p>Aucune note saisie pour cette période</p></div>';
    const mentionOrder = ['Excellent', 'Très Bien', 'Bien', 'Assez Bien', 'Passable', 'Insuffisant', 'Médiocre'];
    const totM = Object.values(D.mentions).reduce((a, b) => a + b, 0) || 1;
    const barsMentions = mentionOrder.filter(m => D.mentions[m]).map(m => hbar(m, D.mentions[m] / totM * 100, `${D.mentions[m]} élève(s)`, 'var(--accent)')).join('')
      || '<div class="table-empty"><p>Aucun résultat</p></div>';

    content.innerHTML = `
      <div class="welcome-banner">
        <div class="welcome-text">
          <h2>${salut}, ${prenom} !</h2>
          <p>Année scolaire <strong>${annee.annee}</strong> · ${per.nom} · ${nbEvals} évaluation(s) enregistrée(s)</p>
        </div>
        <div class="welcome-icon"><i class="fas fa-graduation-cap"></i></div>
      </div>
      ${miseEnRoute(annee)}

      <div class="filter-bar">
        <label><i class="fas fa-calendar-check"></i> Période
          <select class="filter-select" onchange="App.setDash('periode', this.value)">
            ${periodes.map(p => `<option value="${p.id}" ${p.numero === per.numero ? 'selected' : ''}>${p.nom}</option>`).join('')}
          </select></label>
        <label><i class="fas fa-layer-group"></i> Niveau
          <select class="filter-select" onchange="App.setDash('categorie', this.value)">
            <option value="">Tous les niveaux</option>
            ${cats.map(c => `<option value="${c.id}" ${+state.dash.categorie === c.id ? 'selected' : ''}>${c.nom}</option>`).join('')}
          </select></label>
        <span class="filter-note"><i class="fas fa-sync-alt"></i> Mise à jour automatique après chaque saisie</span>
      </div>

      <div class="stats-grid">
        <div class="stat-card"><div class="stat-icon blue"><i class="fas fa-user-graduate"></i></div>
          <div class="stat-info"><div class="stat-value">${D.effectifs.total}</div><div class="stat-label">Élèves inscrits</div>
          <div class="stat-change">${D.effectifs.M} garçons · ${D.effectifs.F} filles</div></div></div>
        <div class="stat-card"><div class="stat-icon green"><i class="fas fa-chalkboard"></i></div>
          <div class="stat-info"><div class="stat-value">${D.classes.length}</div><div class="stat-label">Classes</div>
          <div class="stat-change">${Object.entries(D.effectifs.parCategorie).map(([k, v]) => `${k} : ${v}`).join(' · ') || '—'}</div></div></div>
        <div class="stat-card"><div class="stat-icon purple"><i class="fas fa-percentage"></i></div>
          <div class="stat-info"><div class="stat-value">${hasData ? fmt1(D.moyennePct) + ' %' : '—'}</div><div class="stat-label">Moyenne générale (% du barème)</div></div></div>
        <div class="stat-card"><div class="stat-icon orange"><i class="fas fa-check-double"></i></div>
          <div class="stat-info"><div class="stat-value">${hasData ? fmt1(D.taux) + ' %' : '—'}</div><div class="stat-label">Taux de réussite</div>
          <div class="stat-change">${D.admis} / ${D.avec_resultat} élèves ≥ seuil</div></div></div>
        <div class="stat-card"><div class="stat-icon red"><i class="fas fa-pen-nib"></i></div>
          <div class="stat-info"><div class="stat-value">${D.saisie} %</div><div class="stat-label">Notes saisies</div>
          <div class="progress-bar" style="margin-top:.35rem"><div class="progress-fill ${D.saisie >= 90 ? 'green' : D.saisie >= 50 ? 'blue' : 'orange'}" style="width:${D.saisie}%"></div></div></div></div>
      </div>

      <div class="dashboard-grid" style="margin-bottom:1.25rem">
        <div class="card">
          <div class="card-header"><div><div class="card-title"><i class="fas fa-chart-bar"></i> Moyenne par classe</div>
            <div class="card-subtitle">En % du barème (10 au primaire, 20 au collège/lycée) — vert ≥ 50 %</div></div></div>
          ${barsClasses}
        </div>
        <div class="card">
          <div class="card-header"><div><div class="card-title"><i class="fas fa-chart-line"></i> Évolution des résultats</div>
            <div class="card-subtitle">Par trimestre, toutes classes du filtre</div></div></div>
          ${lineChart(D.evolution)}
        </div>
      </div>

      <div class="dashboard-grid" style="margin-bottom:1.25rem">
        <div class="card">
          <div class="card-header"><div><div class="card-title"><i class="fas fa-book"></i> Performance par matière</div>
            <div class="card-subtitle">Moyenne en % du barème · ${per.nom}</div></div></div>
          <div style="max-height:360px;overflow:auto">${barsMatieres}</div>
        </div>
        <div class="card">
          <div class="card-header"><div><div class="card-title"><i class="fas fa-award"></i> Appréciations</div>
            <div class="card-subtitle">Répartition des élèves</div></div></div>
          ${barsMentions}
          <div class="card-title" style="margin:1.1rem 0 .5rem;font-size:.9rem"><i class="fas fa-trophy" style="color:var(--warning)"></i> Premier de chaque classe</div>
          ${D.tops.length ? D.tops.map((t, i) => `
            <div style="display:flex;align-items:center;gap:.6rem;padding:.35rem 0;border-bottom:1px solid var(--border)">
              <strong style="width:1.4rem">${i + 1}</strong>${avatar(t.eleve, 30)}
              <div style="flex:1;font-size:.85rem"><strong>${t.eleve.prenom} ${t.eleve.nom}</strong><div style="color:var(--text-muted);font-size:.74rem">${t.classe}</div></div>
              <span class="badge badge-green">${fmt1(t.moyenne)}/${t.bareme}</span></div>`).join('') : '<p style="color:var(--text-muted);font-size:.85rem">Aucun résultat</p>'}
        </div>
      </div>

      <div class="card" style="margin-bottom:1.25rem">
        <div class="card-header"><div><div class="card-title"><i class="fas fa-table"></i> Récapitulatif par classe</div></div>
          <button class="btn btn-sm btn-outline" onclick="App.navigate('resultats','rapports')"><i class="fas fa-file-alt"></i> Rapports</button></div>
        ${buildTable([
          { label: 'Classe', render: c => `<strong>${c.nom}</strong> <span class="badge badge-blue">${c.categorie}</span>` },
          { label: 'Effectif (salles)', render: c => { const ss = DB.getSalles({ id_classe: c.id }), an = DB.getAnneeById(DB.getClasseById(c.id)?.id_annee)?.id; return `<strong>${c.effectif}</strong>${ss.length ? '<br><small style="color:var(--text-muted)">' + ss.map(x => esc(x.nom) + ' : ' + DB.getNbInscrits(c.id, an, x.id) + (x.capacite ? '/' + x.capacite : '')).join(' · ') + '</small>' : ''}`; } },
          { label: 'Moyenne', render: c => c.moyenne === null ? '—' : `<strong>${fmt1(c.moyenne)}</strong>/${c.bareme}` },
          { label: 'Réussite', render: c => c.taux === null ? '—' : `<span style="color:${colorOf(c.taux)};font-weight:700">${c.taux >= 50 ? '▲' : '▼'} ${fmt1(c.taux)} %</span> <small style="color:var(--text-muted)">(${c.admis}/${c.avec_resultat})</small>` },
          { label: 'Saisie', render: c => `<div style="display:flex;align-items:center;gap:.4rem"><div class="progress-bar" style="width:60px"><div class="progress-fill blue" style="width:${c.saisie}%"></div></div>${c.saisie} %</div>` }
        ], D.classes, 'Aucune classe')}
      </div>

      <div class="quick-actions" style="margin-bottom:1.25rem">
        <button class="quick-action-btn" onclick="App.navigate('scolarite','eleves')"><i class="fas fa-user-plus"></i><span>Nouvel élève</span></button>
        <button class="quick-action-btn" onclick="App.navigate('pedagogie','notes')"><i class="fas fa-pen-nib"></i><span>Saisir notes</span></button>
        <button class="quick-action-btn" onclick="App.navigate('resultats','bulletins')"><i class="fas fa-file-alt"></i><span>Bulletins</span></button>
        <button class="quick-action-btn" onclick="App.navigate('resultats','rapports')"><i class="fas fa-print"></i><span>Rapports</span></button>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title"><i class="fas fa-history"></i> Activité récente</div>
          <button class="btn btn-sm btn-secondary" onclick="App.navigate('administration','journal')">Tout voir</button></div>
        <div class="activity-list">${journal.map(j => {
          const nomAuteur = j.id_admin ? DB.nomCompte(j.id_admin) : '';
          return `<div class="activity-item"><div class="activity-dot"></div><div class="activity-content"><p>${j.description}</p>
            <span>${esc(nomAuteur || 'Système')} — ${formatDate(j.date, true)}</span></div></div>`; }).join('') || '<div class="table-empty"><p>Aucune activité</p></div>'}</div>
      </div>`;
  }

  /**
   * Mise en route de l'année : étapes vérifiées automatiquement dans les données, avec un bouton vers l'écran concerné.
   * La carte disparaît quand tout est fait (ou si l'utilisateur la masque pour la session).
   */
  function miseEnRoute(annee) {
    if (sessionStorage.getItem('ibk_mise_en_route_masquee') === String(annee.id)) return '';
    const e = DB.getEcole(), classes = DB.getClasses(annee.id);
    const etapes = [
      ['Renseigner l\'établissement (nom, logo, directeurs)', !!(e.nom && e.logo && e.directeur_etudes), "App.navigate('parametrage','ecole')", 'ecole.voir'],
      ['Créer les classes de l\'année', classes.length > 0, "App.navigate('parametrage','classes','nouvelle')", 'classes.voir'],
      ['Affecter les matières aux classes (coefficients)', classes.length > 0 && classes.every(c => DB.getClasseMatieres(c.id).length > 0), "App.navigate('parametrage','matieres','affectations')", 'matieres.voir'],
      ['Inscrire les élèves', DB.getInscriptions({ id_annee: annee.id }).length > 0, "App.navigate('scolarite','inscriptions','nouvelle')", 'inscriptions.voir'],
      ['Saisir les premières notes', DB.getEvaluations({ id_annee: annee.id }).some(ev => DB.getNotes({ id_evaluation: ev.id }).length), "App.navigate('pedagogie','notes')", 'notes.voir'],
      ['Lier le fichier database.txt (copie de sécurité sur l\'ordinateur)', !!DB.linked, 'App.lierBaseDeDonnees()', null]
    ].filter(x => !x[3] || DB.peut(x[3]));
    const faites = etapes.filter(x => x[1]).length;
    if (faites === etapes.length) return '';
    return `<div class="card" style="margin-bottom:1.25rem">
      <div class="card-header"><div><div class="card-title"><i class="fas fa-list-check"></i> Mise en route de l'année ${esc(annee.annee)}</div>
        <div class="card-subtitle">${faites} / ${etapes.length} étape(s) terminée(s) — cliquez sur « Faire » pour ouvrir le bon écran</div></div>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap"><a class="btn btn-sm btn-secondary" href="GUIDE-PROCEDURES.html" target="_blank" rel="noopener"><i class="fas fa-book"></i> Guide</a>
          <button class="btn btn-sm btn-ghost" title="Masquer pour cette session" onclick="sessionStorage.setItem('ibk_mise_en_route_masquee','${annee.id}');App.navigate('dashboard')"><i class="fas fa-times"></i></button></div></div>
      <div class="progress-bar" style="margin-bottom:.75rem"><div class="progress-fill green" style="width:${Math.round(faites / etapes.length * 100)}%"></div></div>
      ${etapes.map(([lib, ok, action], k) => `<div style="display:flex;align-items:center;gap:.75rem;padding:.45rem 0;border-bottom:1px solid var(--border)">
        <i class="fas ${ok ? 'fa-check-circle' : 'fa-circle'}" style="color:${ok ? 'var(--success)' : 'var(--text-light)'};font-size:1.05rem"></i>
        <span style="flex:1;${ok ? 'color:var(--text-muted);text-decoration:line-through' : 'font-weight:600'}">${k + 1}. ${esc(lib)}</span>
        ${ok ? '' : `<button class="btn btn-sm btn-primary" onclick="${action}">Faire</button>`}</div>`).join('')}
    </div>`;
  }

  /* ── éléments de graphique (SVG/HTML, aucune dépendance) ── */
  function hbar(label, value, text, color) {
    const w = value === null || value === undefined ? 0 : Math.max(0, Math.min(100, value));
    return `<div class="hbar" title="${label} : ${text}">
      <div class="hbar-label">${label}</div>
      <div class="hbar-track"><div class="hbar-fill" style="width:${w}%;background:${color}"></div></div>
      <div class="hbar-value">${text}</div></div>`;
  }

  function lineChart(evolution) {
    const W = 460, H = 220, L = 38, R = 16, T = 18, B = 34;
    const xs = evolution.map((_, i) => L + (evolution.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (evolution.length - 1)));
    const y = v => T + (100 - v) * (H - T - B) / 100;
    const series = [
      { name: 'Moyenne (% du barème)', key: 'pct', color: 'var(--accent)' },
      { name: 'Taux de réussite (%)', key: 'taux', color: '#0d9488' }
    ];
    const grid = [0, 25, 50, 75, 100].map(g => `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}" stroke="var(--border)" stroke-width="1"/>
      <text x="${L - 6}" y="${y(g) + 4}" text-anchor="end" font-size="10" fill="var(--text-muted)">${g}</text>`).join('');
    const xl = evolution.map((e, i) => `<text x="${xs[i]}" y="${H - 12}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${e.periode.court}</text>`).join('');
    const draw = (s, k) => {
      const pts = evolution.map((e, i) => e[s.key] === null ? null : [xs[i], y(e[s.key]), e[s.key], i]).filter(Boolean);
      if (!pts.length) return '';
      const path = pts.length > 1 ? `<polyline fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" points="${pts.map(p => p[0] + ',' + p[1]).join(' ')}"/>` : '';
      const dots = pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="5" fill="${s.color}" stroke="var(--bg-card)" stroke-width="2"><title>${s.name} — ${evolution[p[3]].periode.nom} : ${p[2].toFixed(1)} %</title></circle>
        <text x="${p[0]}" y="${p[1] + (k ? 16 : -9)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--text-primary)">${p[2].toFixed(0)}</text>`).join('');
      return path + dots;
    };
    const any = evolution.some(e => e.pct !== null);
    return `<div>
      <div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Évolution des résultats par trimestre">
        ${grid}${xl}${series.map(draw).join('')}
      </svg>${any ? '' : '<p style="text-align:center;color:var(--text-muted);font-size:.85rem">Aucune note saisie.</p>'}</div>`;
  }

  function setDash(key, val) { state.dash[key] = val === '' ? '' : +val; renderDashboard(); }

  /** Données modifiées dans un autre onglet ou une autre fenêtre : l'écran courant est reconstruit (sauf saisie de notes ou fenêtre ouverte) */
  let _extTimer = null;
  function actualiserApresChangementExterne() {
    clearTimeout(_extTimer);
    _extTimer = setTimeout(() => {
      if (!state.user || !state.module || state.module === 'dashboard') return;
      if (state.module === 'pedagogie' && state.tab === 'notes') return;
      if (document.getElementById('modal-overlay') && !document.getElementById('modal-overlay').classList.contains('hidden')) return;
      navigate(state.module, state.tab, state.subtab);
      toast('info', 'Données actualisées', 'Des modifications faites dans une autre fenêtre ont été prises en compte.', 3500);
    }, 300);
  }
  /** Anti-double soumission : une même action (clé) n'est exécutée qu'une fois pendant le délai (double clic, Entrée répétée) */
  const _soumissions = new Map();
  function uneFois(cle, fn, ms = 1500) {
    const t = Date.now();
    if ((_soumissions.get(cle) || 0) > t) return undefined;
    _soumissions.set(cle, t + ms);
    try { return fn(); } catch (e) { _soumissions.delete(cle); throw e; }
  }
  const liberer = cle => _soumissions.delete(cle);

  let _dashTimer = null;
  function scheduleDashRefresh() {
    clearTimeout(_dashTimer);
    _dashTimer = setTimeout(() => { if (state.module === 'dashboard' && state.user) renderDashboard(); }, 120);
  }

  /* ════════════════════════════════════════════════════
     MODAL
  ════════════════════════════════════════════════════ */
  function openModal(title, bodyHTML, footerHTML, size = '') {
    const overlay = document.getElementById('modal-overlay');
    const box     = document.getElementById('modal-box');
    setText('modal-title', title);
    document.getElementById('modal-body').innerHTML   = bodyHTML;
    document.getElementById('modal-footer').innerHTML = footerHTML ||
      `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>`;
    box.className = 'modal' + (size ? ' modal-' + size : '');
    overlay.classList.remove('hidden');
  }

  function closeModal(e) {
    // Appelé depuis overlay onclick : ferme seulement si clic direct sur l'overlay
    if (e && e.target && e.target.id !== 'modal-overlay') return;
    document.getElementById('modal-overlay').classList.add('hidden');
  }

  /* ── Callback confirm stocké ── */
  let _confirmCallback = null;

  function confirmModal(title, message, onConfirm, danger = false) {
    _confirmCallback = onConfirm;
    const body = `<div style="text-align:center;padding:1rem 0;">
      <div style="font-size:2.5rem;margin-bottom:1rem;color:${danger?'var(--danger)':'var(--warning)'}">
        <i class="fas fa-${danger?'trash-alt':'question-circle'}"></i>
      </div>
      <p style="font-size:1rem;color:var(--text-secondary);">${message}</p>
    </div>`;
    const footer = `
      <button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
      <button class="btn ${danger?'btn-danger':'btn-warning'}" id="confirm-ok-btn">
        <i class="fas fa-${danger?'trash':'check'}"></i> Confirmer
      </button>`;
    openModal(title, body, footer);
    // Attacher le callback après injection dans le DOM
    setTimeout(() => {
      const btn = document.getElementById('confirm-ok-btn');
      if (btn) btn.onclick = () => { btn.disabled = true; App.closeModal(); const cb = _confirmCallback; _confirmCallback = null; if (cb) cb(); };   // une seule exécution, même en cas de double clic
    }, 30);
  }

  /* ════════════════════════════════════════════════════
     TOASTS
  ════════════════════════════════════════════════════ */
  const toastIcons = {
    success: 'fa-check-circle',
    error:   'fa-times-circle',
    warning: 'fa-exclamation-triangle',
    info:    'fa-info-circle'
  };

  function toast(type = 'info', title = '', msg = '', duration = 3500) {
    const container = document.getElementById('toast-container');
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.innerHTML = `
      <div class="toast-icon"><i class="fas ${toastIcons[type]||'fa-info-circle'}"></i></div>
      <div class="toast-content">
        <div class="toast-title">${title}</div>
        ${msg ? `<div class="toast-msg">${msg}</div>` : ''}
      </div>
      <button class="toast-close" onclick="this.parentElement.remove()"><i class="fas fa-times"></i></button>`;
    container.appendChild(t);
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 350);
    }, duration);
  }

  /* ════════════════════════════════════════════════════
     NOTIFICATIONS
  ════════════════════════════════════════════════════ */
  const _notifications = [];

  function addNotification(icon, color, text) {
    _notifications.unshift({ icon, color, text, time: new Date() });
    updateNotifBadge();
    renderNotifPanel();
  }

  function updateNotifBadge() {
    const badge = document.getElementById('notif-badge');
    if (_notifications.length > 0) {
      badge.textContent = _notifications.length > 9 ? '9+' : _notifications.length;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  function renderNotifPanel() {
    const list = document.getElementById('notif-list');
    if (!_notifications.length) {
      list.innerHTML = '<div class="notif-empty"><i class="fas fa-check-circle"></i> Aucune notification</div>';
    } else {
      list.innerHTML = _notifications.map(n => `
        <div class="notif-item">
          <div class="notif-icon" style="background:var(--${n.color}-light);color:var(--${n.color})">${n.icon}</div>
          <div>
            <div class="notif-text">${n.text}</div>
            <div class="notif-time">${formatDate(n.time, true)}</div>
          </div>
        </div>`).join('');
    }
  }

  function clearNotifications() {
    _notifications.length = 0;
    updateNotifBadge();
    renderNotifPanel();
  }

  function toggleNotifications() {
    const panel = document.getElementById('notif-panel');
    const dd    = document.getElementById('user-dropdown');
    dd.classList.add('hidden');
    panel.classList.toggle('hidden');
  }

  function toggleUserMenu() {
    const dd    = document.getElementById('user-dropdown');
    const panel = document.getElementById('notif-panel');
    panel.classList.add('hidden');
    dd.classList.toggle('hidden');
  }

  function closeAllDropdowns() {
    document.getElementById('user-dropdown')?.classList.add('hidden');
    document.getElementById('notif-panel')?.classList.add('hidden');
  }

  function handleOutsideClick(e) {
    const dd    = document.getElementById('user-dropdown');
    const panel = document.getElementById('notif-panel');
    if (dd && !dd.classList.contains('hidden') && !dd.contains(e.target) && !document.querySelector('.topbar-user')?.contains(e.target)) {
      dd.classList.add('hidden');
    }
    if (panel && !panel.classList.contains('hidden') && !panel.contains(e.target) && !document.getElementById('topbar-notif')?.contains(e.target)) {
      panel.classList.add('hidden');
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'F1' && state.user) { e.preventDefault(); if (typeof Aide !== 'undefined') Aide.contextuelle(); return; }   // aide contextuelle
    if (e.key === 'Escape') {
      closeAllDropdowns();
      closeModal();
    }
  }

  /* ════════════════════════════════════════════════════
     BASE DE DONNÉES — liaison database.txt
  ════════════════════════════════════════════════════ */
  async function lierBaseDeDonnees() {
    if (!window.showSaveFilePicker) {
      openModal('Stockage des données',
        `<div style="text-align:center;padding:1rem 0;">
          <div style="font-size:2.5rem;color:var(--warning);margin-bottom:1rem;"><i class="fas fa-database"></i></div>
          <h3 style="margin-bottom:.75rem;">Stockage actuel : navigateur (localStorage)</h3>
          <p style="color:var(--text-secondary);margin-bottom:1rem;">Votre navigateur ne peut pas écrire directement dans <strong>database.txt</strong>. Utilisez <strong>Chrome ou Edge</strong> pour l'enregistrement automatique dans le fichier.</p>
          <div class="alert alert-info" style="text-align:left;"><i class="fas fa-info-circle"></i>
            <div>En attendant, les données restent dans le navigateur. Téléchargez régulièrement <strong>database.txt</strong> avec le bouton ci-dessous.</div></div>
        </div>`,
        `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>
         <button class="btn btn-primary" onclick="DB.exportToTxt();App.closeModal();App.toast('success','database.txt téléchargé','Sauvegardé sur votre ordinateur.');">
           <i class="fas fa-download"></i> Télécharger database.txt</button>`);
      return;
    }
    if (DB.linked && !DB.infoStockage().lie) return afficherConflitBase();                   // choix en attente entre deux bases
    if (DB.linked) { const ok = await DB.reconnectFile(); return apresLiaison(ok === 'conflit' ? 'conflit' : ok ? (DB.etatFichierLie?.().erreur ? 'erreur' : 'app') : null); }
    openModal('Fichier de données', `
      <p style="margin-bottom:1rem;color:var(--text-secondary)">Choisissez comment relier l'application à un fichier de données. La liaison est ensuite <strong>automatique</strong> : le fichier est relu au démarrage et mis à jour à chaque modification.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1rem">
        <button class="card" style="text-align:left;cursor:pointer;padding:1rem;border:1px solid var(--border)" onclick="App.closeModal();App.creerFichierDonnees()">
          <div style="font-size:1.6rem;color:var(--accent);margin-bottom:.4rem"><i class="fas fa-file-circle-plus"></i></div>
          <strong>Créer un nouveau fichier</strong>
          <div style="font-size:.82rem;color:var(--text-muted);margin-top:.3rem">Les données de ce poste y sont enregistrées (database.txt). <strong style="color:var(--danger)">Ne choisissez pas un fichier existant</strong> : il serait vidé. Pour reprendre une base, utilisez « Ouvrir une base existante ».</div></button>
        <button class="card" style="text-align:left;cursor:pointer;padding:1rem;border:1px solid var(--border)" onclick="App.closeModal();App.ouvrirBaseExistante()">
          <div style="font-size:1.6rem;color:var(--success);margin-bottom:.4rem"><i class="fas fa-folder-open"></i></div>
          <strong>Ouvrir une base existante</strong>
          <div style="font-size:.82rem;color:var(--text-muted);margin-top:.3rem">Clé USB, autre ordinateur, copie reçue : toutes les données (élèves, notes, comptes, licences, photos, logo) sont lues automatiquement.</div></button>
      </div>`);
  }
  async function creerFichierDonnees() { apresLiaison(await DB.openFileHandle() ? (DB.getConflitBase() ? 'conflit' : 'app') : null); }

  /** Ouvre une autre base de données existante et la lie (sauvegarde permanente des données du poste si elles sont remplacées) */
  async function ouvrirBaseExistante() {
    if (!autoriser('sauvegardes.modifier')) return;
    try {
      const r = await DB.ouvrirAutreBase();
      if (r.etat === 'unsupported') return toast('warning', 'Navigateur non compatible', 'Utilisez l\'application de bureau, Chrome ou Edge pour ouvrir une base de données.', 7000);
      if (r.etat === 'annule') return;
      apresLiaison(r.etat, r.resume);
    } catch (err) { toast('error', 'Ouverture impossible', err.message, 7000); }
  }

  /**
   * La base du fichier lié a été reprise (fichier ouvert, remplacé ou modifié hors de l'application) : toutes les données
   * (années, classes, élèves, notes, comptes, licences, photos) changent, l'application est rechargée. Les comptes de connexion
   * sont désormais ceux du fichier : si le compte connecté n'y existe plus, l'écran de connexion s'affiche.
   */
  function baseReprise(resume) {
    if (window._gsRechargement) return;
    if (!state.user) return;                       // pas encore connecté : l'écran de connexion lit déjà la nouvelle base
    window._gsRechargement = true;
    toast('success', 'Base de données mise à jour depuis le fichier', `${resume?.ecole || 'Établissement'} — ${resume?.eleves ?? '?'} élève(s), années : ${resume?.annees || '—'}. Rechargement…`, 4000);
    setTimeout(() => location.reload(), 1500);
  }
  window.addEventListener('gs:base-reprise', e => baseReprise(e.detail));

  /** Suite commune à toute liaison : 'file' (base du fichier reprise) | 'app' (fichier mis à jour) | 'conflit' | null (échec / annulé) */
  function apresLiaison(etat, resume) {
    if (!etat) return;
    if (etat === 'conflit') return afficherConflitBase();
    removeStorageBanner();
    clearInterval(window._dbSyncInterval);
    window._dbSyncInterval = setInterval(() => { if (DB.pendingWrite) DB.syncToFile(); }, 30000);
    if (etat === 'file') { if (!window._gsRechargement) baseReprise(resume); }   // l'événement gs:base-reprise a déjà lancé le rechargement
    else if (etat === 'erreur') toast('error', 'Fichier de données illisible', (DB.etatFichierLie?.().erreur || '') + ' Il n\'est pas modifié : corrigez-le ou ouvrez une autre base.', 9000);
    else toast('success', 'Fichier de données lié', 'Toutes les modifications y sont enregistrées automatiquement.');
    associerImagesAuto();
  }

  /** Deux bases différentes se rencontrent : l'utilisateur choisit, rien n'est écrasé sans son accord */
  function afficherConflitBase() {
    const c = DB.getConflitBase(); if (!c) return;
    const bloc = (titre, icone, couleur, r) => `<div style="border:1px solid var(--border);border-radius:var(--radius-sm,8px);padding:.85rem">
      <div style="font-weight:700;margin-bottom:.45rem;color:${couleur}"><i class="fas ${icone}"></i> ${titre}</div>
      <div style="font-size:.85rem;line-height:1.7">Établissement : <strong>${esc(r.ecole)}</strong><br>${r.eleves} élève(s) · ${r.notes} note(s)<br>
        Années : ${esc(r.annees)}<br>Dernier enregistrement : ${r.enregistre_le ? formatDate(r.enregistre_le, true) : '—'}</div></div>`;
    openModal('Deux bases de données différentes', `
      <div class="alert alert-warning" style="margin-bottom:1rem"><i class="fas fa-triangle-exclamation"></i><div>
        Le fichier <strong>${esc(c.nom_fichier)}</strong> contient une autre base que celle de ce poste. <strong>Rien n'a été modifié</strong> : choisissez la base à utiliser.</div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
        ${bloc('Base du fichier', 'fa-file-lines', 'var(--success)', c.fichier)}
        ${bloc('Base de ce poste', 'fa-desktop', 'var(--accent)', c.poste)}</div>
      <ul style="font-size:.82rem;color:var(--text-secondary);margin:1rem 0 0 1.1rem;line-height:1.6">
        <li><strong>Ouvrir la base du fichier</strong> : une sauvegarde permanente de ce poste est créée d'abord ; licences et photos sont reprises.</li>
        <li><strong>Garder ce poste</strong> : le fichier est remplacé ; son ancien contenu est d'abord téléchargé.</li></ul>`,
      `<button class="btn btn-secondary" onclick="App.resoudreConflitBase('annuler')">Annuler la liaison</button>
       <button class="btn btn-secondary" onclick="App.resoudreConflitBase('poste')"><i class="fas fa-desktop"></i> Garder ce poste</button>
       <button class="btn btn-primary" onclick="App.resoudreConflitBase('fichier')"><i class="fas fa-file-import"></i> Ouvrir la base du fichier</button>`, 'lg');
  }
  async function resoudreConflitBase(choix) {
    closeModal();
    try {
      const r = await busy(choix === 'fichier' ? 'Ouverture de la base…' : 'Enregistrement…', () => DB.resoudreConflitBase(choix));
      if (r === 'fichier') { toast('success', 'Base ouverte', 'La base précédente de ce poste a été sauvegardée. Rechargement…'); setTimeout(() => location.reload(), 1500); }
      else if (r === 'poste') apresLiaison('app');
      else if (r === 'annule') toast('info', 'Liaison annulée', 'Les données de ce poste sont inchangées.');
    } catch (err) { toast('error', 'Opération impossible', err.message, 7000); }
  }

  /* ════════════════════════════════════════════════════
     IMAGES DE LA MACHINE — photos des élèves nommées par matricule, « logo.* » pour l'établissement
     • application portable : dossier GEST-SCHOOL-DONNEES/photos, lu automatiquement ;
     • sinon : dossier choisi une fois (« Lier un dossier de photos »), mémorisé et relu à chaque démarrage ;
     • seules les photos MANQUANTES sont ajoutées automatiquement (jamais d'écrasement sans demande).
  ════════════════════════════════════════════════════ */
  const EXT_IMAGE = /\.(jpe?g|png|webp|gif|bmp)$/i;
  const cleImage = s => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '');
  async function sourceImages(demander = false) {
    const p = await DB.infoPortable();
    if (p?.actif && p.images && window.gestStockage) {
      const liste = await window.gestStockage.images();
      return { libelle: 'dossier portable', fichiers: liste.map(x => ({ nom: x.nom.split('/').pop(), lire: async () => {
        const r = await window.gestStockage.image(x.nom); if (!r) throw new Error('image illisible');
        const bin = atob(r.base64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return new File([u8], x.nom.split('/').pop(), { type: r.type }); } })) };
    }
    const h = await DB.lirePoignee('photos'); if (!h) return null;
    let perm = 'denied'; try { perm = await h.queryPermission({ mode: 'read' }); if (perm !== 'granted' && demander) perm = await h.requestPermission({ mode: 'read' }); } catch { /* poignée invalide */ }
    if (perm !== 'granted') return null;
    const fichiers = [];
    const parcourir = async (d, prof) => { for await (const [nom, e] of d.entries()) {
      if (fichiers.length >= 5000) return;
      if (e.kind === 'file' && EXT_IMAGE.test(nom)) fichiers.push({ nom, lire: () => e.getFile() });
      else if (e.kind === 'directory' && prof < 2) await parcourir(e, prof + 1); } };
    await parcourir(h, 0);
    return { libelle: h.name, fichiers };
  }
  /** Associe les images trouvées : remplacer = true remplace aussi les photos existantes */
  async function associerImages({ remplacer = false, silencieux = false, demander = false } = {}) {
    if (!state.user || !DB.peut('eleves.modifier')) return null;
    let src; try { src = await sourceImages(demander); } catch (e) { if (!silencieux) toast('error', 'Dossier des photos illisible', e.message); return null; }
    if (!src) { if (!silencieux) toast('warning', 'Aucun dossier de photos', 'Liez d\'abord un dossier de photos.'); return null; }
    const idx = new Map();
    DB.getEleves().forEach(e => { [e.matricule, e.photo_ref].filter(Boolean).forEach(k => idx.set(cleImage(k), e)); });
    const ecole = DB.getEcole(), maj = [], ignorees = [];
    let logo = null;
    for (const f of src.fichiers) {
      const base = cleImage(f.nom.replace(/\.[^.]+$/, ''));
      try {
        if (/^logo/.test(base)) { if (!logo && (remplacer || !ecole.logo)) logo = await readImage(await f.lire(), 240, 240, 0.9, 'contain'); continue; }
        const e = idx.get(base);
        if (!e) { ignorees.push(f.nom); continue; }
        if (e.photo && !remplacer) continue;
        maj.push({ id_eleve: e.id, photo: await readImage(await f.lire()) });
      } catch { ignorees.push(f.nom); }
    }
    let r = { photos: 0, logo: false };
    try { r = DB.associerPhotos(maj, logo); } catch (err) { if (!silencieux) toast('error', 'Photos non enregistrées', err.message); return null; }
    if (r.logo) appliquerMarque();
    if (r.photos || r.logo || !silencieux)
      toast(r.photos || r.logo ? 'success' : 'info', 'Photos de la machine',
        `${r.photos} photo(s) associée(s)${r.logo ? ' + logo' : ''} depuis ${src.libelle}.${ignorees.length ? ` ${ignorees.length} fichier(s) sans élève correspondant.` : ''}`, 6000);
    return { ...r, ignorees };
  }
  const associerImagesAuto = () => setTimeout(() => associerImages({ silencieux: true }).catch(() => {}), 1200);
  async function lierDossierImages() {
    if (!autoriser('eleves.modifier')) return;
    if (!window.showDirectoryPicker) return toast('warning', 'Navigateur non compatible', 'Utilisez l\'application de bureau, Chrome ou Edge.');
    try {
      const h = await window.showDirectoryPicker({ id: 'gs-photos', mode: 'read' });
      await DB.memoriserPoignee('photos', h);
      toast('info', 'Dossier lié', `« ${h.name} » sera relu automatiquement à chaque démarrage.`);
      await associerImages({ demander: true });
    } catch (err) { if (err.name !== 'AbortError') toast('error', 'Dossier inaccessible', err.message); }
  }

  function removeStorageBanner() { document.getElementById('storage-banner')?.remove(); }

  /** Au démarrage : reconnecte le fichier database.txt mémorisé, sinon invite à le lier */
  async function checkStorage() {
    let state = 'none';
    try { state = await DB.restoreFileHandle(); } catch (e) { console.warn('[GEST SCHOOL] stockage', e); }
    associerImagesAuto();                                   // photos manquantes reprises depuis le dossier des images (portable ou lié)
    if (state === 'conflit') {
      removeStorageBanner();
      const el = document.createElement('div');
      el.id = 'storage-banner'; el.className = 'storage-banner';
      el.innerHTML = `<i class="fas fa-triangle-exclamation"></i><span>Le fichier de données lié contient <strong>une autre base</strong> que ce poste : rien n'est enregistré dedans tant que vous n'avez pas choisi.</span>
        ${DB.peut('sauvegardes.modifier') ? '<button class="btn btn-sm btn-primary" onclick="App.afficherConflitBase()"><i class="fas fa-code-compare"></i> Choisir la base</button>' : '<span style="font-size:.8rem">Contactez un administrateur.</span>'}`;
      document.getElementById('page-content').before(el);
      if (DB.peut('sauvegardes.modifier')) afficherConflitBase();
      return;
    }
    if (state === 'linked') {
      clearInterval(window._dbSyncInterval);
      window._dbSyncInterval = setInterval(() => { if (DB.pendingWrite) DB.syncToFile(); }, 30000);
      removeStorageBanner(); updateYearUI(); if (state_module_is_dashboard()) renderDashboard();
      const err = DB.etatFichierLie?.().erreur;
      if (err) toast('error', 'Fichier de données illisible', err + ' Il n\'est pas modifié : corrigez-le ou ouvrez une autre base (Administration → Sauvegardes).', 10000);
      return;
    }
    if (sessionStorage.getItem('ibk_banner_closed')) return;
    const msg = state === 'unsupported'
      ? "Votre navigateur ne peut pas écrire dans le fichier <strong>database.txt</strong> : utilisez Chrome ou Edge, ou exportez régulièrement vos données."
      : state === 'needs-permission'
        ? "Reconnectez le fichier <strong>database.txt</strong> pour que vos données y soient enregistrées automatiquement."
        : "Liez un fichier <strong>database.txt</strong> pour enregistrer automatiquement toutes vos données (notes, élèves, photos) sur votre ordinateur.";
    const btn = state === 'unsupported'
      ? '<button class="btn btn-sm btn-primary" onclick="DB.exportToTxt()"><i class="fas fa-download"></i> Télécharger</button>'
      : `<button class="btn btn-sm btn-primary" onclick="App.lierBaseDeDonnees()"><i class="fas fa-link"></i> ${state === 'needs-permission' ? 'Reconnecter' : 'Lier le fichier'}</button>`;
    removeStorageBanner();
    const el = document.createElement('div');
    el.id = 'storage-banner'; el.className = 'storage-banner';
    el.innerHTML = `<i class="fas fa-database"></i><span>${msg}</span>${btn}
      <button class="btn btn-sm btn-ghost" title="Masquer" onclick="sessionStorage.setItem('ibk_banner_closed','1');App.removeStorageBanner()"><i class="fas fa-times"></i></button>`;
    document.getElementById('page-content').before(el);

    // première ouverture : proposition unique de créer et lier le fichier de données (un navigateur exige ce clic ; ensuite la liaison est permanente)
    if (state === 'none' && !localStorage.getItem('ibkschool_stockage_propose') && (DB.etablissementConfigure() || !DB.peut('ecole.modifier'))) {   // pendant la configuration initiale, l'assistant le propose
      try { localStorage.setItem('ibkschool_stockage_propose', '1'); } catch { /* rien */ }
      openModal('Fichier de données', `
        <div style="text-align:center;padding:.5rem 0">
          <div style="font-size:2.4rem;color:var(--accent);margin-bottom:.6rem"><i class="fas fa-database"></i></div>
          <p style="margin-bottom:.6rem">Vos données sont déjà <strong>enregistrées automatiquement</strong> dans ce navigateur (avec une copie durable).</p>
          <p style="color:var(--text-secondary);font-size:.9rem">Pour les garder aussi dans un <strong>fichier sur votre ordinateur</strong>, créez-le maintenant : il sera ensuite mis à jour automatiquement, resté lié après fermeture, redémarrage ou réinitialisation, et jamais supprimé par l'application.</p>
        </div>`,
        `<button class="btn btn-secondary" onclick="App.closeModal()">Plus tard</button>
         <button class="btn btn-primary" onclick="App.closeModal();App.lierBaseDeDonnees()"><i class="fas fa-file-circle-plus"></i> Créer le fichier de données</button>`);
    }
    // fichier mémorisé mais permission à reconfirmer : le premier clic de l'utilisateur la redemande (exigence du navigateur)
    if (state === 'needs-permission') {
      document.addEventListener('click', async function une() {
        document.removeEventListener('click', une, true);
        try { if (await DB.reconnectFile()) { removeStorageBanner(); toast('success', 'Fichier de données reconnecté', 'Enregistrement automatique actif.'); } } catch { /* refus */ }
      }, true);
    }
  }
  const state_module_is_dashboard = () => state.module === 'dashboard';

  /* Synchro auto au beforeunload */
  window.addEventListener('beforeunload', () => {
    if (typeof Pedagogie !== 'undefined') Pedagogie.flushNow();
    if (DB.pendingWrite) DB.syncToFile();
  });

  /* ════════════════════════════════════════════════════
     THÈME
  ════════════════════════════════════════════════════ */
  function toggleTheme() {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('ibkschool_theme', state.theme);
    updateThemeIcon();
  }

  function updateThemeIcon() {
    const icon = document.getElementById('theme-icon');
    const btn  = document.querySelector('.btn-theme-toggle span');
    if (state.theme === 'dark') {
      if (icon) icon.className = 'fas fa-sun';
      if (btn)  btn.textContent = 'Mode clair';
    } else {
      if (icon) icon.className = 'fas fa-moon';
      if (btn)  btn.textContent = 'Mode sombre';
    }
  }

  /* ════════════════════════════════════════════════════
     HELPERS UI
  ════════════════════════════════════════════════════ */
  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }

  function setTextAll(ids, val) {
    ids.forEach(id => setText(id, val));
  }

  function getInitials(prenom, nom) {
    return ((prenom?.[0] || '') + (nom?.[0] || '')).toUpperCase() || 'AD';
  }

  function getRoleLabel(role) {
    return DB.getRole(role)?.nom || role;
  }

  function formatDate(d, withTime = false) {
    if (!d) return '—';
    const dt = new Date(d);
    if (isNaN(dt)) return '—';
    const date = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    if (!withTime) return date;
    const time = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return `${date} ${time}`;
  }

  function formatNote(val) {
    if (val === null || val === undefined) return '<span style="color:var(--text-muted)">—</span>';
    return `<strong>${Number(val).toFixed(2)}</strong>`;
  }

  /** Classe de badge selon le % du barème (fonctionne pour /10 et /20) */
  function getMentionClass(moy, bareme = 20) {
    if (moy === null || moy === undefined) return 'badge-gray';
    const p = moy / bareme * 100;
    if (p >= 80) return 'badge-green';
    if (p >= 70) return 'badge-blue';
    if (p >= 50) return 'badge-orange';
    return 'badge-red';
  }

  /** Appréciation selon l'échelle du niveau (id_categorie) ; échelle /20 par défaut */
  function getMention(moy, id_categorie = 2) {
    return DB.appreciation(moy, id_categorie);
  }

  /** Photo de l'élève (ou initiales) */
  function avatar(e, size = 36) {
    const st = `width:${size}px;height:${size}px;font-size:${Math.round(size * .36)}px;`;
    if (e?.photo) return `<img class="eleve-photo" src="${e.photo}" alt="" style="${st}">`;
    return `<div class="note-avatar" style="${st}">${getInitials(e?.prenom || '', e?.nom || '')}</div>`;
  }

  /** Lit une image, la recadre (ratio portrait) et la compresse en JPEG data-URL (~8 Ko) */
  function readImage(file, w = 180, h = 220, quality = 0.78, mode = 'cover') {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) { reject(new Error("Le fichier choisi n'est pas une image.")); return; }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Image illisible.'));
        img.onload = () => {
          if (mode === 'contain') {                                    // conserve les proportions, sans rognage (logos, drapeaux)
            const k = Math.min(w / img.width, h / img.height, 1);
            const cw = Math.round(img.width * k), ch = Math.round(img.height * k);
            const c2 = document.createElement('canvas'); c2.width = cw; c2.height = ch;
            const x2 = c2.getContext('2d'); x2.fillStyle = '#fff'; x2.fillRect(0, 0, cw, ch); x2.drawImage(img, 0, 0, cw, ch);
            resolve(c2.toDataURL('image/jpeg', quality)); return;
          }
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          const ctx = c.getContext('2d');
          const r = Math.max(w / img.width, h / img.height);          // remplit le cadre (cover)
          const dw = img.width * r, dh = img.height * r;
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, (w - dw) / 2, (h - dh) / 4, dw, dh);
          resolve(c.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /** Échappe le HTML d'une valeur saisie par l'utilisateur */
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  /* ── Classes et salles : libellés et listes communs à tous les écrans ── */
  /** « 7ème Année — 7ème A » (ou le nom de la classe seule) */
  function libClasseSalle(classe, salle) { return classe ? esc(classe.nom) + (salle ? ' — ' + esc(salle.nom) : '') : '—'; }
  /** Options « classe » / « classe — salle » (valeur « idClasse » ou « idClasse:idSalle ») ; une classe à salles n'est proposée que par ses salles */
  function optionsClasseSalle(classes, id_annee, sel) {
    return classes.map(c => {
      const salles = DB.getSalles({ id_classe: c.id, actives: true });
      if (!salles.length) return `<option value="${c.id}" ${sel?.id_classe === c.id ? 'selected' : ''}>${esc(c.nom)} (${DB.getNbInscrits(c.id, id_annee)} inscrit(s))</option>`;
      return `<optgroup label="${esc(c.nom)}">${salles.map(s => { const n = DB.getNbInscrits(c.id, id_annee, s.id), plein = s.capacite && n >= s.capacite && sel?.id_salle !== s.id;
        return `<option value="${c.id}:${s.id}" ${sel?.id_classe === c.id && sel?.id_salle === s.id ? 'selected' : ''} ${plein ? 'disabled' : ''}>${esc(c.nom)} — ${esc(s.nom)} (${n}${s.capacite ? '/' + s.capacite : ''})${plein ? ' — complète' : ''}</option>`; }).join('')}</optgroup>`;
    }).join('');
  }
  const lireClasseSalle = v => { const [c, s] = String(v || '').split(':'); return [+c || null, +s || null]; };
  /** Filtre « Salle » : uniquement les salles de la classe choisie (sinon toutes les salles de l'année) */
  function optionsSalles(id_annee, id_classe, sel) {
    const l = DB.getSalles(id_classe ? { id_classe } : { id_annee });
    return `<option value="">Toutes les salles</option>` + l.map(s => `<option value="${s.id}" ${+sel === s.id ? 'selected' : ''}>${id_classe ? '' : esc(DB.getClasseById(s.id_classe)?.nom || '') + ' — '}${esc(s.nom)}</option>`).join('')
      + (id_classe && l.length ? `<option value="aucune" ${sel === 'aucune' ? 'selected' : ''}>Sans salle</option>` : '');
  }

  /* ── Génération tableau HTML générique ── */
  function buildTable(columns, rows, emptyMsg = 'Aucune donnée') {
    if (!rows || !rows.length) {
      return `<div class="table-empty">
        <i class="fas fa-inbox"></i>
        <p>${emptyMsg}</p>
      </div>`;
    }
    return `<table>
      <thead><tr>${columns.map(c => `<th>${c.label}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((row, i) =>
        `<tr>${columns.map(c => `<td>${c.render ? c.render(row, i) : (row[c.key] ?? '—')}</td>`).join('')}</tr>`
      ).join('')}</tbody>
    </table>`;
  }

  /* ── Rendu tabs ── */
  function buildTabs(tabs, activeTab, onClickPrefix = '') {
    // onglets d'un module : seuls ceux autorisés par le rôle sont affichés (ex. « Administration.switchTab » → administration:<onglet>)
    const mod = (/^(\w+)\.switchTab$/.exec(onClickPrefix) || [])[1]?.toLowerCase();
    if (mod) tabs = tabs.filter(t => { const p = permRoute(mod, t.id); return !p || DB.peut(p); });
    return `<div class="tabs-nav">
      ${tabs.map(t => `
        <button class="tab-btn ${t.id === activeTab ? 'active' : ''}"
          onclick="${onClickPrefix}('${t.id}')">
          ${t.icon ? `<i class="${t.icon}"></i>` : ''} ${t.label}
          ${t.badge !== undefined ? `<span class="tab-badge">${t.badge}</span>` : ''}
        </button>`).join('')}
    </div>`;
  }

  /* ── Pagination en mémoire ── */
  function paginate(data, page, perPage = 10) {
    const total = data.length;
    const pages = Math.max(1, Math.ceil(total / perPage));
    const p     = Math.max(1, Math.min(page, pages));
    const items = data.slice((p - 1) * perPage, p * perPage);
    return { items, page: p, pages, total };
  }

  function buildPagination(currentPage, totalPages, onClickFn) {
    if (totalPages <= 1) return '';
    const btns = [];
    btns.push(`<button class="page-btn" onclick="${onClickFn}(${currentPage-1})" ${currentPage===1?'disabled':''}>
      <i class="fas fa-chevron-left"></i></button>`);
    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || Math.abs(i - currentPage) <= 1) {
        btns.push(`<button class="page-btn ${i===currentPage?'active':''}" onclick="${onClickFn}(${i})">${i}</button>`);
      } else if (Math.abs(i - currentPage) === 2) {
        btns.push(`<span style="padding:0 .25rem;color:var(--text-muted)">…</span>`);
      }
    }
    btns.push(`<button class="page-btn" onclick="${onClickFn}(${currentPage+1})" ${currentPage===totalPages?'disabled':''}>
      <i class="fas fa-chevron-right"></i></button>`);
    return `<div class="pagination">${btns.join('')}</div>`;
  }

  /* ── Log journal depuis UI ── */
  function logAction(action, module, description) {
    if (state.user) {
      DB.addJournal({ id_admin: state.user.id, action, module, description, ip: '—' });
    }
  }

  /* ── Vérification permissions ── */
  function hasRole(...roles) {
    return state.user && roles.includes(state.user.role);
  }

  function isSuperAdmin() {
    return state.user?.role === 'superadmin';
  }

  /* ════════════════════════════════════════════════════
     EXPORT PUBLIC
  ════════════════════════════════════════════════════ */
  return {
    init, navigate, logout, busy, toggleSidebar, toggleNavGroup,
    toggleTheme, toggleNotifications, toggleUserMenu, clearNotifications,
    openModal, closeModal, confirmModal,
    toast, addNotification,
    updateYearUI, changerAnneeVue, filtrerMenu, lierBaseDeDonnees, checkStorage, removeStorageBanner,
    creerFichierDonnees, ouvrirBaseExistante, afficherConflitBase, resoudreConflitBase, associerImages, lierDossierImages,
    appliquerCouleurs, variablesCouleurs, COULEURS_DEFAUT, autoriser, monCompte, enregistrerMonCompte,
    // Helpers exposés aux modules
    buildTable, buildTabs, paginate, buildPagination, libClasseSalle, optionsClasseSalle, lireClasseSalle, optionsSalles,
    formatDate, formatNote, getMention, getMentionClass, avatar, readImage, esc, setDash,
    getInitials, getRoleLabel, logAction, hasRole, isSuperAdmin,
    uneFois, liberer,
    aPropos, MARQUE, VERSION, appliquerMarque,
    get user() { return state.user; },
    get currentModule() { return state.module; },
    get currentTab() { return state.tab; }
  };
})();

document.addEventListener('DOMContentLoaded', App.init);

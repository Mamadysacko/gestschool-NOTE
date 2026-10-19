/* ═══════════════════════════════════════════════════════════
   IBK SCHOOL — MOTEUR PRINCIPAL (Routeur, Auth, UI)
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
    try { DB.useEcole(DB.ecolePreferee()); } catch (e) { console.error('[IBK] établissement', e); }
    // stockage durable : le miroir IndexedDB est relu avant toute chose (aucune donnée perdue si le stockage léger a été vidé)
    const stockage = DB.initStockage().catch(e => { console.warn('[IBK] stockage', e); return null; });
    // logo et drapeau fournis avec l'application : copiés une seule fois dans les données de l'établissement historique (modifiables ensuite)
    stockage.then(() => { try { DB.initialiserEtablissement({ logo: window.IBK_LOGO, drapeau: window.IBK_DRAPEAU }); } catch { /* base indisponible */ } appliquerMarque(); });
    remplirEcoles();
    appliquerMarque();
    // Appliquer le thème sauvegardé
    document.documentElement.setAttribute('data-theme', state.theme);
    updateThemeIcon();

    // Splash screen → 2.2s
    setTimeout(async () => {
      await Promise.race([stockage, new Promise(r => setTimeout(r, 1500))]);          // ne jamais bloquer le démarrage si IndexedDB tarde
      const splash = document.getElementById('splash-screen');
      splash.classList.add('fade-out');
      setTimeout(() => {
        splash.classList.add('hidden');
        // Vérifier session
        const session = sessionStorage.getItem('ibkschool_session');
        if (session) {
          try {
            const u = JSON.parse(session);
            if (!DB.accesAutorise(u)) throw new Error('session d\'un autre établissement');   // jamais d'accès croisé entre établissements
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
      const sel = document.getElementById('login-ecole');
      if (sel && sel.value) DB.useEcole(+sel.value);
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

  /* ── Marque de l'établissement actif (nom, logo) : rien n'est codé en dur ── */
  function remplirEcoles() {
    const l = DB.getEtablissements(), g = document.getElementById('login-ecole-group'), s = document.getElementById('login-ecole');
    if (!g || !s) return;
    s.innerHTML = l.map(e => `<option value="${e.id}" ${e.id === DB.ecoleId() ? 'selected' : ''}>${esc(e.nom)}</option>`).join('');
    g.style.display = l.length > 1 ? '' : 'none';
  }
  function choisirEcole(id) { DB.useEcole(+id); appliquerMarque(); }
  function appliquerMarque() {
    let e; try { e = DB.getEcole(); } catch { return; }
    const nom = e.nom || 'Gestion scolaire', court = e.sigle || nom;
    document.title = nom + ' — Gestion scolaire';
    document.querySelectorAll('.auth-brand h1, .splash-content h1').forEach(h => { h.textContent = nom; });
    document.querySelectorAll('.sidebar-title').forEach(h => { h.textContent = court; });
    if (e.logo) document.querySelectorAll('.auth-logo, .splash-logo').forEach(d => { d.innerHTML = `<img src="${e.logo}" alt="" style="width:100%;height:100%;object-fit:contain;border-radius:50%">`; });
    else document.querySelectorAll('.auth-logo, .splash-logo').forEach(d => { d.innerHTML = '<i class="fas fa-graduation-cap"></i>'; });
  }

  function logout() {
    if (state.user) {
      DB.addJournal({ id_admin: state.user.id, action: 'LOGOUT', module: 'AUTH', description: 'Déconnexion', ip: '—' });
    }
    state.user = null; DB.setSession(null);
    sessionStorage.removeItem('ibkschool_session');
    remplirEcoles(); appliquerMarque();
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
    navigate('dashboard');
    checkStorage();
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
    badge.style.background = !vue ? 'var(--warning-light)' : consult ? 'var(--warning-light)' : '';
    badge.style.color = !vue || consult ? 'var(--warning)' : '';
    badge.title = consult ? 'Consultation d\'une année passée — l\'année en cours n\'est pas modifiée' : 'Année scolaire affichée';
    badge.innerHTML = `<i class="fas ${consult ? 'fa-clock-rotate-left' : 'fa-calendar-alt'}"></i>` + (annees.length > 1
      ? `<select id="topbar-year-select" onchange="App.changerAnneeVue(this.value)" aria-label="Année scolaire affichée" style="border:0;background:transparent;color:inherit;font:inherit;font-weight:600;cursor:pointer;outline:none">
          ${annees.slice().sort((a, b) => b.annee.localeCompare(a.annee)).map(a => `<option value="${a.id}" ${vue && a.id === vue.id ? 'selected' : ''}>${esc(a.annee)}${active && a.id === active.id ? ' (en cours)' : a.statut === 'cloturee' ? ' (clôturée)' : ''}</option>`).join('')}</select>`
      : `<span id="topbar-year-text">${esc(label)}</span>`);
    let b = document.getElementById('consult-banner');
    if (consult && state.user) {
      if (!b) { b = document.createElement('div'); b.id = 'consult-banner'; b.className = 'alert alert-warning'; b.style.cssText = 'margin:0 0 1rem;display:flex;align-items:center;gap:.6rem;flex-wrap:wrap'; const pc = document.getElementById('page-content'); pc.parentNode.insertBefore(b, pc); }
      b.innerHTML = `<i class="fas fa-eye"></i><div style="flex:1"><strong>Consultation de l'année ${esc(vue.annee)}</strong> — lecture seule : les données de l'année en cours ne sont pas touchées.</div>
        <button class="btn btn-sm btn-primary" onclick="App.changerAnneeVue('')"><i class="fas fa-rotate-left"></i> Revenir à ${active ? esc(active.annee) : 'l\'année en cours'}</button>`;
    } else b?.remove();
  }
  function changerAnneeVue(id) {
    DB.setAnneeVue(id ? +id : null);
    toast('info', 'Année affichée', DB.consultationSeule() ? `Consultation de ${DB.getAnneeVue().annee} (lecture seule).` : `Année en cours : ${DB.getAnneeVue()?.annee || '—'}.`);
  }
  /** Toute modification de l'année affichée ou activée rafraîchit l'écran courant (fiches, bulletins, statistiques, rapports…) */
  function surChangementAnnee(type) {
    if (!state.user) return;
    ['Scolarite', 'Pedagogie', 'Resultats', 'Rapports', 'Fiches', 'Passages', 'Affectations', 'Attestations'].forEach(n => { try { window[n]?.resetAnnee?.(); } catch { /* module non chargé */ } });
    updateYearUI();
    if (type === 'activation') toast('success', 'Nouvelle année scolaire active', `Les écrans affichent maintenant ${DB.getAnneeVue()?.annee || ''} ; l'historique reste consultable.`, 6000);
    navigate(state.module, state.tab, state.subtab);
  }

  /* Permissions de navigation : module/onglet → permission de consultation (le rôle est géré dans Administration → Rôles & permissions) */
  const PERM_ROUTES = {
    'scolarite:eleves': 'eleves.voir', 'scolarite:classes': 'classes.voir', 'scolarite:inscriptions': 'inscriptions.voir', 'scolarite:passages': 'inscriptions.voir',
    'pedagogie:matieres': 'matieres.voir', 'pedagogie:affectations': 'matieres.voir', 'pedagogie:evaluations': 'evaluations.voir', 'pedagogie:notes': 'notes.voir', 'pedagogie:fiches': 'notes.voir',
    'resultats:bulletins': 'bulletins.voir', 'resultats:rapports': 'rapports.voir', 'resultats:statistiques': 'statistiques.voir', 'resultats:palmares': 'palmares.voir',
    'documents:certificat': 'documents.generer', 'documents:attestation': 'documents.generer',
    'parametrage:ecole': 'parametrage.ecole', 'parametrage:modeles': 'parametrage.ecole', 'parametrage:annees': 'parametrage.annees',
    'parametrage:categories': 'parametrage.configuration', 'parametrage:periodes': 'parametrage.configuration', 'parametrage:types-eval': 'parametrage.configuration',
    'administration:utilisateurs': 'administration.utilisateurs', 'administration:roles': 'administration.roles', 'administration:journal': 'administration.journal', 'administration:sauvegardes': 'administration.sauvegardes'
  };
  const permRoute = (module, tab) => PERM_ROUTES[module + ':' + tab] || null;
  function filtrerMenu() {
    document.querySelectorAll('.nav-sub-item').forEach(el => { const p = permRoute(el.dataset.module, el.dataset.tab); el.style.display = p && !DB.peut(p) ? 'none' : ''; });
    document.querySelectorAll('.nav-group').forEach(g => { const subs = g.querySelectorAll('.nav-sub-item'); if (subs.length) g.style.display = [...subs].every(s => s.style.display === 'none') ? 'none' : ''; });
  }

  /* ════════════════════════════════════════════════════
     ROUTEUR DE NAVIGATION
  ════════════════════════════════════════════════════ */
  function navigate(module, tab = null, subtab = null) {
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
      eleves:'Élèves', classes:'Classes', inscriptions:'Inscriptions', passages:'Passages',
      matieres:'Matières', evaluations:'Évaluations', notes:'Notes', fiches:'Fiches de notes', affectations:'Affectation des matières',
      bulletins:'Bulletins', rapports:'Rapports', statistiques:'Statistiques', palmares:'Palmarès',
      ecole:'École', annees:'Années scolaires', categories:'Catégories', periodes:'Périodes', 'types-eval':'Types d\'évaluation', modeles:'Modèles de documents', certificat:'Certificat de scolarité', attestation:'Attestation de niveau', fiche:'Fiche d\'aide', categorie:'Catégorie', recherche:'Recherche', etablissements:'Établissements',
      utilisateurs:'Utilisateurs', roles:'Rôles & Permissions', journal:'Journal', sauvegardes:'Sauvegardes'
    };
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

    if (!annee) {
      content.innerHTML = `
        <div class="welcome-banner"><div class="welcome-text"><h2>${salut}, ${prenom} !</h2><p>Aucune année scolaire active</p></div>
        <div class="welcome-icon"><i class="fas fa-graduation-cap"></i></div></div>
        <div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div><strong>Aucune année scolaire active</strong><br>
        Ouvrez ou créez une année dans <a href="#" onclick="App.navigate('parametrage','annees')" style="text-decoration:underline">Paramétrage → Années scolaires</a>.</div></div>`;
      return;
    }

    const cats = DB.getCategories();
    const periodes = DB.getPeriodesParNumero(state.dash.categorie || null);
    if (!state.dash.periode || !periodes.some(p => p.numero === DB.getPeriodeById(state.dash.periode)?.numero)) {                       // par défaut : dernière période contenant des notes
      state.dash.periode = [...periodes].reverse().find(p => DB.indicateursDashboard(annee.id, p.id).avec_resultat > 0)?.id || periodes[0].id;
    }
    const D = DB.indicateursDashboard(annee.id, state.dash.periode, state.dash.categorie || null);
    const per = periodes.find(p => p.numero === DB.getPeriodeById(state.dash.periode)?.numero) || periodes[0];
    const fmt1 = v => v === null || v === undefined ? '—' : v.toFixed(1).replace('.', ',');
    const nbEvals = DB.getEvaluations({ id_annee: annee.id }).filter(e => per.ids.includes(e.id_periode)).length;
    const journal = DB.getJournal().slice(0, 6);
    const admins  = DB.getAdmins();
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
          { label: 'Effectif', render: c => c.effectif },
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
          const admin = admins.find(a => a.id === j.id_admin);
          return `<div class="activity-item"><div class="activity-dot"></div><div class="activity-content"><p>${j.description}</p>
            <span>${admin ? admin.prenom + ' ' + admin.nom : 'Système'} — ${formatDate(j.date, true)}</span></div></div>`; }).join('') || '<div class="table-empty"><p>Aucune activité</p></div>'}</div>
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
      if (btn) btn.onclick = () => { App.closeModal(); if (_confirmCallback) _confirmCallback(); _confirmCallback = null; };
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
    const ok = DB.linked ? await DB.reconnectFile() : await DB.openFileHandle();
    if (ok) {
      toast('success', 'database.txt lié', 'Toutes les modifications sont enregistrées automatiquement dans le fichier.');
      removeStorageBanner();
      clearInterval(window._dbSyncInterval);
      window._dbSyncInterval = setInterval(() => { if (DB.pendingWrite) DB.syncToFile(); }, 30000);
    }
  }

  function removeStorageBanner() { document.getElementById('storage-banner')?.remove(); }

  /** Au démarrage : reconnecte le fichier database.txt mémorisé, sinon invite à le lier */
  async function checkStorage() {
    let state = 'none';
    try { state = await DB.restoreFileHandle(); } catch (e) { console.warn('[IBK] stockage', e); }
    if (state === 'linked') {
      clearInterval(window._dbSyncInterval);
      window._dbSyncInterval = setInterval(() => { if (DB.pendingWrite) DB.syncToFile(); }, 30000);
      removeStorageBanner(); updateYearUI(); if (state_module_is_dashboard()) renderDashboard(); return;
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
    if (state === 'none' && !localStorage.getItem('ibkschool_stockage_propose')) {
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
    init, navigate, logout, busy, choisirEcole, remplirEcoles, toggleSidebar, toggleNavGroup,
    toggleTheme, toggleNotifications, toggleUserMenu, clearNotifications,
    openModal, closeModal, confirmModal,
    toast, addNotification,
    updateYearUI, changerAnneeVue, filtrerMenu, lierBaseDeDonnees, checkStorage, removeStorageBanner,
    // Helpers exposés aux modules
    buildTable, buildTabs, paginate, buildPagination,
    formatDate, formatNote, getMention, getMentionClass, avatar, readImage, esc, setDash,
    getInitials, getRoleLabel, logAction, hasRole, isSuperAdmin,
    get user() { return state.user; },
    get currentModule() { return state.module; },
    get currentTab() { return state.tab; }
  };
})();

document.addEventListener('DOMContentLoaded', App.init);

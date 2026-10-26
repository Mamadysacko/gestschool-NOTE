/* ═══════════════════════════════════════════════════════════
   GEST SCHOOL — ASSISTANT DE CONFIGURATION INITIALE

   Proposé à la première connexion tant que l'établissement n'est pas configuré (et à tout moment depuis Paramétrage → École).
   Il ne fait que FACILITER la mise en place : chaque élément reste modifiable dans son module.
     1. Établissement  : identité, logo, contacts, responsables
     2. Année scolaire : libellé, dates, clé de licence, structure pédagogique choisie
     3. Classes        : création rapide par niveau (facultatif)
     4. Terminer       : récapitulatif, liaison du fichier de données, fin de configuration
   Toutes les règles (validation, licence, permissions) sont appliquées par la couche de données.
═══════════════════════════════════════════════════════════ */

const Assistant = (() => {
  const esc = s => App.esc(s);
  const ETAPES = [
    { id: 'bienvenue', titre: 'Bienvenue', icone: 'fa-hand-sparkles' },
    { id: 'etablissement', titre: 'Établissement', icone: 'fa-school' },
    { id: 'annee', titre: 'Année scolaire', icone: 'fa-calendar-alt' },
    { id: 'classes', titre: 'Classes', icone: 'fa-chalkboard' },
    { id: 'fin', titre: 'Terminer', icone: 'fa-flag-checkered' }
  ];
  let _k = 0, _logo;

  const etapeFaite = id => {
    const e = DB.getEcole();
    if (id === 'etablissement') return String(e.nom || '').trim().length >= 2;
    if (id === 'annee') return DB.getAnnees().length > 0;
    if (id === 'classes') { const a = DB.getAnneeVue(); return !!a && DB.getClasses(a.id).length > 0; }
    return false;
  };

  /** Ouvre l'assistant (droit « Établissement — Modifier » requis) */
  function ouvrir(depart) {
    if (!DB.peut('ecole.modifier')) { App.toast('warning', 'Configuration', 'Seul un administrateur de l\'établissement peut lancer l\'assistant de configuration.'); return; }
    _logo = undefined;
    const debut = ETAPES.slice(1, -1).every(x => !etapeFaite(x.id));          // tout premier lancement : écran d'accueil
    _k = depart !== undefined ? depart : debut ? 0 : ETAPES.findIndex((x, i) => i > 0 && i < ETAPES.length - 1 && !etapeFaite(x.id));
    if (_k < 0) _k = ETAPES.length - 1;
    afficher();
  }
  function fil() {
    return `<div class="gs-wizard-fil">${ETAPES.map((x, i) => `<div class="gs-wizard-etape ${i === _k ? 'active' : ''} ${i < _k || (i > 0 && etapeFaite(x.id)) ? 'faite' : ''}">
      <span class="gs-wizard-num">${i < _k || (i > 0 && i < ETAPES.length - 1 && etapeFaite(x.id)) ? '<i class="fas fa-check"></i>' : i + 1}</span><span class="gs-wizard-lib">${x.titre}</span></div>`).join('')}</div>`;
  }
  function afficher() {
    const et = ETAPES[_k];
    const corps = { bienvenue, etablissement, annee, classes, fin }[et.id]();
    const premier = _k === 0, dernier = _k === ETAPES.length - 1;
    App.openModal(`<span class="gs-wizard-titre"><img src="assets/gest-school-embleme-64.png" alt=""> Configuration de l'établissement</span>`, `
      ${fil()}<div class="gs-wizard-corps" id="gs-wizard-corps">${corps}</div>`,
      `<button class="btn btn-ghost" style="margin-right:auto" onclick="Assistant.plusTard()">Reprendre plus tard</button>
       ${premier ? '' : '<button class="btn btn-secondary" onclick="Assistant.precedent()"><i class="fas fa-arrow-left"></i> Précédent</button>'}
       ${dernier ? '<button class="btn btn-success" id="gs-wizard-suivant" onclick="Assistant.terminer()"><i class="fas fa-check"></i> Terminer la configuration</button>'
         : `<button class="btn btn-primary" id="gs-wizard-suivant" onclick="Assistant.suivant()">${premier ? 'Commencer' : 'Enregistrer et continuer'} <i class="fas fa-arrow-right"></i></button>`}`, 'xl');
    const t = document.getElementById('modal-title'); if (t) t.innerHTML = `<span class="gs-wizard-titre"><img src="assets/gest-school-embleme-64.png" alt=""> Configuration de l'établissement</span>`;
  }

  /* ── 0. Bienvenue ── */
  function bienvenue() {
    return `<div style="text-align:center;padding:.5rem 0 1rem">
      <div class="gs-carte-logo" style="max-width:300px;margin:0 auto 1.2rem"><img src="assets/gest-school-logo.png" alt="GEST SCHOOL — La gestion scolaire, plus simple"></div>
      <h2 style="font-size:1.35rem;margin-bottom:.5rem">Bienvenue dans GEST SCHOOL</h2>
      <p style="color:var(--text-secondary);max-width:560px;margin:0 auto 1.25rem">Cet assistant vous guide pour mettre en place votre établissement en quelques minutes. Vous pourrez tout modifier ensuite dans les modules concernés.</p>
      <div class="gs-wizard-grille">${ETAPES.slice(1, -1).map(x => `<div class="gs-wizard-tuile"><i class="fas ${x.icone}"></i><strong>${x.titre}</strong>
        <small>${{ etablissement: 'Nom, logo, contacts, responsables', annee: 'Année active et clé de licence', classes: 'Classes de chaque niveau' }[x.id]}</small>
        ${etapeFaite(x.id) ? '<span class="badge badge-green"><i class="fas fa-check"></i> fait</span>' : ''}</div>`).join('')}</div>
    </div>`;
  }

  /* ── 1. Établissement ── */
  function etablissement() {
    const e = DB.getEcole(); const v = k => esc(e[k] || '');
    const champ = (id, lib, val, attrs = '', obl = false) => `<div class="form-group"><label for="${id}">${lib}${obl ? ' <span class="required">*</span>' : ''}</label><input class="form-control" id="${id}" value="${val}" ${attrs}></div>`;
    return `<p class="gs-wizard-intro">Ces informations apparaissent sur l'écran de connexion, les bulletins, les reçus et les documents officiels.</p>
      <div class="gs-wizard-logo-ligne">
        <div class="gs-wizard-logo" id="aw-logo-cadre">${e.logo ? `<img src="${esc(e.logo)}" alt="Logo">` : '<span><i class="fas fa-image"></i><br>Logo</span>'}</div>
        <div><label class="btn btn-secondary btn-sm" style="cursor:pointer"><i class="fas fa-upload"></i> Choisir le logo<input type="file" accept="image/*" style="display:none" onchange="Assistant.choisirLogo(this)"></label>
          ${e.logo ? '<button class="btn btn-ghost btn-sm" onclick="Assistant.retirerLogo()"><i class="fas fa-times"></i> Retirer</button>' : ''}
          <p class="form-hint">PNG ou JPG, idéalement carré. Il est redimensionné automatiquement.</p></div>
      </div>
      <div class="form-grid form-grid-2">
        ${champ('aw-nom', 'Nom officiel de l\'établissement', v('nom'), 'maxlength="120" placeholder="Nom complet de l\'établissement"', true)}
        ${champ('aw-sigle', 'Nom abrégé (sigle)', v('sigle'), 'maxlength="20" placeholder="Ex. : abréviation courante"')}
        ${champ('aw-type', 'Type d\'établissement', v('type_etablissement'), 'maxlength="80" placeholder="Ex. : primaire, collège, lycée"')}
        ${champ('aw-code', 'Code ou numéro d\'autorisation', v('code_ecole'), 'maxlength="40"')}
        ${champ('aw-tel', 'Téléphone', v('telephone'), 'maxlength="60"')}
        ${champ('aw-email', 'Adresse électronique', v('email'), 'type="email" maxlength="120"')}
        ${champ('aw-adresse', 'Adresse', v('adresse'), 'maxlength="200"')}
        ${champ('aw-ville', 'Ville', v('ville'), 'maxlength="80"')}
        ${champ('aw-pays', 'Pays', v('pays'), 'maxlength="80"')}
        ${champ('aw-region', 'Région / département', v('region'), 'maxlength="80"')}
        ${champ('aw-de', 'Directeur des études (nom imprimé)', v('directeur_etudes'), 'maxlength="80"')}
        ${champ('aw-dg', 'Directeur général (nom imprimé)', v('directeur_general'), 'maxlength="80"')}
      </div>
      <p class="form-hint"><i class="fas fa-info-circle"></i> Les informations administratives d'en-tête (ministère, inspection…) se complètent dans Paramétrage → École et Modèles de documents.</p>`;
  }
  async function choisirLogo(input) {
    const f = input.files?.[0]; if (!f) return;
    try { _logo = await App.readImage(f, 240, 240, 0.9, 'contain'); document.getElementById('aw-logo-cadre').innerHTML = `<img src="${_logo}" alt="Logo">`; }
    catch (err) { App.toast('error', 'Logo', err.message); }
    input.value = '';
  }
  function retirerLogo() { _logo = null; document.getElementById('aw-logo-cadre').innerHTML = '<span><i class="fas fa-image"></i><br>Logo</span>'; }
  function enregistrerEtablissement() {
    const g = id => document.getElementById(id).value.trim();
    if (g('aw-nom').length < 2) throw new Error('Le nom de l\'établissement est obligatoire.');
    DB.updateEcole({ nom: g('aw-nom'), sigle: g('aw-sigle'), type_etablissement: g('aw-type'), code_ecole: g('aw-code'), telephone: g('aw-tel'), email: g('aw-email'), adresse: g('aw-adresse'),
      ville: g('aw-ville'), pays: g('aw-pays'), region: g('aw-region'), directeur_etudes: g('aw-de'), directeur_general: g('aw-dg'), ...(_logo !== undefined ? { logo: _logo } : {}) });
    App.logAction('UPDATE', 'ECOLE', 'Identité de l\'établissement (assistant de configuration)');
  }

  /* ── 2. Année scolaire ── */
  function anneeProposee() { const d = new Date(), y = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${y + 1}`; }
  function annee() {
    const ans = DB.getAnnees();
    if (ans.length) return `<div class="alert alert-success"><i class="fas fa-check-circle"></i><div>Année(s) scolaire(s) déjà créée(s) : <strong>${ans.map(a => esc(a.annee)).join(', ')}</strong>.
      Les années suivantes se créent dans Paramétrage → Années scolaires (avec reconduction de la configuration).</div></div>`;
    const y = anneeProposee(), y1 = +y.slice(0, 4);
    const modele = (k, titre, detail, coche) => `<label class="reco-item"><input type="checkbox" class="aw-struct" value="${k}" ${coche ? 'checked' : ''}>
      <span><strong>${titre}</strong><small>${detail}</small></span></label>`;
    return `<p class="gs-wizard-intro">L'année scolaire active regroupe classes, inscriptions, notes et bulletins. Sa création consomme une <strong>clé de licence</strong>.</p>
      <div class="form-grid form-grid-2">
        <div class="form-group"><label for="aw-annee">Année scolaire <span class="required">*</span></label><input class="form-control" id="aw-annee" value="${y}" placeholder="AAAA-AAAA" maxlength="9"></div>
        <div class="form-group"><label for="aw-statut">Statut</label><select class="form-control" id="aw-statut"><option value="ouverte">Ouverte (année en cours)</option><option value="preparation">En préparation</option></select></div>
        <div class="form-group"><label for="aw-debut">Date de début</label><input type="date" class="form-control" id="aw-debut" value="${y1}-09-01"></div>
        <div class="form-group"><label for="aw-fin">Date de fin</label><input type="date" class="form-control" id="aw-fin" value="${y1 + 1}-07-31"></div>
        <div class="form-group form-full"><label for="aw-licence"><i class="fas fa-key" style="color:var(--accent)"></i> Clé de licence <span class="required">*</span></label>
          <div style="display:flex;gap:.5rem"><input class="form-control" id="aw-licence" placeholder="MKS-XXXXX-XXXXX-XXXXX-XXXXX" autocomplete="off" spellcheck="false" style="font-family:monospace;text-transform:uppercase">
            ${DB.estSuperAdmin() ? '<button type="button" class="btn btn-secondary" onclick="Assistant.verifierCle()"><i class="fas fa-check-circle"></i> Vérifier</button>' : ''}</div>
          <span class="form-hint" id="aw-licence-msg">Fournie avec votre licence GEST SCHOOL — ${DB.licencesRestantes()} clé(s) disponible(s).</span></div>
      </div>
      <div class="form-section-title">Structure pédagogique de l'année</div>
      <p class="form-hint" style="margin-bottom:.5rem">Cochez les niveaux d'enseignement de votre établissement : leurs barèmes, périodes et types d'évaluation sont créés et restent modifiables (Paramétrage → Catégories, Périodes). Ne cochez rien pour tout configurer vous-même.</p>
      <div class="reco-grid">
        ${modele('primaire', 'Primaire', 'Notes sur 10 · réussite à 5 · trois trimestres', false)}
        ${modele('college', 'Collège', 'Notes sur 20 · réussite à 10 · deux semestres', false)}
        ${modele('lycee', 'Lycée', 'Notes sur 20 · réussite à 10 · deux semestres', false)}
      </div>`;
  }
  function verifierCle() {
    const m = document.getElementById('aw-licence-msg');
    try { const r = DB.verifierCleLicence(document.getElementById('aw-licence').value); m.innerHTML = `<span style="color:var(--${r.valide ? 'success' : 'danger'})"><i class="fas fa-${r.valide ? 'check' : 'times'}-circle"></i> ${esc(r.message)}</span>`; }
    catch (err) { m.textContent = err.message; }
  }
  function enregistrerAnnee() {
    if (DB.getAnnees().length) return;
    const g = id => document.getElementById(id).value.trim();
    const structure = [...document.querySelectorAll('.aw-struct:checked')].map(c => c.value);
    if (!g('aw-licence')) throw new Error('Saisissez la clé de licence fournie avec GEST SCHOOL.');
    const a = DB.createAnnee({ annee: g('aw-annee'), statut: g('aw-statut'), date_debut: g('aw-debut') || null, date_fin: g('aw-fin') || null }, { cle_licence: g('aw-licence'), structure });
    App.logAction('CREATE', 'ANNEE', `Création de l'année ${a.annee} (assistant de configuration)`);
    App.changerAnneeVue?.(a.id); App.updateYearUI?.();
  }

  /* ── 3. Classes (création rapide, facultative) ── */
  function classes() {
    const a = DB.getAnneeVue();
    if (!a) return '<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Créez d\'abord l\'année scolaire (étape précédente).</div></div>';
    const cats = DB.getCategories(a.id);
    if (!cats.length) return `<div class="alert alert-info"><i class="fas fa-info-circle"></i><div>Aucun niveau d'enseignement n'est encore défini pour ${esc(a.annee)}.
      Créez vos catégories dans Paramétrage → Catégories, puis vos classes dans Paramétrage → Classes et niveaux. Vous pouvez passer cette étape.</div></div>`;
    return `<p class="gs-wizard-intro">Saisissez les classes de chaque niveau, <strong>une par ligne, dans l'ordre de progression</strong>. Cette étape est facultative : les classes se gèrent aussi dans Paramétrage → Classes et niveaux (matières, salles, succession).</p>
      <div class="form-grid form-grid-2">${cats.map(c => { const ex = DB.getClasses(a.id).filter(x => x.id_categorie === c.id);
        return `<div class="form-group"><label for="aw-cl-${c.id}">${esc(c.nom)} <small style="color:var(--text-muted)">(notes sur ${c.bareme})</small></label>
          ${ex.length ? `<div style="margin-bottom:.35rem">${ex.map(x => `<span class="badge badge-blue" style="margin:0 .25rem .25rem 0">${esc(x.nom)}</span>`).join('')}</div>` : ''}
          <textarea class="form-control aw-classes" id="aw-cl-${c.id}" data-cat="${c.id}" rows="4" placeholder="Une classe par ligne"></textarea></div>`; }).join('')}</div>`;
  }
  function enregistrerClasses() {
    const a = DB.getAnneeVue(); if (!a) return;
    let ordre = Math.max(0, ...DB.getClasses(a.id).map(c => c.ordre || 0)), n = 0; const erreurs = [];
    document.querySelectorAll('.aw-classes').forEach(t => String(t.value).split(/\n/).map(x => x.trim()).filter(Boolean).forEach(nom => {
      try { DB.createClasse({ nom, id_annee: a.id, id_categorie: +t.dataset.cat, ordre: ++ordre }); n++; } catch (e) { erreurs.push(`${nom} : ${e.message}`); ordre--; }
    }));
    if (n) App.toast('success', 'Classes créées', `${n} classe(s) ajoutée(s).`);
    if (erreurs.length) throw new Error(erreurs.slice(0, 3).join(' · '));
  }

  /* ── 4. Terminer ── */
  function fin() {
    const e = DB.getEcole(), a = DB.getAnneeVue();
    const ligne = (ok, lib, detail, action) => `<div class="gs-wizard-recap ${ok ? 'ok' : ''}"><i class="fas ${ok ? 'fa-check-circle' : 'fa-circle'}"></i>
      <div style="flex:1"><strong>${lib}</strong><br><small>${detail}</small></div>${!ok && action ? `<button class="btn btn-sm btn-secondary" onclick="${action}">Compléter</button>` : ''}</div>`;
    return `<p class="gs-wizard-intro">Vérifiez la configuration. Seul le nom de l'établissement est indispensable pour terminer.</p>
      ${ligne(etapeFaite('etablissement'), 'Établissement', esc(e.nom || 'non renseigné') + (e.logo ? ' · logo enregistré' : ' · sans logo'), 'Assistant.aller(1)')}
      ${ligne(etapeFaite('annee'), 'Année scolaire', a ? `${esc(a.annee)} · ${DB.getCategories(a.id).length} niveau(x)` : 'aucune année (clé de licence requise)', 'Assistant.aller(2)')}
      ${ligne(etapeFaite('classes'), 'Classes', a ? `${DB.getClasses(a.id).length} classe(s)` : '—', 'Assistant.aller(3)')}
      ${ligne(!!DB.linked, 'Fichier de données (recommandé)', DB.linked ? 'database.txt lié : copie automatique sur l\'ordinateur' : 'Copie automatique des données dans un fichier database.txt', 'App.lierBaseDeDonnees()')}
      <div class="alert alert-info" style="margin-top:1rem"><i class="fas fa-route"></i><div><strong>Ensuite :</strong> créez les comptes de votre équipe (Administration → Utilisateurs), les matières et coefficients (Paramétrage → Matières), puis inscrivez vos élèves (Scolarité → Inscriptions).</div></div>`;
  }

  /* ── navigation ── */
  function enregistrerEtape() {
    const id = ETAPES[_k].id;
    if (id === 'etablissement') enregistrerEtablissement();
    if (id === 'annee') enregistrerAnnee();
    if (id === 'classes') enregistrerClasses();
  }
  function suivant() {
    App.uneFois('assistant-' + _k, () => {
      try { enregistrerEtape(); App.appliquerMarque?.(); _k = Math.min(_k + 1, ETAPES.length - 1); afficher(); }
      catch (err) { App.liberer('assistant-' + _k); App.toast('error', 'Étape non enregistrée', err.message, 7000); }
    }, 600);
  }
  function precedent() { _k = Math.max(0, _k - 1); afficher(); }
  function aller(k) { _k = k; afficher(); }
  function plusTard() {
    App.closeModal();
    if (!DB.etablissementConfigure()) App.toast('info', 'Configuration à terminer', 'L\'assistant vous sera proposé à la prochaine connexion (ou depuis le tableau de bord).', 6000);
    App.navigate('dashboard');
  }
  function terminer() {
    App.uneFois('assistant-fin', () => {
      try {
        DB.terminerConfiguration(); App.closeModal(); App.appliquerMarque?.(); App.filtrerMenu?.(); App.updateYearUI?.();
        App.toast('success', 'Établissement configuré', 'GEST SCHOOL est prêt. Bonne rentrée !', 6000); App.navigate('dashboard');
      } catch (err) { App.liberer('assistant-fin'); App.toast('error', 'Configuration incomplète', err.message, 7000); }
    });
  }
  return { ouvrir, suivant, precedent, aller, plusTard, terminer, choisirLogo, retirerLogo, verifierCle, etapeFaite };
})();

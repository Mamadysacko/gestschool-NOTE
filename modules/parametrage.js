/* ═══════════════════════════════════════════════════════════
   MODULE PARAMÉTRAGE — École, Années, Catégories, Types éval
═══════════════════════════════════════════════════════════ */

const Parametrage = (() => {

  let _logo;   // undefined = inchangé, null = retiré, sinon data-URL

  function render(tab, subtab) {
    const t = tab || 'ecole';
    const tabs = [
      { id:'ecole',      icon:'fas fa-building',    label:'École' },
      { id:'annees',     icon:'fas fa-calendar',    label:'Années scolaires' },
      { id:'categories', icon:'fas fa-tags',        label:'Catégories' },
      { id:'periodes',   icon:'fas fa-calendar-check', label:'Périodes' },
      { id:'modeles', icon:'fas fa-file-invoice', label:'Modèles de documents' },
      { id:'types-eval', icon:'fas fa-list-check',  label:'Types d\'évaluation' }
    ];
    document.getElementById('page-content').innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1><i class="fas fa-cog" style="color:var(--accent)"></i> Paramétrage</h1>
          <p>Configuration générale du système</p>
        </div>
      </div>
      ${App.buildTabs(tabs, t, 'Parametrage.switchTab')}
      <div id="param-content"></div>`;
    switchTab(t, subtab);
  }

  function switchTab(tab) {
    document.querySelectorAll('#page-content > .tabs-nav .tab-btn').forEach(b => {
      const bTab = b.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
      b.classList.toggle('active', bTab === tab);
    });
    switch(tab) {
      case 'ecole':      renderEcole(); break;
      case 'annees':     renderAnnees(); break;
      case 'categories': renderCategories(); break;
      case 'periodes':   renderPeriodes(); break;
      case 'modeles':    renderModeles(); break;
      case 'types-eval': renderTypesEval(); break;
    }
  }

  /* ════════════════════════════════
     ÉCOLE
  ════════════════════════════════ */
  function renderEcole() {
    _logo = undefined;
    const ecole = DB.getEcole();
    document.getElementById('param-content').innerHTML = `
      <div class="form-card" style="max-width:700px;">
        <div style="display:flex;align-items:center;gap:1.25rem;margin-bottom:1.75rem;">
          <div style="width:70px;height:70px;border-radius:var(--radius);background:linear-gradient(135deg,var(--accent),var(--primary));display:flex;align-items:center;justify-content:center;font-size:2rem;color:#fff;">
            <i class="fas fa-building"></i>
          </div>
          <div>
            <h3 style="font-size:1.2rem;font-weight:800;">${ecole.nom}</h3>
            <p style="color:var(--text-muted);font-size:.88rem;">${ecole.code_ecole}</p>
          </div>
        </div>

        <div class="form-section-title">Identité de l'établissement</div>
        <div class="form-grid form-grid-2" style="margin-bottom:1.25rem;">
          <div class="form-group">
            <label>Nom de l'école <span class="required">*</span></label>
            <input class="form-control" id="ec-nom" value="${ecole.nom||''}" />
          </div>
          <div class="form-group">
            <label>Code établissement</label>
            <input class="form-control" id="ec-code" value="${ecole.code_ecole||''}" />
          </div>
          <div class="form-group">
            <label>Sigle</label>
            <input class="form-control" id="ec-sigle" value="${ecole.sigle||''}" placeholder="Ex: ABC" />
          </div>
          <div class="form-group">
            <label>Devise</label>
            <input class="form-control" id="ec-devise" value="${ecole.devise||'GNF'}" placeholder="GNF" />
          </div>
        </div>

        <div class="form-section-title">Contact</div>
        <div class="form-grid form-grid-2" style="margin-bottom:1.25rem;">
          <div class="form-group">
            <label>Email</label>
            <input type="email" class="form-control" id="ec-email" value="${ecole.email||''}" />
          </div>
          <div class="form-group">
            <label>Téléphone</label>
            <input class="form-control" id="ec-tel" value="${ecole.telephone||''}" />
          </div>
          <div class="form-group">
            <label>Adresse</label>
            <input class="form-control" id="ec-adresse" value="${ecole.adresse||''}" />
          </div>
          <div class="form-group">
            <label>Quartier</label>
            <input class="form-control" id="ec-quartier" value="${ecole.quartier||''}" />
          </div>
          <div class="form-group">
            <label>Ville</label>
            <input class="form-control" id="ec-ville" value="${ecole.ville||''}" />
          </div>
          <div class="form-group">
            <label>Pays</label>
            <input class="form-control" id="ec-pays" value="${ecole.pays||''}" />
          </div>
        </div>

        <div class="form-section-title">En-tête officiel des bulletins et rapports</div>
        <div class="form-grid form-grid-2" style="margin-bottom:1.25rem;">
          <div class="form-group"><label>Ministère</label><input class="form-control" id="ec-min" value="${App.esc(ecole.ministere||'')}" placeholder="MEPU-A" /></div>
          <div class="form-group"><label>Inspection régionale</label><input class="form-control" id="ec-ire" value="${App.esc(ecole.ire||'')}" placeholder="IRE/CONAKRY" /></div>
          <div class="form-group"><label>Direction communale (DCE)</label><input class="form-control" id="ec-dce" value="${App.esc(ecole.dce||'')}" placeholder="DCE/ DIXINN" /></div>
          <div class="form-group"><label>DSSE</label><input class="form-control" id="ec-dsse" value="${App.esc(ecole.dsse||'')}" placeholder="DSSE : DIXINN" /></div>
          <div class="form-group form-full"><label>Ligne « quartier »</label><input class="form-control" id="ec-qent" value="${App.esc(ecole.quartier_entete||'')}" placeholder="QUARTIER : DIXINN-CENTRE 1" /></div>
          <div class="form-group"><label>Directeur des études</label><input class="form-control" id="ec-de" value="${App.esc(ecole.directeur_etudes||'')}" /></div>
          <div class="form-group"><label>Directeur général</label><input class="form-control" id="ec-dg" value="${App.esc(ecole.directeur_general||'')}" /></div>
          <div class="form-group form-full"><label>Logo de l'école (rond, imprimé sur les bulletins)</label>
            <div class="photo-upload">
              <div class="photo-frame" style="width:80px;height:80px;border-radius:50%" id="ec-logo-frame">${ecole.logo ? `<img src="${ecole.logo}" alt="">` : '<span>Logo</span>'}</div>
              <div style="display:flex;flex-direction:column;gap:.5rem">
                <label class="btn btn-secondary btn-sm" style="cursor:pointer"><i class="fas fa-upload"></i> Choisir un logo
                  <input type="file" accept="image/*" style="display:none" onchange="Parametrage.choisirLogo(this)" /></label>
                <button type="button" class="btn btn-ghost btn-sm" style="color:var(--danger)" onclick="Parametrage.retirerLogo()"><i class="fas fa-times"></i> Retirer</button>
              </div></div></div>
        </div>

        <div class="form-actions">
          <button class="btn btn-primary" onclick="Parametrage.saveEcole()">
            <i class="fas fa-save"></i> Enregistrer les modifications
          </button>
        </div>
      </div>`;
  }

  async function choisirLogo(input) {
    const file = input.files?.[0]; if (!file) return;
    try { _logo = await App.readImage(file, 200, 200, 0.85); document.getElementById('ec-logo-frame').innerHTML = `<img src="${_logo}" alt="">`; }
    catch (err) { App.toast('error', 'Logo', err.message); }
    input.value = '';
  }
  function retirerLogo() { _logo = null; document.getElementById('ec-logo-frame').innerHTML = '<span>Logo</span>'; }

  function saveEcole() {
    const nom = document.getElementById('ec-nom').value.trim();
    if (!nom) { App.toast('error','Requis','Le nom de l\'école est obligatoire.'); return; }
    DB.updateEcole({
      nom,
      code_ecole: document.getElementById('ec-code').value.trim(),
      sigle:      document.getElementById('ec-sigle').value.trim(),
      devise:     document.getElementById('ec-devise').value.trim() || 'GNF',
      email:      document.getElementById('ec-email').value.trim(),
      telephone:  document.getElementById('ec-tel').value.trim(),
      adresse:    document.getElementById('ec-adresse').value.trim(),
      quartier:   document.getElementById('ec-quartier').value.trim(),
      ville:      document.getElementById('ec-ville').value.trim(),
      pays:       document.getElementById('ec-pays').value.trim(),
      ministere:  document.getElementById('ec-min').value.trim(),
      ire:        document.getElementById('ec-ire').value.trim(),
      dce:        document.getElementById('ec-dce').value.trim(),
      dsse:       document.getElementById('ec-dsse').value.trim(),
      quartier_entete: document.getElementById('ec-qent').value.trim(),
      directeur_etudes: document.getElementById('ec-de').value.trim(),
      directeur_general: document.getElementById('ec-dg').value.trim(),
      ...(_logo !== undefined ? { logo: _logo } : {})
    });
    App.logAction('UPDATE','ECOLE','Mise à jour informations école');
    App.toast('success','École mise à jour','Les informations ont été sauvegardées.');
    _logo = undefined;
    renderEcole();
  }

  /* ════════════════════════════════
     ANNÉES SCOLAIRES
  ════════════════════════════════ */
  function renderAnnees() {
    const annees = DB.getAnnees();
    const active = DB.getAnneeActive();

    document.getElementById('param-content').innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1.25rem;flex-wrap:wrap;gap:.75rem;">
        <div>
          <h3 style="font-size:1rem;font-weight:700;">Années scolaires</h3>
          ${active ? `<p style="font-size:.85rem;color:var(--text-muted)">Année active : <strong style="color:var(--success)">${active.annee}</strong></p>` : '<p style="color:var(--warning);font-size:.85rem;"><i class="fas fa-exclamation-triangle"></i> Aucune année ouverte</p>'}
        </div>
        <button class="btn btn-primary" onclick="Parametrage.ouvrirFormAnnee(null)">
          <i class="fas fa-plus"></i> Nouvelle année
        </button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:1rem;">
        ${annees.map(a => {
          const isActive = a.statut === 'ouverte';
          const isClosed = a.statut === 'cloturee';
          const colors = { preparation:'orange', ouverte:'green', cloturee:'gray' };
          const icons  = { preparation:'fa-hourglass-start', ouverte:'fa-circle', cloturee:'fa-lock' };
          return `
            <div class="card" style="${isActive?'border-color:var(--success);border-width:2px;':''} position:relative;">
              ${isActive ? '<div style="position:absolute;top:.75rem;right:.75rem;"><span class="badge badge-green"><i class="fas fa-circle"></i> Active</span></div>' : ''}
              <div style="display:flex;align-items:center;gap:.85rem;margin-bottom:1rem;">
                <div style="width:48px;height:48px;border-radius:var(--radius-sm);background:var(--${colors[a.statut]==='gray'?'bg':''}${colors[a.statut]==='green'?'success-light':colors[a.statut]==='orange'?'warning-light':'bg'});display:flex;align-items:center;justify-content:center;font-size:1.2rem;color:var(--${colors[a.statut]==='green'?'success':colors[a.statut]==='orange'?'warning':'text-muted'})">
                  <i class="fas ${icons[a.statut]}"></i>
                </div>
                <div>
                  <div style="font-weight:800;font-size:1.1rem;">${a.annee}</div>
                  <span class="badge badge-${colors[a.statut]==='green'?'green':colors[a.statut]==='orange'?'orange':'gray'}">${a.statut}</span>
                </div>
              </div>
              <div style="font-size:.82rem;color:var(--text-muted);margin-bottom:1rem;">
                <div>Début : <strong>${a.date_debut ? App.formatDate(a.date_debut) : '—'}</strong></div>
                <div>Fin : <strong>${a.date_fin ? App.formatDate(a.date_fin) : '—'}</strong></div>
              </div>
              <div style="display:flex;gap:.5rem;flex-wrap:wrap;">
                ${!isClosed ? `<button class="btn btn-sm btn-secondary" onclick="Parametrage.ouvrirFormAnnee(${a.id})"><i class="fas fa-edit"></i> Modifier</button>` : ''}
                ${a.statut === 'preparation' ? `<button class="btn btn-sm btn-success" onclick="Parametrage.changerStatutAnnee(${a.id},'ouverte')"><i class="fas fa-lock-open"></i> Ouvrir</button>` : ''}
                ${a.statut === 'ouverte'     ? `<button class="btn btn-sm btn-warning" onclick="Parametrage.changerStatutAnnee(${a.id},'cloturee')"><i class="fas fa-lock"></i> Clôturer</button>` : ''}
                ${a.statut === 'cloturee'    ? `<button class="btn btn-sm btn-secondary" onclick="Parametrage.changerStatutAnnee(${a.id},'ouverte')"><i class="fas fa-undo"></i> Réouvrir</button>` : ''}
                ${!isActive ? `<button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Parametrage.supprimerAnnee(${a.id})"><i class="fas fa-trash"></i></button>` : ''}
              </div>
            </div>`;
        }).join('') || '<div class="empty-state"><div class="empty-state-icon"><i class="fas fa-calendar"></i></div><h3>Aucune année scolaire</h3></div>'}
      </div>`;
  }

  function ouvrirFormAnnee(id) {
    const a = id ? DB.getAnneeById(id) : null;
    App.openModal(a ? `Modifier : ${a.annee}` : 'Nouvelle année scolaire', `
      <div class="form-grid form-grid-2">
        <div class="form-group form-full">
          <label>Libellé (ex: 2025-2026) <span class="required">*</span></label>
          <input class="form-control" id="af-annee" value="${a?.annee||''}" placeholder="2025-2026" />
        </div>
        <div class="form-group">
          <label>Date de début</label>
          <input type="date" class="form-control" id="af-debut" value="${a?.date_debut||''}" />
        </div>
        <div class="form-group">
          <label>Date de fin</label>
          <input type="date" class="form-control" id="af-fin" value="${a?.date_fin||''}" />
        </div>
        <div class="form-group form-full">
          <label>Statut initial</label>
          <select class="form-control" id="af-statut">
            <option value="preparation" ${!a||a.statut==='preparation'?'selected':''}>En préparation</option>
            <option value="ouverte" ${a?.statut==='ouverte'?'selected':''}>Ouverte</option>
          </select>
        </div>
      </div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
        <button class="btn btn-primary" onclick="Parametrage.saveAnnee(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }

  function saveAnnee(id) {
    const annee  = document.getElementById('af-annee').value.trim();
    const debut  = document.getElementById('af-debut').value;
    const fin    = document.getElementById('af-fin').value;
    const statut = document.getElementById('af-statut').value;
    if (!annee) { App.toast('error','Requis','Le libellé de l\'année est obligatoire.'); return; }
    try {
      if (id) {
        DB.updateAnnee(id, { annee, date_debut: debut||null, date_fin: fin||null, statut });
        App.logAction('UPDATE','ANNEE',`Modification année ${annee}`);
        App.toast('success','Année mise à jour');
      } else {
        DB.createAnnee({ annee, date_debut: debut||null, date_fin: fin||null, statut });
        App.logAction('CREATE','ANNEE',`Création année ${annee}`);
        App.toast('success','Année créée', annee);
      }
      App.closeModal();
      App.updateYearUI();
      renderAnnees();
    } catch(err) { App.toast('error','Erreur',err.message); }
  }

  function changerStatutAnnee(id, statut) {
    const labels = { ouverte:'Ouvrir', cloturee:'Clôturer (lecture seule)', preparation:'Remettre en préparation' };
    const danger = statut === 'cloturee';
    App.confirmModal(`${labels[statut]} l'année`, `Cette action modifiera le statut de l'année scolaire. Confirmer ?`, () => {
      try {
        DB.updateAnnee(id, { statut });
        App.logAction('UPDATE','ANNEE',`Statut année #${id} → ${statut}`);
        App.toast('success','Statut mis à jour', `Année → ${statut}`);
        App.updateYearUI();
        renderAnnees();
      } catch(err) { App.toast('error','Erreur',err.message); }
    }, danger);
  }

  function supprimerAnnee(id) {
    App.confirmModal('Supprimer l\'année', 'Supprimer cette année scolaire ? (refusé si elle contient des classes)', () => {
      try { DB.deleteAnnee(id); App.toast('warning','Année supprimée'); App.updateYearUI(); renderAnnees(); }
      catch (err) { App.toast('error','Suppression impossible', err.message); }
    }, true);
  }

  /* ════════════════════════════════
     MODÈLES DE DOCUMENTS (en-têtes, signatures, mentions des bulletins / rapports / fiches)
     Tout ce qui est propre à un pays ou à un établissement se règle ici : rien n'est codé en dur.
  ════════════════════════════════ */
  let _drapeau;   // undefined = inchangé, null = retiré, sinon data-URL
  async function choisirDrapeau(input) {
    const f = input.files?.[0]; if (!f) return;
    try { _drapeau = await App.readImage(f, 420, 340, 0.92, 'contain'); document.getElementById('mo-dr-frame').innerHTML = `<img src="${_drapeau}" alt="">`; }
    catch (err) { App.toast('error', 'Image invalide', err.message); }
  }
  function retirerDrapeau() { _drapeau = null; document.getElementById('mo-dr-frame').innerHTML = '<span>Aucune image</span>'; }
  function renderModeles() {
    _drapeau = undefined;
    const e = DB.getEcole(), m = { ...DB.defaultModele(), ...(e.modele || {}) }, h = Docs.infoEntete(e);
    const g = (id, label, val, hint = '', ph = '') => `<div class="form-group"><label>${label}</label><input class="form-control" id="mo-${id}" value="${App.esc(val ?? '')}" placeholder="${App.esc(ph)}">${hint ? `<span class="form-hint">${hint}</span>` : ''}</div>`;
    const chk = (id, label, on) => `<label style="display:flex;gap:.45rem;align-items:center;cursor:pointer"><input type="checkbox" id="mo-${id}" ${on ? 'checked' : ''}> ${label}</label>`;
    document.getElementById('param-content').innerHTML = `
      <div class="form-card">
        <h3 style="font-size:1.05rem;font-weight:700;margin-bottom:.25rem"><i class="fas fa-file-invoice" style="color:var(--accent)"></i> En-tête et modèles de documents</h3>
        <p class="form-hint" style="margin-bottom:1rem">Bulletins, rapports, fiches de notes et pages de garde utilisent ces réglages. Laissez un champ vide pour qu'il soit déduit de <strong>Paramétrage → École</strong> ; un champ vide et sans équivalent n'affiche rien.</p>

        <div class="form-section-title">En-tête — côté gauche (administration de tutelle)</div>
        <div class="form-group"><label>Lignes (une par ligne)</label>
          <textarea class="form-control" id="mo-entete_gauche" rows="5" placeholder="${App.esc(h.gauche.join('\n'))}">${App.esc((m.entete_gauche || []).join('\n'))}</textarea>
          <span class="form-hint">Vide = ministère, inspection, direction communale, DSSE et ligne « quartier » de l'onglet École.</span></div>

        <div class="form-section-title">En-tête — centre (nom de l'établissement)</div>
        <div class="form-grid form-grid-2">
          ${g('nom_ligne1', 'Nom — ligne 1', m.nom_ligne1, 'Ex. : Groupe scolaire', h.ligne1)}
          ${g('nom_ligne2', 'Nom — ligne 2 (grande)', m.nom_ligne2, 'Ex. : Ibrahima Baba Kake', h.ligne2)}
        </div>
        <div style="display:flex;gap:1.5rem;flex-wrap:wrap;margin:.25rem 0 1rem">${chk('initiales_colorees', 'Initiales des mots en couleur d\'alerte', m.initiales_colorees !== false)}</div>

        <div class="form-section-title">En-tête — côté droit (pays)</div>
        <div class="form-grid form-grid-2">
          ${g('republique', 'Intitulé de l\'État', m.republique)}
          ${g('devise_pays', 'Devise', m.devise_pays)}
          ${g('pays_court', 'Nom court du pays (sous le drapeau)', m.pays_court)}
          <div class="form-group"><label>Drapeau (3 bandes)</label>
            <div style="display:flex;gap:.5rem;align-items:center">${[0, 1, 2].map(i => `<input type="color" id="mo-dr${i}" value="${App.esc(m.drapeau[i] || '#000000')}" style="width:52px;height:38px;padding:2px">`).join('')}
              ${chk('afficher_drapeau', 'Afficher', m.afficher_drapeau)}</div></div>
        </div>

        <div class="form-group"><label>Image du drapeau (remplace les 3 bandes et le nom court)</label>
          <div class="photo-upload"><div class="photo-frame" id="mo-dr-frame" style="width:120px;height:96px">${m.drapeau_image ? `<img src="${m.drapeau_image}" alt="">` : '<span>Aucune image</span>'}</div>
            <div><label class="btn btn-secondary btn-sm" style="cursor:pointer"><i class="fas fa-upload"></i> Choisir une image<input type="file" accept="image/*" style="display:none" onchange="Parametrage.choisirDrapeau(this)"></label>
              <button class="btn btn-sm btn-ghost" onclick="Parametrage.retirerDrapeau()">Retirer</button></div></div>
          <span class="form-hint">Affichée à droite de l'en-tête des bulletins et des fiches de notes.</span></div>

        <div class="form-section-title">Signatures, mention et pied de page</div>
        <div class="form-grid form-grid-2">
          ${g('fonction_1', 'Fonction du 1er signataire (nom : École → Directeur des études)', m.fonction_1)}
          ${g('fonction_2', 'Fonction du 2ème signataire (nom : École → Directeur général)', m.fonction_2)}
          <div class="form-group"><label>Responsable qui approuve les documents</label>
            <select class="form-control" id="mo-approbateur">
              <option value="etudes" ${m.approbateur === 'etudes' ? 'selected' : ''}>Directeur des études (à gauche)</option>
              <option value="general" ${m.approbateur === 'general' ? 'selected' : ''}>Directeur général (à droite)</option>
              <option value="les_deux" ${!['etudes', 'general'].includes(m.approbateur) ? 'selected' : ''}>Les deux</option></select>
            <span class="form-hint">Le responsable choisi a l'espace « Lu et approuvé » avec ligne de signature. Modifiable au moment de l'impression (bulletins, rapports, fiches).</span></div>
          ${g('ville_signature', 'Lieu de signature', m.ville_signature, 'Repli si la ville de l\'établissement n\'est pas renseignée.')}
          ${g('pied', 'Pied de page', m.pied, 'Vide = commune, quartier, téléphone et e-mail de l\'onglet École.', h.pied)}
          <div class="form-group form-full"><label>Mention en bas du bulletin (NB)</label><textarea class="form-control" id="mo-mention_nb" rows="2">${App.esc(m.mention_nb)}</textarea></div>
        </div>

        <div class="form-section-title">Couleurs et options du bulletin</div>
        <div class="form-grid form-grid-3">
          <div class="form-group"><label>En-têtes de tableaux</label><input type="color" class="form-control" id="mo-couleur_entete" value="${App.esc(m.couleur_entete)}" style="height:40px;padding:2px"></div>
          <div class="form-group"><label>Appréciations et avertissements</label><input type="color" class="form-control" id="mo-couleur_alerte" value="${App.esc(m.couleur_alerte)}" style="height:40px;padding:2px"></div>
          <div class="form-group"><label>Couleur d'accent (bandeau du type d'établissement)</label><input type="color" class="form-control" id="mo-couleur" value="${App.esc(m.couleur)}" style="height:40px;padding:2px"></div>
          <div class="form-group"><label>Titre des certificats et attestations</label><input type="color" class="form-control" id="mo-couleur_titre" value="${App.esc(m.couleur_titre || '#1a3a6b')}" style="height:40px;padding:2px"></div>
          <div class="form-group"><label>Bordure des certificats et attestations</label><input type="color" class="form-control" id="mo-couleur_bordure" value="${App.esc(m.couleur_bordure || '#1a3a6b')}" style="height:40px;padding:2px"></div>
        </div>
        <div style="display:flex;gap:1.5rem;flex-wrap:wrap;margin-bottom:1rem">${chk('filigrane', 'Logo en filigrane', m.filigrane !== false)} ${chk('afficher_photo', 'Cadre photo de l\'élève', m.afficher_photo !== false)}</div>

        <div class="form-actions">
          <button class="btn btn-secondary" onclick="Parametrage.reinitialiserModele()"><i class="fas fa-undo"></i> Valeurs par défaut</button>
          <button class="btn btn-primary" onclick="Parametrage.saveModele()"><i class="fas fa-save"></i> Enregistrer</button>
        </div>
      </div>
      <div class="alert alert-info" style="margin-top:1rem"><i class="fas fa-info-circle"></i><div>Le nom, le logo, l'adresse, le type d'établissement et les coordonnées viennent de l'onglet <strong>École</strong> ; les barèmes, appréciations et décisions de <strong>Catégories</strong> ; les périodes de <strong>Périodes</strong> ; les matières et coefficients de <strong>Pédagogie → Affectation des matières</strong>.</div></div>`;
  }
  function saveModele() {
    const v = id => document.getElementById('mo-' + id).value.trim();
    const c = id => document.getElementById('mo-' + id).checked;
    DB.updateEcole({ modele: {
      ...(DB.getEcole().modele || {}),
      entete_gauche: document.getElementById('mo-entete_gauche').value.split(/\r?\n/).map(x => x.trim()).filter(Boolean),
      nom_ligne1: v('nom_ligne1'), nom_ligne2: v('nom_ligne2'), initiales_colorees: c('initiales_colorees'),
      republique: v('republique'), devise_pays: v('devise_pays'), pays_court: v('pays_court'), ville_signature: v('ville_signature'), pied: v('pied'),
      fonction_1: v('fonction_1'), fonction_2: v('fonction_2'), approbateur: document.getElementById('mo-approbateur').value, mention_nb: v('mention_nb'),
      couleur: document.getElementById('mo-couleur').value, couleur_entete: document.getElementById('mo-couleur_entete').value, couleur_alerte: document.getElementById('mo-couleur_alerte').value,
      couleur_titre: document.getElementById('mo-couleur_titre').value, couleur_bordure: document.getElementById('mo-couleur_bordure').value,
      drapeau: [0, 1, 2].map(i => document.getElementById('mo-dr' + i).value), afficher_drapeau: c('afficher_drapeau'), filigrane: c('filigrane'), afficher_photo: c('afficher_photo'),
      ...(_drapeau !== undefined ? { drapeau_image: _drapeau || '', drapeau_image_init: true } : {}) } });
    _drapeau = undefined;
    App.logAction('UPDATE', 'MODELE', 'Modèles de documents mis à jour');
    App.toast('success', 'Modèles enregistrés', 'Appliqués aux bulletins, rapports et fiches.');
  }
  function reinitialiserModele() {
    App.confirmModal('Valeurs par défaut', 'Rétablir les valeurs par défaut des modèles de documents ?', () => { DB.updateEcole({ modele: DB.defaultModele() }); renderModeles(); App.toast('success', 'Modèles réinitialisés'); });
  }

  /* ════════════════════════════════
     CATÉGORIES
  ════════════════════════════════ */
  function renderCategories() {
    const cats = DB.getCategories();
    document.getElementById('param-content').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;">
        <h3 style="font-size:1rem;font-weight:700;">Catégories de classes</h3>
        <button class="btn btn-primary btn-sm" onclick="Parametrage.ouvrirFormCategorie(null)">
          <i class="fas fa-plus"></i> Nouvelle catégorie
        </button>
      </div>
      <div class="table-container">
        ${App.buildTable([
          { label:'#', render: c => `<span class="badge badge-blue">${c.id}</span>` },
          { label:'Nom', render: c => `<strong>${App.esc(c.nom)}</strong>` },
          { label:'Notes sur', render: c => `<span class="badge badge-blue">/ ${c.bareme}</span>` },
          { label:'Seuil de réussite', render: c => `<span class="badge badge-green">≥ ${c.seuil}</span>` },
          { label:'Classes associées', render: c => {
            const annee = DB.getAnneeActive();
            const cls   = annee ? DB.getClasses(annee.id).filter(x => x.id_categorie === c.id) : [];
            return `<span class="badge badge-purple">${cls.length} classe(s)</span>`;
          }},
          { label:'Périodes', render: c => DB.getPeriodes(c.id).map(p => `<span class="badge badge-gray">${App.esc(p.court)}</span>`).join(' ') || '—' },
          { label:'Barème', render: c => c.bareme_valide ? '<span class="badge badge-green"><i class="fas fa-check"></i> validé</span>' : '<span class="badge badge-orange" title="Appréciations et décisions à confirmer par la direction">à valider</span>' },
          { label:'Types d\'éval.', render: c => {
            const nb = DB.getTypesEval(c.id).length;
            return `<span class="badge badge-orange">${nb} type(s)</span>`;
          }},
          { label:'Actions', render: c => `
            <div class="table-actions">
              <button class="btn btn-sm btn-ghost" title="Appréciations et décisions de passage" onclick="Parametrage.ouvrirBareme(${c.id})"><i class="fas fa-sliders-h"></i></button>
              <button class="btn btn-sm btn-ghost" onclick="Parametrage.ouvrirFormCategorie(${c.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Parametrage.supprimerCategorie(${c.id})"><i class="fas fa-trash"></i></button>
            </div>` }
        ], cats, 'Aucune catégorie')}
      </div>`;
  }

  function ouvrirFormCategorie(id) {
    const c = id ? DB.getCategorieById(id) : null;
    App.openModal(c ? `Modifier : ${c.nom}` : 'Nouvelle catégorie', `
      <div class="form-group">
        <label>Nom de la catégorie <span class="required">*</span></label>
        <input class="form-control" id="cat-nom" value="${App.esc(c?.nom||'')}" placeholder="Ex: Collège" />
      </div>
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Notes sur (barème) <span class="required">*</span></label>
          <input type="number" class="form-control" id="cat-bar" value="${c?.bareme||20}" min="1" max="100" />
          <span class="form-hint">10 au primaire, 20 au collège et au lycée.</span></div>
        <div class="form-group"><label>Seuil de réussite <span class="required">*</span></label>
          <input type="number" class="form-control" id="cat-seuil" value="${c?.seuil||10}" min="0.5" step="0.5" />
          <span class="form-hint">Moyenne à partir de laquelle l'élève a réussi (5 au primaire, 10 sinon).</span></div>
      </div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
        <button class="btn btn-primary" onclick="Parametrage.saveCategorie(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }

  function saveCategorie(id) {
    const nom = document.getElementById('cat-nom').value.trim();
    const bareme = +document.getElementById('cat-bar').value, seuil = +document.getElementById('cat-seuil').value;
    if (!nom) { App.toast('error','Requis','Le nom est obligatoire.'); return; }
    try {
      if (id) { DB.updateCategorie(id, { nom, bareme, seuil }); App.toast('success','Catégorie mise à jour'); }
      else    { DB.createCategorie({ nom, bareme, seuil });      App.toast('success','Catégorie créée','Types « cours » et « composition » ajoutés.'); }
      App.closeModal();
      renderCategories();
    } catch(err) { App.toast('error','Erreur',err.message); }
  }

  /* ── Appréciations et décisions annuelles d'une catégorie (modifiables, à valider par la direction) ── */
  let _bar = null;
  function ouvrirBareme(id) {
    const c = DB.getCategorieById(id);
    _bar = { id, appreciations: c.appreciations.map(x => ({ ...x })), decisions: c.decisions.map(x => ({ ...x })) };
    App.openModal(`Appréciations et décisions — ${App.esc(c.nom)} (notes sur ${c.bareme})`, '<div id="bar-body"></div>',
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       ${!DB.estPrimaire(c) ? '<button class="btn btn-warning" onclick="Parametrage.appliquerReference()"><i class="fas fa-magic"></i> Charger le barème de référence</button>' : ''}
       <button class="btn btn-primary" onclick="Parametrage.saveBareme()"><i class="fas fa-check"></i> Enregistrer et valider</button>`, 'lg');
    dessinerBareme();
  }
  function dessinerBareme() {
    const c = DB.getCategorieById(_bar.id);
    const ligne = (kind, x, i, milieu) => `<tr>
      <td><input type="number" class="form-control" style="width:90px" step="0.01" min="0" max="${c.bareme}" value="${x.min}" onchange="Parametrage.editBareme('${kind}',${i},'min',this.value)"></td>
      <td>${milieu}</td>
      <td><button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Parametrage.retirerLigneBareme('${kind}',${i})"><i class="fas fa-trash"></i></button></td></tr>`;
    const choix = (i, v) => `<select class="form-control" onchange="Parametrage.editBareme('decisions',${i},'decision',this.value)">${['passage', 'passage_revision', 'redoublement']
      .map(k => `<option value="${k}" ${v === k ? 'selected' : ''}>${DB.DECISIONS[k]}</option>`).join('')}</select>`;
    const ordonne = a => a.map((x, i) => [x, i]).sort((p, q) => q[0].min - p[0].min);
    document.getElementById('bar-body').innerHTML = `
      ${!c.bareme_valide ? '<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Ce barème est <strong>provisoire</strong> : il n\'a pas encore été confirmé par la direction. Enregistrez-le pour le valider.</div></div>' : ''}
      <div class="form-section-title">Appréciations (moyenne ≥ seuil)</div>
      <table style="width:100%"><thead><tr><th style="text-align:left">Seuil (≥)</th><th style="text-align:left">Appréciation</th><th></th></tr></thead><tbody>
        ${ordonne(_bar.appreciations).map(([x, i]) => ligne('appreciations', x, i, `<input class="form-control" value="${App.esc(x.label)}" onchange="Parametrage.editBareme('appreciations',${i},'label',this.value)">`)).join('')}</tbody></table>
      <button class="btn btn-sm btn-secondary" style="margin:.5rem 0 1rem" onclick="Parametrage.ajouterLigneBareme('appreciations')"><i class="fas fa-plus"></i> Ajouter une ligne</button>
      <div class="form-section-title">Décision annuelle proposée (moyenne annuelle ≥ seuil)</div>
      <table style="width:100%"><thead><tr><th style="text-align:left">Seuil (≥)</th><th style="text-align:left">Décision</th><th></th></tr></thead><tbody>
        ${ordonne(_bar.decisions).map(([x, i]) => ligne('decisions', x, i, choix(i, x.decision))).join('')}</tbody></table>
      <button class="btn btn-sm btn-secondary" style="margin:.5rem 0" onclick="Parametrage.ajouterLigneBareme('decisions')"><i class="fas fa-plus"></i> Ajouter une ligne</button>
      <p class="form-hint">La décision n'est qu'une <strong>proposition</strong> : le passage définitif est approuvé dans Scolarité → Passages.</p>`;
  }
  const editBareme = (kind, i, champ, v) => { _bar[kind][i][champ] = champ === 'min' ? Number(v) : v; dessinerBareme(); };
  const ajouterLigneBareme = kind => { _bar[kind].push(kind === 'decisions' ? { min: 0.01, decision: 'passage' } : { min: 0.01, label: 'Nouvelle' }); dessinerBareme(); };
  const retirerLigneBareme = (kind, i) => { _bar[kind].splice(i, 1); dessinerBareme(); };
  function appliquerReference() {
    _bar.appreciations = DB.REFERENCE_SECONDAIRE.filter((x, k, a) => a.findIndex(y => y.min === x.min) === k).map(x => ({ ...x }));
    dessinerBareme(); App.toast('info', 'Barème de référence chargé', 'Vérifiez-le puis enregistrez pour le valider.');
  }
  function saveBareme() {
    try {
      DB.updateCategorie(_bar.id, {
        appreciations: _bar.appreciations.map(x => ({ min: +x.min, label: String(x.label).trim() })),
        decisions: _bar.decisions.map(x => ({ min: +x.min, decision: x.decision })), bareme_valide: true });
      App.logAction('UPDATE', 'CATEGORIE', `Barème et décisions validés (catégorie #${_bar.id})`);
      App.closeModal(); App.toast('success', 'Barème enregistré', 'Les moyennes et décisions sont recalculées.'); renderCategories();
    } catch (err) { App.toast('error', 'Barème invalide', err.message); }
  }

  function supprimerCategorie(id) {
    App.confirmModal('Supprimer la catégorie', 'Confirmer la suppression ?', () => {
      try { DB.deleteCategorie(id); App.toast('success','Supprimée'); renderCategories(); }
      catch (err) { App.toast('error','Suppression impossible', err.message); }
    }, true);
  }

  /* ════════════════════════════════
     PÉRIODES (trimestres ou semestres)
  ════════════════════════════════ */
  function renderPeriodes() {
    const ps = DB.getPeriodes();
    document.getElementById('param-content').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;flex-wrap:wrap;gap:.75rem">
        <div><h3 style="font-size:1rem;font-weight:700;">Périodes d'évaluation</h3>
          <p style="font-size:.82rem;color:var(--text-muted)">Chaque période est rattachée à une ou plusieurs catégories : <strong>primaire = 3 trimestres (T1-T3)</strong>, <strong>collège et lycée = 2 semestres (S1-S2)</strong>. Les formulaires de notes, bulletins et rapports n'affichent que les périodes de la catégorie de la classe.</p></div>
        <button class="btn btn-primary btn-sm" onclick="Parametrage.ouvrirFormPeriode(null)"><i class="fas fa-plus"></i> Nouvelle période</button>
      </div>
      <div class="table-container">${App.buildTable([
        { label:'N°', render: p => `<span class="badge badge-blue">${p.numero}</span>` },
        { label:'Nom', render: p => `<strong>${App.esc(p.nom)}</strong>` },
        { label:'Abréviation (bulletin)', render: p => App.esc(p.court) },
        { label:'Catégories', render: p => (p.categories?.length ? DB.getCategories().filter(c => p.categories.includes(c.id)) : DB.getCategories()).map(c => `<span class="badge badge-blue">${App.esc(c.nom)}</span>`).join(' ') },
        { label:'Évaluations', render: p => `<span class="badge badge-purple">${DB.getEvaluations({ id_periode: p.id }).length}</span>` },
        { label:'Actions', render: p => `<div class="table-actions">
          <button class="btn btn-sm btn-ghost" onclick="Parametrage.ouvrirFormPeriode(${p.id})"><i class="fas fa-edit"></i></button>
          <button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Parametrage.supprimerPeriode(${p.id})"><i class="fas fa-trash"></i></button></div>` }
      ], ps, 'Aucune période')}</div>
      <div class="alert alert-info" style="margin-top:1rem"><i class="fas fa-info-circle"></i>
        <div>Pour changer le découpage d'une catégorie, créez les périodes voulues en les rattachant à la catégorie, puis retirez celle-ci des anciennes périodes (impossible tant que des notes y sont saisies).</div></div>`;
  }

  function ouvrirFormPeriode(id) {
    const p = id ? DB.getPeriodeById(id) : null;
    App.openModal(p ? 'Modifier la période' : 'Nouvelle période', `
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Nom <span class="required">*</span></label>
          <input class="form-control" id="pe-nom" value="${App.esc(p?.nom||'')}" placeholder="Ex: 1er Semestre" /></div>
        <div class="form-group"><label>Abréviation</label>
          <input class="form-control" id="pe-court" value="${App.esc(p?.court||'')}" placeholder="Ex: 1er" /></div>
        <div class="form-group form-full"><label>Catégories concernées <span class="required">*</span></label>
          <div style="display:flex;gap:1rem;flex-wrap:wrap">${DB.getCategories().map(c => `<label style="display:flex;align-items:center;gap:.35rem;cursor:pointer">
            <input type="checkbox" class="pe-cat" value="${c.id}" ${(p && (p.categories?.length ? p.categories.includes(c.id) : true)) ? 'checked' : ''}> ${App.esc(c.nom)}</label>`).join('')}</div>
          <span class="form-hint">Une période n'apparaît que pour les classes des catégories cochées.</span></div>
      </div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-primary" onclick="Parametrage.savePeriode(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }
  function savePeriode(id) {
    const nom = document.getElementById('pe-nom').value.trim(), court = document.getElementById('pe-court').value.trim();
    const categories = [...document.querySelectorAll('.pe-cat:checked')].map(x => +x.value);
    try {
      if (id) DB.updatePeriode(id, { nom, court, categories }); else DB.createPeriode({ nom, court, categories });
      App.logAction(id ? 'UPDATE' : 'CREATE', 'PERIODE', `Période : ${nom}`);
      App.closeModal(); App.toast('success', 'Période enregistrée'); renderPeriodes();
    } catch (err) { App.toast('error', 'Erreur', err.message); }
  }
  function supprimerPeriode(id) {
    App.confirmModal('Supprimer la période', 'Supprimer cette période ? (refusé si des notes existent)', () => {
      try { DB.deletePeriode(id); App.toast('success', 'Période supprimée'); renderPeriodes(); }
      catch (err) { App.toast('error', 'Suppression impossible', err.message); }
    }, true);
  }

  /* ════════════════════════════════
     TYPES D'ÉVALUATION
  ════════════════════════════════ */
  function renderTypesEval() {
    const types = DB.getTypesEval();
    const cats  = DB.getCategories();
    document.getElementById('param-content').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.25rem;">
        <h3 style="font-size:1rem;font-weight:700;">Types d'évaluation</h3>
        <button class="btn btn-primary btn-sm" onclick="Parametrage.ouvrirFormTypeEval(null)">
          <i class="fas fa-plus"></i> Nouveau type
        </button>
      </div>

      <!-- Groupés par catégorie -->
      ${cats.map(cat => {
        const typesCat = types.filter(t => t.id_categorie === cat.id);
        if (!typesCat.length) return '';
        return `
          <div class="card" style="margin-bottom:1rem;">
            <div class="card-header">
              <div class="card-title"><i class="fas fa-tag"></i> ${cat.nom}</div>
              <span class="badge badge-blue">${typesCat.length} type(s)</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:.75rem;">
              ${typesCat.map(t => `
                <div style="background:var(--bg);border-radius:var(--radius-sm);padding:.85rem;display:flex;justify-content:space-between;align-items:center;">
                  <div>
                    <div style="font-weight:700;">${App.esc(t.nom)}</div>
                    <div style="font-size:.78rem;color:var(--text-muted)">Rôle : ${({cours:'moyenne de cours',compo:'composition'})[t.code]||'autre (non utilisé dans les calculs)'}</div>
                  </div>
                  <div style="display:flex;gap:.35rem;">
                    <button class="btn btn-sm btn-ghost btn-icon" onclick="Parametrage.ouvrirFormTypeEval(${t.id})"><i class="fas fa-edit"></i></button>
                    <button class="btn btn-sm btn-ghost btn-icon" style="color:var(--danger)" onclick="Parametrage.supprimerTypeEval(${t.id})"><i class="fas fa-trash"></i></button>
                  </div>
                </div>`).join('')}
            </div>
          </div>`;
      }).join('')}

      ${!types.length ? `<div class="empty-state"><div class="empty-state-icon"><i class="fas fa-list"></i></div><h3>Aucun type d'évaluation</h3></div>` : ''}`;
  }

  function ouvrirFormTypeEval(id) {
    const t    = id ? DB.getTypeEvalById(id) : null;
    const cats = DB.getCategories();
    App.openModal(t ? `Modifier : ${t.nom}` : 'Nouveau type d\'évaluation', `
      <div class="form-grid form-grid-2">
        <div class="form-group">
          <label>Nom <span class="required">*</span></label>
          <input class="form-control" id="te-nom" value="${t?.nom||''}" placeholder="Ex: Devoir" />
        </div>
        <div class="form-group">
          <label>Catégorie <span class="required">*</span></label>
          <select class="form-control" id="te-cat" ${t ? 'disabled' : ''}>
            <option value="">— Choisir —</option>
            ${cats.map(c => `<option value="${c.id}" ${t?.id_categorie===c.id?'selected':''}>${c.nom}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Rôle dans les calculs</label>
          <select class="form-control" id="te-code">
            ${[['cours','Moyenne de cours'],['compo','Composition'],['autre','Autre']].map(([v,l]) => `<option value="${v}" ${(t?.code||'autre')===v?'selected':''}>${l}</option>`).join('')}
          </select>
          <span class="form-hint">Seuls les rôles « cours » et « composition » entrent dans les moyennes. Les coefficients utilisés sont ceux de l'affectation des matières aux classes.</span>
        </div>
      </div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
        <button class="btn btn-primary" onclick="Parametrage.saveTypeEval(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>`);
  }

  function saveTypeEval(id) {
    const nom  = document.getElementById('te-nom').value.trim();
    const cat  = +document.getElementById('te-cat').value;
    if (!nom || !cat) { App.toast('error','Requis','Nom et catégorie sont obligatoires.'); return; }
    try {
      const code = document.getElementById('te-code').value;
      if (id) { DB.updateTypeEval(id, { nom, code }); App.toast('success','Mis à jour'); }
      else    { DB.createTypeEval({ nom, id_categorie: cat, code });     App.toast('success','Créé'); }
      App.closeModal();
      renderTypesEval();
    } catch(err) { App.toast('error','Erreur',err.message); }
  }

  function supprimerTypeEval(id) {
    App.confirmModal('Supprimer le type', 'Confirmer ?', () => {
      try { DB.deleteTypeEval(id); App.toast('success','Supprimé'); renderTypesEval(); }
      catch (err) { App.toast('error','Suppression impossible', err.message); }
    }, true);
  }

  return {
    render, switchTab,
    saveEcole, choisirLogo, retirerLogo,
    renderModeles, saveModele, reinitialiserModele, choisirDrapeau, retirerDrapeau, renderPeriodes, ouvrirFormPeriode, savePeriode, supprimerPeriode,
    renderAnnees, ouvrirFormAnnee, saveAnnee, changerStatutAnnee, supprimerAnnee,
    renderCategories, ouvrirFormCategorie, saveCategorie, supprimerCategorie, ouvrirBareme, editBareme, ajouterLigneBareme, retirerLigneBareme, appliquerReference, saveBareme,
    renderTypesEval, ouvrirFormTypeEval, saveTypeEval, supprimerTypeEval
  };
})();

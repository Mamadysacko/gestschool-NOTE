/* ═══════════════════════════════════════════════════════════
   MODULE SCOLARITÉ — Élèves, Classes, Inscriptions, Passages
═══════════════════════════════════════════════════════════ */

const Scolarite = (() => {

  let _page = { eleves: 1, classes: 1, inscriptions: 1, passages: 1 };
  let _search = { eleves: '', classes: '', inscriptions: '' };
  let _filter = { eleves: 'actif', classes: '', inscriptions: '' };
  let _fe = { classe: '', sexe: '' };   // filtres de la liste des élèves
  let _photo;                            // photo en cours d'édition (undefined = inchangée, null = retirée)

  /* ════════════════════════════════
     ROUTAGE PRINCIPAL
  ════════════════════════════════ */
  function render(tab, subtab) {
    const t = tab || 'eleves';
    const annee = DB.getAnneeVue();
    const tabs = [
      { id:'eleves',       icon:'fas fa-user-graduate', label:'Élèves' },
      { id:'classes',      icon:'fas fa-chalkboard',    label:'Classes' },
      { id:'inscriptions', icon:'fas fa-clipboard-list', label:'Inscriptions' },
      { id:'passages',     icon:'fas fa-exchange-alt',  label:'Passages' }
    ];
    const html = `
      <div class="page-header">
        <div class="page-header-left">
          <h1><i class="fas fa-school" style="color:var(--accent)"></i> Scolarité</h1>
          <p>Gestion des élèves, classes et inscriptions</p>
        </div>
        ${annee ? `<div><span class="badge badge-green"><i class="fas fa-circle"></i> ${annee.annee} — Ouverte</span></div>` : '<div><span class="badge badge-orange"><i class="fas fa-exclamation-circle"></i> Aucune année active</span></div>'}
      </div>
      ${App.buildTabs(tabs, t, 'Scolarite.switchTab')}
      <div id="scolarite-content"></div>
    `;
    document.getElementById('page-content').innerHTML = html;
    switchTab(t, subtab);
  }

  function switchTab(tab, subtab) {
    document.querySelectorAll('#page-content > .tabs-nav .tab-btn').forEach(b => {
      const bTab = b.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
      b.classList.toggle('active', bTab === tab);
    });
    switch (tab) {
      case 'eleves':       renderEleves(subtab); break;
      case 'classes':      renderClasses(subtab); break;
      case 'inscriptions': renderInscriptions(subtab); break;
      case 'passages':     renderPassages(subtab); break;
    }
  }

  /* ════════════════════════════════
     ONGLET ÉLÈVES
  ════════════════════════════════ */
  function renderEleves(subtab) {
    const sub = subtab || 'liste';
    const subTabs = [
      { id:'liste',    label:'Liste',        icon:'fas fa-list' },
      { id:'nouveau',  label:'Nouvel élève', icon:'fas fa-plus' },
      { id:'inactifs', label:'Inactifs',     icon:'fas fa-archive' }
    ];
    let html = `<div class="tabs-nav" style="border-bottom-color:var(--border);margin-bottom:1.25rem;">
      ${subTabs.map(s => `<button class="tab-btn ${s.id===sub?'active':''}" onclick="Scolarite.eleveSubTab('${s.id}')">
        <i class="${s.icon}"></i> ${s.label}
      </button>`).join('')}
    </div><div id="eleve-sub-content"></div>`;
    document.getElementById('scolarite-content').innerHTML = html;
    eleveSubTab(sub);
  }

  function eleveSubTab(sub) {
    document.querySelectorAll('#scolarite-content .tab-btn').forEach(b => {
      const txt = b.textContent.trim();
      b.classList.toggle('active',
        (sub==='liste' && txt.includes('Liste')) ||
        (sub==='nouveau' && txt.includes('Nouvel')) ||
        (sub==='inactifs' && txt.includes('Inactifs'))
      );
    });
    if (sub === 'liste')   renderElevesListe();
    if (sub === 'nouveau') renderEleveForm(null);
    if (sub === 'inactifs') renderElevesInactifs();
  }

  function renderElevesListe(page = 1) {
    _page.eleves = page;
    const annee = DB.getAnneeVue();
    const classes = annee ? DB.getClasses(annee.id) : [];
    let eleves = DB.getEleves(1);
    if (_search.eleves) {
      const q = _search.eleves.toLowerCase();
      eleves = eleves.filter(e => (e.prenom + ' ' + e.nom + ' ' + e.matricule).toLowerCase().includes(q));
    }
    if (_fe.sexe) eleves = eleves.filter(e => e.sexe === _fe.sexe);
    if (_fe.classe && annee) {
      eleves = eleves.filter(e => {
        const i = DB.getInscriptionEleve(e.id, annee.id);
        return _fe.classe === 'none' ? !i : i && i.id_classe === +_fe.classe;
      });
    }
    eleves = eleves.slice().sort((a, b) => (a.nom + a.prenom).localeCompare(b.nom + b.prenom, 'fr'));
    const { items, pages, total } = App.paginate(eleves, page, 12);
    const esc = App.esc;

    document.getElementById('eleve-sub-content').innerHTML = `
      <div class="table-container">
        <div class="table-toolbar">
          <div class="table-toolbar-left" style="flex-wrap:wrap;">
            <div class="search-box">
              <i class="fas fa-search"></i>
              <input type="text" id="eleve-search" placeholder="Nom, prénom, matricule…" value="${esc(_search.eleves)}"
                oninput="Scolarite.searchEleves(this.value)" />
            </div>
            <select class="filter-select" onchange="Scolarite.filtrerEleves('classe', this.value)">
              <option value="">Toutes les classes</option>
              ${classes.map(c => `<option value="${c.id}" ${+_fe.classe === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}
              <option value="none" ${_fe.classe === 'none' ? 'selected' : ''}>Non inscrits</option>
            </select>
            <select class="filter-select" onchange="Scolarite.filtrerEleves('sexe', this.value)">
              <option value="">Tous</option>
              <option value="M" ${_fe.sexe === 'M' ? 'selected' : ''}>Garçons</option>
              <option value="F" ${_fe.sexe === 'F' ? 'selected' : ''}>Filles</option>
            </select>
            <span style="font-size:.82rem;color:var(--text-muted)">${total} élève(s)</span>
          </div>
          <div class="table-toolbar-right">
            <button class="btn btn-secondary btn-sm" onclick="Scolarite.ouvrirImport()"><i class="fas fa-file-import"></i> Importer</button>
            <button class="btn btn-secondary btn-sm" onclick="Scolarite.exportEleves()"><i class="fas fa-file-csv"></i> CSV</button>
            <button class="btn btn-primary btn-sm" onclick="Scolarite.eleveSubTab('nouveau')"><i class="fas fa-plus"></i> Nouvel élève</button>
          </div>
        </div>
        ${App.buildTable([
          { key:'matricule', label:'Matricule' },
          { label:'Élève', render: e => `
            <div style="display:flex;align-items:center;gap:.65rem;">
              ${App.avatar(e, 38)}
              <div>
                <div style="font-weight:600;">${esc(e.prenom)} ${esc(e.nom)}</div>
                <div style="font-size:.75rem;color:var(--text-muted)">${e.date_naissance ? App.formatDate(e.date_naissance) : '—'}</div>
              </div>
            </div>` },
          { label:'Sexe', render: e => `<span class="badge ${e.sexe==='F'?'badge-purple':'badge-blue'}">${e.sexe==='F'?'♀ Fille':'♂ Garçon'}</span>` },
          { label:'Classe', render: e => {
            if (!annee) return '<span class="badge badge-gray">—</span>';
            const insc = DB.getInscriptionEleve(e.id, annee.id);
            if (!insc) return '<span class="badge badge-orange">Non inscrit</span>';
            return `<span class="badge badge-green">${esc(DB.getClasseById(insc.id_classe)?.nom || '?')}</span>`;
          }},
          { label:'Contact parent', render: e => esc(e.telephone_parent || '—') },
          { label:'Actions', render: e => `
            <div class="table-actions">
              <button class="btn btn-sm btn-ghost" title="Fiche" onclick="Scolarite.ficheEleve(${e.id})"><i class="fas fa-eye"></i></button>
              <button class="btn btn-sm btn-ghost" title="Modifier" onclick="Scolarite.editEleve(${e.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-ghost" title="Archiver" style="color:var(--danger)" onclick="Scolarite.archiverEleve(${e.id})"><i class="fas fa-archive"></i></button>
            </div>` }
        ], items, 'Aucun élève trouvé')}
        <div class="table-footer">
          <span>Affichage ${total ? (page-1)*12+1 : 0}–${Math.min(page*12,total)} sur ${total}</span>
          ${App.buildPagination(page, pages, 'Scolarite.renderElevesListe')}
        </div>
      </div>`;
    const box = document.getElementById('eleve-search');             // garde le curseur pendant la frappe
    if (box && document.activeElement !== box && _search.eleves) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
  }

  function filtrerEleves(key, val) { _fe[key] = val; renderElevesListe(1); }

  function renderElevesInactifs() {
    const eleves = DB.getEleves(0);
    document.getElementById('eleve-sub-content').innerHTML = `
      <div class="table-container">
        <div class="table-toolbar">
          <div class="table-toolbar-left">
            <span style="font-size:.88rem;color:var(--text-muted)"><i class="fas fa-archive"></i> ${eleves.length} élève(s) archivé(s)</span>
          </div>
        </div>
        ${App.buildTable([
          { key:'matricule', label:'Matricule' },
          { label:'Élève', render: e => `<strong>${e.prenom} ${e.nom}</strong>` },
          { label:'Date création', render: e => App.formatDate(e.date_creation) },
          { label:'Actions', render: e => `
            <button class="btn btn-sm btn-success" onclick="Scolarite.restaurerEleve(${e.id})">
              <i class="fas fa-undo"></i> Restaurer
            </button>` }
        ], eleves, 'Aucun élève archivé')}
      </div>`;
  }

  function renderEleveForm(id) {
    const eleve = id ? DB.getEleveById(id) : null;
    const esc = App.esc;
    const annee = DB.getAnneeVue();
    const classes = annee ? DB.getClasses(annee.id) : [];
    const insc = eleve && annee ? DB.getInscriptionEleve(eleve.id, annee.id) : null;
    _photo = undefined;
    const titre = eleve ? `Modifier : ${esc(eleve.prenom)} ${esc(eleve.nom)}` : 'Nouvel élève';
    document.getElementById('eleve-sub-content').innerHTML = `
      <div class="form-card">
        <h3 style="font-size:1.1rem;font-weight:700;margin-bottom:1.5rem;">
          <i class="fas fa-user-graduate" style="color:var(--accent)"></i> ${titre}
        </h3>
        <div class="form-section-title">Photo</div>
        <div class="photo-upload" style="margin-bottom:1.25rem;">
          <div class="photo-frame" id="ef-photo-frame">${eleve?.photo ? `<img src="${eleve.photo}" alt="">` : '<span><i class="fas fa-camera" style="font-size:1.4rem"></i><br>Aucune photo</span>'}</div>
          <div style="display:flex;flex-direction:column;gap:.5rem;">
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;"><i class="fas fa-upload"></i> Choisir une photo
              <input type="file" accept="image/*" style="display:none" onchange="Scolarite.choisirPhoto(this)" /></label>
            <button type="button" class="btn btn-ghost btn-sm" style="color:var(--danger)" onclick="Scolarite.retirerPhoto()"><i class="fas fa-times"></i> Retirer</button>
            <span class="form-hint">JPG/PNG — recadrée automatiquement au format portrait.</span>
          </div>
        </div>
        <div class="form-section-title">Identité</div>
        <div class="form-grid" style="margin-bottom:1.25rem;">
          <div class="form-group">
            <label>Prénom <span class="required">*</span></label>
            <input class="form-control" id="ef-prenom" value="${esc(eleve?.prenom||'')}" placeholder="Ex: Mamadou" />
          </div>
          <div class="form-group">
            <label>Nom <span class="required">*</span></label>
            <input class="form-control" id="ef-nom" value="${esc(eleve?.nom||'')}" placeholder="Ex: Diallo" />
          </div>
          <div class="form-group">
            <label>Sexe <span class="required">*</span></label>
            <select class="form-control" id="ef-sexe">
              <option value="">— Choisir —</option>
              <option value="M" ${eleve?.sexe==='M'?'selected':''}>Masculin</option>
              <option value="F" ${eleve?.sexe==='F'?'selected':''}>Féminin</option>
            </select>
          </div>
          <div class="form-group">
            <label>Date de naissance</label>
            <input type="date" class="form-control" id="ef-ddn" value="${eleve?.date_naissance||''}" />
          </div>
          <div class="form-group">
            <label>Lieu de naissance</label>
            <input class="form-control" id="ef-lieu" value="${esc(eleve?.lieu_naissance||'')}" placeholder="Ex: Conakry" />
          </div>
          <div class="form-group">
            <label>Matricule</label>
            <input class="form-control" id="ef-mat" value="${esc(eleve?.matricule||'')}" placeholder="Auto-généré si vide" />
          </div>
        </div>
        <div class="form-section-title">Classe${annee ? ` — ${annee.annee}` : ''}</div>
        <div class="form-grid" style="margin-bottom:1.25rem;">
          <div class="form-group">
            <label>Classe</label>
            <select class="form-control" id="ef-classe" ${!annee ? 'disabled' : ''}>
              <option value="">— ${eleve ? 'Non inscrit' : 'Inscrire plus tard'} —</option>
              ${classes.map(c => {
                const nb = DB.getEffectif(c.id, annee.id).length;
                const plein = c.capacite && nb >= c.capacite && insc?.id_classe !== c.id;
                return `<option value="${c.id}" ${insc?.id_classe===c.id?'selected':''} ${plein?'disabled':''}>${esc(c.nom)} (${nb}/${c.capacite||'∞'})${plein?' — COMPLET':''}</option>`;
              }).join('')}
            </select>
            <span class="form-hint">L'élève retrouvera automatiquement les matières, notes et bulletins de cette classe.</span>
          </div>
        </div>
        <div class="form-section-title">Informations parent / tuteur</div>
        <div class="form-grid" style="margin-bottom:1.25rem;">
          <div class="form-group">
            <label>Nom du père</label>
            <input class="form-control" id="ef-pere" value="${esc(eleve?.nom_pere||'')}" />
          </div>
          <div class="form-group">
            <label>Nom de la mère</label>
            <input class="form-control" id="ef-mere" value="${esc(eleve?.nom_mere||'')}" />
          </div>
          <div class="form-group">
            <label>Parent / tuteur (contact)</label>
            <input class="form-control" id="ef-parent" value="${esc(eleve?.nom_parent||'')}" />
          </div>
          <div class="form-group">
            <label>Téléphone parent</label>
            <input class="form-control" id="ef-tel" value="${esc(eleve?.telephone_parent||'')}" />
          </div>
          <div class="form-group form-full">
            <label>Adresse</label>
            <input class="form-control" id="ef-adresse" value="${esc(eleve?.adresse||'')}" />
          </div>
        </div>
        <div class="form-actions">
          <button class="btn btn-secondary" onclick="Scolarite.eleveSubTab('liste')">
            <i class="fas fa-times"></i> Annuler
          </button>
          <button class="btn btn-primary" onclick="Scolarite.saveEleve(${id||'null'})">
            <i class="fas fa-save"></i> ${eleve ? 'Mettre à jour' : 'Enregistrer'}
          </button>
        </div>
      </div>`;
  }

  async function choisirPhoto(input) {
    const file = input.files?.[0]; if (!file) return;
    try {
      _photo = await App.readImage(file);
      document.getElementById('ef-photo-frame').innerHTML = `<img src="${_photo}" alt="">`;
    } catch (err) { App.toast('error', 'Photo', err.message); }
    input.value = '';
  }
  function retirerPhoto() {
    _photo = null;
    document.getElementById('ef-photo-frame').innerHTML = '<span><i class="fas fa-camera" style="font-size:1.4rem"></i><br>Aucune photo</span>';
  }

  function saveEleve(id) {
    const prenom = document.getElementById('ef-prenom').value.trim();
    const nom    = document.getElementById('ef-nom').value.trim();
    const sexe   = document.getElementById('ef-sexe').value;
    const id_classe = +document.getElementById('ef-classe').value || null;
    if (!prenom || !nom || !sexe) {
      App.toast('error', 'Champs requis', 'Prénom, nom et sexe sont obligatoires.'); return;
    }
    const data = {
      prenom, nom, sexe,
      date_naissance: document.getElementById('ef-ddn').value || null,
      lieu_naissance: document.getElementById('ef-lieu').value.trim() || null,
      matricule:      document.getElementById('ef-mat').value.trim() || null,
      nom_parent:     document.getElementById('ef-parent').value.trim() || null,
      nom_pere:       document.getElementById('ef-pere').value.trim() || null,
      nom_mere:       document.getElementById('ef-mere').value.trim() || null,
      telephone_parent: document.getElementById('ef-tel').value.trim() || null,
      adresse:        document.getElementById('ef-adresse').value.trim() || null
    };
    if (_photo !== undefined) data.photo = _photo;
    const annee = DB.getAnneeVue();
    try {
      let eleve;
      if (id) {
        eleve = DB.updateEleve(id, data);
        App.logAction('UPDATE', 'ELEVE', `Modification élève #${id} : ${prenom} ${nom}`);
      } else {
        eleve = DB.createEleve(data);
        App.logAction('CREATE', 'ELEVE', `Création élève : ${prenom} ${nom} (${eleve.matricule})`);
      }
      if (!id && annee) {
        // nouvel élève : on poursuit directement vers l'inscription (élève et classe déjà renseignés)
        _insc = { eleve: eleve.id, annee: annee.id, cat: '', classe: id_classe || '', q: '', page: 1 };
        App.toast('success', 'Élève créé', `Matricule : ${eleve.matricule} — poursuivez l'inscription.`);
        App.navigate('scolarite', 'inscriptions', 'nouvelle');
        return;
      }
      if (annee && id_classe) {
        const insc = DB.getInscriptionEleve(eleve.id, annee.id);
        try {
          if (!insc) { DB.createInscription({ id_eleve: eleve.id, id_annee: annee.id, id_classe }); App.logAction('CREATE', 'INSCRIPTION', `Inscription ${prenom} ${nom} en ${DB.getClasseById(id_classe)?.nom}`); }
          else if (insc.id_classe !== id_classe) DB.updateInscription(insc.id, { id_classe });
        } catch (err) { App.toast('warning', 'Élève enregistré, classe non modifiée', err.message, 6000); eleveSubTab('liste'); return; }
      }
      App.toast('success', id ? 'Élève mis à jour' : 'Élève créé', `Matricule : ${eleve.matricule}`);
      eleveSubTab('liste');
    } catch(err) { App.toast('error', 'Erreur', err.message); }
  }

  function ficheEleve(id) {
    const e = DB.getEleveById(id);
    if (!e) return;
    const esc = App.esc;
    const annee = DB.getAnneeVue();
    const insc  = annee ? DB.getInscriptionEleve(e.id, annee.id) : null;
    const cl    = insc  ? DB.getClasseById(insc.id_classe) : null;
    const cat   = cl ? DB.getCategorieById(cl.id_categorie) : null;
    const calc  = insc ? DB.calculerClasse(insc.id_classe, annee.id) : null;
    const historiqueInscs = DB.getInscriptions({ id_eleve: e.id });
    const fm = v => v === null || v === undefined ? '—' : v.toFixed(2).replace('.', ',');
    const perf = calc ? DB.getPeriodes(cl.id_categorie).map(p => {
      const r = calc.periodes[p.id].eleves.find(x => x.id_inscription === insc.id);
      return `<tr><td style="padding:.4rem;border:1px solid var(--border)">${p.nom}</td>
        <td style="padding:.4rem;border:1px solid var(--border);text-align:center"><strong>${fm(r?.moyenne_generale)}</strong>/${cat.bareme}</td>
        <td style="padding:.4rem;border:1px solid var(--border);text-align:center">${DB.rangLabel(r?.rang)} / ${calc.periodes[p.id].effectif}</td>
        <td style="padding:.4rem;border:1px solid var(--border)">${r?.appreciation || '—'}</td></tr>`;
    }).join('') : '';

    App.openModal(`Fiche élève — ${esc(e.prenom)} ${esc(e.nom)}`, `
      <div class="profile-header">
        ${e.photo ? `<img class="eleve-photo square" src="${e.photo}" style="width:84px;height:104px" alt="">` : `<div class="profile-avatar">${App.getInitials(e.prenom, e.nom)}</div>`}
        <div class="profile-info">
          <h2>${esc(e.prenom)} ${esc(e.nom)}</h2>
          <p>${esc(e.matricule)}</p>
          <div class="profile-badges">
            <span class="profile-badge">${e.sexe==='F'?'♀ Fille':'♂ Garçon'}</span>
            ${e.date_naissance ? `<span class="profile-badge">Né(e) le ${App.formatDate(e.date_naissance)}</span>` : ''}
            ${e.lieu_naissance ? `<span class="profile-badge">${esc(e.lieu_naissance)}</span>` : ''}
          </div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1rem;">
        <div>
          <div class="form-section-title">Informations</div>
          <p><strong>Parent :</strong> ${esc(e.nom_parent||'—')}</p>
          <p><strong>Tél parent :</strong> ${esc(e.telephone_parent||'—')}</p>
          <p><strong>Adresse :</strong> ${esc(e.adresse||'—')}</p>
        </div>
        <div>
          <div class="form-section-title">Scolarité en cours</div>
          ${insc ? `
            <p><strong>Classe :</strong> ${esc(cl?.nom||'?')} <span class="badge badge-blue">${esc(cat?.nom||'')}</span></p>
            <p><strong>Statut :</strong> <span class="badge badge-green">${insc.statut}</span></p>
            <p><strong>Matières :</strong> ${DB.getClasseMatieres(cl.id).length}</p>
          ` : '<p style="color:var(--text-muted)">Non inscrit cette année</p>'}
        </div>
      </div>
      ${perf ? `<div class="form-section-title">Résultats ${annee.annee}</div>
      <table style="width:100%;border-collapse:collapse;font-size:.85rem;margin-bottom:1rem">
        <thead><tr style="background:var(--bg)"><th style="padding:.4rem;border:1px solid var(--border)">Période</th><th style="padding:.4rem;border:1px solid var(--border)">Moyenne</th>
        <th style="padding:.4rem;border:1px solid var(--border)">Rang</th><th style="padding:.4rem;border:1px solid var(--border)">Appréciation</th></tr></thead>
        <tbody>${perf}</tbody></table>` : ''}
      <div class="form-section-title">Historique des inscriptions</div>
      <table style="width:100%;border-collapse:collapse;font-size:.85rem;">
        <thead><tr style="background:var(--bg)">
          <th style="padding:.5rem;text-align:left;border:1px solid var(--border)">Année</th>
          <th style="padding:.5rem;text-align:left;border:1px solid var(--border)">Classe</th>
          <th style="padding:.5rem;text-align:left;border:1px solid var(--border)">Statut</th>
          <th style="padding:.5rem;text-align:left;border:1px solid var(--border)">Date</th>
        </tr></thead>
        <tbody>
          ${historiqueInscs.map(i => `<tr>
              <td style="padding:.5rem;border:1px solid var(--border)">${DB.getAnneeById(i.id_annee)?.annee||i.id_annee}</td>
              <td style="padding:.5rem;border:1px solid var(--border)">${esc(DB.getClasseById(i.id_classe)?.nom||'?')}</td>
              <td style="padding:.5rem;border:1px solid var(--border)"><span class="badge badge-blue">${i.statut}</span></td>
              <td style="padding:.5rem;border:1px solid var(--border)">${App.formatDate(i.date_inscription)}</td>
            </tr>`).join('') || '<tr><td colspan="4" style="padding:1rem;text-align:center;color:var(--text-muted)">Aucune inscription</td></tr>'}
        </tbody>
      </table>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>
        <button class="btn btn-primary" onclick="App.closeModal();Scolarite.editEleve(${e.id})"><i class="fas fa-edit"></i> Modifier</button>`,
    'lg');
  }

  /** Ouvre le formulaire de modification (charge les informations de l'élève). Depuis n'importe quel écran : la page Élèves est reconstruite si besoin. */
  function editEleve(id) {
    App.closeModal();
    if (!DB.getEleveById(id)) { App.toast('error', 'Élève introuvable', 'Cette fiche n\'existe plus.'); return; }
    if (App.currentModule !== 'scolarite' || App.currentTab !== 'eleves' || !document.getElementById('scolarite-content')) {
      App.navigate('scolarite', 'eleves'); setTimeout(() => editEleve(id), 220); return;
    }
    renderEleves('liste');                                   // reconstruit l'onglet (conteneur du formulaire)
    document.querySelectorAll('#scolarite-content .tab-btn').forEach(b => b.classList.remove('active'));
    renderEleveForm(id);
    document.getElementById('eleve-sub-content')?.scrollIntoView({ block: 'start' });
  }

  function archiverEleve(id) {
    App.confirmModal('Archiver l\'élève', 'Cet élève sera archivé mais ses données seront conservées. Continuer ?', () => {
      DB.archiverEleve(id);
      App.logAction('UPDATE', 'ELEVE', `Archivage élève #${id}`);
      App.toast('warning', 'Élève archivé', 'Retrouvez-le dans l\'onglet Inactifs.');
      renderElevesListe(_page.eleves);
    });
  }

  function restaurerEleve(id) {
    DB.restaurerEleve(id);
    App.toast('success', 'Élève restauré', 'L\'élève est à nouveau actif.');
    renderElevesInactifs();
  }

  function searchEleves(val) {
    _search.eleves = val;
    renderElevesListe(1);
  }

  function exportEleves() {
    const eleves = DB.getEleves(1).map(e => ({
      matricule: e.matricule, prenom: e.prenom, nom: e.nom,
      sexe: e.sexe, date_naissance: e.date_naissance || '',
      lieu_naissance: e.lieu_naissance || '',
      nom_parent: e.nom_parent || '', telephone_parent: e.telephone_parent || '',
      adresse: e.adresse || ''
    }));
    DB.exportCSV(eleves, `eleves_actifs_${new Date().toISOString().slice(0,10)}`);
    App.toast('success', 'Export CSV', `${eleves.length} élève(s) exporté(s).`);
  }

  /* ════════════════════════════════
     ONGLET CLASSES
  ════════════════════════════════ */
  function renderClasses(subtab) {
    const sub = subtab || 'liste';
    const annee = DB.getAnneeVue();
    const subTabs = [
      { id:'liste',    label:'Liste',            icon:'fas fa-list' },
      { id:'nouvelle', label:'Nouvelle classe',  icon:'fas fa-plus' },
    ];
    let html = `<div class="tabs-nav" style="border-bottom-color:var(--border);margin-bottom:1.25rem;">
      ${subTabs.map(s => `<button class="tab-btn ${s.id===sub?'active':''}" onclick="Scolarite.classeSubTab('${s.id}')">
        <i class="${s.icon}"></i> ${s.label}
      </button>`).join('')}
    </div><div id="classe-sub-content"></div>`;
    document.getElementById('scolarite-content').innerHTML = html;
    classeSubTab(sub);
  }

  function classeSubTab(sub) {
    if (sub === 'liste')    renderClassesListe();
    if (sub === 'nouvelle') renderClasseForm(null);
  }

  function renderClassesListe() {
    const annee = DB.getAnneeVue();
    const classes = annee ? DB.getClasses(annee.id) : DB.getClasses();
    const categories = DB.getCategories();
    const inscs = annee ? DB.getInscriptions({ id_annee: annee.id }) : [];

    document.getElementById('classe-sub-content').innerHTML = `
      <div class="table-container">
        <div class="table-toolbar">
          <div class="table-toolbar-left">
            <span style="font-size:.82rem;color:var(--text-muted)">${classes.length} classe(s) — ${annee?.annee||'toutes années'}</span>
          </div>
          <div class="table-toolbar-right">
            <button class="btn btn-primary btn-sm" onclick="Scolarite.classeSubTab('nouvelle')">
              <i class="fas fa-plus"></i> Nouvelle classe
            </button>
          </div>
        </div>
        ${App.buildTable([
          { label:'Classe', render: c => `<strong>${c.nom}</strong>${c.salle ? `<br><small style="color:var(--text-muted)">${App.esc(c.salle)}</small>` : ''}` },
          { label:'Catégorie', render: c => {
            const cat = categories.find(x => x.id === c.id_categorie);
            return `<span class="badge badge-blue">${cat?.nom||'?'}</span> <small style="color:var(--text-muted)">/${cat?.bareme||'?'}</small>`;
          }},
          { label:'Année', render: c => {
            const a = DB.getAnneeById(c.id_annee);
            return a?.annee || c.id_annee;
          }},
          { label:'Capacité', render: c => c.capacite || '∞' },
          { label:'Inscrits', render: c => {
            const nb = inscs.filter(i => i.id_classe === c.id).length;
            const pct = c.capacite ? Math.round(nb/c.capacite*100) : 0;
            return `<div style="display:flex;align-items:center;gap:.5rem;">
              <span style="font-weight:700">${nb}</span>
              ${c.capacite ? `<div class="progress-bar" style="width:70px;"><div class="progress-fill ${pct>80?'red':'blue'}" style="width:${pct}%"></div></div>` : ''}
            </div>`;
          }},
          { label:'Matières', render: c => {
            const nb = DB.getClasseMatieres(c.id).length;
            return `<span class="badge badge-purple">${nb} matière(s)</span>`;
          }},
          { label:'Actions', render: c => `
            <div class="table-actions">
              <button class="btn btn-sm btn-ghost" title="Détail" onclick="Scolarite.detailClasse(${c.id})"><i class="fas fa-eye"></i></button>
              <button class="btn btn-sm btn-ghost" title="Modifier" onclick="Scolarite.editClasse(${c.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-ghost" title="Affecter matières" onclick="Scolarite.affecterMatieres(${c.id})"><i class="fas fa-book"></i></button>
              <button class="btn btn-sm btn-ghost" style="color:var(--danger)" onclick="Scolarite.supprimerClasse(${c.id})"><i class="fas fa-trash"></i></button>
            </div>` }
        ], classes, 'Aucune classe pour cette année')}
      </div>`;
  }

  function renderClasseForm(id) {
    const cl = id ? DB.getClasseById(id) : null;
    const annees = DB.getAnnees();
    const categories = DB.getCategories();
    const anneeActive = DB.getAnneeVue();
    document.getElementById('classe-sub-content').innerHTML = `
      <div class="form-card">
        <h3 style="font-size:1.1rem;font-weight:700;margin-bottom:1.5rem;">
          <i class="fas fa-chalkboard" style="color:var(--accent)"></i>
          ${cl ? `Modifier : ${cl.nom}` : 'Nouvelle classe'}
        </h3>
        <div class="form-grid form-grid-3" style="margin-bottom:1.25rem;">
          <div class="form-group">
            <label>Nom de la classe <span class="required">*</span></label>
            <input class="form-control" id="cf-nom" value="${cl?.nom||''}" placeholder="Ex: 6ème A" />
          </div>
          <div class="form-group">
            <label>Catégorie <span class="required">*</span></label>
            <select class="form-control" id="cf-cat">
              <option value="">— Choisir —</option>
              ${categories.map(c => `<option value="${c.id}" ${cl?.id_categorie===c.id?'selected':''}>${c.nom}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Année scolaire <span class="required">*</span></label>
            <select class="form-control" id="cf-annee">
              ${annees.map(a => `<option value="${a.id}" ${cl?.id_annee===a.id||(!cl&&anneeActive?.id===a.id)?'selected':''}>${a.annee}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Salle</label>
            <input class="form-control" id="cf-salle" value="${cl?.salle||''}" placeholder="Ex: Salle 3 (facultatif)" />
          </div>
          <div class="form-group">
            <label>Capacité max</label>
            <input type="number" class="form-control" id="cf-cap" value="${cl?.capacite||''}" placeholder="Ex: 45" min="1" />
          </div>
        </div>
        <div class="form-actions">
          <button class="btn btn-secondary" onclick="Scolarite.classeSubTab('liste')"><i class="fas fa-times"></i> Annuler</button>
          <button class="btn btn-primary" onclick="Scolarite.saveClasse(${id||'null'})"><i class="fas fa-save"></i> Enregistrer</button>
        </div>
      </div>`;
  }

  function saveClasse(id) {
    const nom      = document.getElementById('cf-nom').value.trim();
    const id_cat   = +document.getElementById('cf-cat').value;
    const id_annee = +document.getElementById('cf-annee').value;
    const capacite = +document.getElementById('cf-cap').value || null;
    const salle    = document.getElementById('cf-salle').value.trim();
    if (!nom || !id_cat || !id_annee) {
      App.toast('error', 'Champs requis', 'Nom, catégorie et année sont obligatoires.'); return;
    }
    try {
      if (id) {
        DB.updateClasse(id, { nom, id_categorie: id_cat, id_annee, capacite, salle });
        App.logAction('UPDATE', 'CLASSE', `Modification classe #${id} : ${nom}`);
        App.toast('success', 'Classe mise à jour');
      } else {
        const rec = DB.createClasse({ nom, id_categorie: id_cat, id_annee, capacite, salle });
        App.logAction('CREATE', 'CLASSE', `Création classe : ${nom}`);
        App.toast('success', 'Classe créée', `ID : #${rec.id}`);
      }
      classeSubTab('liste');
    } catch(err) { App.toast('error', 'Erreur', err.message); }
  }

  function editClasse(id) { renderClasseForm(id); }

  function supprimerClasse(id) {
    const cl = DB.getClasseById(id);
    App.confirmModal('Supprimer la classe', `Supprimer la classe <strong>${cl?.nom}</strong> ? Les inscriptions liées seront affectées.`, () => {
      try {
        DB.deleteClasse(id);
        App.toast('success', 'Classe supprimée');
        renderClassesListe();
      } catch(err) { App.toast('error', 'Erreur', err.message); }
    }, true);
  }

  function detailClasse(id) {
    const cl = DB.getClasseById(id);
    const cat = DB.getCategories().find(c => c.id === cl?.id_categorie);
    const cms = DB.getClasseMatieres(id);
    const annee = DB.getAnneeVue();
    const inscs = DB.getInscriptions({ id_classe: id, id_annee: annee?.id });
    App.openModal(`Classe : ${cl?.nom}`, `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1rem;">
        <div>
          <p><strong>Catégorie :</strong> ${cat?.nom||'?'}</p>
          <p><strong>Capacité :</strong> ${cl?.capacite||'∞'}</p>
          <p><strong>Élèves inscrits :</strong> ${inscs.length}</p>
        </div>
        <div>
          <p><strong>Matières affectées :</strong> ${cms.length}</p>
        </div>
      </div>
      <div class="form-section-title">Matières affectées</div>
      ${cms.length ? `<table style="width:100%;border-collapse:collapse;font-size:.85rem;">
        <thead><tr style="background:var(--bg)">
          <th style="padding:.5rem;border:1px solid var(--border)">Matière</th>
          <th style="padding:.5rem;border:1px solid var(--border)">Coefficient</th>
          <th style="padding:.5rem;border:1px solid var(--border)">Barème</th>
        </tr></thead>
        <tbody>
          ${cms.map(cm => {
            const m = DB.getMatiereById(cm.id_matiere);
            return `<tr>
              <td style="padding:.5rem;border:1px solid var(--border)">${m?.nom||'?'}</td>
              <td style="padding:.5rem;border:1px solid var(--border);text-align:center">${cm.coefficient}</td>
              <td style="padding:.5rem;border:1px solid var(--border);text-align:center">${cm.bareme}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>` : '<p style="color:var(--text-muted)">Aucune matière affectée</p>'}
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>
        <button class="btn btn-primary" onclick="App.closeModal();Scolarite.affecterMatieres(${id})"><i class="fas fa-book"></i> Gérer les matières</button>`, 'lg');
  }

  function affecterMatieres(id_classe) {
    const cl = DB.getClasseById(id_classe);
    const cat = DB.getCategorieById(cl.id_categorie);
    const matieres = DB.getMatieres();
    const cms = DB.getClasseMatieres(id_classe);
    const autres = DB.getClasses(cl.id_annee).filter(c => c.id !== cl.id && DB.getClasseMatieres(c.id).length);

    App.openModal(`Matières et coefficients — ${App.esc(cl.nom)}`, `
      <div class="alert alert-info" style="margin-bottom:1rem"><i class="fas fa-info-circle"></i>
        <div>Niveau <strong>${App.esc(cat.nom)}</strong> : notes sur <strong>${cat.bareme}</strong>. Cochez les matières enseignées dans cette classe et fixez leur coefficient.</div></div>
      ${autres.length ? `<div class="form-group" style="margin-bottom:1rem">
        <label>Copier les matières d'une autre classe</label>
        <select class="form-control" onchange="Scolarite.copierAffectations(this.value)">
          <option value="">— Choisir une classe —</option>
          ${autres.map(c => `<option value="${c.id}">${App.esc(c.nom)} (${DB.getClasseMatieres(c.id).length} matières)</option>`).join('')}
        </select></div>` : ''}
      <div id="affect-list" style="display:flex;flex-direction:column;gap:.5rem;max-height:380px;overflow-y:auto;">
        ${matieres.map(m => {
          const ex = cms.find(cm => cm.id_matiere === m.id);
          const locked = ex && DB.getNotes({ id_classe_matiere: ex.id }).length > 0;
          return `<div style="display:flex;align-items:center;gap:1rem;padding:.6rem .75rem;background:var(--bg);border-radius:var(--radius-sm);">
            <input type="checkbox" id="am-${m.id}" ${ex?'checked':''} ${locked?'disabled title="Des notes existent"':''} style="width:16px;height:16px;" />
            <label for="am-${m.id}" style="flex:1;font-weight:600;cursor:pointer;">${App.esc(m.nom)} ${locked?'<span class="badge badge-gray">notes saisies</span>':''}</label>
            <label style="font-size:.8rem;color:var(--text-muted)">Coef</label>
            <input type="number" id="am-coef-${m.id}" value="${ex?.coefficient ?? 1}" min="0.5" step="0.5"
              style="width:70px;padding:.3rem .5rem;border:1px solid var(--border);border-radius:4px;background:var(--bg-input);color:var(--text-primary);" />
          </div>`;
        }).join('')}
      </div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
        <button class="btn btn-primary" onclick="Scolarite.saveAffectations(${id_classe})"><i class="fas fa-save"></i> Enregistrer</button>`, 'lg');
  }

  function copierAffectations(id_source) {
    if (!id_source) return;
    DB.getMatieres().forEach(m => {
      const cm = DB.getClasseMatieres(+id_source).find(x => x.id_matiere === m.id);
      const cb = document.getElementById(`am-${m.id}`);
      if (cb && !cb.disabled) cb.checked = !!cm;
      if (cm) document.getElementById(`am-coef-${m.id}`).value = cm.coefficient;
    });
  }

  function saveAffectations(id_classe) {
    const liste = [];
    DB.getMatieres().forEach(m => {
      const cb = document.getElementById(`am-${m.id}`);
      if (cb && (cb.checked || cb.disabled && DB.getClasseMatieres(id_classe).some(cm => cm.id_matiere === m.id)))
        liste.push({ id_matiere: m.id, coefficient: +document.getElementById(`am-coef-${m.id}`).value });
    });
    try {
      DB.setAffectationsClasse(id_classe, liste);
      App.closeModal();
      App.logAction('UPDATE', 'CLASSE', `Affectation matières classe #${id_classe} (${liste.length} matières)`);
      App.toast('success', 'Matières mises à jour', `${liste.length} matière(s) affectée(s).`);
      renderClassesListe();
    } catch (err) { App.toast('error', 'Erreur', err.message); }
  }

  /* ════════════════════════════════
     ONGLET INSCRIPTIONS
  ════════════════════════════════ */
  function renderInscriptions(subtab) {
    const sub = subtab || 'liste';
    const annee = DB.getAnneeVue();
    const subTabs = [
      { id:'liste',    label:'En cours',       icon:'fas fa-list' },
      { id:'nouvelle', label:'Nouvelle',        icon:'fas fa-plus' },
      { id:'historique', label:'Historique',   icon:'fas fa-history' }
    ];
    document.getElementById('scolarite-content').innerHTML = `
      <div class="tabs-nav" style="border-bottom-color:var(--border);margin-bottom:1.25rem;">
        ${subTabs.map(s => `<button class="tab-btn ${s.id===sub?'active':''}" onclick="Scolarite.inscSubTab('${s.id}')">
          <i class="${s.icon}"></i> ${s.label}
        </button>`).join('')}
      </div><div id="insc-sub-content"></div>`;
    inscSubTab(sub);
  }

  function inscSubTab(sub) {
    if (sub === 'liste')      renderInscriptionsListe();
    if (sub === 'nouvelle')   renderInscriptionForm();
    if (sub === 'historique') renderInscriptionsHistorique();
  }

  function renderInscriptionsListe() {
    const annee = DB.getAnneeVue();
    if (!annee) {
      document.getElementById('insc-sub-content').innerHTML = `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i> Aucune année scolaire active.</div>`;
      return;
    }
    let inscs = DB.getInscriptions({ id_annee: annee.id });
    const classes = DB.getClasses(annee.id);
    const eleves  = DB.getEleves();

    const { items, pages, total } = App.paginate(inscs, _page.inscriptions);
    document.getElementById('insc-sub-content').innerHTML = `
      <div class="table-container">
        <div class="table-toolbar">
          <div class="table-toolbar-left">
            <div class="search-box">
              <i class="fas fa-search"></i>
              <input type="text" placeholder="Chercher élève…" oninput="Scolarite.searchInscs(this.value)" value="${_search.inscriptions}" />
            </div>
            <select class="filter-select" onchange="Scolarite.filterInscs(this.value)">
              <option value="">Toutes les classes</option>
              ${classes.map(c => `<option value="${c.id}">${c.nom}</option>`).join('')}
            </select>
          </div>
          <div class="table-toolbar-right">
            <span class="badge badge-green">${total} inscription(s)</span>
            <button class="btn btn-primary btn-sm" onclick="Scolarite.inscSubTab('nouvelle')">
              <i class="fas fa-plus"></i> Nouvelle inscription
            </button>
          </div>
        </div>
        ${App.buildTable([
          { label:'Élève', render: i => {
            const e = eleves.find(x => x.id === i.id_eleve);
            return e ? `<strong>${e.prenom} ${e.nom}</strong><br><small style="color:var(--text-muted)">${e.matricule}</small>` : '?';
          }},
          { label:'Classe', render: i => {
            const cl = classes.find(c => c.id === i.id_classe);
            return cl ? `<span class="badge badge-blue">${cl.nom}</span>` : '?';
          }},
          { label:'Date inscription', render: i => App.formatDate(i.date_inscription) },
          { label:'Statut', render: i => {
            const colors = { inscrit:'green', transfere:'orange', termine:'blue', abandon:'red' };
            return `<span class="badge badge-${colors[i.statut]||'gray'}">${i.statut}</span>`;
          }},
          { label:'Actions', render: i => `
            <div class="table-actions">
              <button class="btn btn-sm btn-ghost" onclick="Scolarite.ficheEleve(${i.id_eleve})" title="Fiche élève"><i class="fas fa-eye"></i></button>
              <button class="btn btn-sm btn-ghost" onclick="Scolarite.modifierStatutInsc(${i.id})" title="Modifier statut"><i class="fas fa-edit"></i></button>
            </div>` }
        ], items, 'Aucune inscription')}
        <div class="table-footer">
          <span>${total} inscription(s)</span>
          ${App.buildPagination(_page.inscriptions, pages, 'Scolarite.goPageInsc')}
        </div>
      </div>`;
  }

  /* ── Formulaire d'inscription : recherche d'élève avec autocomplétion (matricule, nom, prénom, téléphone) ── */
  let _insc = { eleve: null, annee: null, cat: '', classe: '', q: '', page: 1 };
  const _digits = s => String(s ?? '').replace(/\D/g, '');

  function renderInscriptionForm() {
    const host = document.getElementById('insc-sub-content');
    const annees = DB.getAnnees().filter(a => a.statut !== 'cloturee');
    if (!annees.length) {
      host.innerHTML = `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i> Aucune année scolaire ouverte ou en préparation. Impossible d'inscrire.</div>`;
      return;
    }
    if (!_insc.annee || !annees.some(a => a.id === +_insc.annee) || _insc._vue !== DB.getAnneeVue()?.id) { _insc._vue = DB.getAnneeVue()?.id; _insc.annee = (DB.getAnneeVue() || annees[0]).id; }
    const esc = App.esc;
    const eleve = _insc.eleve ? DB.getEleveById(_insc.eleve) : null;
    if (_insc.eleve && !eleve) _insc.eleve = null;
    const classesAnnee = DB.getClasses(_insc.annee);
    const cats = DB.getCategories().filter(c => classesAnnee.some(x => x.id_categorie === c.id));
    if (_insc.classe) { const cl = classesAnnee.find(c => c.id === +_insc.classe); if (!cl) _insc.classe = ''; else _insc.cat = cl.id_categorie; }
    const classes = classesAnnee.filter(c => !_insc.cat || c.id_categorie === +_insc.cat);

    host.innerHTML = `
      <div class="form-card">
        <h3 style="font-size:1.1rem;font-weight:700;margin-bottom:1.25rem;"><i class="fas fa-clipboard-check" style="color:var(--accent)"></i> Nouvelle inscription</h3>
        <div class="form-section-title">1 · Élève</div>
        ${eleve ? `<div class="alert alert-info" style="align-items:center">
            ${App.avatar(eleve, 44)}
            <div style="flex:1"><strong>${esc(eleve.prenom)} ${esc(String(eleve.nom).toUpperCase())}</strong> — ${esc(eleve.matricule)}<br>
              <small>${eleve.sexe === 'F' ? 'Fille' : 'Garçon'}${eleve.date_naissance ? ' · né(e) le ' + App.formatDate(eleve.date_naissance) : ''}${eleve.nom_parent ? ' · parent : ' + esc(eleve.nom_parent) : ''}${eleve.telephone_parent ? ' · ' + esc(eleve.telephone_parent) : ''}</small></div>
            <button class="btn btn-sm btn-secondary" onclick="Scolarite.inscChanger()">Changer</button></div>`
        : `<div class="search-box" style="max-width:none;margin-bottom:.6rem"><i class="fas fa-search"></i>
            <input type="text" id="insc-q" placeholder="Matricule, nom, prénom ou téléphone…" value="${esc(_insc.q)}" oninput="Scolarite.inscSearch(this.value)" autocomplete="off"></div>
           <div id="insc-results"></div>`}
        <div class="form-section-title" style="margin-top:1.25rem">2 · Année, catégorie, classe</div>
        <div class="form-grid form-grid-3" style="margin-bottom:1rem;">
          <div class="form-group"><label>Année scolaire <span class="required">*</span></label>
            <select class="form-control" onchange="Scolarite.inscSet('annee', this.value)">${annees.map(a => `<option value="${a.id}" ${a.id === +_insc.annee ? 'selected' : ''}>${a.annee}${a.statut === 'ouverte' ? ' (active)' : ' (préparation)'}</option>`).join('')}</select></div>
          <div class="form-group"><label>Catégorie <span class="required">*</span></label>
            <select class="form-control" onchange="Scolarite.inscSet('cat', this.value)"><option value="">— Toutes —</option>
              ${cats.map(c => `<option value="${c.id}" ${+_insc.cat === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select></div>
          <div class="form-group"><label>Classe / salle <span class="required">*</span></label>
            <select class="form-control" onchange="Scolarite.inscSet('classe', this.value)"><option value="">— Choisir une classe —</option>
              ${classes.map(c => {
                const nb = DB.getEffectif(c.id, c.id_annee).length, plein = c.capacite && nb >= c.capacite;
                return `<option value="${c.id}" ${+_insc.classe === c.id ? 'selected' : ''} ${plein ? 'disabled' : ''}>${esc(c.nom)}${c.salle ? ' — ' + esc(c.salle) : ''} (${nb}/${c.capacite || '∞'})${plein ? ' — COMPLÈTE' : ''}</option>`;
              }).join('')}</select></div>
        </div>
        <div id="insc-check-msg" style="margin-bottom:.75rem;">${messageDoublon(eleve)}</div>
        <div class="form-actions">
          <button class="btn btn-secondary" onclick="Scolarite.inscSubTab('liste')"><i class="fas fa-times"></i> Annuler</button>
          <button class="btn btn-primary" onclick="Scolarite.saveInscription()"><i class="fas fa-save"></i> Inscrire</button>
        </div>
      </div>`;
    if (!eleve) dessinerResultatsEleves();
  }

  function messageDoublon(eleve) {
    if (!eleve) return '';
    const ex = DB.getInscriptionEleve(eleve.id, +_insc.annee);
    const an = DB.getAnneeById(+_insc.annee)?.annee;
    if (ex) return `<div class="alert alert-warning"><i class="fas fa-exclamation-circle"></i> Cet élève est déjà inscrit en <strong>${App.esc(DB.getClasseById(ex.id_classe)?.nom || '?')}</strong> pour ${an} : une seconde inscription n'est pas possible.</div>`;
    return `<div class="alert alert-success"><i class="fas fa-check-circle"></i> Cet élève n'est pas encore inscrit pour ${an}.</div>`;
  }

  /** Liste filtrée et paginée des élèves actifs (la saisie ne reconstruit que cette zone) */
  function dessinerResultatsEleves() {
    const box = document.getElementById('insc-results'); if (!box) return;
    const q = _n(_insc.q), qd = _digits(_insc.q);
    let l = DB.getEleves(1);
    if (q) l = l.filter(e => _n(e.matricule).includes(q) || _n(e.nom).includes(q) || _n(e.prenom).includes(q) || _n(e.prenom + ' ' + e.nom).includes(q) || _n(e.nom + ' ' + e.prenom).includes(q)
      || (qd.length >= 3 && _digits(e.telephone_parent).includes(qd)));
    l = l.slice().sort((a, b) => (a.nom + a.prenom).localeCompare(b.nom + b.prenom, 'fr'));
    const pg = App.paginate(l, _insc.page, 6);
    const an = +_insc.annee;
    box.innerHTML = pg.total ? `<div class="table-container" style="margin:0"><table><tbody>${pg.items.map(e => {
      const ex = DB.getInscriptionEleve(e.id, an);
      return `<tr style="cursor:pointer" onclick="Scolarite.inscChoisir(${e.id})">
        <td style="width:46px">${App.avatar(e, 34)}</td>
        <td><strong>${App.esc(e.prenom)} ${App.esc(String(e.nom).toUpperCase())}</strong><br><small style="color:var(--text-muted)">${App.esc(e.matricule)} · ${e.sexe === 'F' ? 'F' : 'M'}${e.date_naissance ? ' · ' + App.formatDate(e.date_naissance) : ''}</small></td>
        <td><small>${App.esc(e.nom_parent || '')}<br>${App.esc(e.telephone_parent || '')}</small></td>
        <td>${ex ? `<span class="badge badge-orange">déjà inscrit · ${App.esc(DB.getClasseById(ex.id_classe)?.nom || '')}</span>` : '<span class="badge badge-green">non inscrit</span>'}</td>
        <td><button class="btn btn-sm btn-primary">Choisir</button></td></tr>`; }).join('')}</tbody></table>
      <div class="table-footer"><span>${pg.total} élève(s)${q ? ' trouvé(s)' : ''}</span>${App.buildPagination(pg.page, pg.pages, 'Scolarite.inscPage')}</div></div>`
      : '<p style="color:var(--text-muted);padding:.5rem">Aucun élève ne correspond. <a href="#" onclick="App.navigate(\'scolarite\',\'eleves\',\'nouveau\');return false" style="text-decoration:underline">Créer un nouvel élève</a>.</p>';
  }

  function inscSearch(v) { _insc.q = v; _insc.page = 1; dessinerResultatsEleves(); }
  function inscPage(p) { _insc.page = p; dessinerResultatsEleves(); }
  function inscChoisir(id) { _insc.eleve = id; renderInscriptionForm(); }
  function inscChanger() { _insc.eleve = null; renderInscriptionForm(); }
  function inscSet(k, v) {
    _insc[k] = v === '' ? '' : +v;
    if (k === 'annee') _insc.classe = '';
    if (k === 'cat') _insc.classe = '';
    renderInscriptionForm();
  }

  function saveInscription() {
    const id_eleve = +_insc.eleve, id_classe = +_insc.classe, id_annee = +_insc.annee;
    if (!id_eleve) { App.toast('error', 'Élève requis', 'Recherchez puis choisissez un élève.'); return; }
    if (!id_classe) { App.toast('error', 'Classe requise', 'Choisissez la catégorie puis la classe.'); return; }
    try {
      const e  = DB.getEleveById(id_eleve);
      const cl = DB.getClasseById(id_classe);
      DB.createInscription({ id_eleve, id_annee, id_classe });
      App.logAction('CREATE', 'INSCRIPTION', `Inscription ${e?.prenom} ${e?.nom} en ${cl?.nom}`);
      App.toast('success', 'Inscription réussie', `${e?.prenom} ${e?.nom} inscrit(e) en ${cl?.nom}${cl?.salle ? ' — ' + cl.salle : ''}`);
      _insc = { eleve: null, annee: id_annee, cat: '', classe: '', q: '', page: 1 };
      inscSubTab('liste');
    } catch(err) { App.toast('error', 'Erreur', err.message); }
  }

  function renderInscriptionsHistorique() {
    const inscs  = DB.getInscriptions();
    const eleves = DB.getEleves();
    const { items } = App.paginate(inscs, 1, 20);
    document.getElementById('insc-sub-content').innerHTML = `
      <div class="table-container">
        <div class="table-toolbar">
          <span style="font-size:.82rem;color:var(--text-muted)">${inscs.length} inscription(s) totales</span>
        </div>
        ${App.buildTable([
          { label:'Élève', render: i => { const e=eleves.find(x=>x.id===i.id_eleve); return e?`${e.prenom} ${e.nom}`:'?'; }},
          { label:'Année', render: i => DB.getAnneeById(i.id_annee)?.annee || i.id_annee },
          { label:'Classe', render: i => DB.getClasseById(i.id_classe)?.nom || '?' },
          { label:'Statut', render: i => `<span class="badge badge-blue">${i.statut}</span>` },
          { label:'Date', render: i => App.formatDate(i.date_inscription) }
        ], items, 'Aucun historique')}
      </div>`;
  }

  function modifierStatutInsc(id) {
    const i = DB.getInscriptionById(id);
    const e = DB.getEleveById(i.id_eleve);
    const classes = DB.getClasses(i.id_annee);
    App.openModal('Inscription — ' + App.esc(e?.prenom + ' ' + e?.nom), `
      <div class="form-group">
        <label>Classe</label>
        <select class="form-control" id="ms-classe">
          ${classes.map(c => `<option value="${c.id}" ${i.id_classe===c.id?'selected':''}>${App.esc(c.nom)}</option>`).join('')}
        </select>
        <span class="form-hint">Le changement de classe est refusé si l'élève a déjà des notes.</span>
      </div>
      <div class="form-group">
        <label>Statut</label>
        <select class="form-control" id="ms-statut">
          ${['inscrit','transfere','termine','abandon'].map(s => `<option value="${s}" ${i.statut===s?'selected':''}>${s}</option>`).join('')}
        </select>
        <span class="form-hint">Les élèves « transfere » ou « abandon » ne figurent plus dans les notes, bulletins et rapports.</span>
      </div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
        <button class="btn btn-primary" onclick="Scolarite.saveInscriptionEdit(${id})">Confirmer</button>`);
  }

  function saveInscriptionEdit(id) {
    try {
      DB.updateInscription(id, { id_classe: +document.getElementById('ms-classe').value, statut: document.getElementById('ms-statut').value });
      App.closeModal();
      App.toast('success', 'Inscription mise à jour');
      inscSubTab('liste');
    } catch (err) { App.toast('error', 'Erreur', err.message); }
  }

  function searchInscs(val) { _search.inscriptions = val; renderInscriptionsListe(); }
  function filterInscs(val) { _filter.inscriptions = val; renderInscriptionsListe(); }
  function goPageInsc(p)    { _page.inscriptions = p; renderInscriptionsListe(); }

  /* ════════════════════════════════
     ONGLET PASSAGES
  ════════════════════════════════ */
  function renderPassages() { Passages.render(document.getElementById('scolarite-content')); }

  /* ════════════════════════════════
     IMPORT ÉLÈVES (CSV / Excel) ET PHOTOS EN LOT
     Colonnes reconnues : Matricule · Prénom et nom (ou Prénom + Nom) · Sexe · Classe · Photo
  ════════════════════════════════ */
  const _n = s => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
  const _compact = s => _n(s).replace(/\s/g, '');
  let _importRows = [];

  function ouvrirImport() {
    App.openModal('Importer des élèves', `
      <p style="color:var(--text-secondary);margin-bottom:.85rem">Fichier <strong>Excel (.xlsx)</strong> ou <strong>CSV</strong> avec les colonnes :
        <em>Matricule, Prénom et nom, Sexe, Classe, Photo</em> (comme la feuille « Information_eleves » de vos classeurs).
        Le dernier mot de « Prénom et nom » est pris comme nom de famille.</p>
      <label class="btn btn-primary" style="cursor:pointer"><i class="fas fa-folder-open"></i> Choisir le fichier
        <input type="file" accept=".xlsx,.xls,.csv,.txt" style="display:none" onchange="Scolarite.lireFichierImport(this)" /></label>
      <div id="import-preview" style="margin-top:1rem"></div>
      <hr style="margin:1.25rem 0;border:none;border-top:1px solid var(--border)">
      <p style="color:var(--text-secondary);margin-bottom:.6rem"><strong>Photos en lot</strong> — sélectionnez plusieurs images nommées d'après le <em>matricule</em> ou la colonne <em>Photo</em> de l'import.</p>
      <label class="btn btn-secondary" style="cursor:pointer"><i class="fas fa-images"></i> Choisir les photos
        <input type="file" accept="image/*" multiple style="display:none" onchange="Scolarite.importerPhotos(this)" /></label>
      <div id="photos-result" style="margin-top:.75rem"></div>
    `, `<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>
        <button class="btn btn-success hidden" id="btn-do-import" onclick="Scolarite.confirmerImport()"><i class="fas fa-check"></i> Importer</button>`, 'lg');
  }

  function _parseCSV(text) {
    const first = text.split(/\r?\n/)[0] || '';
    const d = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === d) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
    return rows;
  }

  function _loadXLSX() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
      s.onload = res; s.onerror = () => rej(new Error('Lecteur Excel indisponible (connexion requise) : enregistrez le fichier en CSV.'));
      document.head.appendChild(s);
    });
  }

  async function lireFichierImport(input) {
    const file = input.files?.[0]; if (!file) return;
    const box = document.getElementById('import-preview');
    try {
      let rows;
      if (/\.(xlsx|xls)$/i.test(file.name)) {
        await _loadXLSX();
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      } else rows = _parseCSV(await file.text());
      _importRows = _analyserImport(rows);
      _afficherApercuImport(box);
    } catch (err) { box.innerHTML = `<div class="alert alert-danger"><i class="fas fa-exclamation-circle"></i> ${App.esc(err.message)}</div>`; }
  }

  function _analyserImport(rows) {
    const hi = rows.findIndex(r => r.some(c => /matricule|nom/i.test(String(c))));
    if (hi < 0) throw new Error('En-têtes introuvables (Matricule, Prénom et nom, Sexe…).');
    const head = rows[hi].map(_n);
    const col = pred => head.findIndex(pred);
    const iMat = col(h => h.includes('matricule'));
    const iFull = col(h => /(prenoms? et nom|nom et prenoms?|nom complet)/.test(h));
    const iPre = col(h => /^prenoms?$/.test(h));
    const iNom = col(h => h === 'nom');
    const iSexe = col(h => h.startsWith('sexe'));
    const iCl = col(h => h.startsWith('classe'));
    const iPh = col(h => h.startsWith('photo'));
    if (iFull < 0 && (iPre < 0 || iNom < 0)) throw new Error('Colonne « Prénom et nom » (ou Prénom + Nom) introuvable.');
    const annee = DB.getAnneeVue();
    const classes = annee ? DB.getClasses(annee.id) : [];
    const seen = new Set();
    return rows.slice(hi + 1).filter(r => r.some(c => String(c).trim())).map((r, k) => {
      let prenom, nom;
      if (iFull >= 0) { const p = String(r[iFull]).trim().split(/\s+/); nom = p.length > 1 ? p.pop() : p[0]; prenom = p.join(' ') || nom; }
      else { prenom = String(r[iPre]).trim(); nom = String(r[iNom]).trim(); }
      const sx = String(iSexe >= 0 ? r[iSexe] : '').trim().toUpperCase()[0];
      const sexe = sx === 'F' ? 'F' : sx === 'M' ? 'M' : '';
      const matricule = iMat >= 0 ? String(r[iMat]).trim() : '';
      const classeTxt = iCl >= 0 ? String(r[iCl]).trim() : '';
      const classe = classeTxt ? classes.find(c => _compact(c.nom) === _compact(classeTxt)) : null;
      const photo = iPh >= 0 ? String(r[iPh]).trim() : '';
      const issues = [];
      if (!nom || !prenom) issues.push('nom manquant');
      if (!sexe) issues.push('sexe invalide');
      if (matricule && DB.getEleveByMatricule(matricule)) issues.push('matricule déjà utilisé');
      if (matricule && seen.has(matricule)) issues.push('matricule en double dans le fichier');
      if (matricule) seen.add(matricule);
      const warn = classeTxt && !classe ? `classe « ${classeTxt} » inconnue` : '';
      return { k, prenom, nom, sexe, matricule, classe, classeTxt, photo, issues, warn };
    });
  }

  function _afficherApercuImport(box) {
    const ok = _importRows.filter(r => !r.issues.length);
    box.innerHTML = `
      <div class="alert ${ok.length ? 'alert-success' : 'alert-warning'}"><i class="fas fa-info-circle"></i>
        <div><strong>${ok.length}</strong> ligne(s) importable(s) sur ${_importRows.length}.${_importRows.length - ok.length ? ` ${_importRows.length - ok.length} ignorée(s).` : ''}</div></div>
      <div style="max-height:260px;overflow:auto">${App.buildTable([
        { label: 'Matricule', render: r => App.esc(r.matricule || 'auto') },
        { label: 'Prénom', render: r => App.esc(r.prenom) }, { label: 'Nom', render: r => App.esc(r.nom) },
        { label: 'Sexe', key: 'sexe' },
        { label: 'Classe', render: r => r.classe ? App.esc(r.classe.nom) : (r.classeTxt ? `<span class="badge badge-orange">${App.esc(r.classeTxt)}</span>` : '—') },
        { label: 'État', render: r => r.issues.length ? `<span class="badge badge-red">${r.issues.join(', ')}</span>` : (r.warn ? `<span class="badge badge-orange">${r.warn}</span>` : '<span class="badge badge-green">OK</span>') }
      ], _importRows, 'Vide')}</div>`;
    document.getElementById('btn-do-import').classList.toggle('hidden', !ok.length);
  }

  function confirmerImport() {
    let n = 0, ins = 0; const errs = [];
    _importRows.filter(r => !r.issues.length).forEach(r => {
      try {
        const e = DB.createEleve({ prenom: r.prenom, nom: r.nom, sexe: r.sexe, matricule: r.matricule || null,
          photo_ref: r.photo ? r.photo.replace(/\.[a-z0-9]+$/i, '').toLowerCase() : null });
        n++;
        if (r.classe) { try { DB.createInscription({ id_eleve: e.id, id_annee: r.classe.id_annee, id_classe: r.classe.id }); ins++; } catch (err) { errs.push(`${r.nom} : ${err.message}`); } }
      } catch (err) { errs.push(`${r.nom} : ${err.message}`); }
    });
    App.logAction('CREATE', 'ELEVE', `Import de ${n} élève(s) (${ins} inscrit(s))`);
    App.closeModal();
    App.toast(errs.length ? 'warning' : 'success', 'Import terminé', `${n} élève(s) créé(s), ${ins} inscrit(s)${errs.length ? ` — ${errs.length} problème(s)` : ''}.`, 6000);
    renderElevesListe(1);
  }

  async function importerPhotos(input) {
    const files = [...(input.files || [])]; const out = document.getElementById('photos-result');
    if (!files.length) return;
    let ok = 0; const miss = [];
    const eleves = DB.getEleves();
    for (const f of files) {
      const base = f.name.replace(/\.[a-z0-9]+$/i, '').toLowerCase();
      const e = eleves.find(x => (x.photo_ref && x.photo_ref === base) || _n(x.matricule) === base);
      if (!e) { miss.push(f.name); continue; }
      try { DB.updateEleve(e.id, { photo: await App.readImage(f) }); ok++; } catch (err) { miss.push(f.name); }
    }
    out.innerHTML = `<div class="alert ${miss.length ? 'alert-warning' : 'alert-success'}"><i class="fas fa-images"></i>
      <div><strong>${ok}</strong> photo(s) associée(s).${miss.length ? ` Sans correspondance : ${miss.slice(0, 8).map(App.esc).join(', ')}${miss.length > 8 ? '…' : ''}` : ''}</div></div>`;
    input.value = '';
    if (ok) renderElevesListe(_page.eleves);
  }

  /* ════════════════════════════════
     EXPORTS
  ════════════════════════════════ */
  return {
    render, switchTab,
    eleveSubTab, classeSubTab, inscSubTab,
    renderElevesListe, renderElevesInactifs,
    saveEleve, editEleve, ficheEleve, filtrerEleves, choisirPhoto, retirerPhoto,
    ouvrirImport, lireFichierImport, confirmerImport, importerPhotos, copierAffectations, archiverEleve, restaurerEleve, searchEleves, exportEleves,
    renderClassesListe, saveClasse, editClasse, supprimerClasse, detailClasse,
    affecterMatieres, saveAffectations,
    renderInscriptionsListe, saveInscription, modifierStatutInsc, saveInscriptionEdit, searchInscs, filterInscs, goPageInsc,
    inscSearch, inscPage, inscChoisir, inscChanger, inscSet
  };
})();

/* ═══════════════════════════════════════════════════════════
   DOCUMENTS SCOLAIRES — Certificat de scolarité · Attestation de niveau   (menu « Documents scolaires »)

   Un seul moteur pour les deux documents :
     • MODÈLES (TYPES) : titre, champs du mode manuel, champs du mode automatique, texte — tout est configuré dans un objet
     • MODE AUTOMATIQUE : recherche d'un élève enregistré (nom, prénom, matricule, classe) → données reprises, sans ressaisie
     • MODE MANUEL      : formulaire pour un élève non enregistré ; enregistrement en base SEULEMENT sur confirmation explicite
     • VALIDATION → APERÇU A4 → PDF / impression → « Modifier » (retour au formulaire) · historique et régénération
   En-tête, drapeau, logo, couleurs, coordonnées, responsables : tirés de la configuration de l'établissement (Paramétrage → École
   et Modèles de documents) — rien n'est propre à une école dans le modèle.
═══════════════════════════════════════════════════════════ */

const Attestations = (() => {

  const esc = App.esc;
  const ACTION = 'Générer certificats et attestations';

  /* ════════════════════════════════
     DÉFINITION DES CHAMPS (réutilisés par les formulaires des deux documents)
  ════════════════════════════════ */
  const CHAMPS = {
    prenom:            { label: 'Prénom', type: 'text', requis: true },
    nom:               { label: 'Nom', type: 'text', requis: true },
    sexe:              { label: 'Sexe', type: 'select', options: [['', '— (formulation neutre)'], ['M', 'Garçon'], ['F', 'Fille']], hint: 'Sert aux accords (né / née, fils / fille).' },
    date_naissance:    { label: 'Date de naissance', type: 'date' },
    lieu_naissance:    { label: 'Lieu de naissance', type: 'text' },
    nom_pere:          { label: 'Nom du père', type: 'text' },
    nom_mere:          { label: 'Nom de la mère', type: 'text' },
    matricule:         { label: 'Matricule', type: 'text', hint: 'Facultatif.' },
    classe:            { label: 'Classe ou dernier niveau suivi', type: 'classe', requis: true },
    niveau:            { label: 'Niveau à attester', type: 'classe', requis: true },
    annee:             { label: 'Année scolaire', type: 'text', requis: true, placeholder: '2025-2026', motif: /^\d{4}-\d{4}$/, erreur: 'Format attendu : 2025-2026.' },
    debut:             { label: 'Début de fréquentation', type: 'date', hint: 'Facultatif.' },
    fin:               { label: 'Fin de fréquentation', type: 'date', hint: 'Facultatif.' },
    etablissement:     { label: 'Établissement', type: 'text', requis: true },
    date_delivrance:   { label: 'Date de délivrance', type: 'date', requis: true },
    lieu_delivrance:   { label: 'Lieu de délivrance', type: 'text', requis: true },
    signataire_nom:    { label: 'Nom du signataire', type: 'text', requis: true },
    signataire_fonction: { label: 'Fonction du signataire', type: 'text', requis: true }
  };
  const IDENTITE = ['prenom', 'nom', 'sexe', 'date_naissance', 'lieu_naissance', 'nom_pere', 'nom_mere', 'matricule'];
  const SIGNATURE = ['date_delivrance', 'lieu_delivrance', 'signataire_nom', 'signataire_fonction'];

  /* ════════════════════════════════
     MODÈLES DE DOCUMENTS (configurables)
  ════════════════════════════════ */
  const TYPES = {
    certificat: {
      id: 'certificat', menu: 'Certificat de scolarité', titre: 'CERTIFICAT DE SCOLARITÉ', icone: 'fa-certificate', prefixe: 'CS',
      manuel: [...IDENTITE, 'classe', 'annee', 'debut', 'fin', ...SIGNATURE],
      auto:   ['classe', 'annee', 'debut', 'fin', ...SIGNATURE],
      identiteObligatoire: ['prenom', 'nom'],
      /** Texte du document : retourne { intro, corps[], cloture } (HTML déjà échappé) */
      texte(d, e) {
        const g = grammaire(d);
        const lieu = [e.quartier, e.ville].filter(Boolean).join(', ');
        const periode = d.debut && d.fin ? ` du ${dateLongue(d.debut)} au ${dateLongue(d.fin)}` : d.debut ? ` à partir du ${dateLongue(d.debut)}` : d.fin ? ` jusqu'au ${dateLongue(d.fin)}` : '';
        const verbe = d.statut === 'abandon' ? 'a fréquenté' : d.statut === 'transfere' ? 'a fréquenté' : 'a régulièrement fréquenté';
        const suite = d.statut === 'transfere' ? ', avant son transfert vers un autre établissement' : '';
        return {
          intro: `La Direction du <b>${esc(d.etablissement)}</b>${lieu ? `, situé à ${esc(lieu)}` : ''}, certifie que :`,
          corps: [`<b class="att-nom">${esc(nomComplet(d))}</b>, ${g.ne} ${d.date_naissance ? `le <b>${esc(dateLongue(d.date_naissance))}</b>` : ''}${d.lieu_naissance ? ` à <b>${esc(d.lieu_naissance)}</b>` : ''}${g.parents(d)}, ${verbe} notre établissement${periode} au cours de l'année scolaire <b>${esc(d.annee)}</b>, en classe de <b>${esc(d.classe)}</b>${suite}.`.replace(/, ,/g, ',').replace(/ ,/g, ',')],
          cloture: 'Le présent certificat lui est délivré pour servir et valoir ce que de droit.'
        };
      }
    },
    attestation: {
      id: 'attestation', menu: 'Attestation de niveau', titre: 'ATTESTATION DE NIVEAU', icone: 'fa-file-signature', prefixe: 'AN',
      manuel: [...IDENTITE, 'niveau', 'annee', 'etablissement', ...SIGNATURE],
      auto:   ['niveau', 'annee', ...SIGNATURE],
      identiteObligatoire: ['prenom', 'nom'],
      texte(d, e) {
        const g = grammaire(d);
        return {
          intro: `La Direction du <b>${esc(d.etablissement)}</b> atteste que :`,
          corps: [`<b class="att-nom">${esc(nomComplet(d))}</b>, ${g.ne} ${d.date_naissance ? `le <b>${esc(dateLongue(d.date_naissance))}</b>` : ''}${d.lieu_naissance ? ` à <b>${esc(d.lieu_naissance)}</b>` : ''}${g.parents(d)}, a fréquenté notre établissement et a suivi le niveau de <b>${esc(d.niveau)}</b> au cours de l'année scolaire <b>${esc(d.annee)}</b>.`.replace(/, ,/g, ',').replace(/ ,/g, ',')],
          cloture: 'La présente attestation est délivrée à l\'intéressé(e) pour servir et valoir ce que de droit.'
        };
      }
    }
  };

  /* ════════════════════════════════
     OUTILS
  ════════════════════════════════ */
  const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  const aujourdhui = () => new Date().toISOString().slice(0, 10);
  const dateLongue = iso => {                                  // « 1er octobre 2024 », « 14 mars 2012 »
    const d = new Date(iso + 'T12:00:00'); if (isNaN(d)) return iso;
    const mois = d.toLocaleDateString('fr-FR', { month: 'long' });
    return `${d.getDate() === 1 ? '1er' : d.getDate()} ${mois} ${d.getFullYear()}`;
  };
  const nomComplet = d => `${String(d.nom || '').toUpperCase()} ${d.prenom || ''}`.trim();

  /** Accords selon le sexe ; formulation neutre si non renseigné ; filiation seulement avec les données disponibles */
  function grammaire(d) {
    const F = d.sexe === 'F', M = d.sexe === 'M';
    return {
      ne: F ? 'née' : M ? 'né' : 'né(e)',
      parents: x => {
        const fils = F ? 'fille' : M ? 'fils' : 'fils/fille';
        if (x.nom_pere && x.nom_mere) return `, ${fils} de <b>${esc(x.nom_pere)}</b> et de <b>${esc(x.nom_mere)}</b>`;
        if (x.nom_pere) return `, ${fils} de <b>${esc(x.nom_pere)}</b>`;
        if (x.nom_mere) return `, ${fils} de <b>${esc(x.nom_mere)}</b>`;
        return '';
      }
    };
  }

  const _etat = {
    certificat:  { mode: 'auto', eleve: null, champs: {}, q: '', page: 1, vue: 'formulaire', erreurs: {}, ref: null, enregistre: null },
    attestation: { mode: 'auto', eleve: null, champs: {}, q: '', page: 1, vue: 'formulaire', erreurs: {}, ref: null, enregistre: null }
  };
  let _type = 'certificat';
  const T = () => TYPES[_type], S = () => _etat[_type];

  const signataireDefaut = () => {
    const e = DB.getEcole(), m = { ...DB.defaultModele(), ...(e.modele || {}) };
    return m.approbateur === 'general'
      ? { nom: e.directeur_general || '', fonction: m.fonction_2 || 'Le Directeur Général' }
      : { nom: e.directeur_etudes || '', fonction: m.fonction_1 || 'Le Directeur des Études' };
  };
  /** Valeurs par défaut communes (établissement, lieu, date, signataire) */
  function defauts() {
    const e = DB.getEcole(), s = signataireDefaut();
    return { etablissement: e.nom || '', date_delivrance: aujourdhui(), lieu_delivrance: e.ville || '', signataire_nom: s.nom, signataire_fonction: s.fonction,
      annee: DB.getAnneeActive()?.annee || '' };
  }

  /* ════════════════════════════════
     ÉCRAN
  ════════════════════════════════ */
  function render(tab) {
    _type = TYPES[tab] ? tab : 'certificat';
    const t = T();
    if (!S().champs.etablissement) S().champs = { ...defauts(), ...S().champs };
    document.getElementById('page-content').innerHTML = `
      <div class="page-header"><div class="page-header-left">
        <h1><i class="fas ${t.icone}" style="color:var(--accent)"></i> ${esc(t.menu)}</h1>
        <p>Document officiel au format A4 : génération automatique (élève enregistré) ou manuelle (élève non enregistré)</p></div></div>
      <div id="att-body"></div>`;
    dessiner();
  }

  function dessiner() {
    const s = S();
    if (s.vue === 'apercu') return dessinerApercu();
    const host = document.getElementById('att-body');
    host.innerHTML = `
      <div class="att-modes" role="tablist" aria-label="Mode de génération">
        <button class="att-mode ${s.mode === 'auto' ? 'on' : ''}" role="tab" onclick="Attestations.mode('auto')"><i class="fas fa-magic"></i><span><b>Automatique</b><small>Élève déjà enregistré dans l'application</small></span></button>
        <button class="att-mode ${s.mode === 'manuel' ? 'on' : ''}" role="tab" onclick="Attestations.mode('manuel')"><i class="fas fa-pen"></i><span><b>Manuel</b><small>Élève non enregistré</small></span></button>
      </div>
      <div class="att-grille">
        <div class="card att-form">${s.mode === 'auto' ? formAuto() : formManuel()}</div>
        <aside class="card att-histo">${historique()}</aside>
      </div>`;
    if (s.mode === 'auto' && !s.eleve) resultatsRecherche();
    afficherErreurs();
  }

  /* ── champs ── */
  function champ(cle, valeur, extra = {}) {
    const c = { ...CHAMPS[cle], ...extra };
    const id = 'att-' + cle, v = valeur ?? '';
    const lib = `<label for="${id}">${esc(c.label)}${c.requis ? ' <span class="required">*</span>' : ''}</label>`;
    let ctl;
    if (c.type === 'select') ctl = `<select class="form-control" id="${id}" onchange="Attestations.saisir('${cle}', this.value)">${c.options.map(([k, l]) => `<option value="${esc(k)}" ${String(v) === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    else if (c.type === 'classe') ctl = `<input class="form-control" id="${id}" list="att-classes" value="${esc(v)}" autocomplete="off" oninput="Attestations.saisir('${cle}', this.value)" placeholder="Ex : ${esc(DB.getClasses().slice(-1)[0]?.nom || '6ème Année')}">`;
    else ctl = `<input class="form-control" id="${id}" type="${c.type === 'date' ? 'date' : 'text'}" value="${esc(v)}" autocomplete="off" ${c.placeholder ? `placeholder="${esc(c.placeholder)}"` : ''} oninput="Attestations.saisir('${cle}', this.value)">`;
    return `<div class="form-group ${c.large ? 'form-full' : ''}" data-champ="${cle}">${lib}${ctl}<span class="att-err" id="err-${cle}"></span>${c.hint ? `<span class="form-hint">${esc(c.hint)}</span>` : ''}</div>`;
  }
  const listeClasses = () => `<datalist id="att-classes">${[...new Set(DB.getClasses().map(c => c.nom))].map(n => `<option value="${esc(n)}">`).join('')}</datalist>`;
  const selecteurSignataire = d => {
    const e = DB.getEcole(), m = { ...DB.defaultModele(), ...(e.modele || {}) };
    return `<div class="form-group form-full"><label>Signataire</label>
      <select class="form-control" onchange="Attestations.choisirSignataire(this.value)">
        <option value="">Choisir un responsable de l'établissement…</option>
        ${e.directeur_etudes ? `<option value="etudes">${esc(m.fonction_1)} — ${esc(e.directeur_etudes)}</option>` : ''}
        ${e.directeur_general ? `<option value="general">${esc(m.fonction_2)} — ${esc(e.directeur_general)}</option>` : ''}
        <option value="autre">Autre (saisir ci-dessous)</option></select>
      <span class="form-hint">Les responsables viennent de Paramétrage → École. Le nom et la fonction restent modifiables.</span></div>`;
  };
  const blocSignature = d => `<div class="form-section-title">Délivrance et signature</div><div class="form-grid form-grid-2">
      ${champ('date_delivrance', d.date_delivrance)}${champ('lieu_delivrance', d.lieu_delivrance)}${selecteurSignataire(d)}
      ${champ('signataire_nom', d.signataire_nom)}${champ('signataire_fonction', d.signataire_fonction)}</div>`;

  /* ── mode manuel ── */
  function formManuel() {
    const t = T(), d = S().champs, c = k => t.manuel.includes(k);
    return `${listeClasses()}
      <h3 class="att-h"><i class="fas fa-pen"></i> Élève non enregistré</h3>
      <div class="form-section-title">Identité</div>
      <div class="form-grid form-grid-2">${['prenom', 'nom', 'sexe', 'date_naissance', 'lieu_naissance', 'nom_pere', 'nom_mere', 'matricule'].map(k => champ(k, d[k])).join('')}</div>
      <div class="form-section-title">${_type === 'certificat' ? 'Scolarité' : 'Niveau attesté'}</div>
      <div class="form-grid form-grid-2">
        ${c('classe') ? champ('classe', d.classe) : champ('niveau', d.niveau)}${champ('annee', d.annee)}
        ${c('debut') ? champ('debut', d.debut) + champ('fin', d.fin) : ''}
        ${c('etablissement') ? champ('etablissement', d.etablissement, { large: true }) : ''}</div>
      ${blocSignature(d)}
      <div class="att-actions">
        <button class="btn btn-primary" onclick="Attestations.generer()"><i class="fas fa-file-alt"></i> Générer le document</button>
        <button class="btn btn-secondary" onclick="Attestations.confirmerEnregistrement()" title="Ajoute l'élève à la base de données (avec confirmation), puis génère le document"><i class="fas fa-user-plus"></i> Enregistrer l'élève puis générer</button>
      </div>
      <p class="form-hint" style="margin-top:.5rem">« Générer » ne crée aucun élève dans l'application. L'enregistrement n'a lieu que si vous le demandez et le confirmez.</p>`;
  }

  /* ── mode automatique ── */
  function formAuto() {
    const s = S(), e = s.eleve ? DB.getEleveById(s.eleve) : null;
    if (!e) return `<h3 class="att-h"><i class="fas fa-search"></i> Rechercher un élève enregistré</h3>
      <div class="search-box" style="max-width:none"><i class="fas fa-search"></i>
        <input type="text" id="att-q" placeholder="Nom, prénom, matricule ou classe…" value="${esc(s.q)}" oninput="Attestations.rechercher(this.value)" autocomplete="off"></div>
      <div id="att-res" style="margin-top:.75rem"></div>`;
    return `${listeClasses()}
      <h3 class="att-h"><i class="fas fa-user-check"></i> Élève sélectionné</h3>
      <div class="alert alert-info" style="align-items:center">${App.avatar(e, 44)}
        <div style="flex:1"><strong>${esc(e.prenom)} ${esc(String(e.nom).toUpperCase())}</strong> — <span class="att-mat">${esc(e.matricule)}</span><br>
          <small>${e.sexe === 'F' ? 'Fille' : 'Garçon'}${e.date_naissance ? ' · né(e) le ' + dateLongue(e.date_naissance) : ''}${e.lieu_naissance ? ' à ' + esc(e.lieu_naissance) : ''}</small></div>
        <button class="btn btn-sm btn-secondary" onclick="Attestations.changerEleve()">Changer</button></div>
      ${blocInscriptionAuto(e)}
      <details class="att-det" ${infosManquantes(e) ? 'open' : ''}><summary><i class="fas fa-id-card"></i> Informations de l'élève reprises automatiquement ${infosManquantes(e) ? '<span class="badge badge-orange">à compléter</span>' : ''}</summary>
        <p class="form-hint">Pré-remplies depuis la fiche de l'élève ; modifiables pour ce document seulement (la fiche n'est pas changée).${e.nom_parent && !e.nom_pere && !e.nom_mere ? ` Parent / tuteur enregistré : <b>${esc(e.nom_parent)}</b> — précisez s'il s'agit du père ou de la mère.` : ''}</p>
        <div class="form-grid form-grid-2">${['date_naissance', 'lieu_naissance', 'nom_pere', 'nom_mere'].map(k => champ(k, s.champs[k])).join('')}</div></details>
      ${blocSignature(s.champs)}
      <div class="att-actions"><button class="btn btn-primary" onclick="Attestations.generer()"><i class="fas fa-file-alt"></i> Générer le document</button></div>`;
  }
  const infosManquantes = e => !e.date_naissance || !e.lieu_naissance;

  function blocInscriptionAuto(e) {
    const s = S(), t = T(), insc = DB.getInscriptions({ id_eleve: e.id }).sort((a, b) => b.id_annee - a.id_annee);
    const annees = insc.map(i => DB.getAnneeById(i.id_annee)?.annee).filter(Boolean);
    if (!insc.length) return `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Cet élève n'a <strong>aucune inscription</strong> enregistrée : rien ne permet d'attester sa fréquentation. Inscrivez-le d'abord, ou utilisez le mode <b>Manuel</b>.</div></div>`;
    const cur = insc.find(i => DB.getAnneeById(i.id_annee)?.annee === s.champs.annee) || insc[0];
    const cl = DB.getClasseById(cur.id_classe);
    const diff = _type === 'attestation' && s.champs.niveau && cl && norm(s.champs.niveau) !== norm(cl.nom);
    return `<div class="form-section-title">${_type === 'certificat' ? 'Scolarité' : 'Niveau attesté'}</div>
      <div class="form-grid form-grid-2">
        <div class="form-group"><label>Année scolaire <span class="required">*</span></label>
          <select class="form-control" id="att-annee" onchange="Attestations.choisirAnnee(this.value)">${annees.map(a => `<option ${a === s.champs.annee ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
          <span class="form-hint">Statut d'inscription : <b>${esc(cur.statut)}</b>${cl ? ' · classe ' + esc(cl.nom) : ''}</span></div>
        ${_type === 'certificat' ? champ('classe', s.champs.classe) : champ('niveau', s.champs.niveau)}
        ${t.auto.includes('debut') ? champ('debut', s.champs.debut) + champ('fin', s.champs.fin) : ''}
      </div>
      ${diff ? `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div>Le niveau saisi (« ${esc(s.champs.niveau)} ») diffère de la classe enregistrée pour cette année (« ${esc(cl.nom)} »). Vérifiez avant de délivrer l'attestation.</div></div>` : ''}`;
  }

  /* ── recherche d'élève ── */
  function indexEleves() {
    return DB.getEleves().map(e => {
      const insc = DB.getInscriptions({ id_eleve: e.id }).sort((a, b) => b.id_annee - a.id_annee);
      const classes = insc.map(i => DB.getClasseById(i.id_classe)?.nom).filter(Boolean);
      return { e, insc: insc[0], classe: classes[0], an: insc[0] && DB.getAnneeById(insc[0].id_annee)?.annee,
        hay: norm([e.prenom, e.nom, e.nom + ' ' + e.prenom, e.matricule, e.telephone_parent, ...classes].join(' ')) };
    });
  }
  function rechercher(v) { S().q = v; S().page = 1; resultatsRecherche(); }
  function resultatsRecherche() {
    const box = document.getElementById('att-res'); if (!box) return;
    const mots = norm(S().q).split(' ').filter(Boolean);
    let l = indexEleves().filter(x => mots.every(m => x.hay.includes(m)));
    l.sort((a, b) => (a.e.nom + a.e.prenom).localeCompare(b.e.nom + b.e.prenom, 'fr'));
    const pg = App.paginate(l, S().page, 6);
    box.innerHTML = pg.total ? `<div class="table-container" style="margin:0"><table><thead><tr><th>Matricule</th><th>Élève</th><th>Dernière classe</th><th></th></tr></thead><tbody>
      ${pg.items.map(x => `<tr style="cursor:pointer" onclick="Attestations.choisirEleve(${x.e.id})">
        <td><span class="att-mat">${esc(x.e.matricule)}</span></td>
        <td><div style="display:flex;align-items:center;gap:.6rem">${App.avatar(x.e, 32)}<div><strong>${esc(x.e.prenom)} ${esc(String(x.e.nom).toUpperCase())}</strong><br><small style="color:var(--text-muted)">${x.e.sexe === 'F' ? 'Fille' : 'Garçon'}${x.e.date_naissance ? ' · ' + dateLongue(x.e.date_naissance) : ''}${x.e.actif === 0 ? ' · archivé' : ''}</small></div></div></td>
        <td>${x.classe ? `${esc(x.classe)} <small style="color:var(--text-muted)">${esc(x.an || '')}</small>` : '<span class="badge badge-gray">non inscrit</span>'}</td>
        <td><button class="btn btn-sm btn-primary">Sélectionner</button></td></tr>`).join('')}</tbody></table>
      <div class="table-footer"><span>${pg.total} élève(s)</span>${App.buildPagination(pg.page, pg.pages, 'Attestations.page')}</div></div>`
      : '<p style="color:var(--text-muted);padding:.5rem">Aucun élève ne correspond. Utilisez le mode <b>Manuel</b> pour un élève non enregistré.</p>';
  }
  const page = p => { S().page = p; resultatsRecherche(); };

  function choisirEleve(id) {
    const s = S(), e = DB.getEleveById(id); if (!e) return;
    s.eleve = id;
    const insc = DB.getInscriptions({ id_eleve: id }).sort((a, b) => b.id_annee - a.id_annee);
    const active = DB.getAnneeVue(), cur = insc.find(i => i.id_annee === active?.id) || insc[0];
    const annee = cur ? DB.getAnneeById(cur.id_annee)?.annee : (active?.annee || '');
    const cl = cur ? DB.getClasseById(cur.id_classe)?.nom || '' : '';
    s.champs = { ...defauts(), annee, classe: cl, niveau: cl, date_naissance: e.date_naissance || '', lieu_naissance: e.lieu_naissance || '', nom_pere: e.nom_pere || '', nom_mere: e.nom_mere || '' };
    s.erreurs = {}; dessiner();
  }
  function changerEleve() { const s = S(); s.eleve = null; s.erreurs = {}; dessiner(); }
  function choisirAnnee(a) {
    const s = S(); s.champs.annee = a;
    const an = DB.getAnnees().find(x => x.annee === a), i = an && DB.getInscriptionEleve(s.eleve, an.id), cl = i && DB.getClasseById(i.id_classe)?.nom;
    if (cl) { s.champs.classe = cl; s.champs.niveau = cl; }
    dessiner();
  }
  function mode(m) { const s = S(); s.vue = 'formulaire'; if (s.mode !== m || true) { s.mode = m; s.erreurs = {}; if (m === 'manuel') s.eleve = null; dessiner(); } }
  function saisir(cle, v) { S().champs[cle] = v; if (S().erreurs[cle]) { delete S().erreurs[cle]; const el = document.getElementById('err-' + cle); if (el) el.textContent = ''; } }
  function choisirSignataire(k) {
    if (!k) return;
    const e = DB.getEcole(), m = { ...DB.defaultModele(), ...(e.modele || {}) }, s = S();
    if (k === 'etudes') { s.champs.signataire_nom = e.directeur_etudes || ''; s.champs.signataire_fonction = m.fonction_1; }
    else if (k === 'general') { s.champs.signataire_nom = e.directeur_general || ''; s.champs.signataire_fonction = m.fonction_2; }
    else { s.champs.signataire_nom = ''; s.champs.signataire_fonction = ''; }
    dessiner();
  }

  /* ════════════════════════════════
     VALIDATION
  ════════════════════════════════ */
  function valider() {
    const t = T(), s = S(), d = s.champs, err = {};
    const liste = s.mode === 'auto' ? t.auto : t.manuel;
    const requis = new Set([...liste.filter(k => CHAMPS[k].requis), ...(s.mode === 'manuel' ? t.identiteObligatoire : [])]);
    if (s.mode === 'auto' && !s.eleve) return { ok: false, err: { _: 'Sélectionnez d\'abord un élève.' } };
    requis.forEach(k => { if (!String(d[k] ?? '').trim()) err[k] = 'Champ obligatoire.'; });
    liste.forEach(k => { const c = CHAMPS[k]; if (c.motif && d[k] && !c.motif.test(String(d[k]).trim())) err[k] = c.erreur; });
    if (d.date_naissance && d.date_naissance > aujourdhui()) err.date_naissance = 'La date de naissance est dans le futur.';
    if (d.debut && d.fin && d.fin < d.debut) err.fin = 'La fin précède le début.';
    if (s.mode === 'auto') {                                  // il faut une inscription pour attester d'une fréquentation
      const an = DB.getAnnees().find(a => a.annee === String(d.annee).trim());
      if (!an || !DB.getInscriptionEleve(s.eleve, an.id)) err.annee = 'Aucune inscription de cet élève pour cette année : impossible d\'attester de sa fréquentation.';
    }
    return { ok: !Object.keys(err).length, err };
  }
  function afficherErreurs() {
    Object.entries(S().erreurs || {}).forEach(([k, m]) => { const el = document.getElementById('err-' + k); if (el) el.textContent = m; document.getElementById('att-' + k)?.classList.add('invalid'); });
  }

  /** Données complètes du document (champs + statut réel d'inscription) */
  function donnees() {
    const s = S(), d = { ...s.champs };
    d.annee = String(d.annee || '').trim();
    if (s.mode === 'auto') {
      const e = DB.getEleveById(s.eleve), an = DB.getAnnees().find(a => a.annee === d.annee), i = an && DB.getInscriptionEleve(s.eleve, an.id);
      Object.assign(d, { prenom: e.prenom, nom: e.nom, sexe: e.sexe || '', matricule: e.matricule || '', statut: i?.statut || null });
    } else d.statut = null;
    d.etablissement = d.etablissement || DB.getEcole().nom || '';
    return d;
  }

  /* ════════════════════════════════
     DOCUMENT (HTML A4 portrait) — rendu commun
  ════════════════════════════════ */
  const CSS = `
    .att { position: relative; box-sizing: border-box; width: 190mm; height: 275mm; margin: 0 auto; padding: 10mm 12mm 9mm; background: #fff; color: #111;
      font-family: 'Times New Roman', Georgia, serif; display: flex; flex-direction: column; overflow: hidden; --att-t: #1a3a6b; --att-b: #1a3a6b; page-break-inside: avoid; break-inside: avoid; }
    .att::before { content: ''; position: absolute; inset: 0; border: 1.6mm solid var(--att-b); pointer-events: none; }
    .att::after { content: ''; position: absolute; inset: 2.8mm; border: .4mm solid var(--att-b); pointer-events: none; }
    .att .att-coin { position: absolute; width: 7mm; height: 7mm; border: .5mm solid var(--att-b); background: #fff; transform: rotate(45deg); z-index: 2; }
    .att .att-coin.a { left: -1.6mm; top: -1.6mm; } .att .att-coin.b { right: -1.6mm; top: -1.6mm; } .att .att-coin.c { left: -1.6mm; bottom: -1.6mm; } .att .att-coin.d { right: -1.6mm; bottom: -1.6mm; }
    .att .att-wm { position: absolute; left: 50%; top: 54%; width: 120mm; transform: translate(-50%, -50%); opacity: .06; z-index: 0; pointer-events: none; }
    .att > * { position: relative; z-index: 1; } .att > .att-coin, .att > .att-wm { position: absolute; }
    .att table { border-collapse: collapse; } .att .att-hd { width: 100%; }
    .att .att-hd td { vertical-align: top; padding: 0; }
    .att .att-mini { font-size: 10.5px; font-weight: 700; line-height: 1.4; text-transform: uppercase; }
    .att .att-ctr { text-align: center; }
    .att .att-e1 { font-size: 14px; font-weight: 900; letter-spacing: 1.5px; text-transform: uppercase; line-height: 1.1; }
    .att .att-e2 { font-size: 20px; font-weight: 900; letter-spacing: .5px; text-transform: uppercase; line-height: 1.1; white-space: nowrap; }
    .att .att-e2 .ini { color: #c00000; }
    .att .att-logo { height: 30mm; margin: 3mm auto 0; display: block; }
    .att .att-sigle { font: 900 26px Arial, sans-serif; margin-top: 4mm; }
    .att .att-flag { display: flex; width: 26mm; height: 16mm; margin-left: auto; } .att .att-flag i { flex: 1; }
    .att .att-flag-img { display: block; width: 32mm; margin-left: auto; }
    .att .att-pays { text-align: right; font-weight: 800; font-size: 11px; text-transform: uppercase; margin-top: 2mm; }
    .att .att-devise { text-align: right; font-style: italic; font-size: 10.5px; }
    .att .att-ref { text-align: right; font: 600 10px Arial, sans-serif; color: #444; margin-top: 3mm; }
    .att .att-titre { margin: 9mm auto 0; padding: 3.2mm 12mm; border: 1.1mm double var(--att-t); color: var(--att-t); font-size: 25px; font-weight: 900; letter-spacing: 2.5px; text-align: center; text-transform: uppercase; }
    .att .att-corps { margin: 12mm 4mm 0; font-size: 16.5px; line-height: 2.05; text-align: justify; }
    .att .att-corps p { margin: 0 0 5mm; }
    .att .att-nom { font-size: 19px; color: #000; }
    .att .att-matricule { margin-top: 2mm; font-size: 16px; }
    .att .att-cloture { margin-top: 8mm; }
    .att .att-bas { margin-top: auto; display: flex; justify-content: space-between; align-items: flex-start; gap: 10mm; font-size: 14.5px; padding: 0 3mm 3mm; }
    .att .att-lieu { padding-top: 2mm; } .att .att-sig { text-align: center; min-width: 70mm; }
    .att .att-fonction { font-weight: 900; text-transform: uppercase; }
    .att .att-espace { height: 30mm; display: flex; align-items: flex-end; justify-content: center; color: #777; font: italic 10px Arial, sans-serif; }
    .rep .page.att { padding: 10mm 12mm 9mm; }
    .att .att-signom { font-weight: 800; border-top: .3mm dotted #000; padding-top: 1.5mm; }`;

  /** HTML du document pour des données validées */
  function documentHTML(d, ref) {
    const t = T(), e = DB.getEcole(), h = Docs.infoEntete(e), md = h.modele, txt = t.texte(d, e);
    const couleurT = md.couleur_titre || '#1a3a6b', couleurB = md.couleur_bordure || '#1a3a6b';
    const drapeau = h.drapeauImg ? h.drapeauImg.replace('class="flag-img"', 'class="att-flag-img"') : (md.afficher_drapeau && Array.isArray(md.drapeau) ? `<div class="att-flag">${md.drapeau.map(c => `<i style="background:${esc(c)}"></i>`).join('')}</div>` : '');
    return `<div class="page att" style="--att-t:${esc(couleurT)};--att-b:${esc(couleurB)}">
      <span class="att-coin a"></span><span class="att-coin b"></span><span class="att-coin c"></span><span class="att-coin d"></span>
      ${e.logo && md.filigrane ? `<img class="att-wm" src="${e.logo}" alt="">` : ''}
      <table class="att-hd"><tr>
        <td style="width:29%"><div class="att-mini">${h.gauche.map(esc).join('<br>')}</div></td>
        <td class="att-ctr">${h.ligne1 ? `<div class="att-e1">${esc(h.ligne1)}</div>` : ''}<div class="att-e2">${h.ligne2Html}</div>
          ${e.logo ? `<img class="att-logo" src="${e.logo}" alt="">` : `<div class="att-sigle">${esc(e.sigle || '')}</div>`}</td>
        <td style="width:27%">${drapeau}${!h.drapeauImg && md.pays_court ? `<div class="att-pays">${esc(md.republique || md.pays_court)}</div>` : ''}${md.devise_pays ? `<div class="att-devise">${esc(md.devise_pays)}</div>` : ''}
          ${ref ? `<div class="att-ref">Réf. : ${esc(ref)}</div>` : ''}</td></tr></table>
      <div class="att-titre">${esc(t.titre)}</div>
      <div class="att-corps">
        <p>${txt.intro}</p>
        ${txt.corps.map(c => `<p>${c}</p>`).join('')}
        ${d.matricule ? `<p class="att-matricule"><b>Matricule :</b> ${esc(d.matricule)}</p>` : ''}
        <p class="att-cloture">${esc(txt.cloture)}</p>
      </div>
      <div class="att-bas">
        <div class="att-lieu">Fait à <b>${esc(d.lieu_delivrance)}</b>, le <b>${esc(dateLongue(d.date_delivrance))}</b></div>
        <div class="att-sig"><div class="att-fonction">${esc(d.signataire_fonction)}</div><div class="att-espace">Signature et cachet</div><div class="att-signom">${esc(d.signataire_nom)}</div></div>
      </div>
    </div>`;
  }

  /* ════════════════════════════════
     GÉNÉRATION, APERÇU, SORTIES, HISTORIQUE
  ════════════════════════════════ */
  function generer() {
    const s = S(), r = valider();
    s.erreurs = r.err;
    if (!r.ok) {
      if (r.err._) App.toast('error', 'Sélection requise', r.err._);
      else App.toast('error', 'Formulaire incomplet', Object.values(r.err)[0]);
      dessiner(); document.querySelector('.att-err:not(:empty)')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return false;
    }
    const d = donnees();
    const rec = DB.ajouterDocumentDelivre({ type: _type, mode: s.mode, id_eleve: s.mode === 'auto' ? s.eleve : (s.enregistre || null), donnees: d, par: App.user ? { id: App.user.id, nom: [App.user.prenom, App.user.nom].filter(Boolean).join(' ') } : null });
    s.ref = rec.ref; s.vue = 'apercu'; s.donnees = d;
    App.logAction('CREATE', 'DOCUMENT', `${T().menu} ${rec.ref} — ${nomComplet(d)}`);
    dessiner(); return true;
  }

  function dessinerApercu() {
    const s = S(), d = s.donnees, t = T();
    document.getElementById('att-body').innerHTML = `
      <div class="card att-barre">
        <div><div class="card-title"><i class="fas fa-eye"></i> Aperçu — ${esc(t.menu)}</div>
          <div class="card-subtitle">${esc(nomComplet(d))} · Réf. ${esc(s.ref || '')} · format A4 portrait</div></div>
        <div class="att-btns">
          <button class="btn btn-secondary" onclick="Attestations.modifier()"><i class="fas fa-edit"></i> Modifier</button>
          <button class="btn btn-danger" onclick="Attestations.pdf()"><i class="fas fa-file-pdf"></i> Télécharger en PDF</button>
          <button class="btn btn-success" onclick="Attestations.imprimer()"><i class="fas fa-print"></i> Imprimer</button>
          ${s.mode === 'manuel' && !s.enregistre ? `<button class="btn btn-outline" onclick="Attestations.confirmerEnregistrement(true)"><i class="fas fa-user-plus"></i> Enregistrer l'élève</button>` : ''}
        </div></div>
      <style>${CSS}</style>
      <div class="att-apercu" id="att-apercu"><div class="att-zoom" id="att-zoom">${documentHTML(d, s.ref)}</div></div>`;
    ajusterApercu();
  }
  /** Adapte l'aperçu à la largeur disponible (écrans étroits) sans déformer la page */
  function ajusterApercu() {
    const wrap = document.getElementById('att-apercu'), z = document.getElementById('att-zoom'); if (!wrap || !z) return;
    const pageW = 190 * 96 / 25.4 + 4, k = Math.min(1, (wrap.clientWidth - 16) / pageW);
    z.style.transform = k < 1 ? `scale(${k})` : ''; z.style.transformOrigin = 'top center';
    wrap.style.height = k < 1 ? Math.round(z.firstElementChild.offsetHeight * k + 24) + 'px' : '';
  }
  window.addEventListener('resize', () => { if (document.getElementById('att-apercu')) ajusterApercu(); });
  function modifier() { S().vue = 'formulaire'; dessiner(); }

  const nomFichier = d => `${T().menu}_${nomComplet(d)}`.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\-]+/g, '_');
  const imprimer = () => { if (!App.autoriser('documents.imprimer')) return; const s = S(); Docs.imprimer(`${T().menu} — ${nomComplet(s.donnees)}`, `<div class="rep">${documentHTML(s.donnees, s.ref)}</div>`, CSS + ' @page { size: A4 portrait; margin: 10mm; } .rep{padding:0} .att{margin:0 auto}', { landscape: false }); };
  const pdf = () => { if (!App.autoriser('documents.imprimer')) return; const s = S(); return Docs.exporterPDF(nomFichier(s.donnees), documentHTML(s.donnees, s.ref), CSS, { landscape: false }); };

  /* ── enregistrement explicite de l'élève (mode manuel) ── */
  function confirmerEnregistrement(apresGeneration) {
    const s = S(), d = s.champs;
    const manques = []; if (!String(d.prenom || '').trim()) manques.push('prénom'); if (!String(d.nom || '').trim()) manques.push('nom');
    if (manques.length) { App.toast('error', 'Identité incomplète', 'Renseignez le ' + manques.join(' et le ') + ' avant d\'enregistrer l\'élève.'); return; }
    App.openModal('Enregistrer l\'élève dans l\'application ?', `
      <div class="alert alert-info"><i class="fas fa-info-circle"></i><div>Cette action <strong>crée une fiche élève</strong> dans la base de données de l'établissement. Elle n'est jamais faite automatiquement.</div></div>
      <p><b>${esc(nomComplet(d))}</b>${d.date_naissance ? ' — né(e) le ' + esc(dateLongue(d.date_naissance)) : ''}${d.lieu_naissance ? ' à ' + esc(d.lieu_naissance) : ''}</p>
      <div class="form-group"><label>Sexe <span class="required">*</span> (obligatoire pour la fiche élève)</label>
        <select class="form-control" id="att-sexe-save"><option value="">— Choisir —</option><option value="M" ${d.sexe === 'M' ? 'selected' : ''}>Garçon</option><option value="F" ${d.sexe === 'F' ? 'selected' : ''}>Fille</option></select></div>
      <p class="form-hint">${d.matricule ? 'Matricule saisi : ' + esc(d.matricule) : 'Aucun matricule saisi : un matricule sera attribué automatiquement et reporté sur le document.'}</p>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-primary" onclick="Attestations.enregistrerEleve(${apresGeneration ? 'true' : 'false'})"><i class="fas fa-user-plus"></i> Confirmer et enregistrer</button>`);
  }
  function enregistrerEleve(apresGeneration) {
    const s = S(), d = s.champs, sexe = document.getElementById('att-sexe-save')?.value;
    if (!sexe) { App.toast('error', 'Sexe requis', 'Choisissez le sexe pour créer la fiche élève.'); return; }
    try {
      const el = DB.createEleve({ prenom: d.prenom.trim(), nom: d.nom.trim(), sexe, date_naissance: d.date_naissance || null, lieu_naissance: d.lieu_naissance || null,
        nom_pere: d.nom_pere || null, nom_mere: d.nom_mere || null, matricule: (d.matricule || '').trim() || null,
        nom_parent: d.nom_pere || d.nom_mere || null });
      d.sexe = sexe; d.matricule = el.matricule; s.enregistre = el.id;
      App.logAction('CREATE', 'ELEVE', `Élève enregistré depuis ${T().menu} : ${nomComplet(d)} (${el.matricule})`);
      App.closeModal();
      App.toast('success', 'Élève enregistré', `Matricule : ${el.matricule}. Pensez à l'inscrire dans une classe (Scolarité → Inscriptions).`, 6000);
      if (apresGeneration && s.donnees) { s.donnees.matricule = el.matricule; s.donnees.sexe = sexe; dessiner(); } else generer();
    } catch (err) { App.toast('error', 'Enregistrement impossible', err.message, 7000); }
  }

  /* ── historique et régénération ── */
  function historique() {
    const l = DB.getDocumentsDelivres().filter(x => x.type === _type).slice(-8).reverse();
    return `<h3 class="att-h"><i class="fas fa-history"></i> Documents déjà produits</h3>
      ${l.length ? `<ul class="att-liste">${l.map(x => `<li><div><b>${esc(nomComplet(x.donnees))}</b><br><small>${esc(x.ref)} · ${esc(x.donnees.annee || '')} · ${new Date(x.date).toLocaleDateString('fr-FR')}</small></div>
        <button class="btn btn-sm btn-secondary" title="Régénérer ce document" onclick="Attestations.regenerer(${x.id})"><i class="fas fa-redo"></i></button></li>`).join('')}</ul>`
        : '<p style="color:var(--text-muted);font-size:.85rem">Aucun document produit pour le moment.</p>'}`;
  }
  function regenerer(id) {
    const x = DB.getDocumentsDelivres().find(r => r.id === +id); if (!x) return;
    _type = x.type; const s = S();
    s.mode = x.mode; s.eleve = x.mode === 'auto' ? x.id_eleve : null; s.champs = { ...x.donnees }; s.donnees = { ...x.donnees }; s.ref = x.ref; s.vue = 'apercu';
    render(x.type);
  }

  return { render, mode, saisir, rechercher, page, choisirEleve, changerEleve, choisirAnnee, choisirSignataire, generer, modifier, imprimer, pdf,
    confirmerEnregistrement, enregistrerEleve, regenerer, valider, documentHTML, CSS, TYPES, _etat, _setType: t => { _type = t; } };
})();

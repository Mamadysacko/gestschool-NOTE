/* ═══════════════════════════════════════════════════════════
   CENTRE D'AIDE — recherche intelligente, fiches détaillées, prérequis vérifiés en direct, accès direct

   • Le contenu vient d'un catalogue unique (AideData) ; ce module n'invente rien.
   • Recherche : langage naturel (mots vides retirés), accents ignorés, racines des mots, synonymes,
     pondération titre > mots-clés > questions > résumé > étapes. Suggestions à la frappe, recherches récentes, questions fréquentes.
   • Permissions : les droits viennent de la matrice des rôles (Administration.peut). Un module interdit n'est jamais proposé en accès direct.
   • Routes : chaque fiche est contrôlée contre le menu réel ; une fiche sans route valide n'affiche pas de bouton d'accès.
═══════════════════════════════════════════════════════════ */

const Aide = (() => {

  const esc = App.esc;
  const RECENT_KEY = 'ibk_aide_recent';
  let _view = { type: 'home', q: '', cat: '', id: '' };
  let _timer = null, _sugg = [], _suggIdx = -1;

  /* ════════════════════════════════
     MOTEUR DE RECHERCHE
  ════════════════════════════════ */
  const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  const STOP = new Set(('comment ou quel quels quelle quelles sont est les des une un le la l de du d et en pour je on peut peux faire dois dans a au aux mon ma mes ce cette que qui quoi y il elle nous vous se sur par avec puis veux voudrais besoin il-faut faut ai suis etre avoir c qu s n m t j').split(' '));
  const SUFFIXES = ['ations', 'ation', 'ements', 'ement', 'ions', 'ion', 'ees', 'ee', 'es', 'er', 'ez', 's', 'x', 'e'];
  const stem = w => { if (w.length <= 4) return w; for (const s of SUFFIXES) if (w.endsWith(s) && w.length - s.length >= 4) return w.slice(0, -s.length); return w; };
  const tokens = s => norm(s).split(' ').filter(w => w && !STOP.has(w)).map(stem);

  /** Synonymes : un mot de la question → mots équivalents recherchés dans le catalogue */
  const SYN = {
    inscrire: ['inscription'], inscrit: ['inscription'], ajouter: ['creer', 'nouveau', 'nouvelle'], ajout: ['creer', 'nouveau'], creer: ['nouveau', 'ajouter'],
    enregistrer: ['saisir', 'creer', 'ajouter'], saisie: ['saisir', 'notes'], saisir: ['notes'], calculer: ['moyenne', 'calcul'], calcul: ['moyenne'],
    supprimer: ['archiver', 'retirer'], effacer: ['supprimer', 'archiver'], retirer: ['supprimer'], modifier: ['changer', 'corriger'], changer: ['modifier'], corriger: ['modifier'],
    imprimer: ['impression', 'pdf'], telecharger: ['pdf', 'export', 'exporter'], exporter: ['export', 'csv', 'excel'], sauvegarder: ['sauvegarde', 'backup'],
    prof: ['enseignant'], professeur: ['enseignant'], instituteur: ['enseignant'], maitre: ['enseignant'], redoubler: ['redoublement'], redoublant: ['redoublement'],
    promotion: ['passage'], monter: ['passage'], ecole: ['etablissement'], trimestre: ['periode'], semestre: ['periode'], mot: ['mot de passe'], matiere: ['discipline'],
    prerequis: ['condition', 'avant'], droit: ['role', 'permission'], droits: ['role', 'permission'], resultat: ['bulletin', 'moyenne'], rang: ['classement'], meilleur: ['palmares', 'top']
  };

  let _index = null;
  function indexer() {
    if (_index) return _index;
    const set = t => new Set(tokens(t));
    _index = AideData.FICHES.map(f => ({
      f, titre: set(f.titre), mots: set((f.motsCles || []).join(' ')), quest: set((f.questions || []).join(' ')), resume: set(f.resume),
      texte: set([f.chemin, ...(f.etapes || []), ...(f.erreurs || []).map(e => e.probleme + ' ' + e.solution), f.resultat || ''].join(' ')),
      normTitre: norm(f.titre), normMots: (f.motsCles || []).map(norm), normQuest: (f.questions || []).map(norm),
      cat: norm((AideData.CATEGORIES.find(c => c.id === f.categorie) || {}).titre)
    }));
    return _index;
  }
  const trouve = (set, t) => set.has(t) || (t.length >= 3 && [...set].some(x => x.startsWith(t) || (x.length >= 4 && t.startsWith(x))));

  /** Retourne les fiches triées par pertinence : [{ f, score }] */
  function chercher(q) {
    const brut = norm(q);
    const toks = [...new Set(tokens(q))];
    if (!toks.length) return [];
    const synToks = new Set();
    norm(q).split(' ').forEach(w => (SYN[w] || SYN[stem(w)] || []).forEach(s => tokens(s).forEach(x => { if (!toks.includes(x)) synToks.add(x); })));
    const phrase = toks.length > 1 ? tokens(q).join(' ') : '';
    const out = [];
    indexer().forEach(ix => {
      let score = 0, hits = 0;
      const poids = (t, k) => { let s = 0;
        if (trouve(ix.titre, t)) s += 6; if (trouve(ix.mots, t)) s += 5; if (trouve(ix.quest, t)) s += 3; if (trouve(ix.resume, t)) s += 2; if (trouve(ix.texte, t)) s += 1;
        if (ix.cat && ix.cat.split(' ').some(x => stem(x) === t)) s += 3;
        return s * k; };
      toks.forEach(t => { const s = poids(t, 1); if (s) { score += s; hits++; } });
      synToks.forEach(t => { score += poids(t, .5); });
      if (!score) return;
      score += (hits / toks.length) * 6;                                           // couverture de la question
      if (brut.length > 2 && (ix.normTitre.includes(brut) || ix.normMots.some(m => m.includes(brut)) || ix.normQuest.some(m => m.includes(brut)))) score += 10;
      if (phrase && ix.normQuest.some(m => tokens(m).join(' ').includes(phrase))) score += 6;
      out.push({ f: ix.f, score });
    });
    return out.sort((a, b) => b.score - a.score);
  }

  /** Fonctions que l'application n'a pas (paiements, absences…) : on le dit clairement */
  function absentes(q) {
    const n = ' ' + norm(q) + ' ';
    return AideData.ABSENTES.filter(a => a.termes.some(t => n.includes(' ' + norm(t) + ' ') || n.includes(' ' + norm(t))));
  }

  function surligner(texte, q) {
    let h = esc(texte);
    const ws = [...new Set(norm(q).split(' ').filter(w => w.length >= 3 && !STOP.has(w) && !['amp', 'lt', 'gt', 'quot'].includes(w)))];
    ws.forEach(w => {
      const rx = w.replace(/[a-z]/g, c => ({ a: '[aàâä]', e: '[eéèêë]', i: '[iîï]', o: '[oôö]', u: '[uùûü]', c: '[cç]' }[c] || c));
      h = h.replace(new RegExp('(' + rx + ')(?![^<]*>)', 'gi'), '<mark>$1</mark>');
    });
    return h;
  }

  /* ════════════════════════════════
     PERMISSIONS, ROUTES, PRÉREQUIS
  ════════════════════════════════ */
  function autorise(f) {
    const u = App.user, d = f.droit || { tous: true };
    if (!u) return false;
    if (d.tous) return true;
    if (d.action) return Administration.peut(u.role, d.action);
    if (d.roles) return d.roles.includes(u.role);
    if (d.fn) { try { return !!d.fn(u); } catch { return false; } }
    return false;
  }
  function roleLabels(f) {
    const d = f.droit || { tous: true };
    if (d.tous) return ['Tous les rôles'];
    let l = d.action ? Administration.rolesAutorises(d.action) : d.roles ? d.roles : (d.qui ? d.qui() : []);
    return l.map(Administration.libelleRole);
  }
  const ROUTES_HORS_MENU = new Set(['administration:etablissements']);
  function routeOk(f) {
    const [m, t] = f.route || [];
    if (!m) return false;
    if (m === 'dashboard') return true;
    if (ROUTES_HORS_MENU.has(m + ':' + t)) return true;
    return !!document.querySelector(`.nav-sub-item[data-module="${m}"][data-tab="${t}"]`);
  }
  /** Contrôle de cohérence catalogue ↔ menu (utile en maintenance) : retourne les fiches dont la route est introuvable */
  const fichesInvalides = () => AideData.FICHES.filter(f => !routeOk(f)).map(f => f.id);

  function etatPrerequis(f) {
    return (f.prerequis || []).map(p => {
      let ok = null; if (typeof p.verif === 'function') { try { ok = !!p.verif(); } catch { ok = null; } }
      return { ...p, ok };
    });
  }
  const bloquants = f => etatPrerequis(f).filter(p => p.obligatoire && p.ok === false);

  /** La destination d'un « corriger » est-elle permise à l'utilisateur ? (jamais de lien vers un module interdit) */
  function destinationPermise(route) {
    const f = AideData.FICHES.find(x => x.route.join('/') === route.join('/'));
    return f ? autorise(f) : true;
  }

  /* ════════════════════════════════
     RECHERCHES RÉCENTES
  ════════════════════════════════ */
  const lireRecents = () => { try { const r = JSON.parse(localStorage.getItem(RECENT_KEY)); return Array.isArray(r) ? r.slice(0, 6) : []; } catch { return []; } };
  function noterRecent(q) {
    q = q.trim(); if (q.length < 3) return;
    try { const l = [q, ...lireRecents().filter(x => norm(x) !== norm(q))].slice(0, 6); localStorage.setItem(RECENT_KEY, JSON.stringify(l)); } catch { /* stockage indisponible */ }
  }
  function effacerRecents() { try { localStorage.removeItem(RECENT_KEY); } catch { /* rien */ } renderHome(); }

  /* ════════════════════════════════
     ÉCRANS
  ════════════════════════════════ */
  function render(tab, subtab) {
    if (tab === 'fiche' && AideData.FICHES.some(f => f.id === subtab)) _view = { type: 'fiche', q: _view.q, cat: '', id: subtab };
    else if (tab === 'categorie') _view = { type: 'cat', q: '', cat: subtab, id: '' };
    else if (tab === 'recherche') _view = { type: 'results', q: subtab || '', cat: '', id: '' };
    else _view = { type: 'home', q: '', cat: '', id: '' };
    document.getElementById('page-content').innerHTML = `
      <div class="aide">
        <div class="page-header"><div class="page-header-left">
          <h1><i class="fas fa-life-ring" style="color:var(--accent)"></i> Centre d'aide</h1>
          <p>Trouvez rapidement une fonctionnalité et découvrez comment l'utiliser</p></div></div>
        <div class="aide-search" role="search">
          <i class="fas fa-search aide-search-icon" aria-hidden="true"></i>
          <input id="aide-q" type="search" autocomplete="off" spellcheck="false" placeholder="Ex. : Comment inscrire un élève ? · Où ajouter une matière ? · Prérequis d'un bulletin…"
            aria-label="Rechercher dans l'aide" aria-controls="aide-sugg" aria-autocomplete="list" role="combobox" aria-expanded="false" value="${esc(_view.q)}"
            oninput="Aide.surSaisie(this.value)" onkeydown="Aide.surTouche(event)" onfocus="Aide.surSaisie(this.value, true)">
          <span class="aide-spin" id="aide-spin" aria-hidden="true"></span>
          <button class="aide-clear" id="aide-clear" type="button" aria-label="Effacer" onclick="Aide.effacer()" style="display:none"><i class="fas fa-times"></i></button>
          <div id="aide-sugg" class="aide-sugg" role="listbox" hidden></div>
        </div>
        <div id="aide-body" aria-live="polite"></div>
      </div>`;
    document.getElementById('aide-clear').style.display = _view.q ? '' : 'none';
    if (_view.type === 'fiche') renderFiche(_view.id);
    else if (_view.type === 'cat') renderCategorie(_view.cat);
    else if (_view.type === 'results') renderResultats(_view.q);
    else renderHome();
  }
  const body = () => document.getElementById('aide-body');

  function renderHome() {
    _view.type = 'home';
    const recents = lireRecents();
    const groupes = {};
    AideData.CATEGORIES.forEach(c => { const n = AideData.FICHES.filter(f => f.categorie === c.id).length; if (n) (groupes[c.groupe] = groupes[c.groupe] || []).push({ ...c, n }); });
    body().innerHTML = `
      ${recents.length ? `<section class="aide-bloc"><div class="aide-bloc-t">Recherches récentes <button class="btn btn-sm btn-ghost" onclick="Aide.effacerRecents()">Effacer</button></div>
        <div class="aide-chips">${recents.map(r => `<button class="aide-chip" onclick="Aide.lancer(${esc(JSON.stringify(r)).replace(/"/g, '&quot;')})"><i class="fas fa-history"></i> ${esc(r)}</button>`).join('')}</div></section>` : ''}
      <section class="aide-bloc"><div class="aide-bloc-t">Questions fréquentes</div>
        <div class="aide-faq">${AideData.FAQ.map(x => `<button class="aide-faq-i" onclick="Aide.ouvrir('${x.id}')"><i class="fas fa-circle-question"></i><span>${esc(x.q)}</span><i class="fas fa-chevron-right"></i></button>`).join('')}</div></section>
      <section class="aide-bloc"><div class="aide-bloc-t">Parcourir par module</div>
        ${Object.entries(groupes).map(([g, l]) => `<div class="aide-groupe">${esc(g)}</div>
          <div class="aide-cartes">${l.map(c => `<button class="aide-carte" onclick="Aide.categorie('${c.id}')"><span class="aide-carte-i"><i class="fas ${c.icone}"></i></span>
            <span class="aide-carte-t">${esc(c.titre)}</span><span class="aide-carte-n">${c.n} fiche${c.n > 1 ? 's' : ''}</span></button>`).join('')}</div>`).join('')}</section>`;
  }

  function carteResultat(f, q) {
    const cat = AideData.CATEGORIES.find(c => c.id === f.categorie);
    const ok = autorise(f);
    return `<button class="aide-res" onclick="Aide.ouvrir('${f.id}')">
      <span class="aide-res-i"><i class="fas ${f.icone || cat?.icone || 'fa-circle-info'}"></i></span>
      <span class="aide-res-c">
        <span class="aide-res-t">${surligner(f.titre, q)} ${ok ? '' : '<span class="badge badge-gray" title="Votre rôle n\'a pas accès à ce module"><i class="fas fa-lock"></i> restreint</span>'}</span>
        <span class="aide-res-d">${surligner(f.resume, q)}</span>
        <span class="aide-res-p"><i class="fas fa-route"></i> ${esc(f.chemin)} · <span class="badge badge-blue">${esc(cat?.titre || '')}</span></span></span>
      <i class="fas fa-chevron-right aide-res-go"></i></button>`;
  }

  function renderResultats(q) {
    _view = { type: 'results', q, cat: '', id: '' };
    const res = chercher(q), abs = absentes(q);
    const max = res.length ? res[0].score : 0;
    const pertinents = res.filter(r => r.score >= Math.max(2, max * .25)).slice(0, 12);
    body().innerHTML = `
      ${abs.map(a => `<div class="alert alert-warning"><i class="fas fa-info-circle"></i><div><strong>Fonction non disponible.</strong> ${esc(a.message)}</div></div>`).join('')}
      <div class="aide-nb">${pertinents.length ? `${pertinents.length} résultat${pertinents.length > 1 ? 's' : ''} pour « ${esc(q)} »` : ''}</div>
      ${pertinents.length ? `<div class="aide-liste">${pertinents.map(r => carteResultat(r.f, q)).join('')}</div>`
        : `<div class="empty-state"><div class="empty-state-icon"><i class="fas fa-magnifying-glass"></i></div><h3>Aucun résultat pour « ${esc(q)} »</h3>
            <p>Essayez d'autres mots (ex. « inscription », « notes », « bulletin »), ou parcourez les modules.</p>
            <button class="btn btn-primary" onclick="Aide.effacer()"><i class="fas fa-th-large"></i> Parcourir les modules</button></div>`}`;
  }

  function renderCategorie(id) {
    const cat = AideData.CATEGORIES.find(c => c.id === id);
    _view = { type: 'cat', q: '', cat: id, id: '' };
    const l = AideData.FICHES.filter(f => f.categorie === id);
    body().innerHTML = `<button class="btn btn-sm btn-secondary" onclick="Aide.accueil()"><i class="fas fa-arrow-left"></i> Tous les modules</button>
      <h2 class="aide-h2"><i class="fas ${cat?.icone || 'fa-folder'}"></i> ${esc(cat?.titre || id)}</h2>
      <div class="aide-liste">${l.map(f => carteResultat(f, '')).join('') || '<p style="color:var(--text-muted)">Aucune fiche.</p>'}</div>`;
  }

  function renderFiche(id) {
    const f = AideData.FICHES.find(x => x.id === id);
    if (!f) { renderHome(); return; }
    _view = { type: 'fiche', q: _view.q, cat: '', id };
    const cat = AideData.CATEGORIES.find(c => c.id === f.categorie);
    const ok = autorise(f), route = routeOk(f), pr = etatPrerequis(f), manque = pr.filter(p => p.obligatoire && p.ok === false);
    const u = App.user;
    const chemin = f.chemin.split(' → ').map(x => `<span>${esc(x)}</span>`).join('<i class="fas fa-chevron-right"></i>');
    const icoPr = p => p.ok === true ? '<i class="fas fa-check-circle" style="color:var(--success)"></i>'
      : p.ok === false ? (p.obligatoire ? '<i class="fas fa-times-circle" style="color:var(--danger)"></i>' : '<i class="fas fa-exclamation-circle" style="color:var(--warning)"></i>')
      : '<i class="fas fa-question-circle" style="color:var(--text-muted)"></i>';
    const etat = p => p.ok === true ? 'Fait' : p.ok === false ? (p.obligatoire ? 'À faire' : 'Non fait') : 'À vérifier';

    let acces;
    if (!route) acces = `<div class="alert alert-warning"><i class="fas fa-unlink"></i><div>Cette fonctionnalité n'est pas disponible dans le menu actuel.</div></div>`;
    else if (!ok) acces = `<div class="alert alert-danger"><i class="fas fa-lock"></i><div><strong>Accès non autorisé pour votre rôle (${esc(App.getRoleLabel(u?.role))}).</strong><br>Rôles autorisés : ${roleLabels(f).map(esc).join(', ')}. Demandez à un administrateur de réaliser cette opération ou de modifier votre rôle.${f.droit?.note ? '<br><em>' + esc(f.droit.note) + '</em>' : ''}</div></div>`;
    else acces = `${manque.length ? `<div class="alert alert-warning"><i class="fas fa-exclamation-triangle"></i><div><strong>Avant de continuer, ${manque.length > 1 ? 'il manque ' + manque.length + ' éléments obligatoires' : 'il manque un élément obligatoire'} :</strong>
        <ul style="margin:.4rem 0 0 1.1rem">${manque.map(p => `<li>${esc(p.texte)}</li>`).join('')}</ul></div></div>` : ''}
      <button class="btn btn-primary btn-lg" onclick="Aide.aller('${f.id}')"><i class="fas fa-arrow-up-right-from-square"></i> ${manque.length ? 'Accéder quand même à cette fonctionnalité' : 'Accéder à cette fonctionnalité'}</button>`;

    body().innerHTML = `
      <div class="aide-fiche">
        <div class="aide-fiche-nav"><button class="btn btn-sm btn-secondary" onclick="Aide.retour()"><i class="fas fa-arrow-left"></i> Retour</button>
          <button class="btn btn-sm btn-ghost" onclick="Aide.accueil()"><i class="fas fa-th-large"></i> Tous les modules</button></div>
        <header class="aide-fiche-h"><span class="aide-res-i big"><i class="fas ${f.icone || cat?.icone || 'fa-circle-info'}"></i></span>
          <div><span class="badge badge-blue">${esc(cat?.titre || '')}</span><h2>${esc(f.titre)}</h2><p>${esc(f.resume)}</p></div></header>
        <div class="aide-chemin" aria-label="Chemin d'accès"><i class="fas fa-route"></i> ${chemin}</div>
        <div class="aide-acces">${acces}</div>

        <section class="aide-sec"><h3><i class="fas fa-user-shield"></i> Droits d'accès</h3>
          <p>${roleLabels(f).map(r => `<span class="badge badge-purple">${esc(r)}</span>`).join(' ')}
            — votre rôle : <strong>${esc(App.getRoleLabel(u?.role))}</strong> ${ok ? '<span class="badge badge-green">autorisé</span>' : '<span class="badge badge-red">non autorisé</span>'}</p>
          ${f.droit?.note ? `<p class="aide-note">${esc(f.droit.note)}</p>` : ''}</section>

        ${pr.length ? `<section class="aide-sec"><h3><i class="fas fa-list-check"></i> Prérequis et dépendances</h3>
          <p class="aide-note">Vérifiés sur les données de votre établissement. <strong>Obligatoire</strong> : l'application l'exige. <strong>Recommandé</strong> : utile, mais non bloquant.</p>
          <ul class="aide-pr">${pr.map(p => `<li>${icoPr(p)}<div><span>${esc(p.texte)}</span> <span class="badge ${p.obligatoire ? 'badge-red' : 'badge-gray'}">${p.obligatoire ? 'obligatoire' : 'recommandé'}</span>
              <span class="aide-etat">${etat(p)}</span>
              ${p.ok === false && p.corriger && destinationPermise(p.corriger.route) ? `<div><button class="btn btn-sm btn-secondary" onclick="Aide.faire('${f.id}', ${pr.indexOf(p)})">${esc(p.corriger.libelle)} <i class="fas fa-arrow-right"></i></button></div>` : ''}</div></li>`).join('')}</ul></section>`
          : `<section class="aide-sec"><h3><i class="fas fa-list-check"></i> Prérequis et dépendances</h3><p>Aucun : cette fonctionnalité est utilisable directement.</p></section>`}

        <section class="aide-sec"><h3><i class="fas fa-shoe-prints"></i> Étapes d'utilisation</h3>
          <ol class="aide-etapes">${f.etapes.map(e => `<li>${esc(e)}</li>`).join('')}</ol></section>
        ${f.resultat ? `<section class="aide-sec"><h3><i class="fas fa-flag-checkered"></i> Résultat attendu</h3><p>${esc(f.resultat)}</p></section>` : ''}
        ${f.erreurs?.length ? `<section class="aide-sec"><h3><i class="fas fa-triangle-exclamation"></i> Erreurs fréquentes et solutions</h3>
          ${f.erreurs.map(e => `<details class="aide-err"><summary>${esc(e.probleme)}</summary><p>${esc(e.solution)}</p></details>`).join('')}</section>` : ''}
        ${f.voirAussi?.length ? `<section class="aide-sec"><h3><i class="fas fa-link"></i> Voir aussi</h3><div class="aide-chips">
          ${f.voirAussi.map(i => AideData.FICHES.find(x => x.id === i)).filter(Boolean).map(x => `<button class="aide-chip" onclick="Aide.ouvrir('${x.id}')">${esc(x.titre)}</button>`).join('')}</div></section>` : ''}
      </div>`;
    window.scrollTo?.({ top: 0 });
    const m = document.getElementById('main-content'); if (m) m.scrollTop = 0;
  }

  /* ════════════════════════════════
     INTERACTIONS
  ════════════════════════════════ */
  function surSaisie(v, focus) {
    const clear = document.getElementById('aide-clear'); if (clear) clear.style.display = v ? '' : 'none';
    clearTimeout(_timer);
    const spin = document.getElementById('aide-spin');
    if (!v.trim()) { fermerSugg(); if (!focus && _view.type !== 'home') renderHome(); return; }
    if (spin) spin.classList.add('on');
    _timer = setTimeout(() => {
      if (spin) spin.classList.remove('on');
      afficherSugg(v);
    }, 160);
  }
  function afficherSugg(v) {
    const f = chercher(v).slice(0, 5);
    const nq = norm(v);
    const faq = AideData.FAQ.filter(x => norm(x.q).includes(nq) || tokens(v).every(t => norm(x.q).includes(t))).slice(0, 2);
    _sugg = [...faq.map(x => ({ type: 'fiche', id: x.id, texte: x.q, ico: 'fa-circle-question' })),
             ...f.filter(r => !faq.some(x => x.id === r.f.id)).map(r => ({ type: 'fiche', id: r.f.id, texte: r.f.titre, ico: r.f.icone || 'fa-circle-info', chemin: r.f.chemin })),
             { type: 'tous', texte: `Voir tous les résultats pour « ${v.trim()} »`, ico: 'fa-search' }];
    _suggIdx = -1;
    const box = document.getElementById('aide-sugg'); if (!box) return;
    box.innerHTML = _sugg.map((s, i) => `<div class="aide-sugg-i" role="option" id="aide-s${i}" onmousedown="Aide.choisirSugg(${i})"><i class="fas ${s.ico}"></i>
      <span>${esc(s.texte)}${s.chemin ? `<small>${esc(s.chemin)}</small>` : ''}</span></div>`).join('');
    box.hidden = false; document.getElementById('aide-q')?.setAttribute('aria-expanded', 'true');
  }
  function fermerSugg() { const b = document.getElementById('aide-sugg'); if (b) b.hidden = true; document.getElementById('aide-q')?.setAttribute('aria-expanded', 'false'); _suggIdx = -1; }
  function surTouche(e) {
    const q = e.target.value;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!_sugg.length || document.getElementById('aide-sugg').hidden) return;
      e.preventDefault(); _suggIdx = (_suggIdx + (e.key === 'ArrowDown' ? 1 : -1) + _sugg.length) % _sugg.length;
      document.querySelectorAll('.aide-sugg-i').forEach((el, i) => el.classList.toggle('on', i === _suggIdx));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (_suggIdx >= 0 && !document.getElementById('aide-sugg').hidden) choisirSugg(_suggIdx); else lancer(q);
    } else if (e.key === 'Escape') { fermerSugg(); }
  }
  function choisirSugg(i) {
    const s = _sugg[i]; if (!s) return;
    const q = document.getElementById('aide-q').value;
    fermerSugg();
    if (s.type === 'tous') lancer(q); else { noterRecent(q); ouvrir(s.id); }
  }
  function lancer(q) {
    q = String(q || '').trim(); fermerSugg();
    const inp = document.getElementById('aide-q'); if (inp) inp.value = q;
    const clear = document.getElementById('aide-clear'); if (clear) clear.style.display = q ? '' : 'none';
    if (!q) { renderHome(); return; }
    noterRecent(q); renderResultats(q);
  }
  function effacer() { const i = document.getElementById('aide-q'); if (i) { i.value = ''; i.focus(); } fermerSugg(); document.getElementById('aide-clear').style.display = 'none'; renderHome(); }
  const accueil = () => { const i = document.getElementById('aide-q'); if (i) i.value = ''; document.getElementById('aide-clear').style.display = 'none'; renderHome(); };
  let _precedent = null;
  function ouvrir(id) { _precedent = { ..._view }; fermerSugg(); renderFiche(id); }
  function retour() {
    const p = _precedent;
    if (p?.type === 'results' && p.q) renderResultats(p.q); else if (p?.type === 'cat') renderCategorie(p.cat); else renderHome();
  }
  const categorie = id => { _precedent = { ..._view }; renderCategorie(id); };

  /** Accès direct : permissions et route revérifiées au clic (le rôle a pu changer) */
  function aller(id) {
    const f = AideData.FICHES.find(x => x.id === id);
    if (!f) return;
    if (!autorise(f)) { App.toast('error', 'Accès refusé', 'Votre rôle n\'a pas accès à cette fonctionnalité.'); renderFiche(id); return; }
    if (!routeOk(f)) { App.toast('error', 'Fonctionnalité indisponible', 'Cette page n\'existe pas dans le menu actuel.'); renderFiche(id); return; }
    App.navigate(...f.route);
  }
  function faire(id, idx) {
    const f = AideData.FICHES.find(x => x.id === id), p = f?.prerequis?.[idx];
    if (!p?.corriger) return;
    if (!destinationPermise(p.corriger.route)) { App.toast('error', 'Accès refusé', 'Votre rôle ne permet pas cette opération.'); return; }
    App.navigate(...p.corriger.route);
  }

  /** Aide contextuelle : ouvre la fiche correspondant à l'écran courant (touche F1 ou bouton « ? ») */
  function contextuelle() {
    const m = App.currentModule, t = App.currentTab;
    const f = AideData.FICHES.find(x => x.route[0] === m && (x.route[1] || null) === (t || null)) || AideData.FICHES.find(x => x.route[0] === m && x.route[1] === t);
    if (m === 'aide') { accueil(); return; }
    if (f) App.navigate('aide', 'fiche', f.id); else App.navigate('aide');
  }

  return { render, surSaisie, surTouche, choisirSugg, lancer, effacer, effacerRecents, accueil, ouvrir, retour, categorie, aller, faire, contextuelle,
    chercher, absentes, autorise, routeOk, fichesInvalides, etatPrerequis };
})();

/* ═══════════════════════════════════════════════════════════
   BULLETIN DE NOTES — modèle GS IBK (A4 portrait, d'après le bulletin de référence)

   Tout vient de la configuration et des données de l'élève : en-tête (Paramétrage → École / Modèles de documents),
   matières et coefficients de SA classe, notes, moyennes, rangs et appréciations (moteur DB, jamais recalculés ici).
   Sections : en-tête · titre · identité + photo · tableau des notes · appréciation / moyennes / rang ·
   [dernière période : situation trimestrielle ou semestrielle + situation annuelle] · date et signatures · NB · pied de page.
   Éléments affichés selon Paramétrage → Configuration des bulletins (classe > catégorie > établissement) ; opts.config force un réglage (aperçu).
   Masquer un élément ne change que l'impression : les données restent intactes dans la base.
═══════════════════════════════════════════════════════════ */

const Bulletin = (() => {

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fm = v => (v === null || v === undefined || isNaN(v)) ? '' : Number(v).toFixed(2).replace('.', ',');

  const CSS = `
    .bul { position: relative; font-family: 'Times New Roman', Georgia, serif; color: #000; background: #fff; width: 190mm; max-width: 100%; margin: 0 auto; font-size: 11.5px; line-height: 1.25;
      min-height: 262mm; display: flex; flex-direction: column; --rh: 6.5mm;
      --c-ent: #ffc000; --c-al: #c00000; --c-acc: #1ea7d8; }
    .bul > * { position: relative; z-index: 1; }
    .bul .wm { position: absolute; left: 50%; top: 54%; transform: translate(-50%, -50%); width: 128mm; max-width: 80%; opacity: .07; z-index: 0; pointer-events: none; }
    .bul table { border-collapse: collapse; }
    .bul .hd { width: 100%; } .bul .hd td { vertical-align: top; }
    .bul .bas { margin-top: auto; }
    .bul .mini { font-size: 11px; font-weight: 800; line-height: 1.4; text-transform: uppercase; }
    .bul .logo { width: 28mm; height: 28mm; margin-top: 6px; display: flex; align-items: center; justify-content: center; overflow: hidden; font: 900 17px Arial, sans-serif; }
    .bul .logo img { width: 100%; height: 100%; object-fit: contain; }
    .bul .ecole1 { font-size: 23px; font-weight: 900; letter-spacing: 1px; text-align: center; text-transform: uppercase; line-height: 1.05; }
    .bul .ecole2 { font-size: 27px; font-weight: 900; text-align: center; letter-spacing: 1.5px; line-height: 1.05; text-transform: uppercase; }
    .bul .ecole2 .ini { color: var(--c-al); }
    .bul .pill { display: inline-block; background: var(--c-acc); color: #fff; font: 700 14px Arial, sans-serif; padding: 3px 20px; border-radius: 3px; border: 2px solid #1f2937; margin: 6px 0 4px; }
    .bul .ctr { text-align: center; } .bul .coord { font-size: 12.5px; font-weight: 700; line-height: 1.4; }
    .bul .flag-img { display: block; width: 36mm; max-width: 100%; margin-left: auto; }
    .bul .flag { display: flex; width: 30mm; height: 18mm; margin-left: auto; } .bul .flag i { flex: 1; }
    .bul .pays { text-align: right; font: italic 800 19px Georgia, serif; color: var(--c-al); margin-top: 6px; }
    .bul .titre { text-align: center; }
    .bul .titre h1 { font-size: 19px; margin: 2px 0 0; text-decoration: underline; letter-spacing: .3px; }
    .bul .titre h2 { font-size: 15px; margin: 2px 0 0; text-decoration: underline; }
    .bul .titre .st { display: inline-block; margin-top: 2px; font-size: 10px; font-weight: 700; letter-spacing: .6px; padding: 0 6px; border: 1px solid currentColor; border-radius: 3px; } .bul .titre .st.prov { color: #b45309; } .bul .titre .st.def { color: #15803d; }
    .bul .photo-box { width: 28mm; height: 33mm; border: 1.5px solid #000; display: flex; align-items: center; justify-content: center; color: #555; font: 11px Arial, sans-serif; margin-left: auto; overflow: hidden; background: #fff; }
    .bul .photo-box img { width: 100%; height: 100%; object-fit: cover; }
    .bul .ident { font-size: 14px; font-weight: 700; line-height: 1.55; } .bul .ident u { font-weight: 800; }
    .bul table.notes { width: 100%; margin-top: 4px; }
    .bul table.notes th { background: var(--c-ent); border: 1.5px solid #000; font: 700 9.5px Arial, sans-serif; text-transform: uppercase; padding: 3px 2px; }
    .bul table.notes td { border: 1.5px solid #000; padding: 1px 5px; font-size: 11px; height: var(--rh); }
    .bul table.notes td.c { text-align: center; } .bul table.notes td.m { font-weight: 700; }
    .bul table.notes tr.tot td { background: #fff; font-weight: 800; text-align: center; font-size: 13px; }
    .bul table.notes tr.tot td.g { background: var(--c-ent); }
    .bul .legende-tot { font: italic 8.5px Arial, sans-serif; margin-top: 2px; color: #333; }
    .bul .rouge { color: var(--c-al); text-decoration: underline; font-weight: 800; }
    .bul .appgen { font-size: 15px; font-weight: 700; margin: 8px 0 3px; }
    .bul .moy { font-size: 12px; font-weight: 800; margin: 4px 0; display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
    .bul .moy .g { display: flex; gap: 14px; flex-wrap: wrap; } .bul .moy .rang { color: var(--c-al); font-style: italic; white-space: nowrap; }
    .bul .moy .lab { color: var(--c-al); text-decoration: underline; }
    .bul .sect { text-align: center; font-weight: 800; font-size: 14px; text-decoration: underline; margin: 6px 0 2px; }
    .bul table.sit { width: 100%; margin: 0 auto; }
    .bul table.sit th { background: var(--c-ent); border: 1.5px solid #000; font: 700 9.5px Arial, sans-serif; padding: 2px; text-transform: uppercase; }
    .bul table.sit td { border: 1.5px solid #000; text-align: center; padding: 1px 4px; font-size: 11px; height: 5.2mm; }
    .bul table.sit.ann { width: 72%; } .bul table.sit.ann td.v { font-weight: 800; color: var(--c-al); }
    .bul .decision { text-align: center; font-size: 12px; margin: 4px 0 0; font-weight: 700; }
    .bul .sign { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 10px; font-weight: 800; font-size: 12px; }
    .bul .sign .dt { font-size: 14px; }
    .bul .sign .nm { margin-top: 11mm; font-size: 12.5px; }
    .bul .nb { color: var(--c-al); font-size: 9.5px; margin-top: 8px; } .bul .nb span { color: #000; }
    .bul .adr { text-align: center; font-size: 8px; font-style: italic; border-top: 1px solid #000; margin-top: 4px; padding-top: 2px; }
    .bul.dense table.notes td { font-size: 10px; padding-top: 0; padding-bottom: 0; }
    .bul.dense .ident { line-height: 1.3; font-size: 13px; }
    .bul.tight .logo { width: 20mm; height: 20mm; } .bul.tight .ecole1 { font-size: 17px; } .bul.tight .ecole2 { font-size: 21px; } .bul.tight .pill { font-size: 11px; padding: 1px 14px; margin: 3px 0 2px; }
    .bul.tight .coord { font-size: 10.5px; line-height: 1.25; } .bul.tight .mini { font-size: 9.5px; } .bul.tight .flag-img { width: 24mm; }
    .bul.tight .ident { font-size: 12px; line-height: 1.2; } .bul.tight .titre h1 { font-size: 16px; } .bul.tight .titre h2 { font-size: 13px; } .bul.tight .photo-box { width: 22mm; height: 26mm; }
    .bul.tight .sign .nm { margin-top: 5mm; } .bul.tight .sect { margin: 4px 0 2px; font-size: 13px; } .bul.tight table.sit td { height: 5mm; }
    .bul .prov { font-size: 9px; color: var(--c-al); font-weight: 700; }`;

  /** HTML complet d'un bulletin pour une inscription et une période */
  /** Mention du statut des résultats : PROVISOIRES tant que non validés, DÉFINITIFS (avec date) après validation */
  function statutHtml(insc, id_periode) {
    const v = DB.getValidationResultats(insc.id_classe, insc.id_annee, id_periode);
    return v ? `<div class="st def">RÉSULTATS DÉFINITIFS — validés le ${esc(new Date(v.date).toLocaleDateString("fr-FR"))}</div>` : `<div class="st prov">RÉSULTATS PROVISOIRES</div>`;
  }
  function html(id_inscription, id_periode, dateIso, opts = {}) {
    const sit = DB.getSituationEleve(id_inscription, id_periode);
    if (!sit) return '<div class="bul"><p>Bulletin indisponible.</p></div>';
    const insc = DB.getInscriptionById(id_inscription);
    const eleve = DB.getEleveById(insc.id_eleve);
    const cl = DB.getClasseById(insc.id_classe);
    const annee = DB.getAnneeById(insc.id_annee);
    const e = DB.getEcole();
    const h = Docs.infoEntete(e), md = h.modele;
    const { periode, per, row, trimestres, annuel, effectif, categorie } = sit;
    const cfg = opts.config ? { ...DB.getConfigBulletin(cl.id), ...opts.config } : DB.getConfigBulletin(cl.id);
    const abs = cfg.absences ? DB.getAbsences(insc.id, periode.id) : null;
    const fh = v => String(v).replace('.', ',');

    const finAnnee = trimestres.length > 0 && trimestres[trimestres.length - 1].periode.id === periode.id;     // dernière période de la catégorie
    const situation = DB.situationLabel(categorie.id);
    const libPeriode = situation === 'Semestrielle' ? 'SEMESTRE' : situation === 'Trimestrielle' ? 'TRIMESTRE' : 'PÉRIODE';
    const typeHead = t => t.code === 'cours' ? 'MOYENNE<br>COURS' : t.code === 'compo' ? 'NOTE<br>COMPOS' : esc(t.nom.toUpperCase());
    const moyType = code => { const t = per.types.find(x => x.code === code); return t ? fm(row.moy_types[t.id]) : ''; };
    const provisoire = row.statut === 'definitif' || row.statut === 'vide' ? '' : ' <span class="prov">provisoire</span>';
    const anneeOk = finAnnee && !!annuel && annuel.moyenne !== null && annuel.complet;
    const anneeIncomplete = finAnnee && !!annuel && annuel.moyenne !== null && !annuel.complet;
    const libApp = finAnnee ? 'Appréciation Annuelle' : 'Appréciation Générale';
    const valApp = finAnnee ? (anneeOk ? annuel.appreciation : '') : (row.moyenne_generale === null ? '' : row.appreciation);
    const decision = cfg.decision && finAnnee && annuel && annuel.complet && annuel.decision ? `${esc(annuel.decision.libelle)}${annuel.statut === 'definitif' ? '' : ' (proposition)'}` : '';
    const cmsAff = per.matieres;
    const totalCoef = cmsAff.reduce((a, cm) => a + Number(cm.coefficient), 0);
    const typesAff = cfg.notes ? per.types : [];
    const sitCols = [cfg.moyenne_generale, cfg.rang, cfg.appreciations].filter(Boolean).length;      // colonnes des situations périodique / annuelle
    const ligneMoy = [cfg.notes, cfg.moyenne_generale, cfg.rang].some(Boolean);
    // mm disponibles sur la page : 272 − blocs fixes mesurés (en-tête, titre, identité, indicateurs, signatures, situations) ; lignes ajustées pour que tout tienne sur UNE page
    let fixe = 147 + (finAnnee ? 49 : 0);
    let rh = (262 - fixe) / (cmsAff.length + 1) - 0.4;
    const serre = rh < 4.6;                                             // beaucoup de matières : en-tête et marges compactés
    if (serre) { fixe -= 22; rh = (262 - fixe) / (cmsAff.length + 1) - 0.4; }
    rh = Math.max(3.6, Math.min(8.6, rh));

    return `<div class="bul${rh < 5.6 ? ' dense' : ''}${serre ? ' tight' : ''}" style="--rh:${rh.toFixed(2)}mm;--c-ent:${esc(md.couleur_entete)};--c-al:${esc(md.couleur_alerte)};--c-acc:${esc(md.couleur)}">
      ${e.logo && md.filigrane ? `<img class="wm" src="${e.logo}" alt="">` : ''}
      <table class="hd"><tr>
        <td style="width:30%"><div class="mini">${h.gauche.map(esc).join('<br>')}</div>
          <div class="logo">${e.logo ? `<img src="${e.logo}" alt="">` : esc(e.sigle || '')}</div></td>
        <td class="ctr">
          ${h.ligne1 ? `<div class="ecole1">${esc(h.ligne1)}</div>` : ''}<div class="ecole2">${h.ligne2Html}</div>
          ${h.pill ? `<div class="pill">${esc(h.pill)}</div>` : ''}
          ${h.tel ? `<div class="coord"><u>Tel</u>: ${esc(h.tel)}</div>` : ''}${h.email ? `<div class="coord"><u>Email</u>: ${esc(h.email)}</div>` : ''}</td>
        <td style="width:22%">${h.drapeauImg || `${h.drapeau}${md.pays_court ? `<div class="pays">${esc(md.pays_court)}</div>` : ''}`}</td>
      </tr></table>
      <table style="width:100%;margin-top:3px"><tr>
        <td class="titre"><h1>Bulletin de notes du ${esc(periode.nom)}</h1><h2>Année scolaire ${esc(annee?.annee || '')}</h2>${statutHtml(insc, id_periode)}</td>
        <td rowspan="2" style="width:30mm;vertical-align:top">${cfg.photo ? `<div class="photo-box">${eleve.photo ? `<img src="${eleve.photo}" alt="">` : ''}</div>` : ''}</td></tr>
        <tr><td class="ident" style="vertical-align:bottom">
        ${cfg.matricule ? `<u>Matricule</u> : ${esc(eleve.matricule)}<br>` : ''}
        ${cfg.nom ? `<u>Prénom et Nom</u> : ${esc(eleve.prenom)} ${esc(String(eleve.nom).toUpperCase())}<br>` : ''}
        ${cfg.classe ? `<u>Classe</u> : ${esc(cl.nom)}${sit.salle ? ' — ' + esc(sit.salle.nom) : ''}` : ''}</td></tr></table>
      ${cfg.matieres ? `<table class="notes">
        <thead><tr><th style="width:5%">N°</th><th style="width:22%">MATIERES</th>${cfg.coefficients ? '<th style="width:7%">Coeff</th>' : ''}
          ${typesAff.map(t => `<th style="width:11%">${typeHead(t)}</th>`).join('')}
          ${cfg.moyennes ? '<th style="width:11%">MOYENNE</th>' : ''}${cfg.rang ? '<th style="width:9%">RANG</th>' : ''}${cfg.appreciations ? '<th>APPRECIATION</th>' : ''}</tr></thead>
        <tbody>
          ${cmsAff.map((cm, i) => { const m = row.matieres[cm.id]; return `<tr>
            <td class="c">${i + 1}</td><td style="font-weight:700">${esc(cm.nom.toUpperCase())}</td>${cfg.coefficients ? `<td class="c">${esc(String(cm.coefficient).replace('.', ','))}</td>` : ''}
            ${typesAff.map(t => `<td class="c">${m.values[t.id] === null ? '' : fm(m.values[t.id])}</td>`).join('')}
            ${cfg.moyennes ? `<td class="c m">${fm(m.moyenne)}</td>` : ''}
            ${cfg.rang ? `<td class="c">${m.rang ? DB.rangLabel(m.rang) : ''}</td>` : ''}${cfg.appreciations ? `<td>${m.moyenne === null ? '' : esc(m.appreciation)}</td>` : ''}</tr>`; }).join('')}
          <tr class="tot"><td colspan="2">TOTAL</td>${cfg.coefficients ? `<td>${esc(String(totalCoef).replace('.', ','))}</td>` : ''}
            ${typesAff.map(t => `<td>${row.nb_saisies ? fm(row.totaux_types[t.id]) : ''}</td>`).join('')}
            ${cfg.moyennes ? `<td class="g">${cfg.moyenne_generale ? fm(row.moyenne_generale) : ''}</td>` : ''}${cfg.rang ? '<td class="g"></td>' : ''}${cfg.appreciations ? '<td class="g"></td>' : ''}</tr>
        </tbody></table>
      ${cfg.notes && cfg.moyenne_generale ? '<div class="legende-tot">TOTAL : somme des notes de cours · somme des notes de composition × coefficient · moyenne générale = (moyenne des cours + 2 × moyenne des compositions) / 3</div>' : ''}` : ''}
      ${cfg.appreciations ? `<div class="appgen"><span class="rouge">${libApp} :</span> <b>${esc(valApp)}</b></div>` : ''}
      ${ligneMoy ? `<div class="moy">
        <span class="g">${cfg.notes ? `<span><span class="lab">Moyenne des cours</span> : ${moyType('cours')}</span>
          <span><span class="lab">Moyenne des compositions</span> : ${moyType('compo')}</span>` : ''}
          ${cfg.moyenne_generale ? `<span><span class="lab">Moyenne générale</span> : <b>${fm(row.moyenne_generale)}</b>${provisoire}</span>` : ''}</span>
        ${cfg.rang ? `<span class="rang">RANG : ${row.rang ? DB.rangLabel(row.rang) : ''} sur ${effectif} élèves</span>` : ''}</div>` : ''}
      ${cfg.absences ? `<div class="moy"><span><span class="lab">Absences (${esc(periode.nom)})</span> : ${abs ? `${fh(abs.justifiees)} h justifiée(s) · ${fh(abs.non_justifiees)} h non justifiée(s) · total ${fh(abs.justifiees + abs.non_justifiees)} h` : 'aucune absence enregistrée'}</span></div>` : ''}
      ${finAnnee && sitCols ? `
      <div class="sect">Situation ${situation === 'Semestrielle' ? 'Semestrielle' : situation === 'Trimestrielle' ? 'Trimestrielle' : 'Périodique'}</div>
      <table class="sit"><thead><tr><th style="width:18%">${libPeriode}</th>${cfg.moyenne_generale ? '<th style="width:28%">MOYENNE GENERALE</th>' : ''}${cfg.rang ? '<th style="width:16%">RANG</th>' : ''}${cfg.appreciations ? '<th>APPRECIATION</th>' : ''}</tr></thead>
        <tbody>${trimestres.map(t => `<tr><td>${esc(t.periode.court)}</td>${cfg.moyenne_generale ? `<td>${fm(t.moyenne)}</td>` : ''}
          ${cfg.rang ? `<td>${t.rang ? DB.rangLabel(t.rang) : ''}</td>` : ''}${cfg.appreciations ? `<td>${t.moyenne === null ? '' : esc(t.appreciation)}</td>` : ''}</tr>`).join('')}</tbody></table>
      <div class="sect">Situation Annuelle</div>
      <table class="sit ann"><thead><tr>${cfg.moyenne_generale ? '<th style="width:28%">MOYENNE</th>' : ''}${cfg.rang ? '<th style="width:20%">RANG</th>' : ''}${cfg.appreciations ? '<th>APPRECIATION</th>' : ''}</tr></thead>
        <tbody>${anneeIncomplete ? `<tr><td colspan="${sitCols}" class="prov" style="height:6mm">Résultats annuels incomplets : une période ou des notes manquent</td></tr>`
          : `<tr>${cfg.moyenne_generale ? `<td class="v">${anneeOk ? fm(annuel.moyenne) : ''}</td>` : ''}${cfg.rang ? `<td>${anneeOk && annuel.rang ? DB.rangLabel(annuel.rang) : ''}</td>` : ''}${cfg.appreciations ? `<td>${anneeOk ? esc(annuel.appreciation) : ''}</td>` : ''}</tr>`}</tbody></table>` : ''}
      ${decision ? `<div class="decision"><span class="rouge">Décision :</span> ${decision}</div>` : ''}
      <div class="bas">
      ${cfg.signatures ? Docs.blocSignatures(e, dateIso, { approbateur: opts.approbateur, hauteur: serre ? 5 : rh < 5.6 ? 7 : 9, compact: true }) : ''}
      ${md.mention_nb ? `<div class="nb"><b><u>NB :</u></b> <span>${esc(md.mention_nb)}</span></div>` : ''}
      ${h.pied ? `<div class="adr">${esc(h.pied)}</div>` : ''}
      </div>
    </div>`;
  }

  return { html, CSS };
})();

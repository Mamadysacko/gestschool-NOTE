/* ═══════════════════════════════════════════════════════════
   MODULE STATUTS — résultats PROVISOIRES / DÉFINITIFS
   • à l'ouverture d'un document lié aux notes (bulletin, rapport, palmarès, statistiques, fiche remplie), l'utilisateur choisit le statut
   • « provisoire » : aucun verrouillage, le document porte la mention PROVISOIRES
   • « définitif »  : confirmation explicite ; les évaluations (cours + composition) de la classe et de la période sont verrouillées,
                      la date, l'heure et le responsable sont enregistrés (DB.validerResultatsDefinitifs)
   • consulter un document ne verrouille JAMAIS rien ; la réouverture exige une permission, un motif et est tracée
   Un « périmètre » = { id_annee, titre, items: [{ id_classe, id_periode }] } (id_periode 0 = année entière)
═══════════════════════════════════════════════════════════ */

const Statuts = (() => {

  const esc = s => App.esc(s);
  const cle = p => 'ibk_statut_' + DB.ecoleId() + '_' + p.id_annee + '_' + p.items.map(i => i.id_classe + '.' + i.id_periode).join(',');
  const memo = p => { try { return sessionStorage.getItem(cle(p)); } catch { return null; } };
  const retenir = (p, v) => { try { sessionStorage.setItem(cle(p), v); } catch { /* stockage indisponible */ } };

  /** État d'un périmètre : définitifs / total, premières validations */
  function etat(p) {
    const lignes = p.items.map(i => ({ ...i, v: DB.getValidationResultats(i.id_classe, p.id_annee, i.id_periode) }));
    const nbDef = lignes.filter(l => l.v).length, total = lignes.length;
    const statut = !total || !nbDef ? 'provisoire' : nbDef === total ? 'definitif' : 'partiel';
    const dates = lignes.filter(l => l.v).map(l => l.v).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return { statut, nbDef, total, lignes, derniere: dates[0] || null };
  }
  const mention = st => st === 'definitif' ? 'RÉSULTATS DÉFINITIFS' : st === 'partiel' ? 'RÉSULTATS PARTIELLEMENT DÉFINITIFS' : 'RÉSULTATS PROVISOIRES';
  const quand = d => new Date(d).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });

  /** Texte court pour les documents (pied de page / page de garde) */
  function libelleDocument(p) {
    const e = etat(p);
    return e.statut === 'definitif' && e.derniere ? `${mention('definitif')} — validés le ${quand(e.derniere.date)} par ${e.derniere.par?.nom || '—'}` : mention(e.statut);
  }
  const couleur = st => st === 'definitif' ? 'var(--success)' : st === 'partiel' ? 'var(--info)' : 'var(--warning)';

  /** Bandeau d'état + actions (à placer en haut d'un écran lié aux notes) */
  function barre(p) {
    if (!p || !p.items.length) return '';
    const e = etat(p), k = encodeURIComponent(JSON.stringify(p));
    const icone = e.statut === 'definitif' ? 'fa-lock' : e.statut === 'partiel' ? 'fa-circle-half-stroke' : 'fa-hourglass-half';
    const texte = e.statut === 'definitif' ? `${mention('definitif')} — validés le ${quand(e.derniere.date)} par <strong>${esc(e.derniere.par?.nom || '—')}</strong> · notes verrouillées`
      : e.statut === 'partiel' ? `${e.nbDef}/${e.total} classe(s) en résultats définitifs`
      : 'Résultats provisoires — les notes restent modifiables';
    return `<div class="statut-barre" style="display:flex;align-items:center;gap:.7rem;flex-wrap:wrap;padding:.55rem .85rem;margin-bottom:1rem;border:1px solid ${couleur(e.statut)};border-left-width:5px;border-radius:var(--radius-sm);background:var(--card-bg,#fff)">
      <i class="fas ${icone}" style="color:${couleur(e.statut)}"></i><span style="flex:1;font-size:.86rem">${texte}</span>
      ${e.statut !== 'definitif' && DB.peut('resultats.definitifs') && !DB.consultationSeule() ? `<button class="btn btn-sm btn-primary" onclick="Statuts.choisir('${k}')"><i class="fas fa-lock"></i> Valider comme définitifs</button>` : ''}
      ${e.nbDef && DB.peut('notes.rouvrir') && !DB.consultationSeule() ? `<button class="btn btn-sm btn-outline" onclick="Statuts.rouvrir('${k}')"><i class="fas fa-lock-open"></i> Rouvrir…</button>` : ''}
    </div>`;
  }

  const rafraichir = () => App.navigate(App.currentModule, App.currentTab, null);
  const lire = k => JSON.parse(decodeURIComponent(k));

  /** À l'ouverture d'un document : demande le statut une fois par session et par périmètre (rien si déjà définitif ou déjà choisi) */
  function demander(p) {
    if (!p || !p.items.length || DB.consultationSeule()) return;
    const e = etat(p);
    if (e.statut === 'definitif' || memo(p)) return;
    retenir(p, 'demande'); choisir(encodeURIComponent(JSON.stringify(p)), true);
  }

  /** Fenêtre de choix : provisoire (aucun verrouillage) ou définitif (confirmation explicite ensuite) */
  function choisir(k, ouverture = false) {
    const p = lire(k), e = etat(p), peutDef = DB.peut('resultats.definitifs');
    App.openModal('Statut des résultats', `
      <p style="margin-bottom:.4rem"><strong>${esc(p.titre)}</strong></p>
      <p style="color:var(--text-muted);font-size:.86rem;margin-bottom:1rem">${ouverture ? 'Ce document est lié aux notes. ' : ''}Choisissez le statut sous lequel ces résultats sont présentés${e.nbDef ? ` (${e.nbDef}/${e.total} classe(s) déjà définitives)` : ''}.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:.8rem">
        <button class="card" style="text-align:left;cursor:pointer;border:2px solid var(--warning)" onclick="Statuts.provisoire('${k}')">
          <div style="font-weight:700"><i class="fas fa-hourglass-half" style="color:var(--warning)"></i> Résultats provisoires</div>
          <div style="font-size:.82rem;color:var(--text-muted);margin-top:.3rem">Aucun verrouillage : les notes peuvent encore être modifiées. Les documents portent la mention « PROVISOIRES ».</div></button>
        <button class="card" ${peutDef ? '' : 'disabled'} style="text-align:left;cursor:${peutDef ? 'pointer' : 'not-allowed'};border:2px solid var(--success);${peutDef ? '' : 'opacity:.55'}" onclick="Statuts.confirmerDefinitif('${k}')">
          <div style="font-weight:700"><i class="fas fa-lock" style="color:var(--success)"></i> Résultats définitifs</div>
          <div style="font-size:.82rem;color:var(--text-muted);margin-top:.3rem">Verrouille les notes (cours et composition) de la période et enregistre la validation. ${peutDef ? '' : '<strong>Réservé aux responsables autorisés.</strong>'}</div></button>
      </div>
      <p style="font-size:.78rem;color:var(--text-muted);margin-top:.9rem"><i class="fas fa-info-circle"></i> Fermer cette fenêtre n'a aucun effet : consulter un document ne verrouille jamais les données.</p>`,
      '<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>');
  }
  function provisoire(k) { const p = lire(k); retenir(p, 'provisoire'); App.closeModal(); App.toast('info', 'Résultats provisoires', 'Aucun verrouillage : les documents porteront la mention PROVISOIRES.'); }

  /** Seconde confirmation, explicite, avant tout verrouillage */
  function confirmerDefinitif(k) {
    const p = lire(k), e = etat(p);
    const aValider = p.items.filter(i => !DB.getValidationResultats(i.id_classe, p.id_annee, i.id_periode));
    let inc = 0; aValider.forEach(i => { try { inc += DB.calculerPeriode(i.id_classe, p.id_annee, i.id_periode).eleves.filter(x => x.manquantes > 0).length; } catch { /* période absente */ } });
    App.openModal('Confirmer : résultats DÉFINITIFS', `
      <div class="alert alert-warning"><i class="fas fa-lock"></i><div><strong>${esc(p.titre)}</strong><br>${aValider.length} classe(s)/période(s) seront validées. Les évaluations de <strong>cours</strong> et de <strong>composition</strong> seront <strong>verrouillées</strong> : plus aucune note ne pourra être saisie ou modifiée.</div></div>
      ${inc ? `<div class="alert alert-danger" style="margin-top:.6rem"><i class="fas fa-exclamation-triangle"></i><div><strong>${inc} élève(s) ont des notes manquantes.</strong> Leurs résultats seront figés incomplets.</div></div>` : ''}
      <p style="font-size:.84rem;margin:.8rem 0">Sont enregistrés : la date, l'heure et votre nom. Seul un responsable autorisé pourra rouvrir ces résultats, avec un motif (action tracée).</p>
      <label style="display:flex;gap:.55rem;align-items:flex-start;font-size:.86rem"><input type="checkbox" id="st-ok" onchange="document.getElementById('st-go').disabled=!this.checked"> Je confirme vouloir valider ces résultats comme définitifs et verrouiller les notes.</label>`,
      `<button class="btn btn-secondary" onclick="Statuts.choisir('${k}')">Retour</button>
       <button class="btn btn-success" id="st-go" disabled onclick="Statuts.definitif('${k}')"><i class="fas fa-lock"></i> Valider définitivement</button>`);
  }
  function definitif(k) {
    const p = lire(k); let ev = 0, err = null;
    try {
      p.items.forEach(i => { if (!DB.getValidationResultats(i.id_classe, p.id_annee, i.id_periode)) ev += DB.validerResultatsDefinitifs({ id_classe: i.id_classe, id_annee: p.id_annee, id_periode: i.id_periode }).evaluations; });
    } catch (e) { err = e; }
    App.closeModal();
    if (err) { App.toast('error', 'Validation impossible', err.message, 8000); return; }
    retenir(p, 'definitif');
    App.toast('success', 'Résultats définitifs', `${ev} évaluation(s) verrouillée(s) — validation enregistrée.`);
    rafraichir();
  }

  /** Réouverture : permission « notes.rouvrir », motif obligatoire, trace */
  function rouvrir(k) {
    const p = lire(k);
    App.openModal('Rouvrir des résultats définitifs', `
      <div class="alert alert-warning"><i class="fas fa-lock-open"></i><div>Les notes de <strong>${esc(p.titre)}</strong> redeviennent modifiables et les résultats repassent en <strong>provisoires</strong>. Cette action est tracée (date, heure, utilisateur, motif).</div></div>
      <div class="form-group" style="margin-top:.8rem"><label>Motif de la réouverture <span class="required">*</span></label>
        <textarea class="form-control" id="st-motif" rows="3" placeholder="Ex. : erreur de saisie découverte sur la composition de Mathématiques"></textarea></div>`,
      `<button class="btn btn-secondary" onclick="App.closeModal()">Annuler</button>
       <button class="btn btn-warning" onclick="Statuts.rouvrirConfirme('${k}')"><i class="fas fa-lock-open"></i> Rouvrir</button>`);
  }
  function rouvrirConfirme(k) {
    const p = lire(k), motif = document.getElementById('st-motif')?.value.trim() || '';
    if (motif.length < 5) { App.toast('error', 'Motif obligatoire', 'Indiquez pourquoi ces résultats sont rouverts (5 caractères minimum).'); return; }
    try {
      p.items.forEach(i => { if (DB.getValidationResultats(i.id_classe, p.id_annee, i.id_periode)) DB.rouvrirResultats({ id_classe: i.id_classe, id_annee: p.id_annee, id_periode: i.id_periode, motif }); });
    } catch (err) { App.toast('error', 'Réouverture refusée', err.message, 8000); return; }
    retenir(p, 'provisoire'); App.closeModal();
    App.toast('success', 'Résultats rouverts', 'Les notes sont de nouveau modifiables ; résultats provisoires.');
    rafraichir();
  }

  return { etat, mention, libelleDocument, barre, demander, choisir, provisoire, confirmerDefinitif, definitif, rouvrir, rouvrirConfirme };
})();

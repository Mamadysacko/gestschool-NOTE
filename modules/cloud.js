/* ═══════════════════════════════════════════════════════════
   CLOUD — licence en ligne, synchronisation et mises à jour (application de bureau uniquement)
   Le service tourne dans le processus principal d'Electron ; cette page n'en reçoit que l'état, par le pont
   sécurisé window.gestCloud. Dans la version navigateur, ce module ne fait rien.
   Données envoyées : métadonnées techniques et diagnostics ; statistiques d'usage (nombres d'élèves, de classes…)
   seulement si le contrat le prévoit ET si l'établissement l'accepte ici. Jamais d'élèves, de notes ni de documents.
═══════════════════════════════════════════════════════════ */

const Cloud = (() => {
  const G = window.gestCloud;
  if (!G) return { actif: false, ouvrir() {} };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const date = iso => iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const jour = iso => iso ? new Date(iso).toLocaleDateString('fr-FR', { dateStyle: 'long' }) : '—';
  const ilYa = iso => {
    if (!iso) return 'jamais';
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    return m < 1 ? 'à l’instant' : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`;
  };
  let etat = null, maj = null, averti = false, majSignalee = null;
  const superAdmin = () => !!App.user && App.isSuperAdmin();

  /* ── Indicateur de la barre supérieure ── */
  function indicateur() {
    let b = document.getElementById('cloud-indicateur');
    if (!b) {
      const ancre = document.getElementById('topbar-year');
      if (!ancre) return;
      b = document.createElement('button');
      b.id = 'cloud-indicateur';
      b.type = 'button';
      b.className = 'cloud-indicateur';
      b.onclick = ouvrir;
      ancre.parentNode.insertBefore(b, ancre);
    }
    if (!etat) return;
    const l = etat.licence, s = etat.synchro;
    let classe = 'ok', icone = 'fa-cloud', texte = `Synchronisé ${ilYa(s.derniere_synchro)}`;
    if (!etat.configure) { classe = 'neutre'; icone = 'fa-hard-drive'; texte = 'Mode local'; }
    else if (l.etat === 'non_activee') { classe = 'neutre'; icone = 'fa-key'; texte = 'Licence non activée'; }
    else if (l.etat !== 'valide') { classe = 'ko'; icone = 'fa-triangle-exclamation'; texte = l.libelle; }
    else if (s.en_cours) { icone = 'fa-rotate fa-spin'; texte = 'Synchronisation…'; }
    else if (s.derniere_erreur) { classe = 'attente'; icone = 'fa-cloud-arrow-up'; texte = `Hors ligne · ${s.en_attente} en attente`; }
    if (maj && ['disponible', 'telechargement', 'pret'].includes(maj.statut)) { classe += ' maj'; }
    b.className = `cloud-indicateur ${classe}`;
    b.innerHTML = `<i class="fas ${icone}"></i><span>${esc(texte)}</span>${maj && ['disponible', 'pret'].includes(maj.statut) ? '<b class="cloud-pastille" title="Mise à jour disponible">1</b>' : ''}`;
    b.title = 'Licence, synchronisation et mises à jour';
  }

  /* ── Panneau ── */
  function ligne(t, v) { return `<tr><td>${esc(t)}</td><td>${v}</td></tr>`; }
  function htmlPanneau() {
    if (!etat) return '<p>Chargement…</p>';
    const l = etat.licence, s = etat.synchro;
    const peutActiver = superAdmin() || l.action === 'bloquer';
    const besoinCle = ['non_activee', 'remplacee', 'invalide', 'installation_desactivee', 'revoquee'].includes(l.etat) || etat.reactivation_requise;
    const classeEtat = l.etat === 'valide' ? 'ok' : ['non_configure', 'non_activee'].includes(l.etat) ? 'neutre' : 'ko';
    return `<div class="cloud-panneau" id="cloud-panneau">
      <section><h3><i class="fas fa-key"></i> Licence</h3>
        <p class="cloud-etat ${classeEtat}">${esc(l.libelle)}${l.action === 'bloquer' ? ' — utilisation suspendue' : ''}</p>
        ${etat.configure ? `<table class="cloud-table">
          ${l.client ? ligne('Établissement', esc(l.client)) : ''}
          ${l.type ? ligne('Type', esc(l.type)) : ''}
          ${l.etat !== 'non_activee' ? ligne('Expiration', l.expire_le ? esc(jour(l.expire_le)) : 'Aucune (perpétuelle)') : ''}
          ${l.hors_ligne_jusqu_au ? ligne('Fonctionnement hors ligne jusqu’au', esc(date(l.hors_ligne_jusqu_au))) : ''}
          ${ligne('Identifiant de l’installation', `<code>${esc(etat.installation_id)}</code>`)}
        </table>` : '<p class="cloud-note">Cette version n’est reliée à aucun service en ligne : l’application fonctionne entièrement sur ce poste.</p>'}
        ${etat.configure && (besoinCle || l.etat === 'non_activee') ? (peutActiver ? `
          <div class="cloud-activation"><label for="cloud-cle">Clé de licence</label>
            <div class="cloud-ligne"><input id="cloud-cle" type="text" autocomplete="off" spellcheck="false" placeholder="GS-XXXXX-XXXXX-XXXXX-XXXXX" maxlength="40">
            <button class="btn btn-primary" onclick="Cloud.activer()"><i class="fas fa-check"></i> Activer</button></div>
            <p class="cloud-note">Connexion Internet requise pour l’activation. La clé n’est pas conservée sur le poste.</p>
            <div id="cloud-activation-msg"></div></div>` : '<p class="cloud-note">Seul le Super Administrateur peut activer la licence.</p>') : ''}
      </section>
      ${etat.configure ? `<section><h3><i class="fas fa-rotate"></i> Synchronisation</h3>
        <table class="cloud-table">
          ${ligne('Dernière synchronisation réussie', `${esc(date(s.derniere_synchro))} <small>(${esc(ilYa(s.derniere_synchro))})</small>`)}
          ${ligne('Événements en attente d’envoi', String(s.en_attente))}
          ${s.derniere_erreur ? ligne('Dernière erreur', `<span class="cloud-erreur">${esc(s.derniere_erreur.message)}</span> <small>${esc(date(s.derniere_erreur.le))}</small>`) : ''}
          ${s.prochaine_tentative ? ligne('Nouvel essai automatique', esc(date(s.prochaine_tentative))) : ''}
          ${s.perdus ? ligne('Événements non conservés (file pleine)', String(s.perdus)) : ''}
        </table>
        <p class="cloud-note">« Synchronisé » signifie que le poste a contacté le serveur à cette date ; ce n’est pas une connexion permanente.</p>
        <button class="btn btn-secondary" onclick="Cloud.synchroniser()" ${s.en_cours || l.etat === 'non_activee' ? 'disabled' : ''}><i class="fas fa-rotate"></i> Synchroniser maintenant</button>
      </section>` : ''}
      <section><h3><i class="fas fa-download"></i> Mises à jour</h3>${htmlMaj()}</section>
      ${etat.configure ? `<section><h3><i class="fas fa-user-shield"></i> Confidentialité</h3>
        <p class="cloud-note">Sont transmis : l’identifiant de l’installation, la version, l’état technique et les erreurs de l’application.
        Aucune donnée d’élève, aucune note, aucun document n’est envoyé.</p>
        ${etat.partage_usage ? `<label class="cloud-consentement"><input type="checkbox" ${etat.consentement_usage ? 'checked' : ''} ${superAdmin() ? '' : 'disabled'} onchange="Cloud.consentir(this.checked)">
          Partager aussi des statistiques globales d’usage (nombre d’élèves, de classes, d’années) avec l’éditeur</label>` : '<p class="cloud-note">Statistiques d’usage : non prévues par votre contrat (non envoyées).</p>'}
      </section>` : ''}
    </div>`;
  }

  function htmlMaj() {
    if (!maj) return '<p class="cloud-note">—</p>';
    const tete = `<p>Version installée : <strong>${esc(maj.version_actuelle)}</strong>${maj.version_disponible ? ` · disponible : <strong>${esc(maj.version_disponible)}</strong>` : ''}${maj.obligatoire ? ' <span class="cloud-badge-ko">obligatoire</span>' : ''}</p>`;
    const notes = maj.notes ? `<details class="cloud-notes" open><summary>Notes de version</summary><div>${esc(maj.notes).replace(/\n/g, '<br>')}</div></details>` : '';
    const erreur = maj.erreur ? `<p class="cloud-erreur">${esc(maj.erreur)}</p>` : '';
    switch (maj.statut) {
      case 'non_configure': return `${tete}<p class="cloud-note">Mises à jour automatiques non configurées dans cette version : installez les nouvelles versions fournies par l’éditeur.</p>`;
      case 'portable': return `${tete}<p class="cloud-note">Version portable : elle ne se met pas à jour seule. ${etat?.versions?.disponible ? `La version ${esc(etat.versions.derniere)} est disponible : téléchargez-la auprès de l’éditeur.` : ''}</p>`;
      case 'verification': return `${tete}<p><i class="fas fa-spinner fa-spin"></i> Recherche de mise à jour…</p>`;
      case 'disponible': return `${tete}${notes}${erreur}<div class="cloud-ligne"><button class="btn btn-primary" onclick="Cloud.telecharger()"><i class="fas fa-download"></i> Télécharger</button>${maj.differable ? '<button class="btn btn-secondary" onclick="Cloud.differer()">Plus tard (24 h)</button>' : ''}</div>`;
      case 'telechargement': {
        const p = maj.progression || {};
        return `${tete}<div class="cloud-progression" role="progressbar" aria-valuenow="${p.pourcentage || 0}" aria-valuemin="0" aria-valuemax="100"><div style="width:${p.pourcentage || 0}%"></div></div>
          <p class="cloud-note">${p.pourcentage || 0} %${p.total ? ` · ${(p.transferes / 1048576).toFixed(1)} / ${(p.total / 1048576).toFixed(1)} Mo` : ''}${p.octets_s ? ` · ${(p.octets_s / 1024).toFixed(0)} Ko/s` : ''}</p>`;
      }
      case 'pret': return `${tete}${notes}<p class="cloud-note">La mise à jour est téléchargée. Une sauvegarde complète de la base est faite avant l’installation, puis l’application redémarre. Vos données et votre licence sont conservées.</p>
        <div class="cloud-ligne"><button class="btn btn-primary" onclick="Cloud.installer()"><i class="fas fa-rotate-right"></i> Installer et redémarrer</button>${maj.differable ? '<button class="btn btn-secondary" onclick="App.closeModal()">Plus tard</button>' : ''}</div>${erreur}`;
      case 'a_jour': return `${tete}<p class="cloud-ok"><i class="fas fa-circle-check"></i> L’application est à jour.</p><button class="btn btn-secondary" onclick="Cloud.verifier()">Rechercher une mise à jour</button>`;
      case 'non_autorisee': case 'erreur': return `${tete}${erreur}<button class="btn btn-secondary" onclick="Cloud.verifier()">Réessayer</button>`;
      default: return `${tete}${erreur}<button class="btn btn-secondary" onclick="Cloud.verifier()" ${etat?.licence?.etat === 'valide' ? '' : 'disabled'}>Rechercher une mise à jour</button>`;
    }
  }

  function ouvrir() {
    App.openModal('Licence, synchronisation et mises à jour', htmlPanneau(), '<button class="btn btn-secondary" onclick="App.closeModal()">Fermer</button>');
  }
  function rafraichirPanneau() {
    const p = document.getElementById('cloud-panneau');
    if (!p) return;
    const saisie = document.getElementById('cloud-cle')?.value;
    const msg = document.getElementById('cloud-activation-msg')?.innerHTML;
    p.outerHTML = htmlPanneau();
    if (saisie !== undefined && document.getElementById('cloud-cle')) document.getElementById('cloud-cle').value = saisie;
    if (msg && document.getElementById('cloud-activation-msg')) document.getElementById('cloud-activation-msg').innerHTML = msg;
  }

  /* ── Blocage (uniquement si la politique de l'éditeur le demande) ── */
  function blocage() {
    let v = document.getElementById('cloud-blocage');
    const bloquer = etat && etat.licence.action === 'bloquer';
    if (!bloquer) { v?.remove(); return; }
    if (!v) { v = document.createElement('div'); v.id = 'cloud-blocage'; v.className = 'cloud-blocage'; document.body.appendChild(v); }
    v.innerHTML = `<div class="cloud-blocage-carte"><i class="fas fa-lock"></i><h2>${esc(etat.licence.libelle)}</h2>
      <p>L’utilisation de l’application est suspendue. Vos données sont intactes et conservées sur ce poste.</p>
      <p>Contactez l’éditeur : <strong>${esc(Editeur.EDITEUR.email)}</strong> · ${esc(Editeur.EDITEUR.telephones[0])}</p>
      <div class="cloud-ligne"><button class="btn btn-primary" onclick="Cloud.ouvrir()">Saisir une clé ou synchroniser</button></div></div>`;
  }

  /* ── Actions ── */
  async function activer() {
    const champ = document.getElementById('cloud-cle');
    const msg = document.getElementById('cloud-activation-msg');
    if (!champ?.value.trim()) { champ?.focus(); return; }
    msg.innerHTML = '<p><i class="fas fa-spinner fa-spin"></i> Activation en cours…</p>';
    const r = await G.activer(champ.value.trim());
    champ.value = '';
    if (r.ok) { App.toast('success', 'Licence activée', r.licence?.libelle || ''); if (App.user) App.logAction?.('CLOUD_LICENCE', 'Licence en ligne activée'); }
    else if (document.getElementById('cloud-activation-msg')) document.getElementById('cloud-activation-msg').innerHTML = `<p class="cloud-erreur">${esc(r.message)}</p>`;
  }
  async function synchroniser() {
    const r = await G.synchroniser();
    if (r?.statut === 'ok') App.toast('success', 'Synchronisation réussie', r.envoyes ? `${r.envoyes} événement(s) envoyé(s)` : 'Aucun événement en attente');
    else if (r?.message) App.toast('warning', 'Synchronisation impossible', r.message);
  }
  const verifier = () => G.majVerifier();
  const telecharger = () => G.majTelecharger();
  async function installer() {
    const r = await G.majInstaller();
    if (!r.ok) App.toast('error', 'Mise à jour', r.message);
    else App.toast('info', 'Mise à jour', 'Sauvegarde effectuée : l’application va redémarrer.');
  }
  async function differer() { const r = await G.majDifferer(); if (r.ok) { App.toast('info', 'Mise à jour différée', 'Elle vous sera reproposée dans 24 heures.'); App.closeModal(); } }
  async function consentir(oui) {
    if (!superAdmin()) return;
    await G.consentement(oui);
    App.logAction?.('CLOUD_CONSENTEMENT', oui ? 'Partage des statistiques d’usage accepté' : 'Partage des statistiques d’usage refusé');
    envoyerUsage();
  }
  // Statistiques globales (nombres seulement), uniquement avec le double accord contrat + établissement
  function envoyerUsage() {
    if (!etat?.partage_usage || !etat?.consentement_usage) return;
    try {
      const a = DB.getAnneeActive();
      G.usage({ eleves: DB.getEleves(1).length, classes: a ? DB.getClasses(a.id).length : 0, annees: DB.getAnnees().length });
    } catch { /* base indisponible */ }
  }

  /* ── Réactions aux changements d'état ── */
  function surEtat(e) {
    etat = e;
    indicateur(); blocage(); rafraichirPanneau();
    if (!averti && e.licence.action === 'avertir' && e.licence.etat !== 'valide') {
      averti = true;
      App.toast('warning', 'Licence', `${e.licence.libelle}. Ouvrez « Licence et mises à jour » pour la régulariser.`);
    }
  }
  function surMaj(m) {
    maj = m;
    indicateur(); rafraichirPanneau();
    if (m.statut === 'disponible' && majSignalee !== m.version_disponible) {
      majSignalee = m.version_disponible;
      if (!m.obligatoire) App.toast('info', 'Mise à jour disponible', `Version ${m.version_disponible} : ouvrez « Licence et mises à jour ».`);
    }
    if (m.statut === 'pret' && m.obligatoire && !document.getElementById('cloud-panneau')) ouvrir();
  }

  function init() {
    G.surEtat(surEtat);
    G.surMaj(surMaj);
    G.etat().then(surEtat);
    G.majEtat().then(surMaj);
    G.surDemandeSauvegarde(() => DB.serialiser());
    // Erreurs de la page : signalées sans contenu de données (message, fichier, ligne)
    window.addEventListener('error', ev => G.signaler({ niveau: 'erreur', message: ev.message, source: String(ev.filename || '').split('/').pop(), ligne: ev.lineno }));
    window.addEventListener('unhandledrejection', ev => G.signaler({ niveau: 'erreur', message: String(ev.reason?.message || ev.reason || 'Promesse rejetée') }));
    // Accès depuis le menu utilisateur
    const menu = document.getElementById('user-dropdown');
    const aPropos = menu?.querySelector('button[onclick="App.aPropos()"]');
    if (aPropos && !document.getElementById('menu-cloud')) {
      const b = document.createElement('button');
      b.id = 'menu-cloud';
      b.innerHTML = '<i class="fas fa-cloud"></i> Licence et mises à jour';
      b.onclick = ouvrir;
      aPropos.before(b);
    }
    setInterval(() => { indicateur(); envoyerUsage(); }, 60000);
    setTimeout(envoyerUsage, 10000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  return { actif: true, ouvrir, activer, synchroniser, verifier, telecharger, installer, differer, consentir, get etat() { return etat; }, get maj() { return maj; } };
})();

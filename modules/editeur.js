/* ═══════════════════════════════════════════════════════════
   ÉDITEUR DU LOGICIEL — identité de l'entreprise qui conçoit et développe GEST SCHOOL
   Source unique : centre d'aide, fenêtre « À propos », écran de connexion.
   La fenêtre « À propos » de l'application de bureau (electron/main.js) reprend ces informations.
═══════════════════════════════════════════════════════════ */

const Editeur = (() => {
  const EDITEUR = {
    nom: 'SOCIÉTÉ KJS GROUP SARL',
    activites: 'Solutions numériques • Réseaux & systèmes • Formation',
    devise: 'Vision — Stratégie — Action',
    email: 'kjsgroup2025@gmail.com',
    telephones: ['+224 664-33-33-66'],
    logo: 'assets/kjs-group-logo.png',
    presentation: [
      'Fondée en 2025, la Société KJS.Group accompagne les entreprises, startups et jeunes talents dans leur développement au sein d’un monde numérique connecté. Nous intervenons dans la conception de solutions logicielles, la gestion de bases de données, le déploiement de systèmes ERP & CRM, l’installation de réseaux informatiques, ainsi que la formation professionnelle en informatique, réseaux et technologies Microsoft.',
      'KJS.Group a été fondée par trois jeunes diplômés en Génie Informatique, Télécommunications et Génie Logiciel, certifiés Cisco, unis par une vision commune : créer un écosystème numérique durable où les entreprises et les talents évoluent ensemble.'
    ],
    services: [
      'Conception et développement d’applications web et mobiles sur mesure',
      'Architecture et gestion de bases de données',
      'Analyse des besoins et rédaction de cahiers des charges',
      'Intégration, maintenance et évolution des solutions',
      'Optimisation et sécurisation applicative',
      'Conseil et expertise en ingénierie logicielle'
    ]
  };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tel = t => `<a href="tel:${esc(t.replace(/[^+\d]/g, ''))}"><i class="fas fa-phone"></i> ${esc(t)}</a>`;
  const contacts = () => `<a href="mailto:${esc(EDITEUR.email)}"><i class="fas fa-envelope"></i> ${esc(EDITEUR.email)}</a>${EDITEUR.telephones.map(tel).join('')}`;

  /** Fiche complète (centre d'aide) */
  function carteHtml() {
    const e = EDITEUR;
    return `<section class="aide-bloc editeur-carte" id="aide-editeur" aria-labelledby="editeur-titre">
      <div class="editeur-entete">
        <img class="editeur-logo" src="${esc(e.logo)}" alt="Logo ${esc(e.nom)}">
        <div>
          <div class="editeur-sur">Éditeur du logiciel</div>
          <h2 id="editeur-titre">${esc(e.nom)}</h2>
          <div class="editeur-activites">${esc(e.activites)}</div>
          <div class="editeur-devise">${esc(e.devise)}</div>
          <div class="editeur-contacts">${contacts()}</div>
        </div>
      </div>
      ${e.presentation.map(p => `<p class="editeur-texte">${esc(p)}</p>`).join('')}
      <div class="editeur-services-t">Nos services</div>
      <ul class="editeur-services">${e.services.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
      <p class="editeur-pied">GEST SCHOOL — version ${esc(App.VERSION)} · conçu et développé par ${esc(e.nom)}. Assistance, maintenance et clés de licence : ${esc(e.email)}.</p>
    </section>`;
  }

  /** Bloc résumé (fenêtre « À propos ») */
  function resumeHtml() {
    const e = EDITEUR;
    return `<div class="editeur-resume">
      <img class="editeur-logo" src="${esc(e.logo)}" alt="Logo ${esc(e.nom)}">
      <div><div class="editeur-sur">Conçu et développé par</div><strong>${esc(e.nom)}</strong>
        <div class="editeur-activites">${esc(e.activites)}</div><div class="editeur-devise">${esc(e.devise)}</div>
        <div class="editeur-contacts">${contacts()}</div></div>
    </div>`;
  }

  return { EDITEUR, carteHtml, resumeHtml };
})();

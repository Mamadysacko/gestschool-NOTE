// Réglages publics du portail (aucun secret ici).
export const CONFIG_PORTAIL = {
  // Adresse du serveur de la plateforme (Cloudflare Workers, offre gratuite). Vide = fonctions Firebase (offre Blaze).
  // Renseignée par : node scripts/configurer.mjs --serveur <adresse>
  urlServeur: '',
  region: 'europe-west1',
  // Clé de site reCAPTCHA Enterprise pour App Check (console Firebase → App Check). Vide = App Check non utilisé.
  appCheckCleSite: ''
};

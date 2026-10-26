// Connexion à Firebase. La configuration publique du projet est fournie par Firebase Hosting (/__/firebase/init.json) :
// aucun identifiant n'est écrit dans le code. En local (127.0.0.1), le portail utilise les émulateurs.
// SDK Firebase servi par le portail lui-même (scripts/construire-sdk-portail.mjs) : aucun script distant
import { initializeApp, initializeAppCheck, ReCaptchaEnterpriseProvider } from './vendor/firebase-12.19.0.js';
import { getAuth, connectAuthEmulator } from './vendor/firebase-12.19.0.js';
import { getFirestore, connectFirestoreEmulator } from './vendor/firebase-12.19.0.js';
import { getFunctions, connectFunctionsEmulator, httpsCallable, httpsCallableFromURL } from './vendor/firebase-12.19.0.js';
import { CONFIG_PORTAIL } from './config.js';

export const LOCAL = ['127.0.0.1', 'localhost'].includes(location.hostname);
const config = await (await fetch('/__/firebase/init.json')).json();
export const app = initializeApp(config);

// App Check (reCAPTCHA Enterprise) : activé dès qu'une clé de site est renseignée dans config.js
if (CONFIG_PORTAIL.appCheckCleSite && !LOCAL) {
  initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(CONFIG_PORTAIL.appCheckCleSite), isTokenAutoRefreshEnabled: true });
}

export const auth = getAuth(app);
export const db = getFirestore(app);
export const fonctions = getFunctions(app, CONFIG_PORTAIL.region);
// Serveur de la plateforme : Cloudflare Workers (config.js) ; en local, ?api=<adresse> permet de tester ce serveur
const apiLocale = LOCAL ? new URLSearchParams(location.search).get('api') : null;
export const URL_SERVEUR = (apiLocale || (LOCAL ? '' : CONFIG_PORTAIL.urlServeur) || '').replace(/\/+$/, '');
if (LOCAL) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8180);
  if (!URL_SERVEUR) connectFunctionsEmulator(fonctions, '127.0.0.1', 5001);
}

const fonction = (nom) => (URL_SERVEUR ? httpsCallableFromURL(fonctions, `${URL_SERVEUR}/${nom}`, { timeout: 120000 }) : httpsCallable(fonctions, nom, { timeout: 120000 }));
export const appeler = (nom, donnees) => fonction(nom)(donnees).then((r) => r.data);

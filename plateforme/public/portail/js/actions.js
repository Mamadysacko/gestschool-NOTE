// Appel des fonctions serveur depuis le portail, avec authentification renforcée : si le serveur demande une
// connexion récente, le mot de passe est redemandé puis l'opération est relancée une fois.
import { EmailAuthProvider, reauthenticateWithCredential } from './vendor/firebase-12.19.0.js';
import { auth, appeler } from './firebase.js';
import { formulaire, notifier } from './ui.js';

// Fenêtre de confirmation du mot de passe (remplace temporairement le formulaire en cours)
async function reauthentifier() {
  const ok = await formulaire('Confirmation de votre identité', [{ nom: 'mdp', libelle: 'Mot de passe', type: 'password', requis: true }], {
    valider: 'Confirmer',
    avertissement: 'Action sensible : confirmez votre mot de passe. Cette confirmation reste valable quelques minutes.',
    envoyer: async (v) => {
      try {
        await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, v.mdp));
        await auth.currentUser.getIdToken(true);
        return true;
      } catch {
        throw new Error('Mot de passe incorrect.');
      }
    }
  });
  return ok === true;
}

export async function executer(nom, donnees, { succes } = {}) {
  for (let essai = 0; essai < 2; essai++) {
    try {
      const r = await appeler(nom, donnees);
      if (succes) notifier(succes, 'ok');
      return r;
    } catch (e) {
      if (e.code === 'functions/failed-precondition' && e.details?.code === 'reauthentification' && essai === 0) {
        if (await reauthentifier()) continue;
        throw new Error('Action annulée : identité non confirmée.');
      }
      if (e.code === 'functions/failed-precondition' && e.details?.code === 'mfa') throw new Error('La double authentification est obligatoire pour cette action (paramètres de sécurité).');
      throw new Error(e.message || 'Erreur inattendue');
    }
  }
  return null;
}

// Formulaire → fonction serveur. Les erreurs s'affichent dans le formulaire, qui reste ouvert pour correction.
export function soumettre(titre, champs, nom, transformer = (v) => v, options = {}) {
  return formulaire(titre, champs, { ...options, envoyer: (v) => executer(nom, transformer(v), { succes: options.succes }) });
}

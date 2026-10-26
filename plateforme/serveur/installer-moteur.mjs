// Doit être importé EN PREMIER par worker.mjs : installe le moteur de données REST avant le chargement du code métier.
import * as moteur from '../functions/src/backend-rest.js';

globalThis.__PLATEFORME_MOTEUR__ = moteur.default || moteur;

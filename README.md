# GEST SCHOOL — Gestion scolaire

**Version 4.0** · application autonome (HTML, CSS, JavaScript), sans serveur : **application de bureau Windows** (installateur ou version portable) ou page à ouvrir dans le navigateur. Elle fonctionne entièrement **hors connexion**.

Conçu et développé par **SOCIÉTÉ KJS GROUP SARL** — *Solutions numériques • Réseaux & systèmes • Formation* — kjsgroup2025@gmail.com — +224 664-33-33-66.

GEST SCHOOL gère la scolarité et les notes d'un établissement : élèves, inscriptions et réinscriptions, classes et salles, matières et coefficients, saisie des notes, bulletins, rapports, statistiques, palmarès, certificats et attestations.

Le logiciel est livré **vierge**. Il ne contient ni données de démonstration ni comptes ordinaires, et n'est rattaché à aucun établissement. Le client configure son établissement au premier démarrage.

## Modules

| Menu | Contenu |
|---|---|
| Tableau de bord | Effectifs, moyennes, taux de réussite, avancement de la saisie, mise en route guidée |
| Scolarité | Élèves (import, photos, archivage), inscriptions avec anti-doublon et traçabilité, réinscriptions (passage, redoublement, retours), fiches papier |
| Pédagogie | Évaluations, saisie des notes, fiches de notes, historique note par note |
| Documents scolaires | Certificat de scolarité, attestation de niveau (numérotés) |
| Résultats | Bulletins, rapports (listes, classements, centralisatrices, rapport annuel, retours et interruptions), statistiques, palmarès |
| Paramétrage | École, années scolaires (clé de licence, reconduction), catégories, périodes, types d'évaluation, classes, salles, matières, modèles de documents, couleurs |
| Administration | Utilisateurs, rôles et permissions, journal, sauvegardes, licence |

La gestion financière (tarifs, paiements, dépenses) **ne fait pas partie** de GEST SCHOOL 4.0.

## Application de bureau Windows (Electron)

- **Pour le client** : `dist/GEST-SCHOOL-4.0.0-installation.exe` (installateur avec raccourcis) ou `dist/GEST-SCHOOL-4.0.0-portable.exe` (sans installation). L’icône est l’emblème GEST SCHOOL.
- **Pour construire** : `npm install`, puis `npm run dist`. Pour essayer sans construire : `npm start`.
- **Contenu livré** : l’application seule. Les tests, `archives/`, les documents Markdown et `database.txt` ne sont jamais empaquetés.
- **Sécurité de la fenêtre** :
  - aucun accès Node.js pour les pages (`contextIsolation`, `sandbox`) ;
  - seules les pages du dossier de l’application s’ouvrent, ainsi que les fenêtres d’aperçu et d’impression, avec les mêmes protections ; les liens web et e-mail vont au système ;
  - permissions refusées, sauf l’accès au fichier de données ;
  - une seule instance ;
  - outils de développement et débogage à distance désactivés dans la version installée ;
  - fusibles Electron : l’exécutable ne peut pas servir d’interpréteur Node.js, et l’intégrité de `app.asar` est vérifiée.
- Versions figées : Electron 44.6.0, electron-builder 26.15.3.
- Les exécutables ne sont pas signés (certificat de signature de code à acquérir) : Windows SmartScreen affiche un avertissement à la première ouverture.

## Démarrage rapide

1. Lancez l’application de bureau, ou ouvrez `index.html` avec Google Chrome ou Microsoft Edge.
2. Connectez-vous avec le compte Super Administrateur remis avec la licence.
3. Suivez l'**assistant de configuration**, qui comporte quatre étapes :
   - Établissement.
   - Année scolaire et clé de licence.
   - Classes.
   - Terminer.
4. Créez les comptes de l'équipe dans Administration → Utilisateurs.

La procédure complète figure dans [INSTALLATION-ET-DEPLOIEMENT.md](INSTALLATION-ET-DEPLOIEMENT.md). Le mode d'emploi illustré se trouve dans [GUIDE-PROCEDURES.html](GUIDE-PROCEDURES.html), et l'aide est aussi intégrée à l'application (menu Aide).

## Contenu du dossier

| Élément | Rôle |
|---|---|
| `index.html`, `app.js`, `app.css` | Application |
| `data.js` | Moteur de données, droits, licences, sauvegardes |
| `modules/cloud.js`, `electron/preload.js`, `electron/cloud/` | Licence en ligne, synchronisation, mises à jour automatiques (application de bureau) |
| `electron/cloud-config.json` | Adresses du service cloud et clé publique de vérification (aucun secret). Vide = mode local. |
| `plateforme/` | Portail de l’éditeur et services Firebase : licences, clients, installations, versions. Voir [plateforme/README.md](plateforme/README.md). |
| `scripts/publier-version.mjs`, `tests-cloud/` | Publication d’une version, tests du service cloud |
| `modules/` | Écrans de l'application, assistant de configuration, aide intégrée |
| `assets/` | Logo et icônes GEST SCHOOL |
| `lib/` | Bibliothèques PDF et Excel, lecteur Excel (SheetJS), police Inter et icônes Font Awesome : tout est inclus et fonctionne hors ligne |
| `modules/editeur.js` | Identité de l’éditeur (centre d’aide, À propos, écran de connexion) |
| `electron/main.js`, `package.json` | Application de bureau Windows et configuration de construction |
| `build/` | Icône Windows (`icon.ico`) et son script de génération |
| `dist/` | Exécutables générés (non versionnés) |
| `database.txt` | Modèle de fichier de données **vierge** (à lier depuis l'application) |
| `licences.html` | Raccourci vers Administration → Licence |
| `GUIDE-PROCEDURES.html` | Guide d'utilisation |
| `TEST-APPLICATION.html`, `tests/` | Tests automatiques et données de démonstration de test (jamais chargées par l'application) |
| `archives/client-ibk/` | Anciens documents et ressources de la version IBK SCHOOL, conservés pour l'historique (non utilisés) |

## Sécurité

- Aucun mot de passe ni aucune clé de licence n'est enregistré en clair : seules des empreintes salées sont conservées.
- Seul le Super Administrateur crée les comptes et attribue les droits. Le compte propriétaire, racine de la hiérarchie, gère le catalogue des clés de licence et la remise en état commerciale.
- Une clé de licence ne sert qu'une fois. Une clé révoquée ou supprimée n'est plus jamais acceptée.
- Une mise à jour du logiciel n'efface jamais les données d'un établissement.

## Limites connues

- Il n'y a pas de serveur : les données restent dans le navigateur du poste (localStorage et IndexedDB) et dans le fichier `database.txt` lié. L'usage simultané sur plusieurs postes n'est pas pris en charge ; il faut exporter et importer.
- Les clés de stockage internes conservent le préfixe historique `ibkschool_`, pour rester compatibles avec les bases existantes.
- Une politique de sécurité du contenu (CSP) interdit toute ressource distante. Elle autorise encore les scripts en ligne, car l'interface utilise des gestionnaires `onclick`.

## Historique

La version 4.1 apporte :

- La licence en ligne (facultative), avec un certificat signé par le serveur et une politique hors ligne configurable.
- La synchronisation des seules métadonnées techniques, avec une file d’attente persistante hors ligne.
- Les mises à jour automatiques, avec une sauvegarde vérifiée avant installation.
- Le portail de l’éditeur (`plateforme/`).

Les versions 1.0 à 3.1 (IBK SCHOOL) sont décrites dans [archives/client-ibk/HISTORIQUE-VERSIONS-IBK.md](archives/client-ibk/HISTORIQUE-VERSIONS-IBK.md).

La version 4.0 apporte :

- La marque GEST SCHOOL.
- Une base livrée vierge et l'assistant de configuration.
- Une gestion complète des clés de licence : ajout, modification, désactivation, révocation, suppression archivée.
- La remise en état commerciale.
- Des états vides explicites.
- Le retrait du module Finances.

# Plateforme KJS GROUP — licences, installations et mises à jour (Firebase)

Portail d’administration web et services serveur permettant à SOCIÉTÉ KJS GROUP SARL de gérer à distance les logiciels qu’elle commercialise : **GEST SCHOOL** (clés `GS-…`, dossier `Documents\IBK SCHOOL`) et **GEST SCHOOL SCOLARITÉ** (clés `GSS-…`, dossier `OneDrive\Bureau\scolarite ibk`). La plateforme gère :
- clients et établissements ;
- produits, licences et installations ;
- synchronisations et versions ;
- alertes, contrats, revenus et administrateurs.

Ce document est destiné à la personne qui configure, déploie et maintient la plateforme. **Pour la mise en service pas à pas et l’usage quotidien, suivez [GUIDE-MISE-EN-SERVICE.md](GUIDE-MISE-EN-SERVICE.md).**

**Projet de production :** `gestion-school-58746` (`.firebaserc`, alias `production`). Les tests utilisent le projet fictif `demo-gestschool`, sur les émulateurs uniquement.

**Les deux applications partagent le même client cloud** : `electron/cloud/` et `electron/preload.js` sont **identiques** dans les deux dossiers. Après toute modification de l’un, recopiez-le dans l’autre. Seuls diffèrent `electron/cloud-config.json` (produit) et le module de la page (`modules/cloud.js`).

---

## 0. Hébergement retenu : gratuit, sans carte bancaire

Le projet `gestion-school-58746` reste sur l’offre **Spark**, qui est gratuite. Cloud Functions et Secret Manager exigent l’offre Blaze, donc une carte bancaire. La plateforme est donc répartie ainsi :

- **Serveur** : **Cloudflare Workers**, gratuit jusqu’à 100 000 requêtes par jour ;
- **Fichiers de mise à jour** : **GitHub Releases**, dans des dépôts publics ;
- **Firebase** garde Authentication, Firestore et Hosting (portail).

| Élément | Fichiers | Rôle |
|---|---|---|
| Code métier, identique quel que soit l’hébergement | `functions/src/admin.js`, `client.js`, `maintenance.js`, `commun.js`, `crypto.js` | Descripteurs indépendants de l’hébergeur |
| Moteur Cloudflare | `serveur/worker.mjs`, `functions/src/backend-rest.js`, `wrangler.toml` | Routage, vérification des jetons Firebase, CORS, tâche de nuit ; Firestore et Auth par l’API REST, avec le compte de service |
| Moteur Firebase (Blaze, émulateurs) | `functions/index.js`, `functions/src/backend-admin.js` | Même code, via le SDK Admin |
| Mise en service | `scripts/envoyer-secrets-cloudflare.mjs`, `scripts/configurer.mjs` | Secrets du serveur ; adresses dans les applications, le portail et le serveur |

L’offre gratuite de Cloudflare limite chaque appel à 10 ms de calcul et à 50 sous-requêtes. La conception en tient compte :
- les événements et les alertes sont écrits par lots ;
- les paramètres, les produits et les versions sont gardés en cache 60 s, pour ménager le quota Firestore de 50 000 lectures par jour.

Procédure complète : [GUIDE-MISE-EN-SERVICE.md](GUIDE-MISE-EN-SERVICE.md).

## 1. Audit de l’existant (avant les travaux)

| Élément | Constat | Décision |
|---|---|---|
| Serveur, base de données | Aucun. Ni XAMPP ni MySQL (l’ancien `DB_school.sql` n’est plus utilisé). Les données sont dans `localStorage` et IndexedDB, avec un fichier lié `database.txt`. | Le cloud est une **couche ajoutée** : GEST SCHOOL continue de fonctionner entièrement hors ligne. |
| Licences | 10 empreintes de clés et un poivre dans `data.js`. Contrôle uniquement local, une clé par année scolaire. | Conservé pour la compatibilité avec les clients existants. S’y ajoute une **licence en ligne** dont le certificat est signé par le serveur. |
| Comptes prédéfinis | Compte propriétaire `makossagestshool`, stocké sous forme d’empreinte seulement. | Inchangé. |
| Migrations | `migrate()` vers le schéma 2.5, avec une copie de la base dans `localStorage`. | Une sauvegarde **sur disque**, vérifiée par SHA-256, est faite avant chaque mise à jour. |
| Exécutable | electron-builder : NSIS et version portable. Pas de `preload.js`, pas de mécanisme de mise à jour. | `preload.js` sécurisé et electron-updater ajoutés. **Seule la version NSIS se met à jour** (la version portable signale seulement les nouvelles versions). |
| Données Electron | `%APPDATA%\GEST SCHOOL`, en dehors du dossier d’installation | Conservées par l’installateur et le désinstalleur (`deleteAppDataOnUninstall: false`). |
| Risques de perte | Effacement des données du profil Windows, changement de poste | Sauvegardes avant mise à jour ; les procédures d’export de GEST SCHOOL restent inchangées. |

**Les versions 4.0.0 déjà distribuées ne se mettront pas à jour automatiquement.** Elles ne contiennent ni mécanisme de mise à jour ni adresse de serveur. Chaque poste doit installer **une fois** la version 4.1.0 (ou ultérieure) à la main. Les données sont conservées. Ensuite, les mises à jour sont automatiques.

## 2. Architecture

```
Portail (navigateur) ──Firebase Auth──► Cloud Functions (onCall) ──Admin SDK──► Firestore
        │  lecture seule, filtrée par les règles selon le rôle ─────────────────►  Firestore
GEST SCHOOL (Electron, processus principal)
        ├─ POST /activerInstallation (clé)      ─► Cloud Functions ─► Firestore
        ├─ POST /synchroniser (jeton d’installation) ─► Cloud Functions ─► Firestore
        └─ electron-updater ─► Firebase Hosting /mises-a-jour/<produit>/latest.yml + installateur
```

| Service | Rôle |
|---|---|
| Firebase Authentication | Comptes du portail (e-mail et mot de passe ; double authentification possible avec Identity Platform) |
| Cloud Firestore | Clients, produits, contrats, paiements, licences, installations, versions, événements, alertes, journal, paramètres |
| Cloud Functions (Node.js 22, `europe-west1`) | **Toutes** les écritures : activation et validation des licences, renouvellements, révocations, droits, synchronisation, maintenance quotidienne |
| Firebase Hosting | Portail (`/portail/`) et fichiers de mise à jour (`/mises-a-jour/<produit>/`) |
| Secret Manager | `LICENCE_POIVRE` (empreintes des clés), `LICENCE_CLE_PRIVEE` (signature Ed25519 des certificats) |
| App Check | Portail : reCAPTCHA Enterprise, activé dès qu’une clé de site est renseignée. Applications de bureau : **non applicable**, car Firebase ne propose aucun fournisseur d’attestation pour une application Windows. Elles s’authentifient avec un jeton par installation, et les essais de clés sont limités par adresse IP. |
| Analytics | **Non utilisé.** Le SDK Analytics ne fonctionne pas dans une application Electron chargée en `file://`, et le portail compte peu d’utilisateurs. Les indicateurs d’usage passent par la synchronisation, avec un double accord : contrat **et** établissement. |

Aucune clé privée, aucun compte de service et aucun secret ne figurent dans le code Electron, le portail, le dépôt ou l’installateur. L’application ne contient que la **clé publique** de vérification.

## 3. Données (Firestore)

| Collection | Contenu | Lecture | Écriture |
|---|---|---|---|
| `produits` | Code, nom, préfixe des clés, dernière version, version minimale | tous les rôles | fonctions |
| `clients` | Établissement, contacts, statut, données partagées (`technique` ou `technique_et_usage`) | tous | fonctions |
| `contrats` | Référence, période, montant, renouvellements | tous | fonctions |
| `paiements` | Sommes réellement reçues ; une annulation est tracée, jamais supprimée | super admin, commercial, audit | fonctions |
| `licences` | Produit, client, type, expiration, nombre maximal d’installations, politique hors ligne, statut, **empreinte** et aperçu de la clé | tous | fonctions |
| `installations` | Licence, poste, version, dernière synchronisation, état technique, usage (si accepté) | tous | fonctions |
| `versions` | Version, notes, obligatoire, migration incompatible, SHA-512, statut | tous | fonctions |
| `evenements` | Événements techniques. L’identifiant `installation_événement` rend l’envoi idempotent. | super admin, licences, support, audit | fonctions |
| `alertes` | Identifiant déterministe : pas de doublon | tous | fonctions |
| `journal` | Audit : acteur, rôle, action, valeurs avant et après, adresse IP | super admin, audit | fonctions |
| `administrateurs` | Rôle et état des comptes du portail | soi-même, super admin | fonctions |
| `parametres/global` | Politiques (voir § 6) | tous | fonctions |
| `cles`, `installations_secretes`, `limites` | Index des empreintes, jetons, limitation des essais | **personne** | fonctions |

Les règles sont dans [firestore.rules](firestore.rules). Le rôle est lu dans `administrateurs/{uid}` : la désactivation d’un compte prend effet immédiatement.

## 4. Rôles et permissions

| Action | Super admin | Licences | Commercial | Support | Audit |
|---|:-:|:-:|:-:|:-:|:-:|
| Clients, contrats | ✔ | ✔ | ✔ | – | – |
| Paiements | ✔ | – | ✔ | – | – |
| Licences : créer, renouveler, suspendre | ✔ | ✔ | – | – | – |
| Licences : révoquer, remplacer (**sensible**) | ✔ | ✔ | – | – | – |
| Installations : désactiver, réactiver | ✔ | ✔ | – | ✔ | – |
| Alertes : traiter | ✔ | ✔ | – | ✔ | – |
| Produits, maintenance | ✔ | – | – | – | – |
| Publier une version (**sensible**) | ✔ | – | – | – | – |
| Administrateurs, paramètres, effacement (**sensible**) | ✔ | – | – | – | – |

**Action sensible** : la connexion doit dater de moins de 15 minutes (durée paramétrable). Sinon, le portail redemande le mot de passe. Si le paramètre « double authentification obligatoire » est activé, le second facteur est exigé (Identity Platform requis). Il reste toujours au moins un super administrateur actif.

## 5. Licences

- **Clé** : `GS-XXXXX-XXXXX-XXXXX-XXXXX`.
  - 100 bits aléatoires, en base 32 de Crockford.
  - Le préfixe dépend du produit.
  - Elle est affichée **une seule fois**. Seule une empreinte HMAC-SHA-256 (avec le poivre secret) est conservée.
- **Cycle de vie** :
  - création ;
  - activation (première installation) ;
  - renouvellement, suspension, réactivation ;
  - révocation (définitive) ;
  - remplacement : nouvelle clé, ancienne refusée, installations transférées sans interruption ;
  - modification (nombre de postes, politique hors ligne).
- **Activations incompatibles détectées** (avec alerte) :
  - autre produit ;
  - limite de postes atteinte ;
  - clé remplacée, révoquée, suspendue ou expirée ;
  - installation désactivée.
- **Réinstallation** sur le même poste : reconnue par une empreinte de l’identifiant Windows de la machine (hachée). Elle ne consomme pas de place supplémentaire.
- **Certificat** : état de la licence signé en Ed25519 par le serveur. Le poste le vérifie avec la clé publique. Modifier le fichier local, copier le certificat d’un autre poste ou reculer l’horloge ne prolonge rien.

### Politique hors ligne (configurable)

- Après chaque synchronisation réussie, le poste peut fonctionner **N jours sans contact** :
  - 30 par défaut ;
  - réglable par licence ou globalement ;
  - sans dépasser l’expiration de la licence.
- Au-delà, la licence est « à revalider ». L’action est configurable :
  - `avertir` (défaut) : message dans l’application, aucun blocage ;
  - `bloquer` : écran de blocage ; les données restent intactes sur le poste.
- Un poste qui n’a pas activé de licence en ligne fonctionne comme avant (mode local), sauf si `exiger_activation` vaut `true` dans `electron/cloud-config.json`.
- **Une installation hors ligne n’est jamais présentée comme connectée.**
  - Le portail distingue « active récemment » (dernier contact il y a moins de 72 h, réglable) de « sans contact récent ».
  - Il n’affiche aucune connexion en temps réel.

## 6. Synchronisation (application de bureau)

- **Fréquence** : au démarrage, puis toutes les 15 minutes, et dès le retour de la connexion (vérifié toutes les 30 s).
- **Après un échec** : nouvel essai avec un délai qui double (de 30 s à 30 min au maximum), avec une part d’aléatoire.
- **Ce qui est envoyé** :
  - identifiant d’installation et version ;
  - état technique (système, file d’attente, échecs, dernière erreur) ;
  - événements : démarrage, arrêt, erreurs de la page, mises à jour, sauvegardes ;
  - statistiques d’usage, **seulement** si le client l’a accepté au contrat ET si l’établissement l’accepte dans l’application. Ce ne sont que des nombres : élèves, classes, années.
- **Jamais envoyé** : les élèves, les notes ou les documents.
- **File persistante** (`%APPDATA%\GEST SCHOOL\cloud\file-attente.json`) :
  - écriture atomique, avec une copie précédente ;
  - 5 000 événements au maximum (les informations partent en premier) ;
  - envoi par lots de 100.
  - Un événement n’est retiré qu’après accusé de réception. Un renvoi est reconnu comme doublon par le serveur.
- **Jeton d’installation** : chiffré par Windows (DPAPI) sur le disque. La page n’y a pas accès : `preload.js` n’expose que des fonctions.

## 7. Mises à jour automatiques

electron-updater, fournisseur « generic », fichiers servis par Firebase Hosting.

1. Le poste n’installe **que** la version publiée dans le portail. Le numéro **et** l’empreinte SHA-512 doivent correspondre à ce qui a été enregistré à la publication. Un fichier déposé mais non publié, ou modifié, est refusé.
2. **Mise à jour facultative** : proposée, avec les notes de version. Elle peut être différée de 24 h.
3. **Mise à jour obligatoire** (version minimale) : téléchargée d’office, et son installation ne peut pas être différée.
4. **Avant l’installation** : sauvegarde complète de la base dans `%APPDATA%\GEST SCHOOL\sauvegardes-mise-a-jour\`.
   - Elle est accompagnée d’un fichier `.sha256` et relue après écriture.
   - Les 5 dernières sont conservées.
   - Si la version annonce une **migration incompatible** et que la sauvegarde échoue, l’installation est **suspendue**.
5. **Après le redémarrage** : le résultat (succès ou échec) est journalisé et remonté au portail. Un échec crée une alerte.
6. **Ce qui est conservé** : les données (profil Windows), la licence et l’identifiant d’installation. L’installateur ne touche pas au profil.

**Signature de code** : les exécutables ne sont pas signés. Une fois le certificat de l’éditeur acquis, renseignez `win.signtoolOptions` et `win.publisherName` dans `package.json`. electron-updater vérifiera alors aussi la signature de chaque mise à jour.

## 8. Mise en service de Firebase (une seule fois)

> Pour le projet `gestion-school-58746`, les étapes 4 à 6 et 10 sont **déjà faites** : projet lié, secrets générés hors des projets, super administrateur `sacko2120@gmail.com`, applications configurées. Les deux produits sont créés automatiquement à l’initialisation. Suivez [GUIDE-MISE-EN-SERVICE.md](GUIDE-MISE-EN-SERVICE.md).

Prérequis :
- Node.js 22 ;
- Java 21 ou plus récent (émulateurs uniquement) ;
- un compte Google de l’entreprise.

1. **Créer le projet** dans la console Firebase, par exemple `kjs-group-plateforme`. Passer au forfait **Blaze** : Cloud Functions et Secret Manager l’exigent ; le coût est à l’usage, avec une gratuité mensuelle.
2. **Authentication** :
   - activer « E-mail/Mot de passe » ;
   - désactiver la création de comptes par les utilisateurs (paramètre « Actions de l’utilisateur » : désactiver l’inscription) ;
   - facultatif : passer à Identity Platform pour la double authentification.
3. **Firestore** : créer la base en mode production, région `eur3` ou `europe-west1`.
4. **Dans `plateforme/`** :
   ```
   npm install
   cd functions && npm install && cd ..
   npx firebase login
   npx firebase use --add          (choisir le projet, alias « production »)
   ```
5. **Secrets** (jamais dans le dépôt) :
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" > %USERPROFILE%\poivre.txt
   npx firebase functions:secrets:set LICENCE_POIVRE --data-file %USERPROFILE%\poivre.txt
   node scripts/generer-cles-signature.mjs %USERPROFILE%\Documents\KJS-cle-privee-licences.pem
   npx firebase functions:secrets:set LICENCE_CLE_PRIVEE --data-file %USERPROFILE%\Documents\KJS-cle-privee-licences.pem
   ```
   Conservez la clé privée et le poivre dans un coffre, puis supprimez les fichiers temporaires. Si le poivre est perdu, toutes les clés émises deviennent invalides.
6. **Premier super administrateur** : créer `functions/.env.<id-du-projet>` contenant `SUPER_ADMIN_EMAIL=adresse@entreprise`.
7. **Déployer** : `npx firebase deploy`. Cette commande envoie les règles, les index, les fonctions et le portail.
8. **Première connexion** :
   1. Créez le compte dans la console (Authentication → Ajouter un utilisateur), avec l’adresse de l’étape 6.
   2. Connectez-vous sur `https://<projet>.web.app/portail/`.
   3. Cliquez sur « Envoyer l’e-mail de vérification », puis ouvrez le lien reçu.
   4. Reconnectez-vous, puis cliquez sur « Initialiser la plateforme ».
   5. Créez ensuite les autres administrateurs depuis le portail.
9. **Facultatif, App Check** (portail) : créer une clé reCAPTCHA Enterprise, la renseigner dans `public/portail/js/config.js` et dans la console App Check, puis déployer avec `EXIGER_APP_CHECK=true` dans `functions/.env.<projet>`.
10. **Application de bureau** : renseigner `electron/cloud-config.json` (dossier GEST SCHOOL) :
    ```json
    { "produit": "gestschool",
      "url_fonctions": "https://europe-west1-<projet>.cloudfunctions.net",
      "url_mises_a_jour": "https://<projet>.web.app/mises-a-jour/gestschool",
      "cle_publique": "-----BEGIN PUBLIC KEY-----\n…\n-----END PUBLIC KEY-----\n",
      "intervalle_minutes": 15, "exiger_activation": false }
    ```
    Puis : portail → Produits → créer `gestschool` (préfixe `GS`).

## 9. Publier une nouvelle version de GEST SCHOOL

1. Dans `package.json`, augmentez `version` (par exemple 4.1.1), puis lancez `npm run dist`.
2. `npm run publier` : vérifie le SHA-512 de l’installateur par rapport à `latest.yml`, puis copie les fichiers dans `plateforme/public/mises-a-jour/gestschool/`.
3. Déployez les fichiers : `cd plateforme && npx firebase deploy --only hosting`. Ils sont alors en ligne, mais les postes ne les installent pas encore.
4. Portail → Versions et publications → « Publier une version ».
   - Les valeurs sont lues dans `latest.yml`. Ajoutez les notes de version et cochez « obligatoire » ou « migration incompatible » si nécessaire.
   - Action sensible : le mot de passe peut être redemandé.
5. Les postes la reçoivent à leur prochaine synchronisation. Suivez le taux d’adoption dans Versions et dans Installations.
6. **En cas de défaut** : « Retirer » la version. La version publiée précédente redevient la référence.

## 10. Sauvegarde, restauration, conservation

| Sujet | Procédure |
|---|---|
| Sauvegardes Firestore | Console → Firestore → Sauvegardes de reprise après sinistre : planification quotidienne, conservation 14 jours. Ou bien : `gcloud firestore backups schedules create --database="(default)" --recurrence=daily --retention=14d` |
| Restauration à une date | Activer la récupération à un instant donné (PITR, 7 jours), puis restaurer dans une nouvelle base : `gcloud firestore databases restore …` |
| Export manuel | `gcloud firestore export gs://<bucket>/export-AAAA-MM-JJ`. Pour réimporter : `gcloud firestore import gs://<bucket>/export-…` |
| Conservation | Événements techniques : 180 jours. Journal : 3 ans. Purge chaque nuit (paramétrable dans le portail). |
| Effacement d’un client | Fiche client → « Effacer les données techniques » : événements supprimés, fiche et postes anonymisés. Les licences, contrats et paiements sont conservés (obligations comptables). |
| Accès aux données | La plateforme ne reçoit **aucune** donnée scolaire. Le portail n’affiche que les métadonnées autorisées par le contrat. Il n’existe ni accès caché ni contournement. |

## 11. Commandes

| Commande (dans `plateforme/`) | Effet |
|---|---|
| `node scripts/secrets-emulateur.mjs` | Secrets de **test** pour les émulateurs (non versionnés) |
| `npm run emulateurs` | Émulateurs Auth, Firestore, Functions et Hosting. Portail : http://127.0.0.1:5050/portail/ |
| `npm test` | Toutes les suites sur les émulateurs, avec les fonctions Firebase (Java 21 requis) |
| `npm run test:cloudflare` | Les mêmes suites contre le serveur Cloudflare exécuté localement (moteur workerd, sans compte) |
| `npm run deployer` | Règles Firestore, index et portail sur Firebase (offre gratuite) |
| `npm run serveur:deployer` | Déploiement du serveur sur Cloudflare Workers |

| Commande (dans le dossier GEST SCHOOL) | Effet |
|---|---|
| `npm run test:cloud` | Tests unitaires du service cloud de l’application |
| `npm run dist` | Installateur NSIS et version portable |
| `npm run publier` | Préparation des fichiers de mise à jour (§ 9) |

## 12. Tests réalisés (émulateurs, 23/10/2026)

| Suite | Résultat |
|---|---|
| Règles Firestore (lecture par rôle, aucune écriture, comptes désactivés, collections internes) | 16/16 |
| Fonctions : rôles, validation, cycle de vie des licences, activations, limites, synchronisation, doublons, authentification renforcée, versions, paiements, maintenance, conservation, effacement, journal, historique | 23/23 |
| Synchronisation : application ↔ serveur, coupure réseau, redémarrage pendant la coupure, aucune perte, aucun doublon, consentement, suspension, désactivation | 7/7 |
| Portail (Chrome) : indicateurs égaux à la base, 12 modules, recherche, filtres, création de licence, suspension, alertes, rôles, téléphone, CSP sans erreur | 12/12 |
| GEST SCHOOL (Electron) : indicateur, activation, jeton chiffré, remontée d’erreur, isolement des fenêtres d’impression | 5/5 |
| GEST SCHOOL SCOLARITÉ (Electron) : premier compte, activation par le panneau, clé d’un autre produit refusée, remontée d’erreur, CSP stricte | 6/6 |
| **Mise à jour réelle, GEST SCHOOL** : installation de 4.1.0 → publication de 4.1.1 → téléchargement → sauvegarde vérifiée → installation et redémarrage automatiques → données, licence et installation intactes → désinstallation | 5/5 |
| **Mise à jour réelle, SCOLARITÉ** : 4.2.0 → 4.2.1, même déroulé | 5/5 |
| GEST SCHOOL SCOLARITÉ : tests de l’application (non-régression) | 121 + 49 étapes |
| Service cloud, tests unitaires : stockage atomique, file d’attente, certificats, horloge, hors ligne, reprise, doublons, politique de mise à jour | 15/15 |
| GEST SCHOOL : tests intégrés (non-régression) | 84/84 |

**Non testé, faute de projet Firebase réel** : le déploiement en production, l’envoi réel des e-mails (vérification, mot de passe), App Check et la double authentification (Identity Platform). Ces étapes sont à vérifier après la mise en service (§ 8).

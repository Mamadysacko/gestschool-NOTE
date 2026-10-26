# GEST SCHOOL 4.0 — Installation, déploiement et maintenance

Ce document est destiné à la personne qui installe GEST SCHOOL chez un client et en assure la maintenance.

---

## 1. Prérequis

| Élément | Exigence |
|---|---|
| Système | Windows 10/11 64 bits pour l’application de bureau ; Windows, macOS ou Linux pour la version navigateur |
| Navigateur | Aucun pour l’application de bureau. Version navigateur : Google Chrome ou Microsoft Edge récent, nécessaires pour lier le fichier de données ; Firefox fonctionne sans cette liaison. |
| Serveur, base de données, installation | Aucun |
| Internet | Inutile : polices, icônes et bibliothèques PDF et Excel sont incluses dans `lib/`. |
| Livré avec la licence | Les identifiants du compte Super Administrateur et les clés de licence (une clé par année scolaire). Ce document est confidentiel et n'est jamais placé dans le dossier de l'application. |

## 2. Installation

### Application de bureau (recommandée)

1. Lancez `GEST-SCHOOL-4.0.0-installation.exe`, choisissez le dossier d’installation et terminez. Un raccourci **GEST SCHOOL** est créé sur le bureau et dans le menu Démarrer. La version `GEST-SCHOOL-4.0.0-portable.exe` se lance sans installation.
2. À la première ouverture, Windows SmartScreen peut afficher « Windows a protégé votre ordinateur », car l’exécutable n’est pas encore signé. Cliquez sur « Informations complémentaires », puis sur « Exécuter quand même », uniquement si le fichier provient de l’éditeur.
3. **Fichier de données** : depuis le badge en haut de l’écran, créez le fichier de données dans *Documents*, par exemple `Documents\GEST SCHOOL\database.txt`. Le dossier d’installation est en lecture seule.
4. La base de travail est conservée dans le profil Windows de l’utilisateur (`%APPDATA%\GEST SCHOOL`). Elle est **distincte** de celle de la version navigateur. Pour reprendre une base existante, exportez-la dans l’ancienne version (Administration → Sauvegardes), puis importez le fichier dans l’application de bureau.

Le menu *Aide › À propos* et le centre d’aide présentent l’éditeur, SOCIÉTÉ KJS GROUP SARL, et ses coordonnées.

### Version navigateur

1. Copiez le dossier complet de GEST SCHOOL sur le poste, par exemple `C:\GEST SCHOOL\`. N'incluez pas `tests/`, `TEST-APPLICATION.html` ni `archives/` chez le client : ces éléments ne servent qu'au développement.
2. Créez un raccourci vers `index.html` sur le bureau.
3. Ouvrez `index.html` avec Chrome ou Edge. L'écran de connexion GEST SCHOOL s'affiche.

L'installation est vierge. Le seul compte est le compte Super Administrateur propriétaire ; il n'existe aucun compte de démonstration (`admin`, `directeur`…).

## 3. Première configuration

1. Connectez-vous avec le compte Super Administrateur. L'**assistant de configuration** s'ouvre automatiquement :

   | Étape | Contenu | Obligatoire |
   |---|---|---|
   | Établissement | Nom officiel, sigle, logo (PNG/JPG ≤ 3 Mo), adresse, contacts, responsables | Le nom seulement |
   | Année scolaire | Libellé, dates, **clé de licence**, niveaux (primaire, collège, lycée) | Oui, pour créer l'année |
   | Classes | Classes de chaque niveau, ordre de progression automatique | Non |
   | Terminer | Récapitulatif, liaison du fichier de données | — |

   L'assistant peut être rouvert à tout moment depuis le tableau de bord ou depuis Paramétrage → École.

2. **Sécurisez le compte Super Administrateur** : ouvrez le menu utilisateur, puis Mon compte, et changez le mot de passe. Le compte propriétaire ne peut être ni supprimé, ni désactivé, ni modifié par un autre compte.
3. Créez les comptes de l'équipe dans Administration → Utilisateurs. Rôles proposés :
   - Directeur.
   - Enseignant.
   - Secrétaire.
   - Rôles personnalisés.

   Seul le Super Administrateur crée les comptes et attribue les droits.
4. Complétez le paramétrage pédagogique :
   - Matières et coefficients (Paramétrage → Matières).
   - Affectations.
   - Périodes.
   - Types d'évaluation.
   - Modèles de documents.
5. **Liez le fichier de données** : utilisez le badge en haut de l'écran ou l'étape Terminer, puis choisissez `database.txt` dans le dossier de l'application. Chaque enregistrement est alors copié dans ce fichier.

## 4. Fonctionnement des licences

> **Depuis la version 4.1 : licence en ligne (facultative).** En plus des clés d’année scolaire décrites ci-dessous, une licence en ligne peut être émise depuis le portail de l’éditeur. Elle s’active dans le menu utilisateur → « Licence et mises à jour ». Elle permet le suivi à distance et les mises à jour automatiques. Un poste non activé fonctionne comme avant. Le fonctionnement complet est décrit dans [plateforme/README.md](plateforme/README.md).

- Chaque **nouvelle année scolaire** exige une clé au format `MKS-XXXXX-XXXXX-XXXXX-XXXXX`.
- Une clé ne sert qu'**une seule fois**, pour toujours. Son utilisation est enregistrée dans la base et dans un registre global du navigateur, qui survit à la réinitialisation, à la restauration et à la remise en état commerciale.
- Seules des empreintes salées des clés sont stockées ; aucune clé n'est enregistrée en clair. Une clé générée n'est affichée qu'une seule fois.
- Les clés se consultent dans **Administration → Licence** (Super Administrateur), où l'on peut aussi vérifier une clé sans la consommer.
- Gestion du catalogue (compte propriétaire uniquement) :

| Action | Effet |
|---|---|
| Ajouter | Clé saisie ou générée, établissement, expiration, notes |
| Modifier | Établissement, libellé, notes ; l'expiration et la valeur seulement si la clé n'a pas servi |
| Désactiver / Réactiver | Suspension réversible |
| Révoquer | Définitive, avec un motif obligatoire ; la clé reste visible mais est toujours refusée |
| Supprimer | Confirmation en saisissant `SUPPRIMER`. La clé est archivée (section « Archives de traçabilité ») et mise en liste noire : elle est refusée même si on la saisit de nouveau. |

Statuts possibles d'une clé :

- disponible ;
- utilisée ;
- suspendue ;
- révoquée ;
- expirée.

Toutes les opérations sont inscrites au journal. Aucune opération sur une clé ne modifie les années ni les données scolaires.

## 5. Données statiques retirées de la version commerciale

| Retiré | Où | Devenir |
|---|---|---|
| Établissement «  » (Dixinn, Conakry), élèves, classes, notes et années de démonstration | `data.js` | Déplacés dans `tests/donnees-demo.js`, utilisé seulement par les tests |
| Comptes de démonstration `admin/admin123` et `directeur/dir123` | `data.js` | Supprimés de l'application ; ils figurent seulement dans les données de test |
| En-tête officiel prérempli (République de Guinée, ministère, IRE/DCE/DSSE…) | `data.js` (migration) | Supprimé : les champs sont vides et à renseigner |
| Logo IBK (`logo.js`, `LOGO IBK.png`) et drapeau (`drapeau.js`, `drapeau.png`) | Racine | `archives/client-ibk/ressources/` |
| Devise imposée « GNF » et exemples propres à un pays dans les formulaires | `modules/parametrage.js`, `modules/scolarite.js` | Remplacés par des exemples neutres |
| Classe CSS `rep-guinee` | `modules/fiches.js` | Renommée `rep-pays` |
| Schéma MySQL `DB_school.sql` (inutilisé) | Racine | `archives/client-ibk/ressources/` |
| Documentation IBK SCHOOL (`GUIDE-DEMARRAGE.md`, `VERIFICATION-FINALE.md`, `LISEZMOI.txt`, `TEST-DIAGNOSTIC.html`, `documentation/`) | Racine | `archives/client-ibk/` |
| Feuille de style inutilisée `css/licence.css` | `css/` | `archives/client-ibk/ressources/` |
| Ancien `database.txt` (nom « Établissement à configurer ») | Racine | Remplacé par un modèle vierge, non configuré, sans compte |
| Module Finances (tarifs, paiements, reçus, dépenses, rôle Comptable) | Application | Retiré à la demande du client |

Les bases existantes sont migrées sans perte, comme suit :

- Le rôle Comptable, s'il a été ajouté automatiquement et n'est porté par aucun compte, est retiré.
- Les droits « finances » sont retirés de tous les rôles.
- Les anciens enregistrements financiers ne sont jamais effacés automatiquement.

## 6. Tests

| Test | Comment |
|---|---|
| Page de tests intégrée | Ouvrez `TEST-APPLICATION.html` (84 tests en 11 séries). Elle travaille sur une copie isolée et ne touche pas aux données réelles. |
| Menu « Tests » | Visible seulement par le compte propriétaire, dans la version navigateur (la page de tests n’est pas livrée dans l’application de bureau) |
| Vérification manuelle | Installation vierge, puis assistant, première année, inscription d'un élève, saisie de notes, bulletin, sauvegarde et restauration |

Résultats de la version 4.0 :

- Page de tests : 84/84 dans Chrome et dans Edge.
- Suites automatiques du moteur de données et de l'interface (Chrome headless) : toutes réussies, sans aucune erreur JavaScript.

## 7. Déploiement d'une mise à jour

**Application de bureau 4.1 et suivantes, mise à jour automatique** :
- La nouvelle version se publie depuis le portail : `npm run dist`, puis `npm run publier`, puis déploiement de Hosting, puis « Publier une version » (voir [plateforme/README.md § 9](plateforme/README.md)).
- Chaque poste dont la licence en ligne est activée la télécharge. Il sauvegarde la base (fichier vérifié par SHA-256 dans `%APPDATA%\GEST SCHOOL\sauvegardes-mise-a-jour`), puis l’installe et redémarre. Les données et la licence sont conservées.
- La version portable ne se met pas à jour seule.

**Postes en version 4.0.0** : cette version ne contient pas de mécanisme de mise à jour. Installez **une fois** la version 4.1.0 à la main : sauvegardez et exportez la base, puis lancez `GEST-SCHOOL-4.1.0-installation.exe`. L’installateur remplace le programme sans toucher à la base du profil Windows ni au fichier de données. Les mises à jour suivantes seront automatiques.

**Construire une nouvelle version** : augmentez `version` dans `package.json`, puis lancez `npm run dist`. Renseignez d’abord `electron/cloud-config.json` avec les adresses du projet Firebase et la clé publique. Si ce fichier reste vide, la version fonctionne en mode local, sans licence en ligne ni mise à jour automatique.

**Version navigateur** :

1. **Sauvegardez d'abord** : ouvrez Administration → Sauvegardes, faites « Créer une sauvegarde », puis exportez le fichier.
2. Remplacez les fichiers de l'application : `index.html`, `app.*`, `data.js`, `modules/`, `assets/`, `lib/`. Ne remplacez pas le `database.txt` du client.
3. Rouvrez `index.html` et videz le cache si nécessaire (Ctrl+F5). Les fichiers sont versionnés (`?v=4.0`).

La mise à jour migre la base automatiquement, **sans jamais effacer les données**.

## 8. Sauvegarde, restauration et maintenance

| Opération | Procédure |
|---|---|
| Sauvegarde interne | Administration → Sauvegardes → Créer une sauvegarde. Les 5 dernières sont conservées. |
| Sauvegarde externe | Exportez la base (fichier `GESTSCHOOL_sauvegarde_….txt`) au moins chaque semaine et avant chaque fin de période. Conservez-la hors du poste (clé USB, cloud). |
| Fichier lié | `database.txt` est mis à jour à chaque enregistrement ; copiez-le régulièrement. |
| Restauration | Administration → Sauvegardes → restaurer une sauvegarde interne ou importer un fichier |
| Journal | Administration → Journal : toutes les actions sensibles sont tracées. |
| Changement de poste | Exportez la base sur l'ancien poste, installez GEST SCHOOL sur le nouveau, puis importez le fichier. |
| Remise en état commerciale | Compte propriétaire seulement : Administration → Sauvegardes → Remise en état commerciale, confirmée en saisissant `REMISE A ZERO`. Une sauvegarde est créée et téléchargée avant toute suppression. Le compte propriétaire, les licences et les sauvegardes sont conservés. Cette opération n'est jamais exécutée automatiquement. |

> Ne videz jamais les données de navigation du navigateur (cookies et données de site) sur le poste de GEST SCHOOL sans sauvegarde externe récente.

## 9. Limites

- **Pas de serveur** : les données résident dans le navigateur du poste (localStorage, avec un miroir IndexedDB) et dans le fichier lié. L'usage simultané sur plusieurs postes n'est pas pris en charge.
- Les clés de stockage internes gardent le préfixe `ibkschool_`, pour rester compatibles avec les bases existantes.
- La gestion financière n'est pas incluse dans la version 4.0.

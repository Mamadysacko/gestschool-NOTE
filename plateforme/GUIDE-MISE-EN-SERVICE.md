# Guide de mise en service et d’exploitation — Plateforme KJS GROUP (version gratuite, sans carte bancaire)

**Projet Firebase :** `gestion-school-58746` (offre gratuite **Spark**) · **Portail :** https://gestion-school-58746.web.app/portail/
**Applications gérées :** GEST SCHOOL (clés `GS-…`) et GEST SCHOOL SCOLARITÉ (clés `GSS-…`)
**Premier super administrateur :** sacko2120@gmail.com

---

## Pourquoi cette organisation

Firebase n’autorise les **fonctions serveur** (Cloud Functions) et les **secrets** qu’avec l’offre payante Blaze, qui exige une carte bancaire. La plateforme utilise donc trois services **gratuits, sans carte bancaire**, qui autorisent l’usage commercial :

| Rôle | Service gratuit | Limite gratuite | Usage prévu |
|---|---|---|---|
| Comptes du portail, base de données, site du portail | **Firebase Spark** (Authentication, Firestore, Hosting) | Firestore : 50 000 lectures et 20 000 écritures par jour | ≈ 300 à 400 postes synchronisés chaque heure |
| Serveur (licences, synchronisation, administration, maintenance de nuit) | **Cloudflare Workers** | 100 000 requêtes par jour | ≈ 24 requêtes par poste et par jour |
| Fichiers des mises à jour (installateurs de 115 Mo) | **GitHub Releases** (dépôt public) | Sans limite pratique de téléchargement | Toutes les mises à jour |

Le code serveur est le même que celui prévu pour Firebase. Si vous passez un jour à l’offre Blaze, il pourra y être déployé tel quel.

> Les fichiers d’installation déposés sur GitHub sont **publics**, comme sur le site de n’importe quel éditeur. Cela ne pose pas de problème : sans clé de licence valide, l’application ne peut pas être activée, et rien de confidentiel n’y figure (aucun secret, uniquement la clé publique de vérification).

**Tout a été testé avant ce guide**, sur le vrai moteur de Cloudflare et des émulateurs Firebase : 53 tests du serveur, du portail et des deux applications. Une mise à jour réelle a aussi été faite de bout en bout : installation de la 4.1.0, téléchargement de la 4.1.1 depuis une adresse de type GitHub, sauvegarde, installation et redémarrage, avec des données intactes.

---

## Étape 1 — Console Firebase (offre gratuite Spark)

Ouvrez https://console.firebase.google.com/project/gestion-school-58746 :

1. **Ne passez pas à Blaze** : rien ne l’exige.
2. **Authentication** → *Commencer* → *Mode de connexion* : activez **Adresse e-mail/Mot de passe**.
3. **Firestore Database** → *Créer une base de données*.
   - Choisissez le **mode production**.
   - Emplacement : **`eur3` (Europe)** ou `europe-west1`. Il ne pourra plus être changé.
4. **Clé du compte de service** (permet au serveur Cloudflare d’accéder à la base) :
   - roue dentée → **Paramètres du projet** → onglet **Comptes de service** → **Générer une nouvelle clé privée** → *Générer la clé* ;
   - enregistrez le fichier `.json` **dans** `C:\Users\hp\Documents\KJS-SECRETS-CONFIDENTIEL\`, jamais ailleurs.

## Étape 2 — Créer les deux comptes gratuits

1. **Cloudflare** : https://dash.cloudflare.com/sign-up. Il suffit d’un e-mail et d’un mot de passe, sans carte. Validez l’e-mail reçu.
2. **GitHub** : https://github.com/signup, sans carte. Créez ensuite **deux dépôts publics** (bouton *New repository*, cochez *Public* et *Add a README file*) :
   - `gestschool-mises-a-jour`
   - `gestscolarite-mises-a-jour`

Notez votre **nom de compte GitHub**.

## Étape 3 — Déployer (PowerShell)

Toutes les commandes se tapent dans le dossier de la plateforme :

```powershell
cd "C:\Users\hp\Documents\IBK SCHOOL\plateforme"
```

**3.1 — Règles de sécurité et portail** (sur Firebase, offre gratuite)

```powershell
npx firebase login
npm run deployer
```

Le résultat attendu se termine par `Deploy complete!`. Si vous êtes déjà connecté à Firebase, `firebase login` le signale simplement.

**3.2 — Le serveur** (sur Cloudflare)

```powershell
npx wrangler login
npm run serveur:deployer
```

- `wrangler login` ouvre le navigateur : connectez-vous à Cloudflare, puis cliquez sur **Allow**.
- Au premier déploiement, Cloudflare vous demande de **choisir un sous-domaine `workers.dev`**, par exemple `kjsgroup`. Il est gratuit.
- À la fin, l’adresse du serveur s’affiche, par exemple **`https://kjs-plateforme.kjsgroup.workers.dev`**. Notez-la.

**3.3 — Les secrets du serveur**

Les secrets sont la clé du compte de service et les deux clés des licences. Ils sont envoyés chiffrés chez Cloudflare et ne sont jamais affichés :

```powershell
node scripts/envoyer-secrets-cloudflare.mjs "C:\Users\hp\Documents\KJS-SECRETS-CONFIDENTIEL\<nom-du-fichier-de-l-etape-1>.json"
```

Avant l’envoi, le script vérifie que la clé de service appartient bien au projet `gestion-school-58746`, et que la clé des licences correspond à celle intégrée aux applications.

**3.4 — Relier les applications, le portail et le serveur**

Remplacez l’adresse et le compte par les vôtres :

```powershell
node scripts/configurer.mjs --serveur https://kjs-plateforme.kjsgroup.workers.dev --github <votre-compte-github>
npm run serveur:deployer
npm run deployer
```

**3.5 — Vérification**

Ouvrez `https://kjs-plateforme.<sous-domaine>.workers.dev/sante` dans le navigateur. Il doit afficher `"ok":true`.

## Étape 4 — Votre compte et l’initialisation de la plateforme

1. Console Firebase → **Authentication** → **Ajouter un utilisateur**.
   - E-mail : `sacko2120@gmail.com`.
   - Mot de passe : 12 caractères au moins, unique.
2. Ouvrez https://gestion-school-58746.web.app/portail/ et connectez-vous. Le message « Compte administrateur inexistant » est normal à ce stade.
3. Cliquez sur **« Envoyer l’e-mail de vérification de l’adresse »**, puis ouvrez le lien reçu (vérifiez les courriers indésirables).
4. Reconnectez-vous, puis cliquez sur **« Initialiser la plateforme »**. Vous devenez super administrateur. Les deux produits sont créés, avec leurs adresses de mise à jour GitHub.

## Étape 5 — Mettre les secrets en lieu sûr

Le dossier `C:\Users\hp\Documents\KJS-SECRETS-CONFIDENTIEL\` contient :
- la clé des licences ;
- la clé de signature ;
- la clé du compte de service.

Copiez ce dossier sur une **clé USB chiffrée** (ou dans un coffre-fort de mots de passe), puis supprimez-le de l’ordinateur. Ne l’envoyez jamais par e-mail ni par messagerie, et ne le placez ni dans OneDrive ni dans un projet.

> **Si `licence-poivre.txt` est perdu, toutes les clés de licence déjà vendues deviennent inutilisables.**

## Étape 6 — Construire et distribuer les installateurs

Les installateurs doivent être **reconstruits après l’étape 3.4**, qui y inscrit l’adresse de votre serveur. Ceux construits auparavant visaient Cloud Functions : **ne les distribuez pas**.

```powershell
cd "C:\Users\hp\Documents\IBK SCHOOL"
npm run dist
cd "C:\Users\hp\OneDrive\Bureau\scolarite ibk"
npm run dist
```

Fichiers à distribuer :
- `C:\Users\hp\Documents\IBK SCHOOL\dist\GEST-SCHOOL-4.1.0-installation.exe`
- `C:\Users\hp\OneDrive\Bureau\scolarite ibk\dist\GEST-SCHOOL-SCOLARITE-4.2.0-installation.exe`

Distribuez les **installateurs** (`…-installation.exe`) : la version portable ne se met pas à jour seule.

**Postes déjà équipés d’une ancienne version** (GEST SCHOOL 4.0.0, SCOLARITÉ 4.1.0) : installez une fois le nouvel installateur. Les données sont conservées, et les mises à jour suivantes seront automatiques.

**Windows SmartScreen** : les installateurs ne sont pas signés. Cliquez sur *Informations complémentaires*, puis sur *Exécuter quand même*.

---

## Utilisation quotidienne

### Vendre et activer une licence

1. Portail → **Clients et établissements** → *Nouveau client*.
2. **Contrats et renouvellements** → *Nouveau contrat*.
3. Fiche du client → **Nouvelle licence** : choisissez le produit, le type, l’expiration et le nombre de postes. **La clé s’affiche une seule fois** : copiez-la et transmettez-la au client.
4. Sur le poste du client :

| Application | Où activer |
|---|---|
| GEST SCHOOL | Menu de l’utilisateur (en haut à droite) → **Licence et mises à jour** |
| GEST SCHOOL SCOLARITÉ | Indicateur **« Licence non activée »** dans la barre du haut |

   Saisissez la clé, puis cliquez sur **Activer** (Internet requis). L’indicateur passe à « Synchronisé ».
5. Quand le paiement est reçu : **Contrats** → *Enregistrer un paiement*.

### Gestes courants

| Besoin | Où, dans le portail |
|---|---|
| Prolonger une licence | Licence → **Renouveler** |
| Suspension temporaire (impayé) | Licence → **Suspendre**, puis plus tard **Réactiver** |
| Clé divulguée ou perdue | Licence → **Remplacer la clé** (les postes continuent de fonctionner) |
| Fin définitive | Licence → **Révoquer** |
| Poste volé ou remplacé | Installations → **Désactiver** |
| Effacement des données techniques d’un client | Fiche du client → **Effacer les données techniques** |

Les actions sensibles redemandent votre mot de passe après 15 minutes. Toutes les actions sont journalisées.

### Suivre le parc

- **Tableau de bord** et **Centre d’alertes** : licences à renouveler, postes silencieux, versions obsolètes, erreurs.
- Une vérification automatique a lieu **chaque nuit à 2 h**.
- Les postes contactent le serveur **une fois par heure** lorsqu’ils sont en ligne. « Active récemment » signifie un contact dans les 72 dernières heures : ce n’est pas une connexion en temps réel.
- **Hors ligne** : chaque poste fonctionne normalement pendant 30 jours sans Internet (réglable). Au-delà, l’application avertit l’utilisateur, sans bloquer, et les données ne sont jamais effacées.

---

## Publier une mise à jour

Exemple : GEST SCHOOL passe de 4.1.0 à 4.1.1. Pour SCOLARITÉ, la procédure est la même, dans son dossier.

1. Dans `package.json`, passez `"version"` à `"4.1.1"`. Puis :
   ```powershell
   cd "C:\Users\hp\Documents\IBK SCHOOL"
   npm run dist
   npm run publier
   ```
   `npm run publier` vérifie l’installateur et rassemble les 3 fichiers à déposer dans `dist\publication-v4.1.1\`.
2. **GitHub** :
   - ouvrez le dépôt `gestschool-mises-a-jour` → **Releases** → **Draft a new release** ;
   - tag `v4.1.1`, titre `4.1.1` ;
   - déposez les **3 fichiers** du dossier ;
   - laissez **« Set as the latest release »** coché, puis cliquez sur **Publish release**.
   À ce stade, **les postes n’installent encore rien** : la version n’est pas autorisée.
3. Portail → **Versions et publications** → *Publier une version*.
   - Les valeurs sont relues sur GitHub par le serveur.
   - Ajoutez des notes de version.
   - Cochez « obligatoire » ou « migration incompatible » si nécessaire.
4. **Effet sur les postes** : à leur synchronisation suivante, au plus tard une heure après, les postes proposent la mise à jour. Avant d’installer, ils font une **sauvegarde complète vérifiée**, puis redémarrent avec les mêmes données et la même licence.
5. **En cas de problème** : Versions → la version → **Retirer**.

---

## Dépannage

| Symptôme | Solution |
|---|---|
| `npm run deployer` : « requires the Blaze plan » | Vérifiez que `package.json` contient bien `--only firestore,hosting`. Seuls Firestore et Hosting sont envoyés vers Firebase. |
| `/sante` ne répond pas | Refaites `npm run serveur:deployer`, puis vérifiez l’adresse |
| Portail : « Erreur interne » à chaque action | Secrets absents ou incorrects : refaites l’étape 3.3 |
| Portail : rien ne se passe, erreur réseau | Étape 3.4 non faite (adresse du serveur absente du portail), ou `npm run deployer` oublié ensuite |
| Application : « Connexion impossible » à l’activation | Installateur construit avant l’étape 3.4 : reconstruisez-le (étape 6) |
| « Clé de licence inconnue » | Clé mal recopiée (les lettres O, I et L sont corrigées automatiquement) |
| « Nombre maximal d’installations atteint » | Désactivez un ancien poste, ou augmentez la limite de la licence |
| Mise à jour : « Version non autorisée » | Fichiers déposés sur GitHub, mais version pas encore publiée dans le portail (ou installateur reconstruit entre-temps) |
| Quotas gratuits dépassés | Firestore et Cloudflare se remettent à zéro chaque jour ; aucune donnée n’est perdue. Au-delà de ≈ 300 postes, passez à Firebase Blaze ou à Cloudflare Workers Paid (5 $/mois). |

## Pour le développeur : tests

Prérequis : Node.js 22 et Java 21. Java est installé dans `C:\Users\hp\outils-dev\jre21` ; à défaut, installez Temurin 21.

```powershell
cd "C:\Users\hp\Documents\IBK SCHOOL\plateforme"
$env:JAVA_HOME = "C:\Users\hp\outils-dev\jre21\jdk-21.0.12.1+1-jre"; $env:Path = "$env:JAVA_HOME\bin;$env:Path"
node scripts\secrets-emulateur.mjs       # secrets de TEST (une seule fois)
npm run test:cloudflare                  # serveur Cloudflare (moteur réel workerd, local) + émulateurs Firebase
npm test                                 # même code sur l’émulateur des fonctions Firebase
```

| Suite (23/10 et 26/10/2026) | Sur Cloudflare | Sur Firebase |
|---|---|---|
| Règles Firestore | — | 16/16 |
| Fonctions serveur | 23/23 | 23/23 |
| Synchronisation application ↔ serveur | 7/7 | 7/7 |
| Portail dans Chrome | 12/12 | 12/12 |
| GEST SCHOOL ↔ serveur | 5/5 | 5/5 |
| GEST SCHOOL SCOLARITÉ ↔ serveur | 6/6 | 6/6 |
| Mise à jour réelle d’une version installée | 5/5 (adresse de type GitHub, avec redirection) | 5/5 et 5/5 (les deux applications) |

**À vérifier après votre mise en service**, car ce n’était pas possible sans vos comptes : l’envoi réel des e-mails, puis une première activation sur un vrai poste avec une vraie clé.

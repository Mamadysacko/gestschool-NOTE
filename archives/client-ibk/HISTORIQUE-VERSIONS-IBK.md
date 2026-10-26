# 🎓 IBK SCHOOL - Application de Gestion Scolaire

## 📋 Description
Application web complète de gestion scolaire pour le **** (Dixinn-Centre I, Conakry, Guinée).

L'application gère un seul établissement, configurable dans **Paramétrage → École**. Toutes les données scolaires et tous les comptes sont rattachés à ce même établissement.

## 🆕 Version 3.0 — licence, compte propriétaire, droits, historique des notes, menus harmonisés

- **Licence** : chaque nouvelle année scolaire exige une clé (format `MKS-XXXXX-XXXXX-XXXXX-XXXXX`). Les empreintes des clés sont enregistrées, jamais les clés en clair. Une clé ne sert qu'une fois, pour toujours : utilisation enregistrée dans la base et dans un registre global du navigateur, conservé après réinitialisation ou restauration. Onglet **Administration → Licence** (Super Administrateur) : état des clés et vérification sans consommation. Le compte propriétaire peut en ajouter et supprimer les clés ajoutées tant qu'elles ne sont pas utilisées ; les clés utilisées restent dans l'historique. Une clé générée s'affiche une seule fois et doit être conservée. Saisissez la clé lors de **Paramétrage → Années scolaires → Nouvelle année**. Le fichier `licences.html` ouvre cet écran sécurisé après connexion.
- **Compte propriétaire intégré** `makossagestshool` (Super Administrateur) : présent dans toute base, racine de la hiérarchie, impossible à supprimer, désactiver, rétrograder ou modifier par un autre compte ; rétabli automatiquement s'il est retiré du stockage. Mot de passe jamais stocké en clair.
- **Droits** : seul le Super Administrateur ajoute, modifie, supprime les comptes et attribue les droits (rôles et permissions) — contrôlé par la couche de données et reflété à l'écran.
- **Historique des notes** (Pédagogie → Historique des notes) : création, modification (ancienne → nouvelle valeur), suppression, date, auteur, motif ; filtres, export CSV, bouton « Historique » dans la grille de saisie.
- **Rapport des retours** : le filtre « Salle » fonctionne aussi avec « Toutes les années » (salle équivalente des autres années : même code de salle et de classe).
- **Menus harmonisés** : Paramétrage regroupé en rubriques (Établissement · Année scolaire · Structure pédagogique), onglets de la page dans le même ordre ; nouveaux sous-onglets Pédagogie → Historique des notes, Résultats → Retours, Administration → Licence.
- **Fiches papier en Scolarité** : fiches vierges d'inscription et de réinscription mises en page sur une page A4 chacune, avec l'identité de l'établissement, les renseignements de l'élève, les coordonnées parentales, les documents à fournir et les espaces de signature. L'impression groupée produit un document de deux pages exactement (une fiche par page).

## Version 2.9 — anti-doublon, traçabilité et analyse des retours

- **Inscriptions** : seuls les élèves disponibles pour l'année sont proposés (anciens élèves → Réinscription ; déjà inscrits masqués, affichables pour correction). Choix de la classe puis de la salle (salles de la classe uniquement). Après validation, le formulaire reste ouvert (classe et salle conservées), la liste des disponibles et les effectifs sont actualisés sans recharger.
- **Anti-doublon** : vérification avant validation, anti-double clic (`App.uneFois`), refus par la logique de validation et **contrainte d'unicité (élève, année) vérifiée à chaque enregistrement** : une violation annule l'opération et la base revient à son dernier état enregistré. Les doublons d'une ancienne base sont signalés (`getDoublonsInscriptions`), jamais supprimés.
- **Traçabilité** : toute modification de classe, de salle ou de statut d'une inscription exige un motif et est conservée (avant, après, motif, date, utilisateur) ; annulation d'une inscription (permission « Inscriptions — Annuler ») archivée dans `inscriptions_annulees`, décision liée marquée « annulée » ; correction d'une déclaration de résultats par nouvelle version (l'ancienne reste « remplacée », la décision appliquée ne change pas) ; tout est aussi inscrit au journal d'audit.
- **Rapport « Retours et interruptions »** (Résultats → Rapports) : potentiels, reprises après interruption, retours enregistrés, déclarations complètes, dossiers incomplets, redoublements et passages après le retour, répartition par classe, salle et durée d'interruption, évolution annuelle, détail des élèves ; filtres année de retour, dernière inscription, classe ou niveau, salle, statut, décision ; export PDF, Excel, Word, CSV. Uniquement fondé sur les inscriptions enregistrées.
- **Cohérence entre écrans** : une modification faite dans un autre onglet actualise l'écran courant.
- **Interface** : indicateurs cliquables et fil d'étapes dans la Réinscription, compteurs dans l'inscription, confirmation unique (pas de double exécution).

## Version 2.8 — réinscriptions, classes, succession et salles

- **Onglet « Passages » supprimé** : les décisions de passage se prennent dans **Scolarité → Réinscription**. L'historique des anciens passages est conservé ; les anciennes adresses redirigent vers la Réinscription ; les anciennes fonctions de passage renvoient un message explicite.
- **Réinscription en deux sections** :
  - **A · Réinscrire** : élèves inscrits l'année précédente (liste filtrable). Moyenne annuelle → situation proposée ; décision explicite « Passer en classe supérieure » ou « Redoubler » ; classe selon la succession, salle, récapitulatif. Une décision contraire à la proposition (ou sans proposition) exige la permission « Décisions de passage — Valider » et un motif.
  - **B · Réinscrire (retour)** : élèves absents pendant au moins une année scolaire enregistrée. Choix de l'année de retour, **déclaration de résultat complète obligatoire** (contrôlée par la couche de données : aucun contournement par un autre écran), classes compatibles, salle.
- **Déclarations des résultats** (`declarations`) : année de référence, classe précédente, moyenne, résultat, décision proposée, observations, utilisateur, date ; jamais écrasées (une nouvelle déclaration pour la même année marque l'ancienne « remplacée »).
- **Classes d'examen** : décision officielle explicite, jamais déduite de la moyenne annuelle ; PV, école d'origine, moyenne et rang à l'examen national (obligatoires si l'option est active, formats contrôlés) ; échec = redoublement.
- **Classes** : code, catégorie, numéro d'ordre de progression, classe d'examen, statut, règle de succession (automatique, liste de codes, fin de cycle). Jamais de classe inférieure ou de même ordre proposée pour un passage ; message explicite si aucune succession n'est configurée.
- **Salles** (Paramétrage → Salles) : une classe = un niveau, ses élèves sont répartis en salles (7ème A, 7ème B…). Création rapide, capacité facultative vérifiée, désactivation, effectifs par salle, historique des changements de salle. Matières et coefficients restent au niveau de la classe.
- **Salles partout** : inscriptions, réinscriptions, élèves (filtre + export), fiches de notes, saisie des notes, bulletins (ligne « Classe — Salle », impression / PDF / CSV de la salle), absences, statistiques, rapports (filtre salle réel, effectifs du niveau et de chaque salle), tableau de bord. Option « Rang calculé dans la classe ou la salle ».
- **Données** : schéma 2.5 (migration automatique et idempotente au chargement : l'ancien texte « salle » d'une classe devient une salle et ses élèves y sont rattachés ; tables `salles` et `declarations` ajoutées ; aucune donnée supprimée).
- **TEST-APPLICATION.html** : 68 tests (série 5 réécrite, série 9 « Classes, succession et salles »).

## Version 2.7 — fiches de notes, guide et tests

- **Fiches de notes** : Directeur des études à gauche, professeur à droite. Filtre « Signatures » : les deux, Directeur des études uniquement, ou professeur uniquement (la zone de l'autre signataire n'est pas imprimée du tout).
- **GUIDE-PROCEDURES.html** : toutes les procédures pas à pas, dans l'ordre de l'année scolaire (imprimable, hors ligne). Accessible aussi par le menu utilisateur → Guide des procédures.
- **TEST-APPLICATION.html** : tests automatiques en un clic (sur une base de démonstration en mémoire, sans toucher aux vraies données) + liste de vérifications manuelles.
- **Tableau de bord → Mise en route de l'année** : étapes restantes détectées automatiquement, avec un bouton « Faire » vers le bon écran.

## Version 2.6 — sécurité des comptes et configuration des bulletins

- **Hiérarchie des comptes** : chaque compte est subordonné à celui qui l'a créé. On n'administre que ses subordonnés (profil, rôle, mot de passe, désactivation, suppression), jamais un supérieur ni un pair. Le Super Administrateur racine est au sommet : personne d'autre ne peut voir ses informations privées, le modifier ou le supprimer. Les informations privées (e-mail, téléphone, identifiant) des comptes hors de son périmètre ne sortent pas de la couche de données.
- **Permissions détaillées** par module et par action : consulter, créer, modifier, supprimer, valider, imprimer, exporter (matrice dans Administration → Rôles). Les anciens rôles sont convertis automatiquement, sans perte de droits.
- **Anti-élévation de privilèges** : on ne peut attribuer un rôle, ni créer / modifier un rôle, qu'avec des permissions que l'on possède ; on ne peut ni changer son propre rôle ni modifier un rôle porté par soi-même ou par un supérieur.
- **Mots de passe** : jamais stockés en clair (SHA-256 salé et itéré, conversion automatique des comptes existants) ; 8 caractères minimum, lettres et chiffres ; « Mon compte » pour changer le sien (ancien mot de passe exigé).
- **Journal d'audit** : comptes, rôles, mots de passe, connexions échouées, refus de permission, configuration des bulletins, vidage du journal ; consultation réservée à la permission « Journal — Consulter ».
- **Paramétrage → Configuration des bulletins** : photo, matricule, nom, classe, tableau des matières, notes, coefficients, moyennes, rang, appréciations, moyenne générale, absences, décision, signatures — au niveau de l'établissement, d'une catégorie ou d'une classe (le plus précis l'emporte), avec aperçu, impression et PDF ; préférences enregistrées dans la base, reconduites avec les classes. Masquer un élément ne supprime aucune donnée.
- **Absences** (heures justifiées / non justifiées par période) : saisie dans Résultats → Bulletins, affichées si l'option est activée.

> Limite d'architecture : l'application fonctionne entièrement dans le navigateur. Les contrôles sont appliqués dans la couche de données (`data.js`), pas seulement dans l'interface, mais une personne ayant accès au poste et aux outils du navigateur peut modifier directement le stockage local. Une protection opposable exigerait un serveur.

## Version 2.5 — réinscription, passages, transferts

- **Scolarité → Réinscription** : recherche par matricule ; identité, historique officiel (inscriptions, classes, moyennes annuelles, décisions, sorties), résultats de la dernière année (trimestres ou semestres selon la catégorie, moyennes par matière) ; les données manquantes sont signalées, jamais inventées.
- **Décisions autorisées** pour l'année sélectionnée : classe intermédiaire → « Passer en classe supérieure » si la moyenne annuelle (formule existante, résultats complets de l'année précédente) atteint le seuil de passage, sinon « Redoubler la classe » ; « Transférer » toujours possible. Seuil configurable par catégorie (Paramétrage → Catégories ; par défaut 5/10 au primaire, 10/20 au collège / lycée).
- **Classes d'examen** (Paramétrage → Classes et niveaux) : décision officielle explicite « Admis » / « Redoubler » ; admis dans la dernière classe de l'établissement → clôture du parcours. Conservé à la reconduction.
- **Transfert** : date, motif, établissement de destination, observations ; aucune inscription créée, sortie des effectifs actifs, dossier conservé.
- **Retour d'un ancien élève** : classe proposée d'après l'historique réel (dernière classe validée ou non), à confirmer. **Admission depuis un autre établissement** : résultats déclarés conservés à part (« déclaré — non vérifié »).
- **Traçabilité et intégrité** : chaque opération est une transaction et est enregistrée (élève, années, classes, moyenne, seuil, décision, date, utilisateur, motif, référence) dans les passages (type « réinscription »), visibles aussi dans Scolarité → Passages ; une seule inscription par élève et par année ; aucun nouveau dossier, aucune note copiée.

## Version 2.4 — gestion annuelle et reconduction

- **Configuration par année** : classes, matières, affectations, catégories (niveaux), périodes et types d'évaluation appartiennent chacun à une année scolaire. Modifier une année ne touche jamais les autres.
- **Année sélectionnée** : le sélecteur de la barre du haut pilote toute l'application (classes, matières, inscriptions, notes, bulletins, rapports, statistiques, tableau de bord). Les filtres « Année » des écrans le suivent. Une année *en préparation* se configure librement ; une année *clôturée* est en lecture seule.
- **Reconduction** : à la création d'une année, une fenêtre propose de reprendre la configuration d'une année source (catégories, périodes, types, classes, matières, affectations). Les copies sont indépendantes et immédiatement utilisables ; élèves, inscriptions, notes, évaluations, bulletins et résultats ne sont **jamais** copiés. « Reconduire… » sur une année existante est répétable sans doublon. Création + reconduction = une seule transaction (tout ou rien).
- **Paramétrage réorganisé** : École · Années scolaires · Classes et niveaux · Matières et affectations · Catégories · Périodes · Types d'évaluation · Couleurs de l'interface · Modèles de documents. Les anciennes adresses (Scolarité → Classes, Pédagogie → Matières / Affectation) redirigent automatiquement.
- **Classes simplifiées** : plus de salle ni de capacité maximale ; l'effectif est calculé à partir des inscriptions actives (mis à jour après chaque inscription, transfert ou changement de classe).
- **Fiches de notes** : nom de l'enseignant et zone « Signature du professeur » ; suppression du pré-remplissage (les cases sont toujours vides, aucune note enregistrée n'est touchée).
- **Couleurs de l'interface** : principale, secondaire, boutons, menu actif, accentuation — aperçu, palettes, enregistrement dans la base de l'établissement, retour aux valeurs par défaut. Les documents officiels gardent leurs propres couleurs.
- **Migration automatique** d'une base 2.3 : l'année active garde la configuration d'origine, chaque autre année reçoit sa copie ; moyennes, rangs et décisions restent identiques. Copie de sécurité : clé `ibkschool_db_backup_v1` du stockage local.

## Version 2.0 — moteur de notes unifié

- **Primaire** : notes sur 10 (réussite ≥ 5) · **Collège / Lycée** : notes sur 20 (réussite ≥ 10) — barème imposé par le niveau de la classe.
- **3 trimestres** ; par niveau, des *types d'évaluation* pondérés (par défaut : moyenne de cours ×1, composition ×2 — modifiable dans Paramétrage).
- Moyenne de matière = Σ(note × poids) / Σ(poids) ; moyenne générale = Σ(moyenne × coefficient de la classe) / Σ(coefficients) ; rangs avec ex æquo ; appréciation selon l'échelle du niveau.
- **Saisie** : période → type → classe → matière(s) → élèves, enregistrement automatique, validation du barème, verrouillage des évaluations.
- **Bulletins** (modèle IBK, photo de l'élève, situation trimestrielle et annuelle) individuels ou par classe, impression / PDF.
- **Rapports** : liste des élèves par classe (avec photos), classement par classe, rapport statistique (modèle du document Word) — impression, Excel, Word, CSV.
- **Tableau de bord** : effectifs, moyennes par classe, performances par matière, évolution T1→T3, mis à jour automatiquement.
- **Élèves** : photo (recadrée et compressée), inscription directe en classe, import Excel/CSV et photos en lot.
- Une base v1 existante est **migrée automatiquement** (copie de sécurité dans le navigateur  : clé ibkschool_db_backup_v1 du stockage local).

## ✨ Fonctionnalités

### 5 Modules Principaux :
1. **📚 Scolarité** - Gestion des élèves, inscriptions, réinscriptions (passages, retours), salles
2. **📖 Pédagogie** - Évaluations, saisie de notes, fiches de notes
3. **📊 Résultats** - Bulletins (format officiel IBK), statistiques, classements
4. **⚙️ Paramétrage** - École, années scolaires (reconduction), classes et niveaux, matières et affectations, catégories, périodes, types d'évaluation, couleurs, modèles de documents
5. **👥 Administration** - Utilisateurs, permissions, journal d'activité

### Caractéristiques Techniques :
- ✅ SPA (Single Page Application) - HTML/CSS/JavaScript pur
- ✅ Stockage dual : localStorage + database.txt (FileSystem API)
- ✅ Synchronisation automatique toutes les 30 secondes
- ✅ Export/Import manuel (fallback)
- ✅ Bulletins format officiel IBK avec en-tête complet
- ✅ Thème clair/sombre
- ✅ Interface responsive (mobile/tablette/desktop)

## 🚀 Démarrage Rapide

### 1. Ouvrir l'application
```
Ouvrez le fichier index.html dans votre navigateur
(Chrome ou Edge recommandé pour FileSystem API)
```

### 2. Se connecter
Utilisez l'un des comptes suivants :

**Super Administrateur :**
- Identifiant : `admin`
- Mot de passe : `admin123`

**Directeur :**
- Identifiant : `directeur`
- Mot de passe : `dir123`

### 3. Lier le fichier de base de données
Après connexion, cliquez sur le badge jaune **"localStorage"** dans la barre supérieure pour :
- Sélectionner un fichier `database.txt` existant, OU
- Créer un nouveau fichier `database.txt` pour la persistance

⚠️ **Important** : Sans le fichier database.txt lié, les données sont stockées uniquement dans localStorage (risque de perte en cas de nettoyage du navigateur).

## 📊 Données de Démonstration

L'application contient des données réalistes pré-remplies :

### 🏫 École
- **Nom** : 
- **Adresse** : Dixinn-Centre I, Conakry, République de Guinée
- **Téléphone** : (+224) 624-24-56-24 / 624-39-63-84
- **Email** : g.ibrahimababakake@gmail.com

### 📅 Années Scolaires
- 2024-2025 (clôturée)
- 2025-2026 (en cours - active)

### 🎒 Classes
- **Primaire** : 1ère Année à 6ème Année
- **Collège** : 7ème Année à 10ème Année
- **Lycée** : 11ème Année à 12ème Année

### 👨‍🎓 Élève Test avec Notes Complètes
**Aïcha Diane** (8ème Année) - Données complètes pour tester les bulletins

## 🧪 Tester les Fonctionnalités

### Tester un Bulletin IBK
1. Se connecter avec `admin/admin123`
2. Aller dans **Résultats → Bulletins**
3. Sélectionner **Par classe**
4. Choisir **8ème Année**
5. Cliquer sur **Voir le bulletin** pour **Aïcha Diane**
6. Utiliser **Ctrl+P** pour imprimer et voir le rendu final

### Tester la Saisie de Notes
1. Aller dans **Pédagogie → Notes**
2. Sélectionner une classe et une évaluation
3. Saisir ou modifier les notes
4. Les notes sont auto-sauvegardées

### Tester les Statistiques
1. Aller dans **Résultats → Statistiques**
2. Voir les moyennes, graphiques, distributions
3. Exporter en CSV si nécessaire

## 📁 Structure des Fichiers

```
IBK SCHOOL/
│
├── index.html              # Point d'entrée de l'application
├── app.css                 # Styles globaux
├── app.js                  # Moteur principal (routeur, auth, UI)
├── data.js                 # Moteur de données (CRUD, calculs)
├── database.txt            # Fichier de persistance (créé au 1er lien)
│
└── modules/
    ├── scolarite.js        # Module Scolarité
    ├── pedagogie.js        # Module Pédagogie
    ├── resultats.js        # Module Résultats
    ├── parametrage.js      # Module Paramétrage
    └── administration.js   # Module Administration
```

## 💾 Gestion des Données

### Stockage
- **localStorage** : Stockage rapide en mémoire navigateur
- **database.txt** : Fichier JSON pour persistance durable

### Synchronisation
- **Automatique** : Toutes les 30 secondes
- **Manuelle** : Clic sur le badge ou fermeture de l'application
- **Export/Import** : Menu Administration → Sauvegardes

### Sauvegarde Manuelle
1. Aller dans **Administration → Sauvegardes**
2. Cliquer sur **Exporter JSON** ou **Exporter CSV**
3. Sauvegarder le fichier généré

### Restauration
1. Aller dans **Administration → Sauvegardes**
2. Cliquer sur **Importer données**
3. Sélectionner un fichier JSON précédemment exporté

## 🎨 Personnalisation

### Changer le Thème
Cliquez sur le bouton **Mode sombre/clair** en bas de la barre latérale

### Modifier les Informations de l'École
1. Aller dans **Paramétrage → École**
2. Modifier les champs
3. Enregistrer

### Ajouter des Utilisateurs
1. Aller dans **Administration → Utilisateurs**
2. Cliquer sur **Nouvel utilisateur**
3. Remplir le formulaire et définir le rôle

## 🔒 Sécurité

- Système d'authentification avec blocage après 3 tentatives échouées
- Rôles et permissions (superadmin, directeur, enseignant, comptable)
- Journal d'activité pour traçabilité
- Session temporaire (sessionStorage)

## 🌐 Navigateurs Supportés

- ✅ **Chrome** (recommandé) - Support complet FileSystem API
- ✅ **Edge** - Support complet FileSystem API
- ⚠️ **Firefox** - Fonctionne avec localStorage uniquement
- ⚠️ **Safari** - Fonctionne avec localStorage uniquement

## 📱 Responsive Design

L'application s'adapte automatiquement :
- 📱 **Mobile** : Menu hamburger, navigation simplifiée
- 📲 **Tablette** : Interface adaptée
- 💻 **Desktop** : Interface complète

## 🐛 Dépannage

### La page de connexion ne s'affiche pas
1. Vérifiez que tous les fichiers sont présents (index.html, app.css, app.js, data.js)
2. Ouvrez la Console du navigateur (F12) pour voir les erreurs
3. Vérifiez que les fichiers modules/*.js existent

### Les données ne sont pas sauvegardées
1. Liez le fichier database.txt via le badge en haut
2. Vérifiez les permissions d'écriture du navigateur
3. Utilisez Export/Import manuel en fallback

### Le bulletin ne s'affiche pas correctement
1. Utilisez Chrome ou Edge pour le meilleur rendu
2. Vérifiez que l'élève a des notes enregistrées
3. Vérifiez que la classe et l'année sont correctement configurées

### Erreur "Cannot read properties of undefined"
1. Actualisez la page (F5)
2. Videz le cache du navigateur
3. Supprimez localStorage et rechargez les données initiales

## 📞 Support

Pour toute question ou problème :
- 📧 Email : g.ibrahimababakake@gmail.com
- 📱 Téléphone : (+224) 624-24-56-24
- 📱 Téléphone : (+224) 624-39-63-84

## 📝 Version

**IBK School v1.0** - Octobre 2026

---

**Développé pour le ** 🎓

---

## Mise à jour v2.1 — périodes par catégorie, calculs, affectations, passages

- **Périodes par catégorie** : primaire = T1-T3, collège/lycée = S1-S2 (`periode.categories`). Les anciennes données sont migrées automatiquement (sauvegarde `ibkschool_db_backup_v1` créée avant migration).
- **Moteur de calcul** (`DB.calculerPeriode` / `calculerClasse`) : moyenne générale = (2 × compositions + cours) / 3 ; annuelle = moyenne des périodes de la catégorie ; une note absente n'est jamais un zéro ; résultats « provisoire » tant que des notes manquent ou que les évaluations ne sont pas verrouillées.
- **Affectation des matières** (Pédagogie) : coefficient par classe, types de notes prévus (cours / composition), historique ; les périodes verrouillées gardent leurs coefficients (`coef_snapshots`).
- **Barème et décisions annuelles** : Paramétrage → Catégories → icône réglages. Le barème du secondaire est « à valider » par la direction tant qu'il n'est pas enregistré.
- **Inscriptions** : recherche avec autocomplétion ; un nouvel élève mène directement à l'inscription.
- **Passages** : propositions automatiques → approbation (Directeur / Super admin, configurable) → inscription de destination ; traçabilité complète, aucun doublon.

---

## Mise à jour v2.2 — bulletins et rapports

- **Bulletins** : indicateurs (moyenne des cours, des compositions, générale, rang, effectif, appréciation) sur une ligne sous le tableau des notes. La situation (T1-T3 ou S1-S2) et la moyenne annuelle n'apparaissent que sur le bulletin de la dernière période de la catégorie (T3 / S2).
- **Rapports** (Résultats → Rapports) : liste, classement, statistique, fiche centralisatrice — en version périodique et annuelle, une page de garde par rapport, filtres année / catégorie / niveau / classe / salle / période.
- **Établissement unique** : les informations de l'unique établissement se règlent dans Paramétrage → École ; la connexion ne demande plus de choisir une école. Les données restent dans `database.txt` et son stockage navigateur associé.
- Modèles de documents : Paramétrage → Modèles de documents.

---

## Centre d'aide (menu « Centre d'aide », bouton « ? » en haut, touche F1)

- Le contenu est centralisé dans `modules/aide-data.js` (34 fiches : chemin, étapes, prérequis, droits, erreurs fréquentes, route). Pour documenter une nouvelle fonctionnalité, ajoutez une fiche à ce fichier : la recherche, les catégories et l'accès direct la prennent en compte automatiquement.
- `modules/aide.js` contient la recherche (langage naturel, synonymes, accents), les écrans et le contrôle des permissions (matrice des rôles) et des routes (menu réel).
- Les prérequis sont vérifiés en direct sur les données de l'établissement ; « obligatoire » = exigé par l'application, « recommandé » = utile mais non bloquant.

---

## Mise à jour v2.3

- **Bulletin** : en-tête agrandi (logo, nom), image du drapeau à l'extrême droite (réglable dans Paramétrage → Modèles de documents), mise en page calculée pour tenir sur une page A4 avec les signatures en bas.
- **Rapports** : graphiques SVG à la fin de chaque rapport (par classe et synthèse comparative), une page par classe, page de garde unique.
- **Réinitialisation** (Administration → Sauvegardes) : supprime toutes les données ; conserve les comptes utilisateurs et la configuration de l'établissement. Confirmation par saisie de « REINITIALISER », super administrateur uniquement.
- **Stockage** : les notes sont stockées en format compact (≈ 6× plus petit) ; les anciennes bases restent lisibles.
- **Saisie des notes** : onglets par matière, progression, en-tête de grille corrigé.

---

## Mise à jour v2.4

- **Coefficients** : uniquement ceux de l'affectation des matières aux classes. Plus de coefficient sur les matières ni de poids sur les types d'évaluation (migration automatique, base schéma 2.2).
- **Formules** (source unique `DB.FORMULES`) : moyenne d'une matière = (cours + compo × coef) / (coef + 1) · moyenne des cours = Σ cours / nb matières · moyenne des compositions = Σ (compo × coef) / Σ coef · moyenne de période = (cours + 2 × compositions) / 3 · annuelle = moyenne des périodes de la catégorie.
- **Fiches de notes** : filtre Cours / Composition (primaire), tableaux numérotés, signature en bas.
- **Rapport statistique** : tableau de la promotion et répartition des moyennes par plages (T, F, %) pour chaque période et pour l'année.
- **Signatures** : Directeur des études à gauche, Directeur général à droite, option d'approbation (Modèles de documents, modifiable à l'impression).
- **PDF** : génération page par page, bibliothèques embarquées (dossier `lib/`), fonctionne sans internet.

---

## Documents scolaires (menu « Documents scolaires »)

- **Certificat de scolarité** et **Attestation de niveau** : un seul moteur (`modules/attestations.js`), deux modes — automatique (recherche d'un élève enregistré) et manuel (élève non enregistré, enregistrement en base uniquement sur confirmation).
- Aperçu A4 portrait, PDF, impression, retour au formulaire (« Modifier »), historique et régénération. En-tête, logo, drapeau, couleurs et responsables viennent de Paramétrage → École et Modèles de documents.

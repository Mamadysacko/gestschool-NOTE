# 🎓 IBK SCHOOL - Application de Gestion Scolaire

## 📋 Description
Application web complète de gestion scolaire pour le **Groupe Scolaire Ibrahima Baba Kake** (Dixinn-Centre I, Conakry, Guinée).

## 🆕 Version 2.0 — moteur de notes unifié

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
1. **📚 Scolarité** - Gestion des élèves, classes, inscriptions
2. **📖 Pédagogie** - Matières, évaluations, saisie de notes
3. **📊 Résultats** - Bulletins (format officiel IBK), statistiques, classements
4. **⚙️ Paramétrage** - Infos école, années scolaires, catégories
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
- **Nom** : Groupe Scolaire Ibrahima Baba Kake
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

**Développé pour le Groupe Scolaire Ibrahima Baba Kake** 🎓

---

## Mise à jour v2.1 — périodes par catégorie, calculs, affectations, passages

- **Périodes par catégorie** : primaire = T1-T3, collège/lycée = S1-S2 (`periode.categories`). Les anciennes données sont migrées automatiquement (sauvegarde `ibkschool_db_backup_v1` créée avant migration).
- **Moteur de calcul** (`DB.calculerPeriode` / `calculerClasse`) : moyenne générale = (2 × compositions + cours) / 3 ; annuelle = moyenne des périodes de la catégorie ; une note absente n'est jamais un zéro ; résultats « provisoire » tant que des notes manquent ou que les évaluations ne sont pas verrouillées.
- **Affectation des matières** (Pédagogie) : coefficient par classe, types de notes prévus (cours / composition), historique ; les périodes verrouillées gardent leurs coefficients (`coef_snapshots`).
- **Barème et décisions annuelles** : Paramétrage → Catégories → icône réglages. Le barème du secondaire est « à valider » par la direction tant qu'il n'est pas enregistré.
- **Inscriptions** : recherche avec autocomplétion ; un nouvel élève mène directement à l'inscription.
- **Passages** : propositions automatiques → approbation (Directeur / Super admin, configurable) → inscription de destination ; traçabilité complète, aucun doublon.

---

## Mise à jour v2.2 — bulletins, rapports, multi-établissements

- **Bulletins** : indicateurs (moyenne des cours, des compositions, générale, rang, effectif, appréciation) sur une ligne sous le tableau des notes. La situation (T1-T3 ou S1-S2) et la moyenne annuelle n'apparaissent que sur le bulletin de la dernière période de la catégorie (T3 / S2).
- **Rapports** (Résultats → Rapports) : liste, classement, statistique, fiche centralisatrice — en version périodique et annuelle, une page de garde par rapport, filtres établissement / année / catégorie / niveau / classe / salle / période.
- **Multi-établissements** : une base par établissement (clé de stockage distincte), connexion par établissement, session liée à l'établissement, création d'établissements réservée au super administrateur de la plateforme (Administration → Établissements). Modèles de documents : Paramétrage → Modèles de documents.
- **Limite** : l'application fonctionne entièrement dans le navigateur ; l'isolation est celle du stockage et de la session, pas celle d'un serveur.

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

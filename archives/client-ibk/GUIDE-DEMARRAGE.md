# 🚀 GUIDE DE DÉMARRAGE RAPIDE - IBK SCHOOL

## 📋 ÉTAPES POUR DÉMARRER L'APPLICATION

### ✅ OPTION 1 : Démarrage avec Vérification (Recommandé)

1. **Ouvrez le fichier `START.html`** dans votre navigateur
   - Double-cliquez sur `START.html`
   - OU faites un clic droit → Ouvrir avec → Chrome/Edge

2. **Attendez la vérification automatique**
   - L'application vérifie que tous les fichiers sont présents
   - Si tout est OK, le bouton "Lancer l'application" s'active

3. **Cliquez sur "Lancer l'application"**
   - Vous serez redirigé vers la page de connexion

### ✅ OPTION 2 : Démarrage Direct

1. **Ouvrez le fichier `index.html`** dans votre navigateur
   - Double-cliquez sur `index.html`
   - OU faites un clic droit → Ouvrir avec → Chrome/Edge

2. **Attendez le splash screen** (2-3 secondes)

3. **La page de connexion apparaît automatiquement**

---

## 🔑 CONNEXION

### Identifiants Disponibles :

#### Super Administrateur (tous les droits)
```
Identifiant : admin
Mot de passe : admin123
```

#### Directeur
```
Identifiant : directeur
Mot de passe : dir123
```

---

## 💾 CONFIGURATION DE LA BASE DE DONNÉES

### Après la première connexion :

1. **Repérez le badge jaune "localStorage"** en haut à droite
   ![Badge localStorage]

2. **Cliquez sur le badge**
   - Une fenêtre s'ouvre pour choisir/créer `database.txt`

3. **Créez le fichier database.txt**
   - Choisissez un emplacement (dossier du projet recommandé)
   - Nommez-le `database.txt`
   - Cliquez sur Enregistrer

4. **Le badge devient vert "database.txt"**
   - Vos données sont maintenant sauvegardées automatiquement
   - Synchronisation toutes les 30 secondes

---

## 🧪 TESTER L'APPLICATION

### Test 1 : Voir un Bulletin IBK
```
1. Cliquez sur "Résultats" dans le menu
2. Cliquez sur "Bulletins"
3. Sélectionnez "Par classe"
4. Choisissez "8ème Année"
5. Cliquez sur "Voir le bulletin" pour "Aïcha Diane"
6. Le bulletin s'affiche au format officiel IBK
7. Appuyez sur Ctrl+P pour imprimer/voir le PDF
```

### Test 2 : Voir les Élèves
```
1. Cliquez sur "Scolarité" dans le menu
2. Cliquez sur "Élèves"
3. Vous verrez la liste des élèves
4. Cliquez sur un élève pour voir son profil
```

### Test 3 : Voir les Statistiques
```
1. Cliquez sur "Résultats" dans le menu
2. Cliquez sur "Statistiques"
3. Sélectionnez une classe
4. Vous verrez les graphiques et moyennes
```

---

## ❌ PROBLÈMES COURANTS ET SOLUTIONS

### ⚠️ Problème : La page de connexion ne s'affiche pas

**Symptômes :**
- Page blanche
- Écran de chargement qui ne se termine jamais

**Solutions :**
1. Vérifiez que TOUS les fichiers sont présents :
   ```
   ✓ index.html
   ✓ app.css
   ✓ app.js
   ✓ data.js
   ✓ modules/scolarite.js
   ✓ modules/pedagogie.js
   ✓ modules/resultats.js
   ✓ modules/parametrage.js
   ✓ modules/administration.js
   ```

2. Ouvrez la Console du navigateur :
   - Appuyez sur **F12**
   - Cliquez sur l'onglet **Console**
   - Recherchez les erreurs en rouge
   - Vérifiez les fichiers manquants

3. Videz le cache :
   - Chrome/Edge : **Ctrl + Shift + Delete**
   - Cochez "Images et fichiers en cache"
   - Cliquez sur "Effacer les données"
   - Rechargez la page (**F5**)

### ⚠️ Problème : Erreur de connexion

**Symptômes :**
- Message "Identifiant ou mot de passe incorrect"

**Solutions :**
1. Vérifiez les identifiants (sensible à la casse) :
   - `admin` (en minuscules)
   - `admin123` (chiffres à la fin)

2. Si le problème persiste :
   - Ouvrez la Console (**F12**)
   - Tapez : `localStorage.clear()`
   - Appuyez sur **Entrée**
   - Rechargez la page (**F5**)
   - Les données initiales seront rechargées

### ⚠️ Problème : Le badge "localStorage" ne répond pas

**Symptômes :**
- Rien ne se passe quand on clique sur le badge

**Solutions :**
1. Vérifiez votre navigateur :
   - FileSystem API nécessite **Chrome** ou **Edge**
   - Firefox et Safari : utilisez Export/Import manuel

2. Alternative - Export Manuel :
   - Menu **Administration** → **Sauvegardes**
   - Cliquez sur **Exporter JSON**
   - Sauvegardez le fichier

### ⚠️ Problème : Les données ne sont pas sauvegardées

**Symptômes :**
- Après fermeture du navigateur, les données ajoutées disparaissent

**Solutions :**
1. Liez le fichier database.txt (voir section Configuration)

2. OU utilisez l'export manuel :
   - **Administration** → **Sauvegardes** → **Exporter JSON**
   - Sauvegardez régulièrement

### ⚠️ Problème : Le bulletin ne s'affiche pas

**Symptômes :**
- Page vide ou erreur lors de la génération du bulletin

**Solutions :**
1. Vérifiez que l'élève a des notes :
   - **Pédagogie** → **Notes**
   - Sélectionnez la classe de l'élève
   - Vérifiez qu'il y a des notes enregistrées

2. Vérifiez l'année scolaire active :
   - **Paramétrage** → **Années scolaires**
   - Une année doit avoir le statut "ouverte"

3. Testez avec l'élève de démonstration :
   - **Aïcha Diane** (8ème Année) a des notes complètes

### ⚠️ Problème : Menu ne s'affiche pas sur mobile

**Symptômes :**
- Impossible d'accéder au menu sur téléphone/tablette

**Solutions :**
1. Cherchez le bouton menu (☰) en haut à gauche
2. Cliquez dessus pour ouvrir le menu latéral
3. Sur petit écran, le menu est caché par défaut

---

## 🔧 RÉINITIALISATION COMPLÈTE

Si l'application ne fonctionne plus du tout :

### Méthode 1 : Réinitialisation Légère
```javascript
// Ouvrir la Console (F12)
localStorage.clear();
sessionStorage.clear();
location.reload();
```

### Méthode 2 : Réinitialisation avec Sauvegarde
```
1. Administration → Sauvegardes → Exporter JSON
2. Sauvegarder le fichier
3. Ouvrir Console (F12)
4. Taper : localStorage.clear()
5. Taper : sessionStorage.clear()
6. Recharger (F5)
7. Se reconnecter
8. Administration → Sauvegardes → Importer données
9. Sélectionner le fichier sauvegardé
```

---

## 📞 BESOIN D'AIDE ?

### Vérification de l'intégrité des fichiers

Ouvrez **START.html** pour une vérification automatique de tous les fichiers.

### Informations système requises

- **Navigateurs supportés** : Chrome 86+, Edge 86+
- **Résolution minimale** : 360px (mobile)
- **JavaScript** : Doit être activé
- **Cookies/LocalStorage** : Doivent être activés

### Contact Support

- 📧 Email : g.ibrahimababakake@gmail.com
- 📱 Téléphone : (+224) 624-24-56-24
- 📱 Téléphone : (+224) 624-39-63-84

---

## ✅ CHECKLIST DE DÉMARRAGE

Avant de signaler un problème, vérifiez :

- [ ] Tous les fichiers sont présents (9 fichiers au total)
- [ ] Le navigateur est Chrome ou Edge (version récente)
- [ ] JavaScript est activé dans le navigateur
- [ ] Le cache a été vidé (Ctrl + Shift + Delete)
- [ ] Les identifiants sont corrects (admin/admin123)
- [ ] La Console (F12) ne montre pas d'erreurs
- [ ] Le fichier index.html s'ouvre bien localement
- [ ] START.html confirme que tous les fichiers sont OK

---

**Bon démarrage avec IBK School ! 🎓**

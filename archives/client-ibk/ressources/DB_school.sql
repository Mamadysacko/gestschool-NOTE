-- ============================================================
-- GESTION SCOLAIRE - SCHEMA NORMALISE CORRIGE
-- MySQL 8.0.16+
-- ============================================================

DROP DATABASE IF EXISTS gestion_scolaire;
CREATE DATABASE gestion_scolaire
CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE gestion_scolaire;

-- ============================================================
-- 1. ECOLE
-- ============================================================
CREATE TABLE ecole (
    id TINYINT UNSIGNED PRIMARY KEY DEFAULT 1,
    nom VARCHAR(150) NOT NULL,
    code_ecole VARCHAR(50) NOT NULL UNIQUE,
    sigle VARCHAR(30),
    devise VARCHAR(10) NOT NULL DEFAULT 'GNF',
    logo VARCHAR(255),
    email VARCHAR(150),
    telephone VARCHAR(30),
    adresse VARCHAR(255),
    quartier VARCHAR(100),
    CONSTRAINT chk_ecole_unique CHECK (id = 1)
) ENGINE=InnoDB;

-- ============================================================
-- 2. ADMIN
-- ============================================================
CREATE TABLE admin (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nom VARCHAR(100) NOT NULL,
    prenom VARCHAR(100) NOT NULL,
    tel VARCHAR(30) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    utilisateur VARCHAR(100) NOT NULL UNIQUE,
    mot_de_passe VARCHAR(255) NOT NULL,
    actif TINYINT(1) NOT NULL DEFAULT 1,
    date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    date_modification TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ============================================================
-- 3. ANNEE SCOLAIRE
-- ============================================================
CREATE TABLE annee_scolaire (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    annee VARCHAR(20) NOT NULL UNIQUE,
    date_debut DATE,
    date_fin DATE,
    statut ENUM('preparation','ouverte','cloturee')
        NOT NULL DEFAULT 'preparation',
    date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_annee_dates
        CHECK (date_debut IS NULL OR date_fin IS NULL
               OR date_fin >= date_debut),
    KEY idx_annee_statut (statut)
) ENGINE=InnoDB;

-- ============================================================
-- 4. CATEGORIE
-- ============================================================
CREATE TABLE categorie (
    id TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nom VARCHAR(30) NOT NULL UNIQUE
) ENGINE=InnoDB;

INSERT INTO categorie (nom) VALUES
('Primaire'), ('Collège'), ('Lycée');

-- ============================================================
-- 5. CLASSE
-- ============================================================
CREATE TABLE classe (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_annee INT UNSIGNED NOT NULL,
    id_categorie TINYINT UNSIGNED NOT NULL,
    nom VARCHAR(50) NOT NULL,
    capacite SMALLINT UNSIGNED,
    UNIQUE KEY uk_classe_annee_nom (id_annee, nom),
    UNIQUE KEY uk_classe_contexte (id, id_annee),
    CONSTRAINT fk_classe_annee
        FOREIGN KEY (id_annee)
        REFERENCES annee_scolaire(id) ON DELETE RESTRICT,
    CONSTRAINT fk_classe_categorie
        FOREIGN KEY (id_categorie)
        REFERENCES categorie(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ============================================================
-- 6. ELEVE
-- ============================================================
CREATE TABLE eleve (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    matricule VARCHAR(50) NOT NULL UNIQUE,
    prenom VARCHAR(100) NOT NULL,
    nom VARCHAR(100) NOT NULL,
    sexe ENUM('M','F') NOT NULL,
    date_naissance DATE,
    lieu_naissance VARCHAR(150),
    photo VARCHAR(255),
    nom_parent VARCHAR(150),
    telephone_parent VARCHAR(30),
    adresse VARCHAR(255),
    actif TINYINT(1) NOT NULL DEFAULT 1,
    date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_eleve_id_matricule (id, matricule)
) ENGINE=InnoDB;

-- ============================================================
-- 7. INSCRIPTION
-- ============================================================
CREATE TABLE inscription_eleve (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_eleve INT UNSIGNED NOT NULL,
    id_annee INT UNSIGNED NOT NULL,
    id_classe INT UNSIGNED NOT NULL,
    date_inscription TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    statut ENUM('inscrit','transfere','termine','abandon')
        NOT NULL DEFAULT 'inscrit',

    UNIQUE KEY uk_eleve_annee (id_eleve, id_annee),
    UNIQUE KEY uk_inscription_contexte (id, id_eleve),
    UNIQUE KEY uk_inscription_classe_annee (id, id_classe, id_annee),
    UNIQUE KEY uk_inscription_classe (id, id_classe),   -- ✅ nécessaire pour FK note

    CONSTRAINT fk_inscription_eleve
        FOREIGN KEY (id_eleve) REFERENCES eleve(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_inscription_annee
        FOREIGN KEY (id_annee) REFERENCES annee_scolaire(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_inscription_classe
        FOREIGN KEY (id_classe, id_annee)
        REFERENCES classe(id, id_annee) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ============================================================
-- 8. PASSAGE CLASSE
-- ============================================================
CREATE TABLE passage_classe (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_eleve INT UNSIGNED NOT NULL,
    id_inscription_precedente BIGINT UNSIGNED NOT NULL,
    id_inscription_suivante BIGINT UNSIGNED NOT NULL,
    decision ENUM('admis','redoublement','orientation','transfert')
        NOT NULL,
    date_decision DATE,
    commentaire VARCHAR(255),
    date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uk_passage_source (id_inscription_precedente),
    UNIQUE KEY uk_passage_destination (id_inscription_suivante),
    CONSTRAINT chk_passage_diff
        CHECK (id_inscription_precedente <> id_inscription_suivante),

    CONSTRAINT fk_passage_source
        FOREIGN KEY (id_inscription_precedente, id_eleve)
        REFERENCES inscription_eleve(id, id_eleve) ON DELETE RESTRICT,
    CONSTRAINT fk_passage_destination
        FOREIGN KEY (id_inscription_suivante, id_eleve)
        REFERENCES inscription_eleve(id, id_eleve) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ============================================================
-- 9. MATIERE
-- ============================================================
CREATE TABLE matiere (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nom VARCHAR(100) NOT NULL UNIQUE,
    bareme DECIMAL(5,2) NOT NULL DEFAULT 20.00,
    coefficient DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    CONSTRAINT chk_matiere_bareme CHECK (bareme > 0),
    CONSTRAINT chk_matiere_coef CHECK (coefficient > 0)
) ENGINE=InnoDB;

-- ============================================================
-- 10. CLASSE_MATIERE
--    ✅ coefficient et bareme peuvent surcharger la matière
-- ============================================================
CREATE TABLE classe_matiere (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_classe INT UNSIGNED NOT NULL,
    id_matiere INT UNSIGNED NOT NULL,
    coefficient DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    bareme DECIMAL(5,2) NOT NULL DEFAULT 20.00,

    UNIQUE KEY uk_classe_matiere (id_classe, id_matiere),
    UNIQUE KEY uk_affectation_classe (id, id_classe),

    CONSTRAINT chk_cm_bareme CHECK (bareme > 0),
    CONSTRAINT chk_cm_coef CHECK (coefficient > 0),

    CONSTRAINT fk_cm_classe
        FOREIGN KEY (id_classe) REFERENCES classe(id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_cm_matiere
        FOREIGN KEY (id_matiere) REFERENCES matiere(id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ============================================================
-- 11. TYPE_EVALUATION
--     ✅ coefficient ajouté (cohérent avec CHECK)
-- ============================================================
CREATE TABLE type_evaluation (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_categorie TINYINT UNSIGNED NOT NULL,
    nom VARCHAR(100) NOT NULL,
    coefficient DECIMAL(5,2) NOT NULL DEFAULT 1.00,

    UNIQUE KEY uk_type_categorie (id_categorie, nom),
    UNIQUE KEY uk_type_contexte (id, id_categorie),
    CONSTRAINT chk_type_coef CHECK (coefficient > 0),

    CONSTRAINT fk_type_categorie
        FOREIGN KEY (id_categorie) REFERENCES categorie(id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;

INSERT INTO type_evaluation (id_categorie, nom, coefficient) VALUES
(1,'Devoir',1.00),(1,'Composition',2.00),
(2,'Devoir',1.00),(2,'Composition',2.00),
(3,'Devoir',1.00),(3,'Composition',2.00);

-- ============================================================
-- 12. EVALUATION
--     ✅ lié à classe_matiere (donc matière + classe)
--     ✅ année scolaire dénormalisée pour cohérence
-- ============================================================
CREATE TABLE evaluation (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_classe_matiere INT UNSIGNED NOT NULL,
    id_classe INT UNSIGNED NOT NULL,
    id_annee INT UNSIGNED NOT NULL,
    id_type_evaluation INT UNSIGNED NOT NULL,
    libelle VARCHAR(150) NOT NULL,
    date_evaluation DATE,
    statut ENUM('brouillon','ouverte','terminee')
        NOT NULL DEFAULT 'brouillon',
    date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uk_evaluation_contexte (id, id_classe),
    UNIQUE KEY uk_evaluation_annee (id, id_annee),
    KEY idx_eval_matiere (id_classe_matiere),

    CONSTRAINT fk_eval_cm_classe
        FOREIGN KEY (id_classe_matiere, id_classe)
        REFERENCES classe_matiere(id, id_classe) ON DELETE RESTRICT,
    CONSTRAINT fk_eval_type
        FOREIGN KEY (id_type_evaluation)
        REFERENCES type_evaluation(id) ON DELETE RESTRICT,
    CONSTRAINT fk_eval_annee
        FOREIGN KEY (id_annee)
        REFERENCES annee_scolaire(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ============================================================
-- 13. NOTE
--     ✅ une note par (évaluation, inscription)
--     ✅ note_cours + note_composition
--     ✅ année scolaire dénormalisée pour cohérence
--     ✅ cohérence classe via FK composite
--     ✅ cohérence année via FK composite
--     ⚠️ id_matiere supprimé (déjà porté par evaluation)
-- ============================================================
CREATE TABLE note (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_evaluation BIGINT UNSIGNED NOT NULL,
    id_inscription BIGINT UNSIGNED NOT NULL,
    id_classe INT UNSIGNED NOT NULL,
    id_annee INT UNSIGNED NOT NULL,
    note_cours DECIMAL(5,2) DEFAULT NULL,
    note_composition DECIMAL(5,2) DEFAULT NULL,
    date_saisie TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    date_modification TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uk_note_eleve_evaluation (id_evaluation, id_inscription),
    KEY idx_note_inscription (id_inscription),
    KEY idx_note_annee (id_annee),

    CONSTRAINT chk_note_cours
        CHECK (note_cours IS NULL OR note_cours >= 0),
    CONSTRAINT chk_note_composition
        CHECK (note_composition IS NULL OR note_composition >= 0),

    -- ✅ Cohérence : la note doit appartenir à une évaluation
    --    de la même classe
    CONSTRAINT fk_note_evaluation_classe
        FOREIGN KEY (id_evaluation, id_classe)
        REFERENCES evaluation(id, id_classe) ON DELETE RESTRICT,

    -- ✅ Cohérence : l'inscription doit appartenir à la même classe
    CONSTRAINT fk_note_inscription_classe
        FOREIGN KEY (id_inscription, id_classe)
        REFERENCES inscription_eleve(id, id_classe) ON DELETE RESTRICT,

    -- ✅ Cohérence : la note doit être dans la même année
    CONSTRAINT fk_note_evaluation_annee
        FOREIGN KEY (id_evaluation, id_annee)
        REFERENCES evaluation(id, id_annee) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ═══════════════════════════════════════════════════════════════════
-- MIGRATION v2.0  (modèle pédagogique : trimestres, types d'évaluation, notes simples)
-- L'application web applique cette migration automatiquement sur ses données JSON
-- (voir DB.migrate dans data.js). Ce bloc documente le schéma équivalent pour SQL.
-- ═══════════════════════════════════════════════════════════════════
ALTER TABLE categories ADD COLUMN bareme DECIMAL(5,2) NOT NULL DEFAULT 20;   -- 10 primaire, 20 collège/lycée
ALTER TABLE categories ADD COLUMN seuil  DECIMAL(5,2) NOT NULL DEFAULT 10;   -- 5 primaire, 10 collège/lycée
ALTER TABLE eleves     ADD COLUMN photo MEDIUMTEXT NULL;                      -- data-URL JPEG (≈ 8 Ko)
ALTER TABLE eleves     ADD COLUMN photo_ref VARCHAR(80) NULL;                 -- nom de fichier d'origine (import en lot)

CREATE TABLE periodes (
  id INT PRIMARY KEY, nom VARCHAR(30) NOT NULL, court VARCHAR(10) NOT NULL, numero TINYINT NOT NULL UNIQUE
);
INSERT INTO periodes VALUES (1,'1er Trimestre','1er',1),(2,'2ème Trimestre','2ème',2),(3,'3ème Trimestre','3ème',3);

-- types_evaluation : code = 'cours' | 'compo' | 'autre' ; coefficient = poids dans la moyenne de matière
--   moyenne matière = Σ(note × poids) / Σ(poids)   →  IBK : (cours×1 + compo×2) / 3
ALTER TABLE types_evaluation ADD COLUMN code VARCHAR(10) NOT NULL DEFAULT 'autre';
ALTER TABLE types_evaluation ADD COLUMN ordre TINYINT NOT NULL DEFAULT 1;

-- évaluations : UNE par (classe, année, période, type)
ALTER TABLE evaluations ADD COLUMN id_periode INT NOT NULL;
ALTER TABLE evaluations MODIFY statut ENUM('ouverte','verrouillee') NOT NULL DEFAULT 'ouverte';
ALTER TABLE evaluations ADD UNIQUE KEY uq_eval (id_classe, id_annee, id_periode, id_type_evaluation);

-- notes : UNE valeur par (évaluation, matière de la classe, inscription), comprise entre 0 et le barème du niveau
ALTER TABLE notes ADD COLUMN id_classe_matiere INT NOT NULL;
ALTER TABLE notes ADD COLUMN valeur DECIMAL(5,2) NULL;
ALTER TABLE notes ADD UNIQUE KEY uq_note (id_evaluation, id_classe_matiere, id_inscription);
ALTER TABLE notes DROP COLUMN note_cours, DROP COLUMN note_composition;

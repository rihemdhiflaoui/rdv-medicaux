-- Base de données du projet « Gestion des rendez-vous médicaux »
CREATE DATABASE IF NOT EXISTS rdv_medicaux CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE rdv_medicaux;
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS utilisateurs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  prenom VARCHAR(80) NOT NULL,
  nom VARCHAR(80) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  mot_de_passe VARCHAR(255) NOT NULL,
  cree_le TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS medecins (
  id INT PRIMARY KEY,
  nom VARCHAR(120) NOT NULL,
  specialite VARCHAR(120) NOT NULL,
  cabinet VARCHAR(190) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS creneaux (
  id INT AUTO_INCREMENT PRIMARY KEY,
  medecin_id INT NOT NULL,
  date_creneau DATE NOT NULL,
  heure TIME NOT NULL,
  reserve TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY unique_creneau (medecin_id, date_creneau, heure),
  FOREIGN KEY (medecin_id) REFERENCES medecins(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rendez_vous (
  id INT AUTO_INCREMENT PRIMARY KEY,
  utilisateur_id INT NOT NULL,
  creneau_id INT NOT NULL,
  statut ENUM('Confirmé','Annulé') NOT NULL DEFAULT 'Confirmé',
  cree_le TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id),
  FOREIGN KEY (creneau_id) REFERENCES creneaux(id)
) ENGINE=InnoDB;

INSERT IGNORE INTO medecins (id, nom, specialite, cabinet) VALUES
(1, 'Dr Sarra Ben Ali',  'Cardiologie',       'Hammamet centre'),
(2, 'Dr Karim Trabelsi', 'Médecine générale', 'Nabeul, avenue Bourguiba'),
(3, 'Dr Amel Gharbi',    'Dermatologie',      'Hammamet Yasmine'),
(4, 'Dr Walid Mejri',    'Pédiatrie',         'Nabeul centre'),
(5, 'Dr Rim Jaziri',     'Ophtalmologie',     'Hammamet nord'),
(6, 'Dr Hatem Sassi',    'Gynécologie',       'Nabeul, rue de la Liberté');

-- ===== Sprint 2 (peut être réimporté sans perdre les données) =====
ALTER TABLE medecins ADD COLUMN IF NOT EXISTS email VARCHAR(190) NULL UNIQUE;
ALTER TABLE medecins ADD COLUMN IF NOT EXISTS mot_de_passe VARCHAR(255) NULL;
ALTER TABLE creneaux ADD COLUMN IF NOT EXISTS actif TINYINT(1) NOT NULL DEFAULT 1;

DROP TABLE IF EXISTS emails;
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  utilisateur_id INT NOT NULL,
  titre VARCHAR(190) NOT NULL,
  message TEXT NOT NULL,
  lu TINYINT(1) NOT NULL DEFAULT 0,
  cree_le TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id)
) ENGINE=InnoDB;

-- Comptes médecins de démonstration (mot de passe : medecin123)
UPDATE medecins SET email = CASE id
  WHEN 1 THEN 'sarra.benali@cabinet.tn'
  WHEN 2 THEN 'karim.trabelsi@cabinet.tn'
  WHEN 3 THEN 'amel.gharbi@cabinet.tn'
  WHEN 4 THEN 'walid.mejri@cabinet.tn'
  WHEN 5 THEN 'rim.jaziri@cabinet.tn'
  WHEN 6 THEN 'hatem.sassi@cabinet.tn'
  ELSE email END, mot_de_passe = '$2y$10$/YUMnw1up.hWSFXv/sBipOK3qSwy.AgeCYJBZ4rNUK./WqH80l0Ry';

-- Rendez-vous fixés par le médecin (patient avec ou sans compte)
ALTER TABLE rendez_vous MODIFY utilisateur_id INT NULL;
ALTER TABLE rendez_vous ADD COLUMN IF NOT EXISTS patient_nom VARCHAR(170) NULL;
ALTER TABLE rendez_vous ADD COLUMN IF NOT EXISTS type_rdv ENUM('Consultation','Contrôle') NOT NULL DEFAULT 'Consultation';

-- ===== Sprint 3 =====
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS telephone VARCHAR(20) NOT NULL DEFAULT '';
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS adresse VARCHAR(190) NOT NULL DEFAULT '';
ALTER TABLE rendez_vous ADD COLUMN IF NOT EXISTS rappel_envoye TINYINT(1) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS jetons_reinitialisation (
  id INT AUTO_INCREMENT PRIMARY KEY,
  utilisateur_id INT NOT NULL,
  jeton CHAR(64) NOT NULL UNIQUE,
  expire_le DATETIME NOT NULL,
  utilise TINYINT(1) NOT NULL DEFAULT 0,
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id)
) ENGINE=InnoDB;

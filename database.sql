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

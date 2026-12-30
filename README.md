# Gestion des rendez-vous médicaux

Prototype web réalisé dans le cadre du TP de Génie Logiciel (4ème DS-GL-BI, A.U. 2026-2027) : gestion de projet Agile Scrum avec Jira.

- Projet Jira : **[à compléter : lien]** (clé GDRVM)
- Équipe : **[à compléter : noms et prénoms des trois membres]**

## Utilisation de l'intelligence artificielle

Ce prototype a été développé avec l'aide d'un assistant d'IA (Claude, Anthropic), comme convenu avec l'enseignante. L'équipe a relu, testé et adapté le code. Chaque story n'est passée en « Terminé » dans Jira qu'après vérification de ses critères d'acceptation par l'équipe.

## Lancer le projet avec XAMPP

1. Copier le dossier `rdv-medicaux` dans `htdocs` (sous Windows : `C:\xampp\htdocs`).
2. Dans le panneau XAMPP, démarrer **Apache** et **MySQL**.
3. Ouvrir `http://localhost/phpmyadmin`, onglet **Importer**, choisir `database.sql`, puis valider.
4. Ouvrir `http://localhost/rdv-medicaux/`.

Si la base existe déjà, réimporter `database.sql` pour ajouter les nouveautés du Sprint 2.

**Espace médecin (démonstration) :** prenom.nom@cabinet.tn (ex. `sarra.benali@cabinet.tn`), mot de passe `medecin123`.

**Email de confirmation :** il est enregistré dans la table `emails` et affiché après la réservation. Il n'est réellement envoyé que si un serveur d'email est configuré dans XAMPP.

La connexion à MySQL se règle dans `db.php` (par défaut : utilisateur `root`, sans mot de passe).

## Technologies

HTML, CSS, JavaScript, PHP et MySQL. Tables : `utilisateurs`, `medecins`, `creneaux`, `rendez_vous`. Les mots de passe sont enregistrés sous forme hachée. Les médecins sont fournis par `database.sql` et les créneaux sont générés automatiquement.

## Fonctionnalités par story Jira

| Story | Fonctionnalité | Sprint |
|---|---|---|
| GDRVM-27 | Créer un compte | Sprint 1 |
| GDRVM-28 | Se connecter | Sprint 1 |
| GDRVM-31 | Consulter la liste des médecins | Sprint 1 |
| GDRVM-35 | Consulter les disponibilités d'un médecin | Sprint 1 |
| GDRVM-36 | Réserver un rendez-vous | Sprint 1 |
| GDRVM-33 | Gérer mes disponibilités (médecin) | Sprint 2 |
| GDRVM-37 | Modifier un rendez-vous | Sprint 2 |
| GDRVM-38 | Annuler un rendez-vous | Sprint 2 |
| GDRVM-39 | Consulter l'historique de mes rendez-vous | Sprint 2 |
| GDRVM-40 | Recevoir une confirmation par email | Sprint 2 |

Les autres stories du Backlog sont ajoutées sprint après sprint, avec une étiquette Git par sprint (`sprint-1`, `sprint-2`, `sprint-3`).

<?php
require __DIR__ . '/db.php';
session_start(['cookie_httponly' => true, 'cookie_samesite' => 'Strict']);
header('Content-Type: application/json; charset=utf-8');

const HEURES = ['09:00','09:30','10:00','10:30','11:00','14:00','14:30','15:00','15:30','16:00'];

function reponse(array $data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}
function erreur(string $msg, int $code = 400): void { reponse(['erreur' => $msg], $code); }

function requete(string $sql, array $params = []): PDOStatement {
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st;
}
function connecte(): int {
    if (empty($_SESSION['uid'])) erreur('Connectez-vous pour continuer.', 401);
    return $_SESSION['uid'];
}
/* Réserve le créneau seulement s'il est libre et à venir (évite la double réservation) */
function occuper(int $creneau): void {
    $st = requete("UPDATE creneaux SET reserve = 1
                   WHERE id = ? AND reserve = 0 AND actif = 1 AND TIMESTAMP(date_creneau, heure) > ?",
                  [$creneau, date('Y-m-d H:i:s')]);
    if ($st->rowCount() !== 1) {
        db()->rollBack();
        erreur('Ce créneau vient d\'être réservé. Choisissez-en un autre.', 409);
    }
}
/* Rendez-vous confirmé et à venir appartenant au patient connecté */
function monRdv(int $id, int $uid): array {
    $r = requete("SELECT r.id, r.creneau_id FROM rendez_vous r JOIN creneaux c ON c.id = r.creneau_id
                  WHERE r.id = ? AND r.utilisateur_id = ? AND r.statut = 'Confirmé'
                  AND TIMESTAMP(c.date_creneau, c.heure) > ? FOR UPDATE",
                 [$id, $uid, date('Y-m-d H:i:s')])->fetch();
    if (!$r) { db()->rollBack(); erreur('Rendez-vous introuvable.', 404); }
    return $r;
}

function genererSemaine(int $medecin, int $semaine): array {
    $lundi = (new DateTime('monday this week'))->modify("+$semaine week");
    $ajout = db()->prepare('INSERT IGNORE INTO creneaux (medecin_id, date_creneau, heure) VALUES (?,?,?)');
    $jours = [];
    for ($i = 0; $i < 7; $i++) {
        $jour = (clone $lundi)->modify("+$i day");
        $date = $jour->format('Y-m-d');
        $jours[$date] = [];
        if ($jour->format('w') === '0' || $date < date('Y-m-d')) continue;   // fermé le dimanche
        $graine = $medecin * 7 + (int)$jour->format('j') * 3 + (int)$jour->format('n') - 1;
        foreach (HEURES as $k => $h) if (($graine + $k) % 3 !== 0) $ajout->execute([$medecin, $date, $h]);
    }
    return $jours;
}
function medecinConnecte(): int {
    if (empty($_SESSION['mid'])) erreur('Connectez-vous en tant que médecin.', 401);
    return $_SESSION['mid'];
}
/* Ajoute un créneau, ou réactive un créneau supprimé. Retourne son identifiant. */
function ouvrirCreneau(int $medecin, string $date, string $heure): int {
    $d = DateTime::createFromFormat('!Y-m-d H:i', "$date $heure");
    if (!$d || $d->format('Y-m-d H:i') !== "$date $heure") erreur('Date ou heure invalide.');
    if ($d <= new DateTime()) erreur('Choisissez une date et une heure à venir.');
    $c = requete('SELECT id, actif FROM creneaux WHERE medecin_id = ? AND date_creneau = ? AND heure = ?', [$medecin, $date, $heure])->fetch();
    if ($c && $c['actif']) erreur('Ce créneau existe déjà.', 409);
    if ($c) { requete('UPDATE creneaux SET actif = 1, reserve = 0 WHERE id = ?', [$c['id']]); return (int)$c['id']; }
    requete('INSERT INTO creneaux (medecin_id, date_creneau, heure) VALUES (?,?,?)', [$medecin, $date, $heure]);
    return (int)db()->lastInsertId();
}
/* US40 : notification dans l'application (rien pour un patient sans compte) */
function notifier(int $rdv, string $titre): void {
    $r = requete("SELECT r.utilisateur_id, m.nom AS medecin, c.date_creneau, DATE_FORMAT(c.heure, '%H:%i') AS heure, m.cabinet
                  FROM rendez_vous r JOIN creneaux c ON c.id = r.creneau_id JOIN medecins m ON m.id = c.medecin_id
                  WHERE r.id = ?", [$rdv])->fetch();
    if (!$r || !$r['utilisateur_id']) return;
    $message = "{$r['medecin']}, le " . date('d/m/Y', strtotime($r['date_creneau'])) . " à {$r['heure']}, {$r['cabinet']}.";
    requete('INSERT INTO notifications (utilisateur_id, titre, message) VALUES (?,?,?)', [$r['utilisateur_id'], $titre, $message]);
}

try {
    $action = $_GET['action'] ?? '';
    $in = [];
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) erreur('Requête refusée.', 415);
        $in = json_decode(file_get_contents('php://input'), true) ?: [];
    } elseif (!in_array($action, ['moi', 'medecins', 'creneaux', 'mesRdv', 'planning', 'notifications'], true)) {
        erreur('Méthode non autorisée.', 405);
    }
    $champ = fn(string $k): string => is_scalar($in[$k] ?? null) ? trim((string)$in[$k]) : '';

    switch ($action) {
        case 'moi':
            if (!empty($_SESSION['mid'])) {
                $m = requete('SELECT id, nom FROM medecins WHERE id = ?', [$_SESSION['mid']])->fetch();
                reponse(['utilisateur' => null, 'medecin' => $m ?: null]);
            }
            if (empty($_SESSION['uid'])) reponse(['utilisateur' => null]);
            $u = requete('SELECT prenom, nom, email FROM utilisateurs WHERE id = ?', [$_SESSION['uid']])->fetch();
            reponse(['utilisateur' => $u ?: null]);

        case 'inscription':
            $prenom = $champ('prenom'); $nom = $champ('nom');
            $email = strtolower($champ('email'));
            $mdp = (string)($in['mdp'] ?? '');
            if ($prenom === '' || $nom === '' || $email === '' || $mdp === '') erreur('Remplissez tous les champs.');
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) erreur('Saisissez une adresse email valide.');
            if (strlen($mdp) < 8) erreur('Le mot de passe doit contenir au moins 8 caractères.');
            if ($mdp !== (string)($in['mdp2'] ?? '')) erreur('Les deux mots de passe sont différents.');
            if (requete('SELECT 1 FROM utilisateurs WHERE email = ?', [$email])->fetch())
                erreur('Cet email est déjà utilisé. Connectez-vous ou utilisez un autre email.');
            requete('INSERT INTO utilisateurs (prenom, nom, email, mot_de_passe) VALUES (?,?,?,?)',
                    [$prenom, $nom, $email, password_hash($mdp, PASSWORD_DEFAULT)]);
            reponse(['ok' => true]);

        case 'connexion':
            $u = requete('SELECT * FROM utilisateurs WHERE email = ?', [strtolower($champ('email'))])->fetch();
            if (!$u || !password_verify((string)($in['mdp'] ?? ''), $u['mot_de_passe']))
                erreur('Email ou mot de passe incorrect.', 401);
            session_regenerate_id(true);
            $_SESSION = [];
            $_SESSION['uid'] = (int)$u['id'];
            reponse(['utilisateur' => ['prenom' => $u['prenom'], 'nom' => $u['nom'], 'email' => $u['email']]]);

        case 'deconnexion':
            $_SESSION = [];
            session_destroy();
            reponse(['ok' => true]);

        case 'medecins':
            connecte();
            reponse(['medecins' => requete('SELECT id, nom, specialite AS spec, cabinet FROM medecins ORDER BY id')->fetchAll()]);

        case 'creneaux':
            connecte();
            $medecin = (int)($_GET['medecin'] ?? 0);
            $semaine = max(0, min(3, (int)($_GET['semaine'] ?? 0)));
            if (!requete('SELECT 1 FROM medecins WHERE id = ?', [$medecin])->fetch()) erreur('Médecin introuvable.', 404);
            $jours = genererSemaine($medecin, $semaine);
            $lundi = array_key_first($jours);
            $lignes = requete("SELECT id, date_creneau, DATE_FORMAT(heure, '%H:%i') AS heure FROM creneaux
                               WHERE medecin_id = ? AND reserve = 0 AND actif = 1 AND date_creneau BETWEEN ? AND ?
                               AND TIMESTAMP(date_creneau, heure) > ? ORDER BY date_creneau, heure",
                              [$medecin, $lundi, array_key_last($jours), date('Y-m-d H:i:s')]);
            foreach ($lignes as $c) $jours[$c['date_creneau']][] = ['id' => (int)$c['id'], 'heure' => $c['heure']];
            reponse(['jours' => $jours]);

        case 'reserver':
            $uid = connecte();
            $creneau = (int)($in['creneau'] ?? 0);
            db()->beginTransaction();
            occuper($creneau);
            requete('INSERT INTO rendez_vous (utilisateur_id, creneau_id) VALUES (?,?)', [$uid, $creneau]);
            $rdv = (int)db()->lastInsertId();
            notifier($rdv, 'Rendez-vous confirmé');
            db()->commit();
            reponse(['ok' => true]);

        case 'modifier':
            $uid = connecte();
            $creneau = (int)($in['creneau'] ?? 0);
            db()->beginTransaction();
            $r = monRdv((int)($in['id'] ?? 0), $uid);
            occuper($creneau);
            requete('UPDATE creneaux SET reserve = 0 WHERE id = ?', [$r['creneau_id']]);
            requete('UPDATE rendez_vous SET creneau_id = ? WHERE id = ?', [$creneau, $r['id']]);
            notifier($r['id'], 'Rendez-vous modifié');
            db()->commit();
            reponse(['ok' => true]);

        case 'annuler':
            $uid = connecte();
            db()->beginTransaction();
            $r = monRdv((int)($in['id'] ?? 0), $uid);
            requete('UPDATE creneaux SET reserve = 0 WHERE id = ?', [$r['creneau_id']]);
            requete("UPDATE rendez_vous SET statut = 'Annulé' WHERE id = ?", [$r['id']]);
            notifier($r['id'], 'Rendez-vous annulé');
            db()->commit();
            reponse(['ok' => true]);

        case 'notifications':
            $uid = connecte();
            reponse(['notifications' => requete("SELECT id, titre, message, lu, DATE_FORMAT(cree_le, '%d/%m/%Y') AS date
                                                 FROM notifications WHERE utilisateur_id = ? ORDER BY id DESC LIMIT 50", [$uid])->fetchAll()]);

        case 'notificationsLues':
            requete('UPDATE notifications SET lu = 1 WHERE utilisateur_id = ? AND id <= ?', [connecte(), (int)($in['jusqua'] ?? 0)]);
            reponse(['ok' => true]);

        case 'mesRdv':
            $uid = connecte();
            reponse(['rdv' => requete("SELECT r.id, r.statut, c.date_creneau AS date, DATE_FORMAT(c.heure, '%H:%i') AS heure,
                                              m.id AS medecin_id, m.nom AS medecin, m.specialite AS spec, m.cabinet
                                       FROM rendez_vous r
                                       JOIN creneaux c ON c.id = r.creneau_id
                                       JOIN medecins m ON m.id = c.medecin_id
                                       WHERE r.utilisateur_id = ? ORDER BY c.date_creneau, c.heure", [$uid])->fetchAll()]);

        /* ===== US33 : espace médecin ===== */
        case 'connexionMedecin':
            $m = requete('SELECT * FROM medecins WHERE email = ?', [strtolower($champ('email'))])->fetch();
            if (!$m || !password_verify((string)($in['mdp'] ?? ''), (string)$m['mot_de_passe']))
                erreur('Email ou mot de passe incorrect.', 401);
            session_regenerate_id(true);
            $_SESSION = ['mid' => (int)$m['id']];
            reponse(['medecin' => ['id' => (int)$m['id'], 'nom' => $m['nom']]]);

        case 'planning':
            $mid = medecinConnecte();
            $jours = genererSemaine($mid, max(0, min(3, (int)($_GET['semaine'] ?? 0))));
            $lignes = requete("SELECT id, date_creneau, DATE_FORMAT(heure, '%H:%i') AS heure, reserve FROM creneaux
                               WHERE medecin_id = ? AND actif = 1 AND date_creneau BETWEEN ? AND ?
                               AND TIMESTAMP(date_creneau, heure) > ? ORDER BY date_creneau, heure",
                              [$mid, array_key_first($jours), array_key_last($jours), date('Y-m-d H:i:s')]);
            foreach ($lignes as $c) $jours[$c['date_creneau']][] = ['id' => (int)$c['id'], 'heure' => $c['heure'], 'reserve' => (bool)$c['reserve']];
            reponse(['jours' => $jours]);

                case 'ajouterCreneau':
            ouvrirCreneau(medecinConnecte(), $champ('date'), $champ('heure'));
            reponse(['ok' => true]);

        case 'modifierCreneau':
        case 'supprimerCreneau':
            $mid = medecinConnecte();
            db()->beginTransaction();
            $c = requete('SELECT id, reserve FROM creneaux WHERE id = ? AND medecin_id = ? AND actif = 1 FOR UPDATE',
                         [(int)($in['id'] ?? 0), $mid])->fetch();
            if (!$c) erreur('Créneau introuvable.', 404);
            if ($c['reserve'] && empty($in['forcer'])) erreur('Ce créneau est réservé par un patient.', 409);
            $concerne = requete("SELECT id FROM rendez_vous WHERE creneau_id = ? AND statut = 'Confirmé'", [$c['id']])->fetchColumn();
            if ($action === 'modifierCreneau') {
                $nouveau = ouvrirCreneau($mid, $champ('date'), $champ('heure'));
                if ($c['reserve']) {       // le rendez-vous du patient suit le créneau déplacé
                    requete("UPDATE rendez_vous SET creneau_id = ? WHERE creneau_id = ? AND statut = 'Confirmé'", [$nouveau, $c['id']]);
                    requete('UPDATE creneaux SET reserve = 1 WHERE id = ?', [$nouveau]);
                }
            } else {
                requete("UPDATE rendez_vous SET statut = 'Annulé' WHERE creneau_id = ? AND statut = 'Confirmé'", [$c['id']]);
            }
            requete('UPDATE creneaux SET actif = 0, reserve = 0 WHERE id = ?', [$c['id']]);
            if ($concerne) notifier((int)$concerne, $action === 'modifierCreneau'
                ? 'Votre médecin a déplacé votre rendez-vous' : 'Votre médecin a annulé votre rendez-vous');
            db()->commit();
            reponse(['ok' => true]);

        default:
            erreur('Action inconnue.', 404);
    }
} catch (PDOException $e) {
    error_log($e->getMessage());
    erreur('Erreur de base de données. Vérifiez que MySQL est démarré et que database.sql est importé.', 500);
}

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
                   WHERE id = ? AND reserve = 0 AND TIMESTAMP(date_creneau, heure) > ?",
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

try {
    $action = $_GET['action'] ?? '';
    $in = [];
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) erreur('Requête refusée.', 415);
        $in = json_decode(file_get_contents('php://input'), true) ?: [];
    } elseif (!in_array($action, ['moi', 'medecins', 'creneaux', 'mesRdv'], true)) {
        erreur('Méthode non autorisée.', 405);
    }
    $champ = fn(string $k): string => is_scalar($in[$k] ?? null) ? trim((string)$in[$k]) : '';

    switch ($action) {
        case 'moi':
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
            $lignes = requete("SELECT id, date_creneau, DATE_FORMAT(heure, '%H:%i') AS heure FROM creneaux
                               WHERE medecin_id = ? AND reserve = 0 AND date_creneau BETWEEN ? AND ?
                               AND TIMESTAMP(date_creneau, heure) > ? ORDER BY date_creneau, heure",
                              [$medecin, $lundi->format('Y-m-d'), array_key_last($jours), date('Y-m-d H:i:s')]);
            foreach ($lignes as $c) $jours[$c['date_creneau']][] = ['id' => (int)$c['id'], 'heure' => $c['heure']];
            reponse(['jours' => $jours]);

        case 'reserver':
            $uid = connecte();
            $creneau = (int)($in['creneau'] ?? 0);
            db()->beginTransaction();
            occuper($creneau);
            requete('INSERT INTO rendez_vous (utilisateur_id, creneau_id) VALUES (?,?)', [$uid, $creneau]);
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
            db()->commit();
            reponse(['ok' => true]);

        case 'annuler':
            $uid = connecte();
            db()->beginTransaction();
            $r = monRdv((int)($in['id'] ?? 0), $uid);
            requete('UPDATE creneaux SET reserve = 0 WHERE id = ?', [$r['creneau_id']]);
            requete("UPDATE rendez_vous SET statut = 'Annulé' WHERE id = ?", [$r['id']]);
            db()->commit();
            reponse(['ok' => true]);

        case 'mesRdv':
            $uid = connecte();
            reponse(['rdv' => requete("SELECT r.id, r.statut, c.date_creneau AS date, DATE_FORMAT(c.heure, '%H:%i') AS heure,
                                              m.id AS medecin_id, m.nom AS medecin, m.specialite AS spec, m.cabinet
                                       FROM rendez_vous r
                                       JOIN creneaux c ON c.id = r.creneau_id
                                       JOIN medecins m ON m.id = c.medecin_id
                                       WHERE r.utilisateur_id = ? ORDER BY c.date_creneau, c.heure", [$uid])->fetchAll()]);

        default:
            erreur('Action inconnue.', 404);
    }
} catch (PDOException $e) {
    error_log($e->getMessage());
    erreur('Erreur de base de données. Vérifiez que MySQL est démarré et que database.sql est importé.', 500);
}

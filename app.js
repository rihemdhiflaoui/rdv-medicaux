/* ====== Données (maquette : tout est stocké dans le navigateur) ====== */
const DOCTORS = [
  { id: 1, nom: "Dr Sarra Ben Ali",  spec: "Cardiologie",       cabinet: "Hammamet centre" },
  { id: 2, nom: "Dr Karim Trabelsi", spec: "Médecine générale", cabinet: "Nabeul, avenue Bourguiba" },
  { id: 3, nom: "Dr Amel Gharbi",    spec: "Dermatologie",      cabinet: "Hammamet Yasmine" },
  { id: 4, nom: "Dr Walid Mejri",    spec: "Pédiatrie",         cabinet: "Nabeul centre" },
  { id: 5, nom: "Dr Rim Jaziri",     spec: "Ophtalmologie",     cabinet: "Hammamet nord" },
  { id: 6, nom: "Dr Hatem Sassi",    spec: "Gynécologie",       cabinet: "Nabeul, rue de la Liberté" }
];
const HOURS = ["09:00","09:30","10:00","10:30","11:00","14:00","14:30","15:00","15:30","16:00"];

const db = {
  get: (k, d) => JSON.parse(localStorage.getItem(k) || JSON.stringify(d)),
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v))
};
const $ = s => document.querySelector(s);
const state = { doctor: null, week: 0, pending: null, editing: null, cancelId: null };

/* ====== Utilitaires ====== */
function loadRdv() {
  const list = db.get("rdv", []);
  let dirty = false;
  list.forEach(r => {
    if (!r.id) { r.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); dirty = true; }
  });
  if (dirty) db.set("rdv", list);
  return list;
}
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtDay = d => d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const session = () => db.get("session", null);
const user = () => db.get("users", []).find(u => u.email === session());

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2600);
}

/* Créneaux générés : un sous-ensemble stable par médecin et par jour */
function slotsFor(doctor, date) {
  if (date.getDay() === 0) return [];
  const seed = doctor.id * 7 + date.getDate() * 3 + date.getMonth();
  const booked = db.get("rdv", []).filter(r => r.statut !== "Annulé").map(r => r.slot);
  return HOURS.filter((h, i) => (seed + i) % 3 !== 0)
    .map(h => ({ id: `${doctor.id}|${iso(date)}|${h}`, heure: h }))
    .filter(s => !booked.includes(s.id))              // un créneau réservé n'est plus proposé
    .filter(s => new Date(`${iso(date)}T${s.heure}`) > new Date()); // ni un créneau déjà passé
}

/* ====== Navigation ====== */
function show(name) {
  const protectedViews = ["doctors", "slots", "done", "rdv"];
  if (protectedViews.includes(name) && !user()) { name = "login"; }
  if (name !== "slots") state.editing = null;
  document.querySelectorAll(".view").forEach(v => v.hidden = true);
  $("#view-" + name).hidden = false;
  renderNav();
  if (name === "doctors") renderDoctors();
  if (name === "slots") renderSlots();
  if (name === "rdv") renderRdv();
  window.scrollTo(0, 0);
}

function renderNav() {
  const nav = $("#nav"), u = user();
  nav.innerHTML = "";
  if (u) {
    const who = document.createElement("span");
    who.className = "who"; who.textContent = `${u.prenom} ${u.nom}`;
    const out = document.createElement("button");
    out.className = "btn ghost"; out.textContent = "Se déconnecter";
    out.onclick = () => { localStorage.removeItem("session"); toast("Vous êtes déconnecté."); show("login"); };
    const mine = document.createElement("a");
    mine.href = "#"; mine.dataset.go = "rdv"; mine.textContent = "Mes rendez-vous";
    const home = document.createElement("a");
    home.href = "#"; home.dataset.go = "doctors"; home.textContent = "Médecins";
    nav.append(home, mine, who, out);
  } else {
    nav.innerHTML = '<a href="#" data-go="login">Se connecter</a><a href="#" data-go="register">Créer un compte</a>';
  }
}

document.addEventListener("click", e => {
  const el = e.target.closest("[data-go]");
  if (el) { e.preventDefault(); show(el.dataset.go); }
});

/* ====== US01 : Créer un compte ====== */
$("#form-register").addEventListener("submit", e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)), err = $("#err-register");
  const users = db.get("users", []);
  err.textContent = "";
  if (!f.prenom.trim() || !f.nom.trim() || !f.email.trim() || !f.mdp) return err.textContent = "Remplissez tous les champs.";
  if (!/^\S+@\S+\.\S+$/.test(f.email)) return err.textContent = "Saisissez une adresse email valide.";
  if (users.some(u => u.email === f.email.toLowerCase())) return err.textContent = "Cet email est déjà utilisé. Connectez-vous ou utilisez un autre email.";
  if (f.mdp.length < 8) return err.textContent = "Le mot de passe doit contenir au moins 8 caractères.";
  if (f.mdp !== f.mdp2) return err.textContent = "Les deux mots de passe sont différents.";
  users.push({ prenom: f.prenom.trim(), nom: f.nom.trim(), email: f.email.toLowerCase(), mdp: f.mdp });
  db.set("users", users);
  e.target.reset();
  toast("Compte créé. Vous pouvez vous connecter.");
  show("login");
});

/* ====== US02 : Se connecter ====== */
$("#form-login").addEventListener("submit", e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)), err = $("#err-login");
  const u = db.get("users", []).find(x => x.email === f.email.trim().toLowerCase() && x.mdp === f.mdp);
  if (!u) return err.textContent = "Email ou mot de passe incorrect.";
  err.textContent = "";
  db.set("session", u.email);
  e.target.reset();
  show("doctors");
});

/* ====== US05 : Liste des médecins ====== */
function renderDoctors() {
  $("#welcome").textContent = `Bonjour ${user().prenom}, sélectionnez un médecin pour voir ses disponibilités.`;
  $("#doctor-list").innerHTML = DOCTORS.map(d => `
    <article class="doc">
      <div class="avatar" aria-hidden="true">${d.nom.split(" ").pop()[0]}</div>
      <h2>${d.nom}</h2>
      <span class="spec">${d.spec}</span>
      <span class="cab">${d.cabinet}</span>
      <button class="btn" data-doc="${d.id}">Voir les disponibilités</button>
    </article>`).join("");
}
$("#doctor-list").addEventListener("click", e => {
  const b = e.target.closest("[data-doc]");
  if (!b) return;
  state.doctor = DOCTORS.find(d => d.id == b.dataset.doc);
  state.week = 0;
  show("slots");
});

/* ====== US07 : Disponibilités (navigation par semaine) ====== */
function monday(offset) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
  return d;
}
function renderSlots() {
  const doc = state.doctor, start = monday(state.week), today = new Date(); today.setHours(0, 0, 0, 0);
  $("#slots-title").textContent = doc.nom;
  $("#slots-sub").textContent = `${doc.spec} · ${doc.cabinet}`;
  const banner = $("#edit-banner"), back = $("#slots-back");
  const editing = state.editing && loadRdv().find(r => r.id === state.editing);
  banner.hidden = !editing;
  if (editing) {
    banner.textContent = `Vous modifiez votre rendez-vous du ${fmtDay(new Date(editing.date + "T00:00"))} à ${editing.heure}. Choisissez un nouveau créneau.`;
  }
  back.dataset.go = editing ? "rdv" : "doctors";
  back.textContent = editing ? "← Annuler la modification" : "← Retour aux médecins";
  const end = new Date(start); end.setDate(end.getDate() + 6);
  $("#week-label").textContent = `${start.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} – ${end.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}`;
  $("#prev-week").disabled = state.week <= 0;
  $("#next-week").disabled = state.week >= 3;
  const box = $("#slot-days"); box.innerHTML = "";
  for (let i = 0; i < 7; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const row = document.createElement("div"); row.className = "day";
    const h = document.createElement("h3"); h.textContent = fmtDay(d);
    const list = document.createElement("div"); list.className = "slots";
    const slots = d < today ? [] : slotsFor(doc, d);
    if (!slots.length) list.innerHTML = '<span class="none">Aucun créneau disponible</span>';
    slots.forEach(s => {
      const b = document.createElement("button");
      b.className = "slot"; b.textContent = s.heure;
      b.onclick = () => askConfirm(s, d);
      list.append(b);
    });
    row.append(h, list); box.append(row);
  }
}
$("#prev-week").onclick = () => { state.week--; renderSlots(); };
$("#next-week").onclick = () => { state.week++; renderSlots(); };

/* ====== US08 : Réserver un rendez-vous ====== */
const dlg = $("#confirm-dialog");
function askConfirm(slot, date) {
  state.pending = { slot, date };
  $("#confirm-text").textContent = (state.editing ? "Déplacer votre rendez-vous vers : " : "") +
    `${state.doctor.nom}, ${fmtDay(date)} à ${slot.heure}.`;
  dlg.showModal();
}
$("#confirm-cancel").onclick = () => dlg.close();
$("#confirm-ok").onclick = () => {
  const { slot, date } = state.pending;
  const rdv = loadRdv();
  if (rdv.some(r => r.slot === slot.id && r.statut !== "Annulé")) {
    dlg.close(); toast("Ce créneau vient d'être réservé. Choisissez-en un autre."); return renderSlots();
  }
  if (state.editing) {                              /* US09 : modifier un rendez-vous */
    const r = rdv.find(x => x.id === state.editing && x.email === session());
    if (r) { r.slot = slot.id; r.date = iso(date); r.heure = slot.heure; r.statut = "Confirmé"; db.set("rdv", rdv); }
    dlg.close(); toast("Rendez-vous modifié. L'ancien créneau est libéré.");
    return show("rdv");
  }
  rdv.push({ id: Date.now().toString(36), slot: slot.id, email: session(), medecin: state.doctor.nom,
             date: iso(date), heure: slot.heure, statut: "Confirmé" });
  db.set("rdv", rdv);
  dlg.close();
  const t = $("#ticket"); t.innerHTML = "";
  [["Médecin", state.doctor.nom], ["Spécialité", state.doctor.spec], ["Date", fmtDay(date)], ["Heure", slot.heure], ["Cabinet", state.doctor.cabinet]]
    .forEach(([k, v]) => { const p = document.createElement("div"); p.innerHTML = `<small>${k}</small><br><strong></strong>`; p.querySelector("strong").textContent = v; t.append(p); });
  show("done");
};

/* ====== US11 : Consulter mes rendez-vous ====== */
function renderRdv() {
  const now = new Date();
  const mine = loadRdv()
    .filter(r => r.email === session())
    .map(r => ({ ...r, quand: new Date(`${r.date}T${r.heure}`) }))
    .sort((a, b) => a.quand - b.quand);
  const upcoming = mine.filter(r => r.quand >= now && r.statut !== "Annulé");
  const past = mine.filter(r => r.quand < now || r.statut === "Annulé").reverse();
  $("#rdv-sub").textContent = mine.length
    ? `${upcoming.length} à venir, ${past.length} passé(s) ou annulé(s).`
    : "Vous n'avez pas encore de rendez-vous.";
  fillRdv($("#rdv-upcoming"), upcoming, false, "Aucun rendez-vous à venir.");
  fillRdv($("#rdv-past"), past, true, "Aucun rendez-vous passé ou annulé.");
}
function fillRdv(box, list, isPast, emptyMsg) {
  box.innerHTML = "";
  if (!list.length) {
    const e = document.createElement("div"); e.className = "empty";
    e.innerHTML = isPast ? "" : 'Réservez votre premier créneau depuis la <a href="#" data-go="doctors">liste des médecins</a>.';
    if (isPast) e.textContent = emptyMsg;
    return box.append(e);
  }
  list.forEach(r => {
    const d = DOCTORS.find(x => x.nom === r.medecin);
    const el = document.createElement("article");
    el.className = "rdv" + (isPast ? " past" : "") + (r.statut === "Annulé" ? " cancelled" : "");
    const t = document.createElement("strong"); t.textContent = `${fmtDay(r.quand)} à ${r.heure}`;
    const m = document.createElement("span"); m.className = "meta";
    m.textContent = `${r.medecin}${d ? " · " + d.spec + " · " + d.cabinet : ""}`;
    const b = document.createElement("span"); b.className = "badge";
    b.textContent = r.statut === "Annulé" ? "Annulé" : (isPast ? "Passé" : r.statut);
    el.append(t, m, b);
    if (!isPast) {
      const acts = document.createElement("div"); acts.className = "acts";
      acts.innerHTML = `<button class="btn ghost sm" data-act="edit" data-id="${r.id}">Modifier</button>
                        <button class="btn ghost sm danger-line" data-act="cancel" data-id="${r.id}">Annuler</button>`;
      el.append(acts);
    }
    box.append(el);
  });
}

const cdlg = $("#cancel-dialog");
$("#view-rdv").addEventListener("click", e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const r = loadRdv().find(x => x.id === b.dataset.id && x.email === session());   /* uniquement ses propres rendez-vous */
  if (!r) return;
  if (b.dataset.act === "edit") {                    /* US09 : modifier */
    state.doctor = DOCTORS.find(d => d.nom === r.medecin);
    state.week = 0; state.editing = r.id;
    show("slots");
  } else {                                           /* US10 : annuler, avec confirmation */
    state.cancelId = r.id;
    $("#cancel-text").textContent = `${r.medecin}, ${fmtDay(new Date(r.date + "T00:00"))} à ${r.heure}.`;
    cdlg.showModal();
  }
});
$("#cancel-no").onclick = () => cdlg.close();
$("#cancel-yes").onclick = () => {
  const rdv = loadRdv();
  const r = rdv.find(x => x.id === state.cancelId && x.email === session());
  if (r) { r.statut = "Annulé"; db.set("rdv", rdv); }
  cdlg.close();
  toast("Rendez-vous annulé. Le créneau est de nouveau disponible.");
  renderRdv();
};

/* ====== Démarrage ====== */
show(user() ? "doctors" : "login");

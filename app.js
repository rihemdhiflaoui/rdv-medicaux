/* ====== Données : enregistrées dans MySQL, via api.php ====== */
const $ = s => document.querySelector(s);
const state = { user: null, medecin: null, planWeek: 0, slot: null, agView: "semaine", agDate: new Date(), resetToken: null, doctors: [], rdv: [], doctor: null, week: 0, pending: null, editing: null, cancelId: null };

async function api(action, body, params = {}) {
  let res, data;
  try {
    res = await fetch("api.php?" + new URLSearchParams({ action, ...params }), body === undefined ? {} :
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    data = await res.json();
  } catch {
    throw new Error("Serveur injoignable. Ouvrez le site avec http://localhost (Apache démarré).");
  }
  if (res.status === 401 && (state.user || state.medecin)) { state.user = state.medecin = null; show("login"); }
  if (!res.ok) throw new Error(data.erreur);
  return data;
}

/* ====== Utilitaires ====== */
const fmtDay = d => d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const user = () => state.user;
const failed = err => toast(err.message);

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2600);
}

/* ====== Navigation ====== */
function show(name) {
  /* Accueil selon la session : médecin, patient ou visiteur */
  if (name === "home") name = state.medecin ? "planning" : state.user ? "doctors" : "login";
  const protectedViews = ["doctors", "slots", "done", "rdv", "notifs", "profile"];
  if (protectedViews.includes(name) && !user()) { name = "login"; }
  if ((name === "planning" || name === "agenda") && !state.medecin) name = "doclogin";
  if (name !== "slots") state.editing = null;
  document.querySelectorAll(".view").forEach(v => v.hidden = true);
  $("#view-" + name).hidden = false;
  renderNav();
  if (name === "doctors") renderDoctors().catch(failed);
  if (name === "slots") renderSlots().catch(failed);
  if (name === "rdv") renderRdv().catch(failed);
  if (name === "planning") renderPlanning().catch(failed);
  if (name === "notifs") renderNotifs().catch(failed);
  if (name === "profile") renderProfile().catch(failed);
  if (name === "agenda") renderAgenda().catch(failed);
  if (name === "forgot") { $("#reset-link-box").hidden = true; $("#err-forgot").textContent = ""; }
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
    out.onclick = () => api("deconnexion", {}).then(() => { state.user = null; toast("Vous êtes déconnecté."); show("login"); }).catch(failed);
    const mine = document.createElement("a");
    mine.href = "#"; mine.dataset.go = "rdv"; mine.textContent = "Mes rendez-vous";
    const home = document.createElement("a");
    home.href = "#"; home.dataset.go = "doctors"; home.textContent = "Médecins";
    const notifs = document.createElement("a");
    notifs.href = "#"; notifs.dataset.go = "notifs"; notifs.id = "nav-notifs"; notifs.textContent = "Notifications";
    const profile = document.createElement("a");
    profile.href = "#"; profile.dataset.go = "profile"; profile.textContent = "Mon profil";
    nav.append(home, mine, notifs, profile, who, out);
    updateBadge();
  } else if (state.medecin) {
    const who = document.createElement("span");
    who.className = "who"; who.textContent = state.medecin.nom;
    const out = document.createElement("button");
    out.className = "btn ghost"; out.textContent = "Se déconnecter";
    out.onclick = () => api("deconnexion", {}).then(() => { state.medecin = null; toast("Vous êtes déconnecté."); show("login"); }).catch(failed);
    const dispo = document.createElement("a");
    dispo.href = "#"; dispo.dataset.go = "planning"; dispo.textContent = "Disponibilités";
    const agenda = document.createElement("a");
    agenda.href = "#"; agenda.dataset.go = "agenda"; agenda.textContent = "Mon agenda";
    nav.append(dispo, agenda, who, out);
  } else {
    nav.innerHTML = '<a href="#" data-go="login">Se connecter</a><a href="#" data-go="register">Créer un compte</a><a href="#" data-go="doclogin">Espace médecin</a>';
  }
}

document.addEventListener("click", e => {
  const el = e.target.closest("[data-go]");
  if (!el) return;
  e.preventDefault();
  if (el.dataset.go === "home") return goHome();   // vérifie la session auprès du serveur
  show(el.dataset.go);
});

/* ====== US01 : Créer un compte ====== */
$("#form-register").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.target, err = $("#err-register");
  err.textContent = "";
  try {
    await api("inscription", Object.fromEntries(new FormData(form)));
    form.reset();
    toast("Compte créé. Vous pouvez vous connecter.");
    show("login");
  } catch (x) { err.textContent = x.message; }
});

/* ====== US02 : Se connecter ====== */
$("#form-login").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.target, err = $("#err-login");
  err.textContent = "";
  try {
    state.user = (await api("connexion", Object.fromEntries(new FormData(form)))).utilisateur;
    state.medecin = null;
    form.reset();
    show("doctors");
  } catch (x) { err.textContent = x.message; }
});

/* ====== US05 : Liste des médecins ====== */
async function renderDoctors() {
  state.doctors = (await api("medecins")).medecins;
  $("#welcome").textContent = `Bonjour ${user().prenom}, sélectionnez un médecin pour voir ses disponibilités.`;
  $("#spec-list").replaceChildren(...[...new Set(state.doctors.map(d => d.spec))].map(s => new Option(s)));
  showDoctors();
}
/* US32 : recherche par spécialité (sans tenir compte des accents ni des majuscules) */
const simple = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
function showDoctors() {
  const q = simple($("#spec-filter").value);
  const list = state.doctors.filter(d => simple(d.spec).includes(q));
  $("#no-doctor").hidden = list.length > 0;
  $("#doctor-list").innerHTML = list.map(d => `
    <article class="doc">
      <div class="avatar" aria-hidden="true">${esc(d.nom.split(" ").pop()[0])}</div>
      <h2>${esc(d.nom)}</h2>
      <span class="spec">${esc(d.spec)}</span>
      <span class="cab">${esc(d.cabinet)}</span>
      <button class="btn" data-doc="${d.id}">Voir les disponibilités</button>
    </article>`).join("");
}
$("#spec-filter").addEventListener("input", showDoctors);
$("#doctor-list").addEventListener("click", e => {
  const b = e.target.closest("[data-doc]");
  if (!b) return;
  state.doctor = state.doctors.find(d => d.id == b.dataset.doc);
  state.week = 0;
  show("slots");
});

/* ====== US07 : Disponibilités (navigation par semaine) ====== */
function monday(offset) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
  return d;
}
let slotsRequest = 0;
async function renderSlots() {
  const doc = state.doctor, start = monday(state.week), today = new Date(); today.setHours(0, 0, 0, 0);
  $("#slots-title").textContent = doc.nom;
  $("#slots-sub").textContent = `${doc.spec} · ${doc.cabinet}`;
  const banner = $("#edit-banner"), back = $("#slots-back");
  const editing = state.editing && state.rdv.find(r => r.id === state.editing);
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
  const request = ++slotsRequest;
  const { jours } = await api("creneaux", undefined, { medecin: doc.id, semaine: state.week });
  if (request !== slotsRequest) return;              // une autre semaine a été demandée entre-temps
  Object.entries(jours).forEach(([date, slots]) => {
    const d = new Date(date + "T00:00");
    const row = document.createElement("div"); row.className = "day";
    const h = document.createElement("h3"); h.textContent = fmtDay(d);
    const list = document.createElement("div"); list.className = "slots";
    if (!slots.length) list.innerHTML = '<span class="none">Aucun créneau disponible</span>';
    slots.forEach(s => {
      const b = document.createElement("button");
      b.className = "slot"; b.textContent = s.heure;
      b.onclick = () => askConfirm(s, d);
      list.append(b);
    });
    row.append(h, list); box.append(row);
  });
}
$("#prev-week").onclick = () => { state.week--; renderSlots().catch(failed); };
$("#next-week").onclick = () => { state.week++; renderSlots().catch(failed); };

/* ====== US08 : Réserver un rendez-vous ====== */
const dlg = $("#confirm-dialog");
function askConfirm(slot, date) {
  state.pending = { slot, date };
  $("#confirm-text").textContent = (state.editing ? "Déplacer votre rendez-vous vers : " : "") +
    `${state.doctor.nom}, ${fmtDay(date)} à ${slot.heure}.`;
  dlg.showModal();
}
$("#confirm-cancel").onclick = () => dlg.close();
$("#confirm-ok").onclick = async () => {
  const { slot, date } = state.pending;
  const button = $("#confirm-ok"); button.disabled = true;
  try {
    if (state.editing) {                              /* US09 : modifier un rendez-vous */
      await api("modifier", { id: state.editing, creneau: slot.id });
      dlg.close(); toast("Rendez-vous modifié. L'ancien créneau est libéré.");
      return show("rdv");
    }
    await api("reserver", { creneau: slot.id });
  } catch (x) {
    dlg.close(); toast(x.message); return renderSlots().catch(failed);
  } finally { button.disabled = false; }
  dlg.close();
  const t = $("#ticket"); t.innerHTML = "";
  [["Médecin", state.doctor.nom], ["Spécialité", state.doctor.spec], ["Date", fmtDay(date)], ["Heure", slot.heure], ["Cabinet", state.doctor.cabinet]]
    .forEach(([k, v]) => { const p = document.createElement("div"); p.innerHTML = `<small>${k}</small><br><strong></strong>`; p.querySelector("strong").textContent = v; t.append(p); });
  show("done");
};

/* ====== US11 : Consulter mes rendez-vous ====== */
async function renderRdv() {
  state.rdv = (await api("mesRdv")).rdv;
  const now = new Date();
  const mine = state.rdv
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
    const el = document.createElement("article");
    el.className = "rdv" + (isPast ? " past" : "") + (r.statut === "Annulé" ? " cancelled" : "");
    const t = document.createElement("strong"); t.textContent = `${fmtDay(r.quand)} à ${r.heure}`;
    const m = document.createElement("span"); m.className = "meta";
    m.textContent = `${r.type} · ${r.medecin} · ${r.spec} · ${r.cabinet}`;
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
  const r = state.rdv.find(x => x.id == b.dataset.id);   /* le serveur vérifie que ce rendez-vous est le sien */
  if (!r) return;
  if (b.dataset.act === "edit") {                    /* US09 : modifier */
    state.doctor = { id: r.medecin_id, nom: r.medecin, spec: r.spec, cabinet: r.cabinet };
    state.week = 0; state.editing = r.id;
    show("slots");
  } else {                                           /* US10 : annuler, avec confirmation */
    state.cancelId = r.id;
    $("#cancel-text").textContent = `${r.medecin}, ${fmtDay(new Date(r.date + "T00:00"))} à ${r.heure}.`;
    cdlg.showModal();
  }
});
$("#cancel-no").onclick = () => cdlg.close();
$("#cancel-yes").onclick = async () => {
  try {
    await api("annuler", { id: state.cancelId });
    toast("Rendez-vous annulé. Le créneau est de nouveau disponible.");
  } catch (x) { toast(x.message); }
  cdlg.close();
  renderRdv().catch(failed);
};

/* ====== US40 : notifications dans l'application ====== */
function updateBadge() {
  api("notifications").then(({ notifications }) => {
    const n = notifications.filter(x => !Number(x.lu)).length, link = $("#nav-notifs");
    if (link) link.innerHTML = "Notifications" + (n ? ` <span class="count">${n}</span>` : "");
  }).catch(() => {});
}
async function renderNotifs() {
  const { notifications } = await api("notifications");
  const box = $("#notif-list"); box.innerHTML = "";
  if (!notifications.length) box.innerHTML = '<div class="empty">Aucune notification.</div>';
  notifications.forEach(n => {
    const el = document.createElement("article");
    el.className = "notif" + (Number(n.lu) ? "" : " new");
    el.innerHTML = `<strong>${esc(n.titre)}</strong><span>${esc(n.message)}</span><small>${esc(n.date)}</small>`;
    box.append(el);
  });
  if (notifications.length) await api("notificationsLues", { jusqua: notifications[0].id });
  updateBadge();
}

/* ====== US33 : le médecin gère ses disponibilités ====== */
$("#form-doclogin").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.target, err = $("#err-doclogin");
  err.textContent = "";
  try {
    state.medecin = (await api("connexionMedecin", Object.fromEntries(new FormData(form)))).medecin;
    state.user = null; state.planWeek = 0;
    form.reset();
    show("planning");
  } catch (x) { err.textContent = x.message; }
});

async function renderPlanning() {
  const { jours } = await api("planning", undefined, { semaine: state.planWeek });
  const { patients } = await api("mesPatients");
  $("#patient-select").replaceChildren(new Option("Nouveau patient", ""),
    ...patients.map(p => new Option(`${p.nom} (${p.email})`, p.id)));
  const dates = Object.keys(jours);
  const court = d => new Date(d + "T00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  $("#plan-week-label").textContent = `${court(dates[0])} – ${court(dates[6])}`;
  $("#plan-prev").disabled = state.planWeek <= 0;
  $("#plan-next").disabled = state.planWeek >= 3;
  const box = $("#plan-days"); box.innerHTML = "";
  Object.entries(jours).forEach(([date, slots]) => {
    const row = document.createElement("div"); row.className = "day";
    const h = document.createElement("h3"); h.textContent = fmtDay(new Date(date + "T00:00"));
    const list = document.createElement("div"); list.className = "slots";
    if (!slots.length) list.innerHTML = '<span class="none">Aucun créneau</span>';
    slots.forEach(s => {
      const b = document.createElement("button");
      b.className = "slot" + (s.reserve ? " booked" : ""); b.textContent = s.heure;
      b.title = s.reserve ? `${s.type} : ${s.patient}` : "Libre";
      b.onclick = () => {
        state.slot = { ...s, date };
        const f = $("#form-slot"); f.date.value = date; f.heure.value = s.heure;
        $("#slot-state").textContent = s.reserve ? `${s.type} · Patient : ${s.patient}` : "Ce créneau est libre.";
        $("#err-slot").textContent = "";
        $("#form-rdv").reset(); $("#new-patient").hidden = false; $("#err-rdv").textContent = "";
        $("#form-rdv").hidden = s.reserve;
        $("#slot-dialog").showModal();
      };
      list.append(b);
    });
    row.append(h, list); box.append(row);
  });
}
$("#plan-prev").onclick = () => { state.planWeek--; renderPlanning().catch(failed); };
$("#plan-next").onclick = () => { state.planWeek++; renderPlanning().catch(failed); };

$("#form-add").addEventListener("submit", async e => {
  e.preventDefault();
  try {
    await api("ajouterCreneau", Object.fromEntries(new FormData(e.target)));
    toast("Créneau ajouté. Les patients peuvent le réserver.");
    await renderPlanning();
  } catch (x) { toast(x.message); }
});

async function changeSlot(action, warning, done) {
  const slot = state.slot;
  if (slot.reserve && !confirm(warning)) return;
  const f = $("#form-slot");
  try {
    await api(action, { id: slot.id, date: f.date.value, heure: f.heure.value, forcer: slot.reserve });
    $("#slot-dialog").close();
    toast(done);
  } catch (x) { $("#err-slot").textContent = x.message; }
  renderPlanning().catch(failed);
}
$("#form-slot").addEventListener("submit", e => {
  e.preventDefault();
  changeSlot("modifierCreneau", "Attention : un patient a réservé ce créneau. Son rendez-vous sera déplacé. Continuer ?", "Créneau modifié.");
});
$("#slot-delete").onclick = () =>
  changeSlot("supprimerCreneau", "Attention : un patient a réservé ce créneau. Son rendez-vous sera annulé. Supprimer ?", "Créneau supprimé.");
$("#slot-close").onclick = () => $("#slot-dialog").close();

/* ====== Le médecin fixe un rendez-vous ====== */
$("#patient-select").onchange = e => { $("#new-patient").hidden = e.target.value !== ""; };
$("#form-rdv").addEventListener("submit", async e => {
  e.preventDefault();
  try {
    await api("fixerRdv", { creneau: state.slot.id, ...Object.fromEntries(new FormData(e.target)) });
    $("#slot-dialog").close();
    toast("Rendez-vous fixé.");
    renderPlanning().catch(failed);
  } catch (x) { $("#err-rdv").textContent = x.message; }
});

/* ====== US29 : modifier mon profil ====== */
async function renderProfile() {
  const { profil } = await api("profil");
  const f = $("#form-profile");
  ["prenom", "nom", "telephone", "adresse"].forEach(k => f.elements[k].value = profil[k]);
  $("#profile-email").textContent = profil.email;
  $("#err-profile").textContent = "";
}
$("#form-profile").addEventListener("submit", async e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target)), err = $("#err-profile");
  err.textContent = "";
  try {
    await api("modifierProfil", data);
    state.user.prenom = data.prenom.trim(); state.user.nom = data.nom.trim();
    renderNav();
    toast("Profil enregistré.");
  } catch (x) { err.textContent = x.message; }
});

/* ====== US30 : mot de passe oublié ====== */
$("#form-forgot").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("#err-forgot"), box = $("#reset-link-box");
  err.textContent = ""; box.hidden = true;
  try {
    const { jeton } = await api("demanderReinitialisation", Object.fromEntries(new FormData(e.target)));
    box.hidden = false;
    box.textContent = jeton ? "Démonstration sans serveur mail : " : "Aucun compte ne correspond à cet email.";
    if (jeton) {
      const a = document.createElement("a");
      a.href = "?reset=" + jeton; a.textContent = "réinitialiser mon mot de passe";
      box.append(a);
    }
  } catch (x) { err.textContent = x.message; }
});
$("#form-reset").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.target, err = $("#err-reset");
  err.textContent = "";
  try {
    await api("reinitialiser", { jeton: state.resetToken, ...Object.fromEntries(new FormData(form)) });
    form.reset();
    history.replaceState(null, "", location.pathname);
    toast("Mot de passe modifié. Connectez-vous.");
    show("login");
  } catch (x) { err.textContent = x.message; }
});

/* ====== US34 : agenda du médecin ====== */
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
async function renderAgenda() {
  const { debut, fin, rdv } = await api("agenda", undefined, { vue: state.agView, date: isoDay(state.agDate) });
  const day = d => new Date(d + "T00:00");
  $("#ag-label").textContent = debut === fin ? fmtDay(day(debut)) : `${fmtDay(day(debut))} – ${fmtDay(day(fin))}`;
  $("#ag-day").classList.toggle("ghost", state.agView !== "jour");
  $("#ag-week").classList.toggle("ghost", state.agView !== "semaine");
  const box = $("#ag-list"); box.innerHTML = rdv.length ? "" : '<div class="empty">Aucun rendez-vous sur cette période.</div>';
  rdv.forEach(r => {
    const el = document.createElement("article"); el.className = "rdv";
    el.innerHTML = `<strong>${esc(fmtDay(day(r.date)))} à ${esc(r.heure)}</strong>
      <span class="meta">${esc(r.patient)}${r.telephone ? " · " + esc(r.telephone) : ""}</span><span class="badge">${esc(r.type)}</span>`;
    box.append(el);
  });
}
function moveAgenda(step) {
  const d = new Date(state.agDate);
  d.setDate(d.getDate() + step * (state.agView === "jour" ? 1 : 7));
  state.agDate = d;
  renderAgenda().catch(failed);
}
$("#ag-prev").onclick = () => moveAgenda(-1);
$("#ag-next").onclick = () => moveAgenda(1);
$("#ag-day").onclick = () => { state.agView = "jour"; renderAgenda().catch(failed); };
$("#ag-week").onclick = () => { state.agView = "semaine"; renderAgenda().catch(failed); };

/* ====== Accueil et démarrage (la session PHP est conservée après actualisation) ====== */
function goHome() {
  return api("moi")
    .then(d => { state.user = d.utilisateur; state.medecin = d.medecin || null; show("home"); })
    .catch(err => { show("login"); failed(err); });
}
state.resetToken = new URLSearchParams(location.search).get("reset");
if (state.resetToken) show("reset"); else goHome();

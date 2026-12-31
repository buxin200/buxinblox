import { neonReady } from "./config.js";
import { rpc } from "./neon.js";
import {
  api, choice, claimAccount, finishReset, paid, refreshAccount, sendReset, session, setChoice,
  neonPasswordSignUp, signInEmail, signInStudent, signOutRemote, signUpIndividual, signUpSchool,
} from "./session.js";
import { say } from "../ui/toast.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function go(query) { location.href = "index.html" + query; }

function needNeon(pages) {
  if (neonReady()) return false;
  pages.innerHTML = `<section class="account-card"><h1>Accounts are not connected yet</h1><p>The site owner still needs to paste the public Neon Auth URL and Data API URL into the website settings. Guest projects still work.</p><a class="big" href="index.html">Continue as guest</a></section>`;
  return true;
}

export function showStart(pages) {
  document.body.classList.add("pages", "at-home");
  pages.innerHTML = `<section class="account-start">
    <h1>Who is using BuxinBlox?</h1>
    <div class="account-choices">
      <button type="button" data-choice="school"><b>School</b><span>A school account for students</span></button>
      <button type="button" data-choice="individual"><b>Individual</b><span>Your own account, $5 a month</span></button>
      <button type="button" data-choice="guest"><b>Guest</b><span>Breadboard Lab and 3 projects</span></button>
    </div>
    <p><a href="index.html?page=signin">Sign in</a> · <a href="index.html?page=reset">Forgot password</a></p>
  </section>`;
  pages.querySelectorAll("[data-choice]").forEach((b) => {
    b.onclick = () => {
      setChoice(b.dataset.choice);
      if (b.dataset.choice === "guest") go("");
      else if (b.dataset.choice === "school") go("?page=school-register");
      else go("?page=individual-register");
    };
  });
}

function formPage(pages, title, fields, submit, extra = "") {
  pages.innerHTML = `<section class="account-card"><h1>${title}</h1><form>${fields.map((f) =>
    `<label>${esc(f.label)}<input name="${f.name}" type="${f.type || "text"}" ${f.required === false ? "" : "required"} autocomplete="${f.auto || "on"}"></label>`).join("")}
    <button class="big gold" type="submit">${submit}</button><p class="account-error" hidden></p></form>${extra}</section>`;
  return pages.querySelector("form");
}

export function showIndividualRegister(pages) {
  if (needNeon(pages)) return;
  const form = formPage(pages, "Create an individual account", [
    { name: "email", label: "Email", type: "email", auto: "email" },
    { name: "password", label: "Password", type: "password", auto: "new-password" },
  ], "Create account", `<p><a href="index.html?page=signin">Already have an account? Sign in</a></p>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const data = Object.fromEntries(new FormData(form));
      await signUpIndividual(data.email, data.password);
      setChoice("individual");
      go("?page=pay");
    } catch (err) { form.querySelector(".account-error").hidden = false; form.querySelector(".account-error").textContent = err.message; }
  };
}

export function showSchoolRegister(pages) {
  if (needNeon(pages)) return;
  const form = formPage(pages, "Register a school", [
    { name: "name", label: "School name" }, { name: "address", label: "Address" },
    { name: "email", label: "Email", type: "email" }, { name: "phone", label: "Phone" },
    { name: "country", label: "Country" }, { name: "password", label: "Password", type: "password", auto: "new-password" },
  ], "Register school", `<p><a href="index.html?page=signin">Already registered? Sign in</a></p>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await signUpSchool(Object.fromEntries(new FormData(form)));
      setChoice("school");
      go("?page=pay");
    } catch (err) { form.querySelector(".account-error").hidden = false; form.querySelector(".account-error").textContent = err.message; }
  };
}

export function showSignIn(pages) {
  if (needNeon(pages)) return;
  pages.innerHTML = `<section class="account-card"><h1>Sign in</h1>
    <div class="account-tabs"><button type="button" data-tab="email" class="on">Email</button><button type="button" data-tab="student">Student</button></div>
    <form data-form="email"><label>Email<input name="email" type="email" required></label><label>Password<input name="password" type="password" required></label><button class="big gold">Sign in</button></form>
    <form data-form="student" hidden><label>School code<input name="schoolCode" required></label><label>Student name<input name="name" required></label><label>Student ID<input name="studentId" required></label><button class="big gold">Sign in</button></form>
    <p class="account-error" hidden></p><p><a href="index.html?page=reset">Forgot password</a> · <a href="index.html?page=claim">Moved account</a></p></section>`;
  const err = pages.querySelector(".account-error");
  pages.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => {
    pages.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("on", x === b));
    pages.querySelectorAll("form").forEach((f) => { f.hidden = f.dataset.form !== b.dataset.tab; });
  });
  pages.querySelectorAll("form").forEach((form) => form.onsubmit = async (e) => {
    e.preventDefault();
    err.hidden = true;
    const body = Object.fromEntries(new FormData(form));
    try {
      const account = form.dataset.form === "student"
        ? await signInStudent(body.schoolCode, body.name, body.studentId)
        : await signInEmail(body.email, body.password);
      setChoice(account.role === "student" || account.role === "school_admin" ? "school" : account.role === "platform_admin" ? "admin" : "individual");
      if (account.role === "platform_admin") go("?page=admin");
      else if (account.role === "school_admin") go("?page=school");
      else if (!account.paid && account.role !== "student") go("?page=pay");
      else go("");
    } catch (ex) { err.hidden = false; err.textContent = ex.message; }
  });
}

export function showClaim(pages) {
  if (needNeon(pages)) return;
  const form = formPage(pages, "Move an old account", [
    { name: "email", label: "Email", type: "email" },
    { name: "password", label: "New password", type: "password", auto: "new-password" },
    { name: "code", label: "One-time move code" },
  ], "Link account", `<p>Old passwords cannot move into Neon. Sign up with the same email, then enter the move code from the site owner.</p>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    try {
      try { await neonPasswordSignUp(data.email, data.password, data.email); }
      catch { await signInEmail(data.email, data.password, { requireAccount: false }); }
      const account = await claimAccount(data.code);
      setChoice(account.role === "school_admin" ? "school" : "individual");
      go(account.role === "school_admin" ? "?page=school" : "");
    } catch (err) { form.querySelector(".account-error").hidden = false; form.querySelector(".account-error").textContent = err.message; }
  };
}

export function showReset(pages, token) {
  if (needNeon(pages)) return;
  if (token) {
    const form = formPage(pages, "Choose a new password", [{ name: "password", label: "New password", type: "password" }], "Save password");
    form.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await finishReset(token, new FormData(form).get("password"));
        say("Password saved. Please sign in.");
        go("?page=signin");
      } catch (err) { form.querySelector(".account-error").hidden = false; form.querySelector(".account-error").textContent = err.message; }
    };
    return;
  }
  const form = formPage(pages, "Reset password", [{ name: "email", label: "Email", type: "email" }], "Send reset link");
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await sendReset(new FormData(form).get("email"));
      say("If that email has an account, Neon will send a reset link. The link expires after 1 hour.");
    } catch (err) { form.querySelector(".account-error").hidden = false; form.querySelector(".account-error").textContent = err.message; }
  };
}

const PLANS = [
  { id: "individual", label: "Individual", usd: "5.00", seats: 1 },
  { id: "school20", label: "School 20", usd: "100.00", seats: 20 },
  { id: "school100", label: "School 100", usd: "250.00", seats: 100 },
  { id: "school_ultimate", label: "School Ultimate", usd: "500.00", seats: null },
];

async function paymentHistory(account) {
  if (!neonReady() || !account) return [];
  const client = await (await import("./neon.js")).neonClient();
  const query = account.role === "school_admin"
    ? client.from("payments").select("id, plan, provider, currency, amount, status, created_at").eq("school_id", account.schoolId).order("created_at", { ascending: false })
    : client.from("payments").select("id, plan, provider, currency, amount, status, created_at").order("created_at", { ascending: false });
  const { data, error } = await query;
  if (error) return [];
  return data || [];
}

export async function showPay(pages) {
  const account = session()?.account || await refreshAccount();
  if (!account) { go("?page=signin"); return; }
  const school = account.role === "school_admin";
  const list = school ? PLANS.filter((p) => p.id !== "individual") : PLANS.filter((p) => p.id === "individual");
  const history = await paymentHistory(account);
  pages.innerHTML = `<section class="account-card"><h1>${school ? "Choose a school plan" : "Individual plan"}</h1>
    <p>Each payment gives 30 days. There is no automatic charge.</p>
    <p>Plan: ${esc(account.plan || (account.paid ? "Individual" : "none"))} · Renewal: ${esc(account.paidUntil || "not paid")}</p>
    <div class="plan-grid">${list.map((p) => `<article><b>${esc(p.label)}</b><span>$${esc(p.usd)} / month</span><span class="gmd">GMD price loads from the payment server</span><span>${p.seats ? p.seats + " students" : "Unlimited students"}</span>
      <button class="big" data-plan="${p.id}" data-pay="paypal">PayPal</button>
      <button class="big gold" data-plan="${p.id}" data-pay="modem">Modem Pay</button></article>`).join("")}</div>
    <h2>Payment history</h2>
    <ul>${history.map((p) => `<li>${esc(p.created_at)} · ${esc(p.plan)} · ${esc(p.provider)} · ${esc(p.currency)} ${esc(p.amount)} · ${esc(p.status)}</li>`).join("") || "<li>No payments yet.</li>"}</ul>
    <p class="account-error" hidden></p></section>`;
  api("/api/plans", { token: false }).then((data) => {
    const byId = Object.fromEntries((data.plans || []).map((p) => [p.id, p]));
    pages.querySelectorAll(".plan-grid article").forEach((article, i) => {
      const plan = byId[list[i].id];
      const line = article.querySelector(".gmd");
      if (line) line.textContent = plan?.gmd ? "GMD " + plan.gmd : "GMD price not set";
    });
  }).catch(() => {});
  api("/api/pay/reconcile", { method: "POST", body: {} }).catch(() => {});
  pages.querySelectorAll("[data-pay]").forEach((b) => b.onclick = async () => {
    const err = pages.querySelector(".account-error");
    err.hidden = false;
    err.textContent = "Preparing payment";
    for (let i = 0; i < 8; i++) {
      try {
        const started = await api("/api/pay/start", { method: "POST", body: { plan: b.dataset.plan, provider: b.dataset.pay } });
        location.href = started.url;
        return;
      } catch (e) {
        err.textContent = i < 7 ? "Preparing payment" : e.message;
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  });
}

export async function showPaid(pages, paymentId) {
  pages.innerHTML = `<section class="account-card"><h1>Checking your payment</h1><p>Please wait. The payment is confirmed by the server, not by this page.</p></section>`;
  for (let i = 0; i < 8; i++) {
    try {
      const data = await api("/api/pay/status?payment=" + encodeURIComponent(paymentId));
      if (data.status === "paid") {
        await refreshAccount();
        say("Payment confirmed. Your access lasts 30 days.");
        go(session()?.account?.role === "school_admin" ? "?page=school" : "");
        return;
      }
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  pages.innerHTML = `<section class="account-card"><h1>Payment not confirmed yet</h1><p>If you paid, wait a moment and refresh. Access opens only after the server confirms the payment.</p><a class="big" href="index.html?page=pay">Back to plans</a></section>`;
}

export async function showSchool(pages) {
  const account = await refreshAccount();
  if (!account || account.role !== "school_admin") { go("?page=signin"); return; }
  const client = await (await import("./neon.js")).neonClient();
  const { data: students } = await client.from("users").select("id, display_name, student_code, disabled").eq("role", "student").eq("school_id", account.schoolId);
  const pay = await paymentHistory(account);
  pages.innerHTML = `<section class="account-card wide"><h1>${esc(account.name)}</h1>
    <p>School code: <b>${esc(account.schoolCode)}</b> · Plan: ${esc(account.plan || "none")} · Seats used: ${account.seatsUsed}${account.seatLimit ? " / " + account.seatLimit : ""} · Renewal: ${esc(account.paidUntil || "not paid")}</p>
    ${account.paid ? "" : `<p><a class="big gold" href="index.html?page=pay">Pay to unlock the school</a></p>`}
    <form id="add-student"><label>Student name<input name="name" required maxlength="40"></label><button class="big">Add student</button></form>
    <label>Add many names from a CSV<textarea id="csv" rows="4" placeholder="One name on each line"></textarea></label>
    <button class="big" id="csv-go" type="button">Add CSV names</button>
    <table><thead><tr><th>Name</th><th>Student ID</th><th></th></tr></thead><tbody>
    ${(students || []).map((s) => `<tr><td>${esc(s.display_name)}${s.disabled ? " (disabled)" : ""}</td><td>${esc(s.student_code)}</td><td>
      <button data-edit="${s.id}">Edit</button><button data-reset="${s.id}">Reset ID</button>
      <button data-disable="${s.id}" data-on="${s.disabled ? "0" : "1"}">${s.disabled ? "Enable" : "Disable"}</button>
      <button data-remove="${s.id}">Remove</button></td></tr>`).join("")}
    </tbody></table>
    <h2>Payment history</h2>
    <ul>${pay.map((p) => `<li>${esc(p.created_at)} · ${esc(p.plan)} · ${esc(p.provider)} · ${esc(p.currency)} ${esc(p.amount)} · ${esc(p.status)}</li>`).join("") || "<li>No payments yet.</li>"}</ul>
  </section>`;
  pages.querySelector("#add-student").onsubmit = async (e) => {
    e.preventDefault();
    try { await rpc("school_add_student", { student_name: new FormData(e.target).get("name") }); showSchool(pages); }
    catch (err) { say(err.message); }
  };
  pages.querySelector("#csv-go").onclick = async () => {
    try {
      for (const line of pages.querySelector("#csv").value.split(/\r?\n/)) {
        const name = line.split(",")[0].trim();
        if (name && name.toLowerCase() !== "name") await rpc("school_add_student", { student_name: name });
      }
      showSchool(pages);
    } catch (err) { say(err.message); }
  };
  pages.querySelectorAll("[data-reset]").forEach((b) => b.onclick = async () => { await rpc("school_edit_student", { student_id: b.dataset.reset, reset_id: true }); showSchool(pages); });
  pages.querySelectorAll("[data-disable]").forEach((b) => b.onclick = async () => { await rpc("school_edit_student", { student_id: b.dataset.disable, set_disabled: b.dataset.on === "1" }); showSchool(pages); });
  pages.querySelectorAll("[data-remove]").forEach((b) => b.onclick = async () => { if (confirm("Remove this student?")) { await rpc("school_remove_student", { student_id: b.dataset.remove }); showSchool(pages); } });
  pages.querySelectorAll("[data-edit]").forEach((b) => b.onclick = async () => {
    const name = prompt("Student name");
    if (name) { await rpc("school_edit_student", { student_id: b.dataset.edit, new_name: name }); showSchool(pages); }
  });
}

function csvDownload(name, rows) {
  const text = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  a.click();
}

export async function showAdmin(pages) {
  const account = await refreshAccount();
  if (!account || account.role !== "platform_admin") { go("?page=signin"); return; }
  const data = await rpc("admin_overview");
  const online = Object.fromEntries((data.online || []).map((row) => [row.kind, row.n]));
  pages.innerHTML = `<section class="account-card wide"><h1>Platform admin</h1>
    <p id="online-now">Online now: schools ${online.school || 0}, students ${online.student || 0}, individuals ${online.individual || 0}, guests ${online.guest || 0}</p>
    <p>Schools ${esc(data.totals?.schools)} · Students ${esc(data.totals?.students)} · Individuals ${esc(data.totals?.individuals)} · Payments ${esc(data.totals?.payments)} · Paid ${esc(data.totals?.paid)}</p>
    <p>Revenue: ${(data.revenue || []).map((r) => esc(r.currency) + " " + esc(r.total)).join(" · ") || "none yet"}</p>
    <h2>New sign-ups</h2><p>${(data.signups || []).map((s) => esc(s.day) + ": " + esc(s.n)).join(" · ") || "None in the last 30 days."}</p>
    <h2>Expiring plans</h2><p>${(data.expiring || []).map((s) => esc(s.label) + " · " + esc(s.paid_until)).join("<br>") || "None in the next 7 days."}</p>
    <label>Search<input id="admin-q" type="search"></label>
    <label>Show<select id="admin-filter"><option value="all">All</option><option value="schools">Schools</option><option value="students">Students</option><option value="individuals">Individuals</option><option value="payments">Payments</option></select></label>
    <button type="button" id="admin-csv">Export CSV</button>
    <div id="admin-lists"></div>
    <h2>Admin log</h2>${(data.log || []).map((row) => `<p>${esc(row.created_at)} · ${esc(row.action)} · ${esc(row.detail)}</p>`).join("") || "<p>No admin actions yet.</p>"}
  </section>`;
  const draw = () => {
    const q = pages.querySelector("#admin-q").value.toLowerCase();
    const filter = pages.querySelector("#admin-filter").value;
    const match = (text) => String(text || "").toLowerCase().includes(q);
    const block = (title, rows, html) => filter !== "all" && filter !== title ? "" : `<h2>${title}</h2>${rows.filter((row) => match(JSON.stringify(row))).map(html).join("") || "<p>None.</p>"}`;
    pages.querySelector("#admin-lists").innerHTML =
      block("schools", data.schools || [], (s) => `<p>${esc(s.name)} · ${esc(s.email)} · ${esc(s.plan || "no plan")} · ${s.disabled ? "disabled" : "active"} <button data-school="${s.id}" data-on="${s.disabled ? "0" : "1"}">${s.disabled ? "Enable" : "Disable"}</button></p>
        <p>${(data.students || []).filter((st) => st.school_id === s.id).map((st) => esc(st.display_name)).join(", ")}</p>`)
      + block("students", data.students || [], (s) => `<p>${esc(s.display_name)} · ${s.disabled ? "disabled" : "active"} <button data-user="${s.id}" data-on="${s.disabled ? "0" : "1"}">${s.disabled ? "Enable" : "Disable"}</button></p>`)
      + block("individuals", data.individuals || [], (s) => `<p>${esc(s.email)} · ${esc(s.plan || "no plan")} · ${s.disabled ? "disabled" : "active"} <button data-user="${s.id}" data-on="${s.disabled ? "0" : "1"}">${s.disabled ? "Enable" : "Disable"}</button></p>`)
      + block("payments", data.payments || [], (p) => `<p>${esc(p.created_at)} · ${esc(p.plan)} · ${esc(p.provider)} · ${esc(p.amount)} ${esc(p.currency)} · ${esc(p.status)}</p>`);
    pages.querySelectorAll("[data-school]").forEach((b) => b.onclick = async () => { await rpc("admin_set_disabled", { target: "school", target_id: b.dataset.school, disabled: b.dataset.on === "1" }); showAdmin(pages); });
    pages.querySelectorAll("[data-user]").forEach((b) => b.onclick = async () => { await rpc("admin_set_disabled", { target: "user", target_id: b.dataset.user, disabled: b.dataset.on === "1" }); showAdmin(pages); });
  };
  draw();
  pages.querySelector("#admin-q").oninput = draw;
  pages.querySelector("#admin-filter").onchange = draw;
  pages.querySelector("#admin-csv").onclick = () => csvDownload("buxinblox-admin.csv", [
    ["kind", "name", "email", "plan", "status"],
    ...(data.schools || []).map((s) => ["school", s.name, s.email, s.plan, s.disabled ? "disabled" : "active"]),
    ...(data.individuals || []).map((s) => ["individual", s.display_name, s.email, s.plan, s.disabled ? "disabled" : "active"]),
    ...(data.payments || []).map((p) => ["payment", p.plan, p.provider, p.amount + " " + p.currency, p.status]),
  ]);
  clearInterval(showAdmin.timer);
  showAdmin.timer = setInterval(async () => {
    if (!location.search.includes("page=admin")) { clearInterval(showAdmin.timer); return; }
    try {
      const next = await rpc("admin_overview");
      const counts = Object.fromEntries((next.online || []).map((row) => [row.kind, row.n]));
      const el = document.getElementById("online-now");
      if (el) el.textContent = `Online now: schools ${counts.school || 0}, students ${counts.student || 0}, individuals ${counts.individual || 0}, guests ${counts.guest || 0}`;
    } catch {}
  }, 30000);
}

export async function signOut() {
  await signOutRemote();
  localStorage.removeItem("bb-choice");
  go("?page=start");
}

export function mountAccountBar() {
  const nav = document.querySelector("header .nav");
  if (!nav) return;
  document.getElementById("account-bar")?.remove();
  nav.querySelectorAll("[data-account-link]").forEach((link) => link.remove());
  const bar = document.createElement("span");
  bar.id = "account-bar";
  bar.className = "account-bar";
  const account = session()?.account;
  if (account) {
    bar.innerHTML = `<span>${esc(account.name || "Signed in")}</span><button type="button" id="sign-out">Sign out</button>`;
    nav.append(bar);
    bar.querySelector("#sign-out").onclick = () => signOut();
    if (account.role === "school_admin") nav.insertAdjacentHTML("afterbegin", `<a data-account-link href="index.html?page=school">School</a>`);
    if (account.role === "platform_admin") nav.insertAdjacentHTML("afterbegin", `<a data-account-link href="index.html?page=admin">Admin</a>`);
    if (account.role === "individual" || account.role === "school_admin") nav.insertAdjacentHTML("afterbegin", `<a data-account-link href="index.html?page=pay">Plan</a>`);
  } else {
    bar.innerHTML = `<a href="index.html?page=signin">Sign in</a>`;
    nav.append(bar);
  }
}

export function remind(account) {
  if (!account?.remind) return;
  say("Your BuxinBlox access ends soon. Renew from Plan. There is no automatic charge.");
}

export function needsStart() {
  return !choice() && !session();
}

export function guestLocked(kind) {
  if (paid()) return false;
  if (session()?.account?.role === "platform_admin") return false;
  return kind !== "free";
}

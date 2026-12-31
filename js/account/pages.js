import { neonReady } from "./config.js";
import { rpc } from "./neon.js";
import {
  api, choice, claimAccount, finishReset, paid, refreshAccount, sendReset, session, setChoice,
  neonPasswordSignUp, signInEmail, signInStudent, signOutRemote, signUpIndividual, signUpSchool,
} from "./session.js";
import { say } from "../ui/toast.js";
import { bindIdCardButtons, idCardHtml } from "./id-card.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function go(query) { location.href = "index.html" + query; }

export function showPageShimmer(pages, kind = "page") {
  const cards = kind === "pay" ? 3 : kind === "admin" || kind === "school" ? 4 : 1;
  pages.innerHTML = `<section class="account-stage wide shimmer-page" aria-busy="true" aria-label="Loading">
    <div class="shimmer-banner">
      <span class="shimmer-block shimmer-kicker"></span>
      <span class="shimmer-block shimmer-title"></span>
      <span class="shimmer-block shimmer-lead"></span>
    </div>
    <div class="shimmer-grid">${Array.from({ length: cards }, () => `<article class="shimmer-card">
      <span class="shimmer-block shimmer-kicker"></span>
      <span class="shimmer-block shimmer-title"></span>
      <span class="shimmer-block shimmer-lead"></span>
      <span class="shimmer-block shimmer-btn"></span>
      <span class="shimmer-block shimmer-btn"></span>
    </article>`).join("")}</div>
  </section>`;
}

function needNeon(pages) {
  if (neonReady()) return false;
  pages.innerHTML = `<section class="account-card"><h1>Accounts are not connected yet</h1><p>The site owner still needs to paste the public Neon Auth URL and Data API URL into the website settings. Guest projects still work.</p><a class="big" href="index.html">Continue as guest</a></section>`;
  return true;
}

const initials = (name) => String(name || "B").trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "B";

function ask(message, yes = "Yes") {
  return new Promise((resolve) => {
    document.querySelector(".ask-overlay")?.remove();
    const box = document.createElement("div");
    box.className = "id-overlay ask-overlay";
    box.innerHTML = `<div class="id-overlay-box account-rise"><p class="account-kicker">Please confirm</p><h2>${esc(message)}</h2>
      <p class="id-card-actions"><button type="button" class="big gold" data-yes>${esc(yes)}</button><button type="button" class="big" data-no>Cancel</button></p></div>`;
    document.body.append(box);
    const done = (value) => { box.remove(); resolve(value); };
    box.querySelector("[data-yes]").onclick = () => done(true);
    box.querySelector("[data-no]").onclick = () => done(false);
    box.onclick = (e) => { if (e.target === box) done(false); };
  });
}

export function showStart(pages) {
  document.body.classList.add("pages", "account-home");
  document.body.classList.remove("at-home");
  pages.innerHTML = `<section class="account-stage wide account-rise">
    <div class="account-banner simple">
      <p class="account-kicker">Build • Learn • Innovate</p>
      <h1>Who is using BuxinBlox?</h1>
      <p class="account-lead">Choose a school, your own account, or a guest visit. Then build robots, circuits and drones.</p>
    </div>
    <div class="account-choices">
      <button type="button" class="account-rise" data-choice="school"><img src="assets/images/models/environments/track-oval.png" alt="Line follower"><b>School</b><span>Register the school, add students, and print their ID cards.</span></button>
      <button type="button" class="account-rise" data-choice="individual"><img src="assets/images/models/drone-worlds/green-park.jpg" alt="Drone in the park"><b>Individual</b><span>Create your account with your name and country, then choose a plan.</span></button>
      <button type="button" class="account-rise" data-choice="guest"><img src="assets/images/traffic-light.jpg" alt="Traffic light"><b>Guest</b><span>Try Breadboard Lab, Traffic Light and two free lessons.</span></button>
    </div>
    <p class="account-links"><a href="index.html?page=signin">Sign in</a> · <a href="index.html?page=reset">Forgot password</a></p>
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
  pages.innerHTML = `<section class="account-card account-rise"><h1>${title}</h1><form>${fields.map((f) =>
    `<label>${esc(f.label)}<input name="${f.name}" type="${f.type || "text"}" ${f.required === false ? "" : "required"} autocomplete="${f.auto || "on"}"></label>`).join("")}
    <button class="big gold" type="submit">${submit}</button><p class="account-error" hidden></p></form>${extra}</section>`;
  return pages.querySelector("form");
}

function registerShell(kicker, title, lead, image, formHtml, extra) {
  return `<section class="account-stage wide account-rise"><div class="account-split">
    <div class="account-banner compact">
      <div>
        <p class="account-kicker">${kicker}</p>
        <h1>${title}</h1>
        <p class="account-lead">${lead}</p>
      </div>
      <img src="${image}" alt="">
    </div>
    <div class="account-form-panel"><form>${formHtml}<button class="big gold" type="submit">Create account</button><p class="account-error" hidden></p></form>${extra}</div>
  </div></section>`;
}

export function showIndividualRegister(pages) {
  if (needNeon(pages)) return;
  pages.innerHTML = registerShell("Individual", "Create an individual account", "Enter your name, country, email and password. After you register, choose a plan before the lessons open.", "assets/images/models/drone-worlds/green-park.jpg", `
    <label>Your name<input name="name" required autocomplete="name"></label>
    <label>Country<input name="country" required autocomplete="country-name" list="country-list"></label>
    <datalist id="country-list"><option>Gambia</option><option>Senegal</option><option>Ghana</option><option>Nigeria</option><option>Kenya</option><option>United Kingdom</option><option>United States</option></datalist>
    <label>Email<input name="email" type="email" required autocomplete="email"></label>
    <label>Password<input name="password" type="password" required autocomplete="new-password"></label>
  `, `<p><a href="index.html?page=signin">Already have an account? Sign in</a></p>`);
  const form = pages.querySelector("form");
  form.querySelector("button").textContent = "Create account";
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const data = Object.fromEntries(new FormData(form));
      if (!String(data.name || "").trim() || !String(data.country || "").trim()) throw new Error("Enter your name and country.");
      await signUpIndividual(data.email, data.password, data.name.trim(), data.country.trim());
      setChoice("individual");
      go("?page=pay");
    } catch (err) { form.querySelector(".account-error").hidden = false; form.querySelector(".account-error").textContent = err.message; }
  };
}

export function showSchoolRegister(pages) {
  if (needNeon(pages)) return;
  pages.innerHTML = registerShell("School", "Register a school", "Create the school account, then add students and their ID cards. After registration, choose a school plan.", "assets/images/models/environments/track-oval.png", `
    <label>School name<input name="name" required></label>
    <label>Address<input name="address" required></label>
    <label>Email<input name="email" type="email" required></label>
    <label>Phone<input name="phone" required></label>
    <label>Country<input name="country" required list="country-list"></label>
    <datalist id="country-list"><option>Gambia</option><option>Senegal</option><option>Ghana</option><option>Nigeria</option><option>Kenya</option><option>United Kingdom</option><option>United States</option></datalist>
    <label>Password<input name="password" type="password" required autocomplete="new-password"></label>
  `, `<p><a href="index.html?page=signin">Already registered? Sign in</a></p>`);
  const form = pages.querySelector("form");
  form.querySelector("button").textContent = "Register school";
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
  pages.innerHTML = `<section class="account-stage account-rise"><div class="account-banner compact">
    <div><p class="account-kicker">Welcome back</p><h1>Sign in</h1><p class="account-lead">Schools and individuals use email. Students use the school code, name and student ID.</p></div>
    <img src="assets/images/robotic-arm.jpg" alt="Robot arm"></div>
    <div class="account-tabs"><button type="button" data-tab="email" class="on">Email</button><button type="button" data-tab="student">Student</button></div>
    <form data-form="email"><label>Email<input name="email" type="email" required></label><label>Password<input name="password" type="password" required></label><button class="big gold">Sign in</button></form>
    <form data-form="student" hidden><label>School code<input name="schoolCode" required></label><label>Student name<input name="name" required></label><label>Student ID<input name="studentId" required></label><button class="big gold">Sign in</button></form>
    <p class="account-error" hidden></p><p class="account-links"><a href="index.html?page=reset">Forgot password</a> · <a href="index.html?page=claim">Moved account</a></p></section>`;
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
  { id: "individual", label: "Individual", usd: "5.00", seats: 1, blurb: "One person, every paid lesson and robot." },
  { id: "school20", label: "School 20", usd: "100.00", seats: 20, blurb: "A class of up to 20 students." },
  { id: "school100", label: "School 100", usd: "250.00", seats: 100, blurb: "A larger school, up to 100 students." },
  { id: "school_ultimate", label: "School Ultimate", usd: "500.00", seats: null, blurb: "Unlimited students for the whole school." },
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

const cardMark = (planId) => `<svg class="pay-card-art" viewBox="0 0 168 104" aria-hidden="true"><defs><linearGradient id="payCardShine-${planId}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2d67c7"/><stop offset="1" stop-color="#10275f"/></linearGradient></defs><rect width="168" height="104" rx="12" fill="url(#payCardShine-${planId})"/><rect x="14" y="28" width="28" height="22" rx="4" fill="#f0c14b"/><rect x="18" y="33" width="20" height="4" rx="1" fill="#d4a017"/><rect x="18" y="40" width="14" height="4" rx="1" fill="#d4a017"/><text x="14" y="74" fill="#fff" font-size="13" font-family="Segoe UI, sans-serif" font-weight="700">•••• 4242</text><text x="14" y="92" fill="#d9e6fb" font-size="10" font-family="Segoe UI, sans-serif">CARD</text><text x="112" y="92" fill="#fff" font-size="12" font-family="Segoe UI, sans-serif" font-weight="800">VISA</text></svg>`;
const MODEM_METHODS = ["Wave", "AfriMoney", "APS", "QMoney", "Yonna", "MyNafa"];

function setPayLoading(pages, button, on) {
  pages.querySelectorAll("[data-pay]").forEach((item) => {
    item.disabled = on;
    const mine = on && item === button;
    item.classList.toggle("loading", mine);
    item.querySelector(".pay-load")?.remove();
    if (mine) {
      const load = document.createElement("span");
      load.className = "pay-load";
      load.innerHTML = `<span class="pay-spinner" aria-hidden="true"></span>`;
      item.append(load);
    }
  });
  if (button && !button.hasAttribute("data-pay")) {
    button.disabled = on;
    button.classList.toggle("loading", on);
    if (on) {
      if (!button.dataset.label) button.dataset.label = button.textContent;
      button.innerHTML = `<span class="pay-spinner" aria-hidden="true"></span><span>Opening payment</span>`;
    } else if (button.dataset.label) button.textContent = button.dataset.label;
  }
  const wait = pages.querySelector("#pay-wait");
  if (wait) wait.hidden = !on;
}

async function startPayment(plan, provider, err, checkout = "paypal", pages = err?.closest(".account-stage") || document, button = null) {
  err.hidden = true;
  err.textContent = "";
  setPayLoading(pages, button, true);
  for (let i = 0; i < 8; i++) {
    try {
      const started = await api("/api/pay/start", { method: "POST", body: { plan, provider, checkout } });
      location.href = started.url;
      return;
    } catch (e) {
      if (i === 7) {
        setPayLoading(pages, button, false);
        err.hidden = false;
        err.textContent = e.message;
        return;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

function payChoices(planId) {
  return `<div class="pay-choices">
    <button class="pay-btn card" type="button" data-plan="${planId}" data-pay="paypal" data-checkout="card">
      ${cardMark(planId)}
      <span class="pay-btn-copy">
        <span class="pay-btn-top"><b>Pay with card</b></span>
        <small>Visa, Mastercard, and other bank cards</small>
        <span class="pay-brands"><i>Visa</i><i>Mastercard</i><i>Card</i></span>
      </span>
    </button>
    <button class="pay-btn modem" type="button" data-plan="${planId}" data-pay="modem" data-checkout="paypal">
      <span class="pay-btn-top"><b>Wave, AfriMoney, APS and more</b></span>
      <small>Pay with the mobile wallet you already use</small>
      <span class="pay-methods">${MODEM_METHODS.map((name) => `<i>${name}</i>`).join("")}</span>
    </button>
    <button class="pay-btn paypal" type="button" data-plan="${planId}" data-pay="paypal" data-checkout="paypal">
      <span class="pay-btn-top"><b>Pay with PayPal</b></span>
      <small>Use your PayPal email and password</small>
    </button>
  </div>`;
}

function checkoutForm(plan) {
  if (plan === "individual") {
    return `<form data-checkout="individual">
      <h2>Your details</h2>
      <p>Enter your details to create the account. Then payment opens for the $5 plan.</p>
      <label>Your name<input name="name" required autocomplete="name"></label>
      <label>Country<input name="country" required autocomplete="country-name" list="pay-country-list"></label>
      <datalist id="pay-country-list"><option>Gambia</option><option>Senegal</option><option>Ghana</option><option>Nigeria</option><option>Kenya</option><option>United Kingdom</option><option>United States</option></datalist>
      <label>Email<input name="email" type="email" required autocomplete="email"></label>
      <label>Password<input name="password" type="password" required autocomplete="new-password"></label>
      <button class="big gold" type="submit">Create account and pay</button>
      <p class="account-error" hidden></p>
      <p><a href="index.html?page=signin">Already have an account? Sign in</a></p>
    </form>`;
  }
  return `<form data-checkout="school">
    <h2>School details</h2>
    <p>Enter the school details to create the account. Then payment opens for the chosen plan.</p>
    <label>School name<input name="name" required></label>
    <label>Address<input name="address" required></label>
    <label>Email<input name="email" type="email" required autocomplete="email"></label>
    <label>Phone<input name="phone" required></label>
    <label>Country<input name="country" required list="pay-country-list"></label>
    <datalist id="pay-country-list"><option>Gambia</option><option>Senegal</option><option>Ghana</option><option>Nigeria</option><option>Kenya</option><option>United Kingdom</option><option>United States</option></datalist>
    <label>Password<input name="password" type="password" required autocomplete="new-password"></label>
    <button class="big gold" type="submit">Create school account and pay</button>
    <p class="account-error" hidden></p>
    <p><a href="index.html?page=signin">Already registered? Sign in</a></p>
  </form>`;
}

async function openAccountForPay(form, plan) {
  const data = Object.fromEntries(new FormData(form));
  if (plan === "individual") {
    if (!String(data.name || "").trim() || !String(data.country || "").trim()) throw new Error("Enter your name and country.");
    try { await signUpIndividual(data.email, data.password, data.name.trim(), data.country.trim()); }
    catch (created) {
      try { await signInEmail(data.email, data.password); }
      catch { throw created; }
    }
    setChoice("individual");
  } else {
    try { await signUpSchool(data); }
    catch (created) {
      try { await signInEmail(data.email, data.password); }
      catch { throw created; }
    }
    setChoice("school");
  }
  const account = session()?.account || await refreshAccount();
  if (!account) throw new Error("The account could not be opened.");
  if (plan === "individual" && account.role !== "individual") throw new Error("The $5 plan is for an individual account.");
  if (plan !== "individual" && account.role !== "school_admin") throw new Error("This plan is for a school account.");
  mountAccountBar();
  return account;
}

export async function showPay(pages) {
  showPageShimmer(pages, "pay");
  const account = session()?.account || await refreshAccount();
  if (account?.role === "platform_admin") { go(""); return; }
  if (account?.role === "student") {
    pages.innerHTML = `<section class="account-stage account-rise"><div class="account-banner simple">
      <p class="account-kicker">Plans</p>
      <h1>Your school plan opens Pro</h1>
      <p class="account-lead">Pro lessons and robots open when the school plan is active. Ask your school to renew the plan.</p>
    </div>
    <p class="account-links"><a href="index.html">Back</a></p></section>`;
    return;
  }
  const school = account?.role === "school_admin";
  const guest = !account;
  const list = guest ? PLANS : school ? PLANS.filter((p) => p.id !== "individual") : PLANS.filter((p) => p.id === "individual");
  const history = account ? await paymentHistory(account) : [];
  pages.innerHTML = `<section class="account-stage wide account-rise"><div class="account-banner compact">
    <div>
      <p class="account-kicker">${school ? "School plan" : "Plans"}</p>
      <h1>${school ? "Choose a school plan" : "Choose your plan"}</h1>
      <p class="account-lead">The individual plan is $5. Each payment gives 30 days. There is no automatic charge.</p>
      <p>Current plan: <b>${esc(account?.plan || (account?.paid ? "Individual" : "none"))}</b> · Renewal: ${esc(account?.paidUntil ? String(account.paidUntil).slice(0, 10) : "not paid")}</p>
    </div>
    <img src="${school ? "assets/images/models/environments/track-oval.png" : "assets/images/models/drone-worlds/green-park.jpg"}" alt="">
    </div>
    <div class="plan-grid">${list.map((p, i) => `<article class="account-rise ${(!guest && school && i === list.length - 1) || ((!school) && i === 0) ? "featured" : ""}">
      <p class="account-kicker">${p.seats ? p.seats + (p.seats === 1 ? " seat" : " seats") : "Unlimited"}</p>
      <b>${esc(p.label)}</b>
      <span class="plan-price">$${esc(p.usd)}</span>
      <span>per month</span>
      <span>${esc(p.blurb)}</span>
      <span class="gmd"><span class="shimmer-block shimmer-gmd"></span></span>
      ${payChoices(p.id)}
    </article>`).join("")}</div>
    <p class="pay-wait" id="pay-wait" hidden><span class="pay-spinner" aria-hidden="true"></span><span>Opening payment</span></p>
    <p class="pay-mode-note" id="pay-mode-note" hidden></p>
    <div id="pay-checkout" class="account-form-panel" hidden></div>
    ${account ? `<h2>Payment history</h2>
    <ul class="pay-history">${history.map((p) => `<li>${esc(p.created_at)} · ${esc(p.plan)} · ${esc(p.provider)} · ${esc(p.currency)} ${esc(p.amount)} · ${esc(p.status)}</li>`).join("") || "<li>No payments yet.</li>"}</ul>` : `<p class="account-links"><a href="index.html?page=signin">Already have an account? Sign in</a></p>`}
    <p class="account-error" hidden></p></section>`;
  api("/api/plans", { token: false }).then((data) => {
    const byId = Object.fromEntries((data.plans || []).map((p) => [p.id, p]));
    pages.querySelectorAll(".plan-grid article").forEach((article, i) => {
      const plan = byId[list[i].id];
      const line = article.querySelector(".gmd");
      if (line) line.textContent = plan?.gmd ? "GMD " + plan.gmd : "GMD price not set";
    });
    const note = pages.querySelector("#pay-mode-note");
    if (note) {
      note.hidden = false;
      note.textContent = data.live ? "Live payments are on. Real money will be charged." : "Test payments are on. No real money is charged.";
    }
  }).catch(() => {
    pages.querySelectorAll(".plan-grid article .gmd").forEach((line) => { line.textContent = "GMD price not set"; });
  });
  if (account) api("/api/pay/reconcile", { method: "POST", body: {} }).catch(() => {});
  let pending = null;
  const bindCheckout = () => {
    const form = pages.querySelector("#pay-checkout form");
    if (!form || !pending) return;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const err = form.querySelector(".account-error");
      err.hidden = true;
      try {
        await openAccountForPay(form, pending.plan);
        await startPayment(pending.plan, pending.provider, err, pending.checkout, pages, form.querySelector("button"));
      } catch (ex) { err.hidden = false; err.textContent = ex.message; }
    };
  };
  pages.querySelectorAll("[data-pay]").forEach((b) => b.onclick = async () => {
    const err = pages.querySelector(".account-error");
    if (!session()?.account) {
      pending = { plan: b.dataset.plan, provider: b.dataset.pay, checkout: b.dataset.checkout || "paypal" };
      const box = pages.querySelector("#pay-checkout");
      box.hidden = false;
      box.innerHTML = checkoutForm(pending.plan);
      bindCheckout();
      box.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    await startPayment(b.dataset.plan, b.dataset.pay, err, b.dataset.checkout || "paypal", pages, b);
  });
}

export async function showPaid(pages, paymentId) {
  showPageShimmer(pages);
  pages.innerHTML = `<section class="account-card"><h1>Checking your payment</h1><p class="pay-wait"><span class="pay-spinner" aria-hidden="true"></span><span>Please wait. The payment is confirmed by the server, not by this page.</span></p></section>`;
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

function studentCard(account, student) {
  return {
    name: student.display_name,
    studentCode: student.student_code,
    schoolName: account.name,
    schoolCode: account.schoolCode,
  };
}

function showCardPanel(pages, card) {
  pages.querySelector(".id-overlay")?.remove();
  const overlay = document.createElement("div");
  overlay.className = "id-overlay";
  overlay.innerHTML = `<div class="id-overlay-box account-rise"><p class="account-kicker">Student ID</p><h2>Student ID card</h2>${idCardHtml(card)}
    <p class="id-card-actions"><button type="button" class="big" data-id-png>Download PNG</button> <button type="button" class="big gold" data-id-pdf>Download PDF</button> <button type="button" class="big" data-close-card>Close</button></p></div>`;
  pages.append(overlay);
  bindIdCardButtons(overlay, card);
  overlay.querySelector("[data-close-card]").onclick = () => overlay.remove();
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
}

export async function showIdCard(pages) {
  showPageShimmer(pages);
  const account = await refreshAccount();
  if (!account || account.role !== "student") { go("?page=signin"); return; }
  const card = { name: account.name, studentCode: account.studentCode, schoolName: account.schoolName, schoolCode: account.schoolCode };
  pages.innerHTML = `<section class="account-stage account-rise"><p class="account-kicker">Student</p><h1>My ID card</h1>
    <p class="account-lead">Show this card, or download it as a PNG or PDF.</p>
    ${idCardHtml(card)}
    <p class="id-card-actions"><button type="button" class="big" data-id-png>Download PNG</button> <button type="button" class="big gold" data-id-pdf>Download PDF</button></p>
    <p class="account-links"><a href="index.html?page=profile">Open profile</a> · <a href="index.html">Back</a></p>
  </section>`;
  bindIdCardButtons(pages, card);
}

export async function showSchool(pages) {
  showPageShimmer(pages, "school");
  const account = await refreshAccount();
  if (!account || account.role !== "school_admin") { go("?page=signin"); return; }
  let students = [];
  let listError = "";
  try { students = await rpc("school_list_students") || []; }
  catch (err) {
    try {
      const client = await (await import("./neon.js")).neonClient();
      const listed = await client.from("users").select("id, display_name, student_code, disabled").eq("role", "student").eq("school_id", account.schoolId);
      if (listed.error) throw new Error(listed.error.message);
      students = listed.data || [];
    } catch (fallback) {
      listError = fallback.message || err.message || "The student list could not be loaded.";
    }
  }
  const pay = await paymentHistory(account);
  pages.innerHTML = `<section class="account-stage wide account-rise"><div class="account-banner">
    <div>
      <p class="account-kicker">School dashboard</p>
      <h1>${esc(account.name)}</h1>
      <p class="account-lead">Each student has their own ID. View the ID card, or reset only that one student.</p>
    </div>
    <img src="assets/images/models/environments/track-oval.png" alt="Line follower"></div>
    <div class="school-stats">
      <article><small>School code</small><b>${esc(account.schoolCode)}</b></article>
      <article><small>Plan</small><b>${esc(account.plan || "none")}</b></article>
      <article><small>Seats</small><b>${esc(account.seatsUsed)}${account.seatLimit ? " / " + esc(account.seatLimit) : ""}</b></article>
      <article><small>Renewal</small><b>${esc(account.paidUntil ? String(account.paidUntil).slice(0, 10) : "not paid")}</b></article>
    </div>
    ${account.paid ? "" : `<p><a class="big gold" href="index.html?page=pay">Pay to unlock the school</a></p>`}
    <form id="add-student" class="school-add"><label>Student name<input name="name" required maxlength="40" placeholder="Student name"></label><button class="big gold" type="submit">Add student</button></form>
    <label class="csv-box">Add many names from a CSV<textarea id="csv" rows="3" placeholder="One name on each line"></textarea></label>
    <button class="big" id="csv-go" type="button">Add CSV names</button>
    <h2>Students</h2>
    ${listError ? `<p class="account-error">${esc(listError)}</p>` : ""}
    <div class="student-grid">
    ${students.length ? students.map((s) => `<article class="student-card account-rise">
      <div class="student-avatar">${esc(initials(s.display_name))}</div>
      <div><b>${esc(s.display_name)}${s.disabled ? " (disabled)" : ""}</b><small>Student ID</small><div class="student-id">${esc(s.student_code)}</div></div>
      <div class="student-actions">
        <button type="button" class="view-card" data-card="${esc(s.id)}">View ID card</button>
        <button type="button" data-edit="${esc(s.id)}">Edit name</button>
        <button type="button" data-reset="${esc(s.id)}">Reset this ID</button>
        <button type="button" data-disable="${esc(s.id)}" data-on="${s.disabled ? "0" : "1"}">${s.disabled ? "Enable" : "Disable"}</button>
        <button type="button" class="danger" data-remove="${esc(s.id)}">Remove</button>
      </div>
    </article>`).join("") : `<p>No students added yet.</p>`}
    </div>
    <h2>Payment history</h2>
    <ul class="pay-history">${pay.map((p) => `<li>${esc(p.created_at)} · ${esc(p.plan)} · ${esc(p.provider)} · ${esc(p.currency)} ${esc(p.amount)} · ${esc(p.status)}</li>`).join("") || "<li>No payments yet.</li>"}</ul>
  </section>`;
  pages.querySelector("#add-student").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const added = await rpc("school_add_student", { student_name: new FormData(e.target).get("name") });
      await showSchool(pages);
      if (added) showCardPanel(pages, studentCard(account, added));
    } catch (err) { say(err.message); }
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
  pages.querySelectorAll("[data-card]").forEach((b) => b.onclick = () => {
    const student = students.find((s) => s.id === b.dataset.card);
    if (student) showCardPanel(pages, studentCard(account, student));
  });
  pages.querySelectorAll("[data-reset]").forEach((b) => b.onclick = async () => {
    const student = students.find((s) => s.id === b.dataset.reset);
    if (!student) return;
    if (!await ask(`Reset the student ID for ${student.display_name} only? The other students keep their IDs.`, "Reset this ID")) return;
    try {
      await rpc("school_reset_student_id", { student_id: student.id });
      say(`New student ID saved for ${student.display_name}.`);
      showSchool(pages);
    } catch (err) { say(err.message); }
  });
  pages.querySelectorAll("[data-disable]").forEach((b) => b.onclick = async () => { await rpc("school_edit_student", { student_id: b.dataset.disable, set_disabled: b.dataset.on === "1" }); showSchool(pages); });
  pages.querySelectorAll("[data-remove]").forEach((b) => b.onclick = async () => {
    if (!await ask("Remove this student?", "Remove")) return;
    await rpc("school_remove_student", { student_id: b.dataset.remove });
    showSchool(pages);
  });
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

export async function showProfile(pages) {
  showPageShimmer(pages);
  const account = await refreshAccount();
  if (!account) { go("?page=signin"); return; }
  const role = account.role === "school_admin" ? "School" : account.role === "platform_admin" ? "Admin" : account.role === "student" ? "Student" : "Individual";
  const rows = [
    ["Name", account.name],
    ["Role", role],
    account.email ? ["Email", account.email] : null,
    account.country ? ["Country", account.country] : null,
    account.schoolName ? ["School", account.schoolName] : null,
    account.schoolCode ? ["School code", account.schoolCode] : null,
    account.studentCode ? ["Student ID", account.studentCode] : null,
    account.plan ? ["Plan", account.plan] : null,
    account.paidUntil ? ["Renewal", String(account.paidUntil).slice(0, 10)] : null,
  ].filter(Boolean);
  pages.innerHTML = `<section class="account-stage account-rise"><p class="account-kicker">${esc(role)} profile</p><h1>${esc(account.name || "Profile")}</h1>
    <div class="profile-grid"><div class="profile-avatar">${esc(initials(account.name))}</div>
    <div class="profile-list">${rows.map(([label, value]) => `<p><small>${esc(label)}</small><br><b>${esc(value)}</b></p>`).join("")}</div></div>
    <p class="id-card-actions">
      ${account.role === "student" ? `<a class="big" href="index.html?page=id-card">View ID card</a>` : ""}
      ${account.role === "school_admin" ? `<a class="big" href="index.html?page=school">Open school dashboard</a>` : ""}
      ${account.role === "platform_admin" ? `<a class="big" href="index.html?page=admin">Open admin</a>` : ""}
      ${account.role === "individual" || account.role === "school_admin" ? `<a class="big gold" href="index.html?page=pay">Open plan</a>` : ""}
    </p>
  </section>`;
}

export async function showAdmin(pages) {
  showPageShimmer(pages, "admin");
  const account = await refreshAccount();
  if (!account || account.role !== "platform_admin") { go("?page=signin"); return; }
  const data = await rpc("admin_overview");
  const online = Object.fromEntries((data.online || []).map((row) => [row.kind, row.n]));
  pages.innerHTML = `<section class="account-stage wide account-rise"><div class="account-banner compact">
    <div><p class="account-kicker">Admin profile</p><h1>Platform admin</h1>
    <p class="account-lead">${esc(account.name || account.email || "Admin")} · ${esc(account.email || "")}</p></div>
    <img src="assets/images/robotic-arm.jpg" alt="Robot arm"></div>
    <div class="school-stats">
      <article><small>Schools</small><b>${esc(data.totals?.schools || 0)}</b></article>
      <article><small>Students</small><b>${esc(data.totals?.students || 0)}</b></article>
      <article><small>Individuals</small><b>${esc(data.totals?.individuals || 0)}</b></article>
      <article><small>Paid</small><b>${esc(data.totals?.paid || 0)}</b></article>
    </div>
    <section class="pay-mode-card" id="pay-mode-card">
      <div>
        <p class="account-kicker">Payments</p>
        <h2>Live mode</h2>
        <p id="pay-mode-status">Checking payment mode…</p>
      </div>
      <button type="button" class="big" id="pay-mode-toggle">Switch</button>
    </section>
    <p id="online-now">Online now: schools ${online.school || 0}, students ${online.student || 0}, individuals ${online.individual || 0}, guests ${online.guest || 0}</p>
    <p>Revenue: ${(data.revenue || []).map((r) => esc(r.currency) + " " + esc(r.total)).join(" · ") || "none yet"}</p>
    <h2>New sign-ups</h2><p>${(data.signups || []).map((s) => esc(s.day) + ": " + esc(s.n)).join(" · ") || "None in the last 30 days."}</p>
    <h2>Expiring plans</h2><p>${(data.expiring || []).map((s) => esc(s.label) + " · " + esc(s.paid_until)).join("<br>") || "None in the next 7 days."}</p>
    <label>Search<input id="admin-q" type="search"></label>
    <label>Show<select id="admin-filter"><option value="all">All</option><option value="schools">Schools</option><option value="students">Students</option><option value="individuals">Individuals</option><option value="payments">Payments</option></select></label>
    <button type="button" class="big" id="admin-csv">Export CSV</button>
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
  const modeStatus = pages.querySelector("#pay-mode-status");
  const modeToggle = pages.querySelector("#pay-mode-toggle");
  const paintMode = (mode) => {
    const live = Boolean(mode?.live);
    modeStatus.textContent = live
      ? "Live mode is on. PayPal and Modem Pay charge real money."
      : "Test mode is on. PayPal and Modem Pay use test checkout.";
    modeToggle.textContent = live ? "Switch to test mode" : "Switch to live mode";
    modeToggle.classList.toggle("gold", !live);
    pages.querySelector("#pay-mode-card").classList.toggle("live", live);
    modeToggle.dataset.live = live ? "1" : "0";
  };
  try { paintMode(await api("/api/admin/payment-mode")); }
  catch (err) { modeStatus.textContent = err.message || "Payment mode could not be loaded."; }
  modeToggle.onclick = async () => {
    const goingLive = modeToggle.dataset.live !== "1";
    if (goingLive && !(await ask("Turn on live payments? Real money will be charged.", "Turn on live mode"))) return;
    if (!goingLive && !(await ask("Switch back to test mode? New payments will use test checkout.", "Use test mode"))) return;
    modeToggle.disabled = true;
    try { paintMode(await api("/api/admin/payment-mode", { method: "POST", body: { live: goingLive } })); }
    catch (err) { modeStatus.textContent = err.message || "Payment mode could not be changed."; }
    modeToggle.disabled = false;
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
    nav.insertAdjacentHTML("afterbegin", `<a data-account-link href="index.html?page=profile">Profile</a>`);
    if (account.role === "school_admin") nav.insertAdjacentHTML("afterbegin", `<a data-account-link href="index.html?page=school">School</a>`);
    if (account.role === "student") nav.insertAdjacentHTML("afterbegin", `<a data-account-link href="index.html?page=id-card">ID card</a>`);
    if (account.role === "platform_admin") nav.insertAdjacentHTML("afterbegin", `<a data-account-link href="index.html?page=admin">Admin</a>`);
    if (account.role === "individual" || account.role === "school_admin") nav.insertAdjacentHTML("afterbegin", `<a data-account-link href="index.html?page=pay">${account.paid ? "Plan" : "Upgrade"}</a>`);
  } else {
    nav.insertAdjacentHTML("afterbegin", `<a data-account-link href="index.html?page=pay">Upgrade</a>`);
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

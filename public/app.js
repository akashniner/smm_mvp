// Smart Machine Management MVP — Firebase Admin Auth & Live Cloud Firestore Integration
// Automatically uses Live Firebase Auth + Cloud Firestore when window.FIREBASE_CONFIG.apiKey is set
// and served over http(s)://; falls back cleanly to Local Demo Mode for zero-setup offline demos.

const SEED_DB = {
  scenarios: [
    {
      id: "scn_nominal_sf",
      title: "Scenario 1: Nominal Morning Operation (San Francisco Temperate)",
      climate: "TMY3 San Francisco (19.5 °C Outdoor)",
      tariff_tier: "Mid-Peak ($0.16 / kWh)",
      kpis: { total_load_kw: 54.2, baseline_load_kw: 63.8, fleet_health_pct: 97.4, energy_savings_pct: 15.0, peak_shaved_pct: 12.1, pmv_variance: 0.014, piae_f1_pct: 94.2, physics_residual_pct: 0.8 },
      load_profile: { hours: ["06:00", "08:00", "10:00", "12:00", "14:00", "16:00", "18:00", "20:00"], baseline_kw: [42, 56, 64, 68, 71, 69, 54, 38], controlled_kw: [39, 49, 54, 58, 60, 58, 47, 35], grid_cap_kw: 75 },
      pmv_zones: [{ zone: "Z1 South", pmv: 0.14 }, { zone: "Z2 East", pmv: 0.08 }, { zone: "Z3 North", pmv: -0.05 }, { zone: "Z4 West", pmv: 0.11 }, { zone: "Z5 Core", pmv: -0.02 }],
      shap_attributions: [{ feature: "Outdoor Air Temp (OAT)", phi: 0.18 }, { feature: "Chilled Water Flow (FE)", phi: 0.12 }, { feature: "AHU Damper Pos (OAD)", phi: 0.09 }, { feature: "Elevator Motor Load", phi: 0.06 }],
      diagnosis_summary: "All electromechanical assets operating inside thermodynamic conservation manifold (Residual = 0.8%). Zero active faults."
    },
    {
      id: "scn_chiller_fouling",
      title: "Scenario 2: Peak Tariff + Chiller Condenser Fouling (Chicago Summer)",
      climate: "TMY3 Chicago Extreme (34.8 °C Outdoor)",
      tariff_tier: "On-Peak Surge ($0.34 / kWh)",
      kpis: { total_load_kw: 74.5, baseline_load_kw: 96.4, fleet_health_pct: 78.6, energy_savings_pct: 18.4, peak_shaved_pct: 22.7, pmv_variance: 0.029, piae_f1_pct: 93.4, physics_residual_pct: 25.2 },
      load_profile: { hours: ["06:00", "08:00", "10:00", "12:00", "14:00", "16:00", "18:00", "20:00"], baseline_kw: [48, 64, 78, 88, 96, 94, 72, 50], controlled_kw: [46, 61, 69, 73, 74.5, 74.0, 62, 46], grid_cap_kw: 75 },
      pmv_zones: [{ zone: "Z1 South", pmv: 0.28 }, { zone: "Z2 East", pmv: 0.19 }, { zone: "Z3 North", pmv: -0.01 }, { zone: "Z4 West", pmv: 0.24 }, { zone: "Z5 Core", pmv: 0.04 }],
      shap_attributions: [{ feature: "Leaving Condenser Temp (TCO)", phi: 0.42 }, { feature: "Condenser Pressure (PC)", phi: 0.31 }, { feature: "Compressor Power (POW)", phi: 0.16 }, { feature: "Entering Condenser Temp (TCI)", phi: 0.05 }],
      diagnosis_summary: "PI-AE Flagged Condenser Tube Fouling (CF): Approach temperature +3.2 °C above thermodynamic equilibrium; Tier-2 peak shedding active."
    },
    {
      id: "scn_elevator_bearing",
      title: "Scenario 3: Traction Elevator Bearing Fatigue + Inrush Spike (12-Story Peak)",
      climate: "TMY3 San Francisco (22.0 °C Outdoor)",
      tariff_tier: "On-Peak ($0.34 / kWh)",
      kpis: { total_load_kw: 68.1, baseline_load_kw: 87.3, fleet_health_pct: 72.4, energy_savings_pct: 16.2, peak_shaved_pct: 22.0, pmv_variance: 0.018, piae_f1_pct: 92.9, physics_residual_pct: 19.6 },
      load_profile: { hours: ["06:00", "08:00", "10:00", "12:00", "14:00", "16:00", "18:00", "20:00"], baseline_kw: [44, 79, 68, 87, 74, 76, 82, 43], controlled_kw: [42, 66, 60, 68.1, 64, 65, 67, 40], grid_cap_kw: 75 },
      pmv_zones: [{ zone: "Z1 South", pmv: 0.17 }, { zone: "Z2 East", pmv: 0.10 }, { zone: "Z3 North", pmv: -0.04 }, { zone: "Z4 West", pmv: 0.12 }, { zone: "Z5 Core", pmv: 0.01 }],
      shap_attributions: [{ feature: "Lateral Vibration (acc_x)", phi: 0.48 }, { feature: "Traction Current (I_phase)", phi: 0.29 }, { feature: "2X Bearing FFT Harmonic", phi: 0.15 }, { feature: "Door Motor Cycle Load", phi: 0.08 }],
      diagnosis_summary: "Traction Sheave Bearing Spall + 45A Door Inrush Surge detected in 1.2s (MAD Z=4.8). Tier-3 Elevator Eco-Dispatch engaged (a_z <= 0.7 m/s^2)."
    },
    {
      id: "scn_ahu_equity",
      title: "Scenario 4: AHU Stuck Damper + Comfort Equity Balancing (Chennai Tropical)",
      climate: "TMY3 Chennai Hot-Humid (36.2 °C Outdoor)",
      tariff_tier: "On-Peak ($0.34 / kWh)",
      kpis: { total_load_kw: 71.8, baseline_load_kw: 91.5, fleet_health_pct: 81.0, energy_savings_pct: 17.1, peak_shaved_pct: 21.5, pmv_variance: 0.024, piae_f1_pct: 93.8, physics_residual_pct: 22.1 },
      load_profile: { hours: ["06:00", "08:00", "10:00", "12:00", "14:00", "16:00", "18:00", "20:00"], baseline_kw: [52, 68, 81, 89, 91.5, 90, 77, 58], controlled_kw: [49, 62, 69, 71, 71.8, 71.5, 65, 52], grid_cap_kw: 75 },
      pmv_zones: [{ zone: "Z1 South", pmv: 0.26 }, { zone: "Z2 East", pmv: 0.21 }, { zone: "Z3 North", pmv: 0.05 }, { zone: "Z4 West", pmv: 0.23 }, { zone: "Z5 Core", pmv: 0.02 }],
      shap_attributions: [{ feature: "Mixed Air Temp (MAT)", phi: 0.45 }, { feature: "Outdoor Air Damper (OAD)", phi: 0.30 }, { feature: "Cooling Coil Valve (CCV)", phi: 0.17 }, { feature: "Supply Fan Static Press", phi: 0.08 }],
      diagnosis_summary: "AHU Enthalpy Residual Violated (Damper stuck at 95% open). Inclusive Comfort Equity Balancer clamped PMV range <= 0.24 across perimeter zones."
    }
  ],
  assets_lifecycle: [
    { id: "asset_chiller_01", name: "Centrifugal Chiller #1 (90-Ton)", subsystem: "Chiller Plant", operating_hours: 14200, rated_life_hours: 20000, health_pct: 78.6, rul_hours: 1420, color: "#0B192C", lifecycle_curve: [[0,100],[4000,97],[8000,93],[12000,86],[14200,78.6],[15620,60]] },
    { id: "asset_ahu_01", name: "AHU-1 Dual-Duct VAV", subsystem: "Air Handling", operating_hours: 11500, rated_life_hours: 18000, health_pct: 81.0, rul_hours: 1850, color: "#047857", lifecycle_curve: [[0,100],[4000,96],[8000,90],[11500,81.0],[13350,60]] },
    { id: "asset_lift_01", name: "Traction Elevator Bank #1", subsystem: "Vertical Transport", operating_hours: 16800, rated_life_hours: 20000, health_pct: 72.4, rul_hours: 640, color: "#B91C1C", lifecycle_curve: [[0,100],[5000,95],[10000,88],[14000,80],[16800,72.4],[17440,60]] },
    { id: "asset_light_01", name: "Zoned LED Lighting Array", subsystem: "Lighting", operating_hours: 9200, rated_life_hours: 35000, health_pct: 96.5, rul_hours: 12400, color: "#6D28D9", lifecycle_curve: [[0,100],[5000,98],[9200,96.5],[21600,60]] }
  ],
  expected_issues: [
    { id: "iss_01", scenario_id: "scn_chiller_fouling", asset: "Centrifugal Chiller #1", issue_title: "Condenser Tube Scale Fouling (CF)", severity: "Warning", rul_hours: 1420, physics_violation: "25.2% Heat Balance Residual", expected_impact: "+14.5 kW Compressor Draw", recommended_action: "Schedule chemical condenser tube descaling during weekend off-peak window." },
    { id: "iss_02", scenario_id: "scn_elevator_bearing", asset: "Traction Elevator Bank #1", issue_title: "Traction Sheave Bearing Spall & Door Surge", severity: "Critical", rul_hours: 640, physics_violation: "19.6% Torque Equilibrium Drift", expected_impact: "45 A Inrush Spikes / Lateral Vibration", recommended_action: "Engage Eco-Dispatch (a_z <= 0.7 m/s^2); inspect guide-rail alignment & bearing." },
    { id: "iss_03", scenario_id: "scn_ahu_equity", asset: "AHU-1 Mixing Box", issue_title: "Outdoor Air Damper Actuator Seizure", severity: "Warning", rul_hours: 1850, physics_violation: "22.1% Enthalpy Mixing Error", expected_impact: "+6.5 kW Cooling Coil Overload", recommended_action: "Recalibrate OAD linkage; enable Comfort Equity PMV redistribution across Zones 1 & 4." },
    { id: "iss_04", scenario_id: "scn_nominal_sf", asset: "Chiller Evaporator Loop", issue_title: "Minor Refrigerant Sub-cooling Drift (Early Watch)", severity: "Normal", rul_hours: 4200, physics_violation: "0.8% Nominal Residual", expected_impact: "Negligible (<0.5 kW)", recommended_action: "Continue automated PI-AE monitoring; verify sight glass during routine quarterly check." }
  ],
  override_logs: JSON.parse(localStorage.getItem("smm_override_logs") || "[]")
};

if (SEED_DB.override_logs.length === 0) {
  SEED_DB.override_logs.push({
    id: "log_init",
    scenario_id: "scn_chiller_fouling",
    asset: "Centrifugal Chiller #1",
    parameter: "Chilled Water Setpoint",
    value: 7.2,
    governor_status: "APPROVED (Inside 5.5–9.0 °C Envelope)",
    admin_email: "admin@iitm-smm.edu",
    timestamp: "2026-12-02T14:15:00Z"
  });
}

// Runtime State
let isLiveFirebase = false;
let fbAuth = null;
let fbDb = null;
let fbFns = null;
let currentAdminUser = null;

let DB = {
  scenarios: [],
  assets_lifecycle: [],
  expected_issues: [],
  override_logs: []
};
let activeScenario = null;
let activeCollection = "scenarios";

// DOM Elements
const authGate = document.getElementById("auth-gate");
const dashboardShell = document.getElementById("dashboard-shell");
const dbBadge = document.getElementById("db-mode-badge");
const authBadge = document.getElementById("auth-status-badge");
const signoutBtn = document.getElementById("signout-btn");
const loginForm = document.getElementById("login-form");
const loginError = document.getElementById("login-error");
const scenarioSelect = document.getElementById("scenario-select");
const scenarioMeta = document.getElementById("scenario-meta");
const diagBanner = document.getElementById("diagnosis-banner");

async function bootstrap() {
  const cfg = window.FIREBASE_CONFIG;
  const hasRealConfig = cfg && cfg.apiKey && cfg.apiKey !== "YOUR_FIREBASE_API_KEY" && window.location.protocol.startsWith("http");

  if (hasRealConfig) {
    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js"),
        import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js")
      ]);
      const app = appMod.initializeApp(cfg);
      fbAuth = authMod.getAuth(app);
      fbDb = fsMod.getFirestore(app);
      fbFns = { ...authMod, ...fsMod };
      isLiveFirebase = true;

      dbBadge.textContent = `Firestore: Live (${cfg.projectId})`;
      dbBadge.className = "badge badge-ok";
      document.getElementById("auth-mode-pill").textContent = "Live Firebase Auth";

      fbFns.onAuthStateChanged(fbAuth, async (user) => {
        if (user) {
          currentAdminUser = user;
          await onAuthenticated();
        } else {
          currentAdminUser = null;
          showLoginGate();
        }
      });
    } catch (err) {
      console.warn("Firebase SDK failed to initialize, switching to Local Demo Store:", err);
      activateLocalDemoMode();
    }
  } else {
    activateLocalDemoMode();
  }

  wireEvents();

  // Optional auto-login preview parameter for documentation screenshots
  const params = new URLSearchParams(window.location.search);
  if (params.get("demo_auth") === "1" && !isLiveFirebase) {
    currentAdminUser = { email: "admin@iitm-smm.edu" };
    await onAuthenticated();
    if (params.get("tab")) {
      const btn = document.querySelector(`.tab-btn[data-tab="${params.get("tab")}"]`);
      if (btn) btn.click();
    }
  }
}

function activateLocalDemoMode() {
  isLiveFirebase = false;
  dbBadge.textContent = "Firestore: Local Demo Store";
  dbBadge.className = "badge badge-info";
  if (sessionStorage.getItem("smm_demo_admin")) {
    currentAdminUser = { email: sessionStorage.getItem("smm_demo_admin") };
    onAuthenticated();
  } else {
    showLoginGate();
  }
}

function showLoginGate() {
  authGate.hidden = false;
  dashboardShell.hidden = true;
  authBadge.textContent = "Auth: Signed Out";
  authBadge.className = "badge badge-warn";
  signoutBtn.hidden = true;
}

async function onAuthenticated() {
  authGate.hidden = true;
  dashboardShell.hidden = false;
  authBadge.textContent = `Admin: ${currentAdminUser.email} ✓`;
  authBadge.className = "badge badge-ok";
  signoutBtn.hidden = false;
  await loadDataFromFirestore();
}

async function loadDataFromFirestore() {
  if (isLiveFirebase && fbDb) {
    try {
      const [scnSnap, assetSnap, issSnap, logSnap] = await Promise.all([
        fbFns.getDocs(fbFns.collection(fbDb, "scenarios")),
        fbFns.getDocs(fbFns.collection(fbDb, "assets_lifecycle")),
        fbFns.getDocs(fbFns.collection(fbDb, "expected_issues")),
        fbFns.getDocs(fbFns.collection(fbDb, "override_logs"))
      ]);
      DB.scenarios = scnSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      DB.assets_lifecycle = assetSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      DB.expected_issues = issSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      DB.override_logs = logSnap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.timestamp || "").localeCompare(a.timestamp || ""));

      if (DB.scenarios.length === 0) {
        document.getElementById("db-action-status").textContent =
          "Firestore connected, but collections are empty. Click 'Admin: Push Seed Data to Firestore' in the Firestore DB Inspector tab.";
      }
    } catch (err) {
      document.getElementById("db-action-status").textContent = `Firestore Read Error: ${err.message}`;
    }
  } else {
    DB = JSON.parse(JSON.stringify(SEED_DB));
  }

  populateScenarioDropdown();
  if (DB.scenarios.length > 0) {
    activeScenario = DB.scenarios.find(s => s.id === "scn_chiller_fouling") || DB.scenarios[0];
    scenarioSelect.value = activeScenario.id;
    renderAll();
  } else {
    renderLifecycleChart();
    renderAssetCards();
    renderIssuesTable();
    renderOverrideLogs();
    renderFirestoreInspector();
  }
}

function populateScenarioDropdown() {
  scenarioSelect.innerHTML = "";
  DB.scenarios.forEach(s => {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = s.title;
    scenarioSelect.appendChild(opt);
  });
}

function wireEvents() {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.textContent = "";
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;

    if (isLiveFirebase && fbAuth) {
      try {
        await fbFns.signInWithEmailAndPassword(fbAuth, email, password);
      } catch (err) {
        loginError.textContent = `Firebase Auth Error: ${err.message}`;
      }
    } else {
      if (email === "admin@iitm-smm.edu" && password === "Admin@123") {
        sessionStorage.setItem("smm_demo_admin", email);
        currentAdminUser = { email };
        await onAuthenticated();
      } else {
        loginError.textContent = "Invalid demo admin credentials. Use admin@iitm-smm.edu / Admin@123.";
      }
    }
  });

  signoutBtn.addEventListener("click", async () => {
    if (isLiveFirebase && fbAuth) {
      await fbFns.signOut(fbAuth);
    } else {
      sessionStorage.removeItem("smm_demo_admin");
      currentAdminUser = null;
      showLoginGate();
    }
  });

  scenarioSelect.addEventListener("change", (e) => {
    activeScenario = DB.scenarios.find(s => s.id === e.target.value);
    renderAll();
  });

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => { b.classList.remove("active"); b.setAttribute("aria-selected", "false"); });
      document.querySelectorAll(".tab-panel").forEach(p => { p.classList.remove("active"); p.hidden = true; });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      const target = document.getElementById(`tab-${btn.dataset.tab}`);
      target.classList.add("active");
      target.hidden = false;
    });
  });

  document.querySelectorAll(".db-col-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".db-col-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      activeCollection = btn.dataset.col;
      renderFirestoreInspector();
    });
  });

  document.getElementById("ov-asset").addEventListener("change", updateOverrideHint);
  document.getElementById("override-form").addEventListener("submit", handleOverrideSubmit);
  document.getElementById("refresh-db-btn").addEventListener("click", loadDataFromFirestore);
  document.getElementById("seed-live-db-btn").addEventListener("click", pushSeedToLiveFirestore);
}

async function pushSeedToLiveFirestore() {
  const statusEl = document.getElementById("db-action-status");
  if (!isLiveFirebase || !fbDb) {
    statusEl.textContent = "Running in Local Demo Store. Configure public/firebase-config.js to push to Cloud Firestore.";
    return;
  }
  try {
    for (const colName of ["scenarios", "assets_lifecycle", "expected_issues"]) {
      for (const item of SEED_DB[colName]) {
        await fbFns.setDoc(fbFns.doc(fbDb, colName, item.id), item);
      }
    }
    statusEl.style.color = "#047857";
    statusEl.textContent = "Successfully seeded scenarios, assets_lifecycle, and expected_issues into Cloud Firestore!";
    await loadDataFromFirestore();
  } catch (err) {
    statusEl.style.color = "#B91C1C";
    statusEl.textContent = `Firestore Seed Error: ${err.message}`;
  }
}

function updateOverrideHint() {
  const asset = document.getElementById("ov-asset").value;
  const hint = document.getElementById("ov-unit");
  const inp = document.getElementById("ov-value");
  if (asset.includes("Chiller")) { hint.textContent = "°C (Safe: 5.5–9.0)"; inp.value = "7.0"; }
  else if (asset.includes("AHU")) { hint.textContent = "% Speed (Safe: 35–100)"; inp.value = "75"; }
  else { hint.textContent = "m/s^2 (Safe: 0.4–1.0)"; inp.value = "0.7"; }
}

async function handleOverrideSubmit(e) {
  e.preventDefault();
  if (!currentAdminUser) return;
  const asset = document.getElementById("ov-asset").value;
  const rawVal = parseFloat(document.getElementById("ov-value").value);
  const fb = document.getElementById("override-feedback");

  let min = 5.5, max = 9.0, param = "Chilled Water Setpoint";
  if (asset.includes("AHU")) { min = 35; max = 100; param = "Supply Fan Speed %"; }
  else if (asset.includes("Elevator")) { min = 0.4; max = 1.0; param = "Max Acceleration m/s^2"; }

  const clamped = Math.min(max, Math.max(min, rawVal));
  const status = rawVal === clamped
    ? `APPROVED (Inside ${min}–${max} Envelope)`
    : `CLAMPED BY SAFETY GOVERNOR (${rawVal} -> ${clamped})`;

  const entry = {
    scenario_id: activeScenario ? activeScenario.id : "scn_chiller_fouling",
    asset,
    parameter: param,
    value: clamped,
    governor_status: status,
    admin_email: currentAdminUser.email,
    timestamp: new Date().toISOString()
  };

  if (isLiveFirebase && fbDb) {
    try {
      const ref = await fbFns.addDoc(fbFns.collection(fbDb, "override_logs"), entry);
      entry.id = ref.id;
    } catch (err) {
      fb.style.color = "#B91C1C";
      fb.textContent = `Firestore Write Error: ${err.message}`;
      return;
    }
  } else {
    entry.id = `log_${Date.now()}`;
    SEED_DB.override_logs.unshift(entry);
    localStorage.setItem("smm_override_logs", JSON.stringify(SEED_DB.override_logs.slice(0, 15)));
  }

  DB.override_logs.unshift(entry);
  fb.style.color = rawVal === clamped ? "#047857" : "#B45309";
  fb.textContent = `Written to Firestore (override_logs) by ${currentAdminUser.email}: ${asset} = ${clamped} — ${status}`;
  renderOverrideLogs();
  renderFirestoreInspector();
}

function renderAll() {
  const s = activeScenario;
  if (!s) return;
  const k = s.kpis;
  scenarioMeta.textContent = `${s.climate} | ${s.tariff_tier}`;

  document.getElementById("kpi-load").textContent = `${k.total_load_kw} kW`;
  document.getElementById("kpi-load-sub").textContent = `vs ${k.baseline_load_kw} kW uncontrolled`;
  document.getElementById("kpi-health").textContent = `${k.fleet_health_pct}%`;
  document.getElementById("kpi-f1").textContent = `PI-AE F1-Score: ${k.piae_f1_pct}%`;
  document.getElementById("kpi-savings").textContent = `+${k.energy_savings_pct}%`;
  document.getElementById("kpi-peak").textContent = `-${k.peak_shaved_pct}%`;
  document.getElementById("kpi-pmv").textContent = k.pmv_variance.toFixed(3);

  diagBanner.className = "alert-banner " + (k.physics_residual_pct > 15 ? "alert-warn" : "alert-ok");
  if (s.id === "scn_elevator_bearing") diagBanner.className = "alert-banner alert-crit";
  diagBanner.textContent = `LIVE DIAGNOSTIC (${s.title}): ${s.diagnosis_summary}`;

  document.getElementById("physics-residual-desc").textContent =
    `Physics Conservation Residual: ${k.physics_residual_pct}% | Top Shapley attributions from Firestore:`;

  renderLoadChart(s.load_profile);
  renderShapChart(s.shap_attributions);
  renderPmvChart(s.pmv_zones);
  renderLifecycleChart();
  renderAssetCards();
  renderIssuesTable();
  renderOverrideLogs();
  renderFirestoreInspector();
}

function renderLoadChart(lp) {
  const W = 540, H = 220, padL = 46, padR = 20, padT = 22, padB = 34;
  const cw = W - padL - padR, ch = H - padT - padB;
  const maxY = 110;
  const xStep = cw / (lp.hours.length - 1);
  const yPos = v => padT + ch - (v / maxY) * ch;

  const basePts = lp.baseline_kw.map((v, i) => `${padL + i * xStep},${yPos(v)}`).join(" ");
  const ctrlPts = lp.controlled_kw.map((v, i) => `${padL + i * xStep},${yPos(v)}`).join(" ");
  const capY = yPos(lp.grid_cap_kw);

  let grid = "";
  [0, 25, 50, 75, 100].forEach(val => {
    const y = yPos(val);
    grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#E2E8F0" stroke-dasharray="3,3"/>`;
    grid += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#475569">${val}</text>`;
  });

  const xLabels = lp.hours.map((hr, i) => `<text x="${padL + i * xStep}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#475569">${hr}</text>`).join("");

  document.getElementById("chart-load").innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%">
      ${grid}
      <line x1="${padL}" y1="${capY}" x2="${W - padR}" y2="${capY}" stroke="#B91C1C" stroke-width="1.6" stroke-dasharray="6,4"/>
      <text x="${W - padR - 4}" y="${capY - 5}" text-anchor="end" font-size="10" font-weight="bold" fill="#B91C1C">Grid Peak Cap (75 kW)</text>
      <polyline fill="none" stroke="#94A3B8" stroke-width="2.2" stroke-dasharray="5,3" points="${basePts}"/>
      <polyline fill="none" stroke="#0B192C" stroke-width="3" points="${ctrlPts}"/>
      ${lp.controlled_kw.map((v, i) => `<circle cx="${padL + i * xStep}" cy="${yPos(v)}" r="3.5" fill="#047857"/>`).join("")}
      ${xLabels}
      <rect x="${padL + 10}" y="4" width="12" height="3" fill="#94A3B8"/><text x="${padL + 26}" y="9" font-size="10" fill="#334155">Uncontrolled Baseline</text>
      <rect x="${padL + 150}" y="4" width="12" height="3" fill="#0B192C"/><text x="${padL + 166}" y="9" font-size="10" font-weight="bold" fill="#0B192C">MPC + Load Shedding</text>
    </svg>`;
}

function renderShapChart(shaps) {
  const W = 540, H = 200, padL = 195, padR = 55, padT = 16, padB = 20;
  const cw = W - padL - padR, barH = 26, gap = 14;
  const colors = ["#B91C1C", "#D97706", "#0B192C", "#475569"];
  const bars = shaps.map((item, i) => {
    const y = padT + i * (barH + gap);
    const w = (item.phi / 0.55) * cw;
    return `
      <text x="${padL - 8}" y="${y + 17}" text-anchor="end" font-size="11" font-weight="600" fill="#1E293B">${item.feature}</text>
      <rect x="${padL}" y="${y}" width="${w}" height="${barH}" rx="3" fill="${colors[i % colors.length]}"/>
      <text x="${padL + w + 6}" y="${y + 17}" font-size="11" font-weight="bold" fill="#0F172A">+${item.phi.toFixed(2)} (${Math.round(item.phi * 100)}%)</text>`;
  }).join("");
  document.getElementById("chart-shap").innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%">${bars}</svg>`;
}

function renderPmvChart(zones) {
  const W = 540, H = 200, padL = 44, padR = 20, padT = 18, padB = 34;
  const cw = W - padL - padR, ch = H - padT - padB;
  const midY = padT + ch / 2;
  const scaleY = (ch / 2) / 0.55;
  const barW = 48;
  const step = cw / zones.length;

  const bars = zones.map((z, i) => {
    const x = padL + i * step + (step - barW) / 2;
    const h = Math.abs(z.pmv) * scaleY;
    const y = z.pmv >= 0 ? midY - h : midY;
    const col = Math.abs(z.pmv) > 0.25 ? "#D97706" : "#047857";
    return `
      <rect x="${x}" y="${y}" width="${barW}" height="${Math.max(2, h)}" rx="3" fill="${col}"/>
      <text x="${x + barW / 2}" y="${z.pmv >= 0 ? y - 4 : y + h + 12}" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#0F172A">${z.pmv > 0 ? "+" : ""}${z.pmv.toFixed(2)}</text>
      <text x="${x + barW / 2}" y="${H - 10}" text-anchor="middle" font-size="10.5" fill="#334155">${z.zone}</text>`;
  }).join("");

  document.getElementById("chart-pmv").innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%">
      <rect x="${padL}" y="${midY - 0.3 * scaleY}" width="${cw}" height="${0.6 * scaleY}" fill="#ECFDF5" opacity="0.7"/>
      <line x1="${padL}" y1="${midY}" x2="${W - padR}" y2="${midY}" stroke="#64748B" stroke-width="1.2"/>
      <text x="${padL - 6}" y="${midY + 4}" text-anchor="end" font-size="10" fill="#475569">0.0</text>
      <text x="${W - padR}" y="${padT + 10}" text-anchor="end" font-size="9.5" fill="#047857" font-weight="bold">Equitable Band (|PMV| &le; 0.30)</text>
      ${bars}
    </svg>`;
}

function renderLifecycleChart() {
  const W = 540, H = 230, padL = 44, padR = 20, padT = 20, padB = 34;
  const cw = W - padL - padR, ch = H - padT - padB;
  const xPos = h => padL + (h / 24000) * cw;
  const yPos = hp => padT + ch - ((hp - 40) / 65) * ch;

  const lines = DB.assets_lifecycle.map(a => {
    const pts = (a.lifecycle_curve || []).map(pt => {
      const h = Array.isArray(pt) ? pt[0] : pt.hours;
      const hp = Array.isArray(pt) ? pt[1] : pt.health;
      return `${xPos(h)},${yPos(hp)}`;
    }).join(" ");
    return `<polyline fill="none" stroke="${a.color || '#0B192C'}" stroke-width="2.5" points="${pts}"/>`;
  }).join("");

  const eolY = yPos(60);
  document.getElementById("chart-lifecycle").innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%">
      <line x1="${padL}" y1="${eolY}" x2="${W - padR}" y2="${eolY}" stroke="#B91C1C" stroke-dasharray="5,4" stroke-width="1.6"/>
      <text x="${W - padR}" y="${eolY - 5}" text-anchor="end" font-size="10" font-weight="bold" fill="#B91C1C">Maintenance Action Threshold (60% Health)</text>
      ${[60, 80, 100].map(v => `<text x="${padL - 6}" y="${yPos(v) + 4}" text-anchor="end" font-size="10" fill="#475569">${v}%</text>`).join("")}
      ${[0, 6000, 12000, 18000, 24000].map(h => `<text x="${xPos(h)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#475569">${h/1000}k hrs</text>`).join("")}
      ${lines}
    </svg>`;
}

function renderAssetCards() {
  document.getElementById("asset-cards").innerHTML = DB.assets_lifecycle.map(a => `
    <div class="asset-card" style="border-left-color: ${a.color || '#0B192C'};">
      <h3>${a.name}</h3>
      <p><b>Health:</b> ${a.health_pct}% &nbsp;|&nbsp; <b>RUL:</b> ${a.rul_hours} hrs</p>
      <p><b>Operating Hours:</b> ${Number(a.operating_hours).toLocaleString()} / ${Number(a.rated_life_hours).toLocaleString()} hrs</p>
    </div>`).join("");
}

function renderIssuesTable() {
  document.getElementById("issues-tbody").innerHTML = DB.expected_issues.map(iss => {
    const icon = iss.severity === "Critical" ? "&#9888; " : iss.severity === "Warning" ? "&#9679; " : "&#10003; ";
    return `
      <tr>
        <td><b>${iss.asset}</b></td>
        <td>${iss.issue_title}</td>
        <td><span class="sev-pill sev-${iss.severity}">${icon}${iss.severity}</span></td>
        <td><b>${iss.rul_hours} hrs</b></td>
        <td>${iss.physics_violation}</td>
        <td>${iss.expected_impact}</td>
        <td>${iss.recommended_action}</td>
      </tr>`;
  }).join("");
}

function renderOverrideLogs() {
  document.getElementById("override-log-list").innerHTML = DB.override_logs.slice(0, 6).map(l =>
    `<li><b>${l.asset}</b> (${l.value}) [${l.admin_email || "admin"}]: ${l.governor_status}</li>`
  ).join("");
}

function renderFirestoreInspector() {
  document.getElementById("firestore-json-view").textContent = JSON.stringify(DB[activeCollection], null, 2);
}

bootstrap();

// Smart Air Conditioning Management MVP v2.0 — Live Matrices, States, Stability & Firestore DB

const AC_OPERATING_STATES = [
  { id: "S0_STANDBY", label: "S0: Standby / Night Setback", trigger: "Unoccupied hours & T_zone <= 27 °C", action: "Chiller OFF, AHU 0% VFD, Dampers closed", band: "0 – 4 kW" },
  { id: "S1_ECONOMIZER", label: "S1: Economizer + Part-Load", trigger: "OAT 14–21 °C & enthalpy favorable", action: "OAD 65–85% free cool, Chiller VFD unloaded", band: "25 – 42 kW" },
  { id: "S2_NOMINAL", label: "S2: Nominal Cooling Mode", trigger: "OAT 21–32 °C & Residual < 15%", action: "CHWSP 6.8 °C, AHU VAV pressure reset", band: "38 – 56 kW" },
  { id: "S3_PEAK_SHED", label: "S3: Peak Tariff Shedding", trigger: "On-Peak surge or AC Power > 60 kW", action: "CHWSP reset +0.8 °C, Zone PMV <= 0.30 clamp", band: "55 – 65 kW" },
  { id: "S4_DERATED", label: "S4: Fault-Derated Stability", trigger: "Physics Residual > 20% or EXV hunting", action: "Cap compressor FLA, damp valve integral gain", band: "50 – 64 kW" },
  { id: "S5_LOCKOUT_GUARD", label: "S5: Freeze / Safety Guard", trigger: "CHWST < 4.5 °C or low CHW flow (<130 GPM)", action: "Unload compressor, open bypass, hold flow", band: "20 – 35 kW" }
];

const EXPECTED_BEHAVIOUR_MATRIX = [
  {
    component: "Centrifugal Chiller Compressor",
    nominal: "Smooth VFD speed modulation matching building RT load without surge or short-cycling.",
    law: "COP ≈ Carnot_eff * (T_evap / (T_cond - T_evap)); ≤ 2.5 starts/hr",
    envelope: "COP 4.4–5.3 | FLA 35–92%",
    signature: "Elevated kW/RT or rapid cycling (> 3 starts/hr)"
  },
  {
    component: "Condenser & Cooling Tower Loop",
    nominal: "Rejects compressor + evaporator heat with narrow approach differential to wet-bulb.",
    law: "Approach ΔT = T_cond_sat - T_cwr <= 2.8 °C",
    envelope: "Approach 1.8–2.8 °C | Press <= 1150 kPa",
    signature: "Approach ΔT > 3.2 °C + high discharge head pressure (Fouling)"
  },
  {
    component: "Evaporator & Chilled Water Loop",
    nominal: "Maintains stable leaving water temp across coils with balanced loop flow.",
    law: "Q_cool = 4.186 * m_dot * (T_chwr - T_chws)",
    envelope: "CHWST 6.5–8.0 °C | ΔT 4.8–6.2 °C",
    signature: "CHWST < 4.5 °C with ΔT > 7.5 °C (Low flow / freeze risk)"
  },
  {
    component: "Expansion Valve (EXV) & Refrigerant",
    nominal: "Damps suction superheat oscillations cleanly inside 10 min after load steps.",
    law: "Damping ratio ζ >= 0.70 | Steady subcooling mass balance",
    envelope: "Subcool 5.0–7.5 °C | Superheat 4.0–7.0 °C",
    signature: "Subcooling < 3.0 °C + ±10% EXV hunting (Refrigerant leak)"
  },
  {
    component: "AHU Cooling Coil & Mixing Box",
    nominal: "Blends minimum fresh outdoor air with return air; coil modulates smoothly.",
    law: "MAT = f_oa * OAT + (1 - f_oa) * RAT (Psychrometric conservation)",
    envelope: "MAT 24–27 °C | CCV 45–82% | SAT 12.8–14.2 °C",
    signature: "MAT residual > 2.5 °C + CCV pinned > 95% (Stuck damper)"
  },
  {
    component: "VAV Zone Terminal Fleet (Z1–Z5)",
    nominal: "Distributes conditioned airflow equitably across solar perimeter and interior core.",
    law: "|PMV_i| <= 0.30 and Var(PMV) <= 0.040 (ISO 7730)",
    envelope: "Zone Temp 22.5–24.5 °C | RH 45–55%",
    signature: "Perimeter zones > +0.30 PMV while core overcooled"
  }
];

const SEED_DB = {
  scenarios: [
    {
      id: "ac_nominal_economizer",
      title: "Scenario 1: Mild Temperate Part-Load + Economizer Cooling (19.5 °C)",
      climate: "TMY3 Temperate (19.5 °C OAT / 52% RH)",
      tariff_tier: "Mid-Peak ($0.16 / kWh)",
      operating_state: "S1_ECONOMIZER",
      operating_state_label: "S1: Economizer + Part-Load Chiller",
      stability_status: "STABLE",
      severity: "Normal",
      kpis: { ac_power_kw: 38.4, baseline_ac_kw: 48.2, cooling_tons: 51.0, cop: 4.67, rated_cop: 5.10, chw_supply_c: 7.2, chw_return_c: 12.6, chw_delta_t_c: 5.4, energy_savings_pct: 20.3, pmv_variance: 0.011, physics_residual_pct: 0.9, piae_f1_pct: 95.4 },
      ac_matrix: [
        { metric: "Evaporator Leaving CHW Temp (CHWST)", value: "7.2 °C", expected: "6.5 – 8.0 °C", deviation: "+0.2 °C", status: "Normal" },
        { metric: "Chilled Water Loop ΔT (CHWRT − CHWST)", value: "5.4 °C", expected: "4.8 – 6.2 °C", deviation: "0.0 °C", status: "Normal" },
        { metric: "Condenser Approach Temp (T_cond − T_cwr)", value: "2.1 °C", expected: "1.8 – 2.8 °C", deviation: "-0.1 °C", status: "Normal" },
        { metric: "Compressor Discharge Superheat", value: "14.8 °C", expected: "12.0 – 18.0 °C", deviation: "+0.3 °C", status: "Normal" },
        { metric: "Liquid Line Subcooling", value: "6.2 °C", expected: "5.0 – 7.5 °C", deviation: "0.0 °C", status: "Normal" },
        { metric: "AHU-1 Supply Air Temp (SAT)", value: "13.4 °C", expected: "12.8 – 14.2 °C", deviation: "+0.1 °C", status: "Normal" },
        { metric: "AHU-1 Supply Fan VFD Speed", value: "58 %", expected: "45 – 75 %", deviation: "Nominal", status: "Normal" },
        { metric: "Condenser Saturated Pressure", value: "892 kPa", expected: "850 – 980 kPa", deviation: "-12 kPa", status: "Normal" }
      ],
      stability: { damping_ratio: 0.86, settling_min: 6.5, cycles_per_hr: 1.2, hunting_pct: 1.8, lyapunov_margin_pct: 96.0, error_series_min: [0,5,10,15,20,25,30,40,50,60], chw_error_c: [0.45,0.24,0.10,0.04,0.01,0.0,-0.01,0.0,0.0,0.0], valve_travel_pct: [42,46,48,48,48,48,48,48,48,48] },
      load_profile: { hours: ["06:00","08:00","10:00","12:00","14:00","16:00","18:00","20:00"], baseline_kw: [28,38,45,51,54,52,41,29], controlled_kw: [24,31,36,40,42,40,33,25], cap_kw: 65 },
      pmv_zones: [{ zone: "Z1 South", pmv: 0.12 }, { zone: "Z2 East", pmv: 0.07 }, { zone: "Z3 North", pmv: -0.04 }, { zone: "Z4 West", pmv: 0.09 }, { zone: "Z5 Core", pmv: -0.02 }],
      shap_attributions: [{ feature: "Outdoor Air Temp (OAT)", phi: 0.15 }, { feature: "AHU Economizer Damper (OAD)", phi: 0.11 }, { feature: "Chilled Water Flow (GPM)", phi: 0.08 }, { feature: "Supply Fan VFD Speed", phi: 0.05 }],
      diagnosis_summary: "AC Plant inside ideal thermodynamic & closed-loop stability manifold (COP 4.67, Residual 0.9%, Zero hunting).",
      expected_response: "Free-cooling economizer holds outdoor damper at 70% while chiller operates smoothly in unloaded VFD modulation."
    },
    {
      id: "ac_condenser_fouling",
      title: "Scenario 2: Extreme Summer + Chiller Condenser Fouling (36.0 °C)",
      climate: "TMY3 Summer Peak (36.0 °C OAT / 44% RH)",
      tariff_tier: "On-Peak Surge ($0.34 / kWh)",
      operating_state: "S4_DERATED",
      operating_state_label: "S4: Fault-Derated + Peak Cap",
      stability_status: "WATCH",
      severity: "Warning",
      kpis: { ac_power_kw: 62.8, baseline_ac_kw: 84.5, cooling_tons: 76.0, cop: 3.55, rated_cop: 4.95, chw_supply_c: 7.6, chw_return_c: 12.1, chw_delta_t_c: 4.5, energy_savings_pct: 18.4, pmv_variance: 0.026, physics_residual_pct: 25.2, piae_f1_pct: 93.8 },
      ac_matrix: [
        { metric: "Evaporator Leaving CHW Temp (CHWST)", value: "7.6 °C", expected: "6.5 – 8.0 °C", deviation: "+0.6 °C", status: "Normal" },
        { metric: "Chilled Water Loop ΔT (CHWRT − CHWST)", value: "4.5 °C", expected: "4.8 – 6.2 °C", deviation: "-0.3 °C", status: "Watch" },
        { metric: "Condenser Approach Temp (T_cond − T_cwr)", value: "5.7 °C", expected: "1.8 – 2.8 °C", deviation: "+3.4 °C", status: "Alarm" },
        { metric: "Compressor Discharge Superheat", value: "24.2 °C", expected: "12.0 – 18.0 °C", deviation: "+6.2 °C", status: "Alarm" },
        { metric: "Liquid Line Subcooling", value: "4.1 °C", expected: "5.0 – 7.5 °C", deviation: "-0.9 °C", status: "Watch" },
        { metric: "AHU-1 Supply Air Temp (SAT)", value: "13.9 °C", expected: "12.8 – 14.2 °C", deviation: "+0.4 °C", status: "Normal" },
        { metric: "Cooling Tower Fan VFD Speed", value: "98 %", expected: "60 – 90 %", deviation: "+8 % Saturated", status: "Watch" },
        { metric: "Condenser Saturated Pressure", value: "1348 kPa", expected: "950 – 1140 kPa", deviation: "+208 kPa", status: "Alarm" }
      ],
      stability: { damping_ratio: 0.64, settling_min: 14.0, cycles_per_hr: 1.8, hunting_pct: 5.4, lyapunov_margin_pct: 74.0, error_series_min: [0,5,10,15,20,25,30,40,50,60], chw_error_c: [0.95,0.58,-0.22,0.25,-0.08,0.11,0.03,0.02,0.01,0.01], valve_travel_pct: [68,76,71,75,73,74,74,74,74,74] },
      load_profile: { hours: ["06:00","08:00","10:00","12:00","14:00","16:00","18:00","20:00"], baseline_kw: [42,58,72,81,84.5,83,66,46], controlled_kw: [39,51,59,62.4,62.8,62.5,54,41], cap_kw: 65 },
      pmv_zones: [{ zone: "Z1 South", pmv: 0.27 }, { zone: "Z2 East", pmv: 0.18 }, { zone: "Z3 North", pmv: -0.02 }, { zone: "Z4 West", pmv: 0.24 }, { zone: "Z5 Core", pmv: 0.04 }],
      shap_attributions: [{ feature: "Condenser Approach ΔT", phi: 0.44 }, { feature: "Condenser Sat. Pressure", phi: 0.31 }, { feature: "Compressor kW / Ton", phi: 0.17 }, { feature: "Cooling Tower Fan VFD", phi: 0.08 }],
      diagnosis_summary: "Condenser tube scale increases head pressure (+208 kPa) & approach ΔT (+3.4 °C). MPC derates compressor FLA to hold AC draw under 65 kW cap.",
      expected_response: "At 36 °C OAT, clean condenser approach should stay <= 2.8 °C with COP >= 4.8. MPC resets CHWSP to 7.6 °C and boosts cooling tower airflow."
    },
    {
      id: "ac_ahu_stuck_damper",
      title: "Scenario 3: Humid Peak + AHU Outdoor Damper Stuck 90% Open",
      climate: "TMY3 Tropical Humid (34.5 °C OAT / 78% RH)",
      tariff_tier: "On-Peak ($0.34 / kWh)",
      operating_state: "S3_PEAK_SHED",
      operating_state_label: "S3: Peak Shedding + Coil Overload",
      stability_status: "WATCH",
      severity: "Warning",
      kpis: { ac_power_kw: 60.4, baseline_ac_kw: 79.2, cooling_tons: 72.5, cop: 4.21, rated_cop: 5.00, chw_supply_c: 6.4, chw_return_c: 12.9, chw_delta_t_c: 6.5, energy_savings_pct: 17.1, pmv_variance: 0.024, physics_residual_pct: 22.1, piae_f1_pct: 93.4 },
      ac_matrix: [
        { metric: "Evaporator Leaving CHW Temp (CHWST)", value: "6.4 °C", expected: "6.5 – 8.0 °C", deviation: "-0.1 °C", status: "Normal" },
        { metric: "Chilled Water Loop ΔT (CHWRT − CHWST)", value: "6.5 °C", expected: "4.8 – 6.2 °C", deviation: "+0.3 °C", status: "Watch" },
        { metric: "AHU Mixed Air Temp (MAT)", value: "31.2 °C", expected: "25.0 – 27.0 °C", deviation: "+4.8 °C", status: "Alarm" },
        { metric: "AHU Cooling Coil Valve (CCV)", value: "99 %", expected: "45 – 82 %", deviation: "Saturated", status: "Alarm" },
        { metric: "Outdoor Air Damper Feedback (OAD)", value: "90 % (Stuck)", expected: "15 – 25 % Min OA", deviation: "+65 % OA", status: "Alarm" },
        { metric: "AHU-1 Supply Air Temp (SAT)", value: "14.6 °C", expected: "12.8 – 14.2 °C", deviation: "+0.4 °C", status: "Watch" },
        { metric: "AHU-1 Supply Fan VFD Speed", value: "88 %", expected: "55 – 80 %", deviation: "+8 %", status: "Watch" },
        { metric: "Zone Relative Humidity Avg", value: "64 %", expected: "45 – 55 %", deviation: "+9 % RH", status: "Watch" }
      ],
      stability: { damping_ratio: 0.58, settling_min: 18.0, cycles_per_hr: 2.1, hunting_pct: 6.8, lyapunov_margin_pct: 71.0, error_series_min: [0,5,10,15,20,25,30,40,50,60], chw_error_c: [0.85,0.52,0.34,-0.18,0.21,-0.09,0.08,0.03,0.02,0.01], valve_travel_pct: [88,99,97,99,98,99,99,99,99,99] },
      load_profile: { hours: ["06:00","08:00","10:00","12:00","14:00","16:00","18:00","20:00"], baseline_kw: [44,59,70,77,79.2,78,66,48], controlled_kw: [41,52,58,60.1,60.4,60.0,53,43], cap_kw: 65 },
      pmv_zones: [{ zone: "Z1 South", pmv: 0.26 }, { zone: "Z2 East", pmv: 0.21 }, { zone: "Z3 North", pmv: 0.05 }, { zone: "Z4 West", pmv: 0.23 }, { zone: "Z5 Core", pmv: 0.03 }],
      shap_attributions: [{ feature: "Mixed Air Temp (MAT)", phi: 0.46 }, { feature: "Outdoor Damper Pos (OAD)", phi: 0.31 }, { feature: "Cooling Coil Valve (CCV)", phi: 0.16 }, { feature: "Space Latent Humidity", phi: 0.07 }],
      diagnosis_summary: "AHU Enthalpy Residual Violated (22.1%): Stuck 90% OAD ingests hot humid outdoor air, saturating cooling coil valve at 99%.",
      expected_response: "Minimum outdoor damper should hold at 20%, keeping MAT <= 26.5 °C and CCV around 68% open."
    },
    {
      id: "ac_refrigerant_hunting",
      title: "Scenario 4: Refrigerant Undercharge + EXV Hunting Instability",
      climate: "TMY3 Hot Dry (33.2 °C OAT / 28% RH)",
      tariff_tier: "Mid-Peak ($0.16 / kWh)",
      operating_state: "S4_DERATED",
      operating_state_label: "S4: Stability Watch (EXV Hunting)",
      stability_status: "UNSTABLE_WATCH",
      severity: "Critical",
      kpis: { ac_power_kw: 56.2, baseline_ac_kw: 68.0, cooling_tons: 58.0, cop: 3.63, rated_cop: 5.05, chw_supply_c: 8.4, chw_return_c: 11.8, chw_delta_t_c: 3.4, energy_savings_pct: 11.2, pmv_variance: 0.033, physics_residual_pct: 28.6, piae_f1_pct: 94.1 },
      ac_matrix: [
        { metric: "Evaporator Leaving CHW Temp (CHWST)", value: "8.4 °C", expected: "6.5 – 8.0 °C", deviation: "+0.9 °C", status: "Watch" },
        { metric: "Chilled Water Loop ΔT (CHWRT − CHWST)", value: "3.4 °C", expected: "4.8 – 6.2 °C", deviation: "-1.4 °C", status: "Alarm" },
        { metric: "Evaporator Suction Superheat", value: "13.6 °C", expected: "4.0 – 7.0 °C", deviation: "+6.6 °C", status: "Alarm" },
        { metric: "Liquid Line Subcooling", value: "1.3 °C", expected: "5.0 – 7.5 °C", deviation: "-3.7 °C", status: "Alarm" },
        { metric: "Electronic Expansion Valve (EXV) Swing", value: "±18.5 %", expected: "±3.0 %", deviation: "Oscillating", status: "Alarm" },
        { metric: "Evaporator Suction Pressure", value: "295 kPa", expected: "360 – 430 kPa", deviation: "-65 kPa", status: "Alarm" },
        { metric: "AHU-1 Supply Air Temp (SAT)", value: "15.1 °C", expected: "12.8 – 14.2 °C", deviation: "+0.9 °C", status: "Watch" },
        { metric: "Compressor Short-Cycle Rate", value: "5.2 / hr", expected: "<= 2.5 / hr", deviation: "2.1x High", status: "Alarm" }
      ],
      stability: { damping_ratio: 0.34, settling_min: 42.0, cycles_per_hr: 5.2, hunting_pct: 18.5, lyapunov_margin_pct: 46.0, error_series_min: [0,5,10,15,20,25,30,40,50,60], chw_error_c: [1.10,-0.75,0.88,-0.62,0.72,-0.49,0.56,-0.35,0.31,-0.22], valve_travel_pct: [45,82,39,79,43,76,46,72,50,68] },
      load_profile: { hours: ["06:00","08:00","10:00","12:00","14:00","16:00","18:00","20:00"], baseline_kw: [38,49,58,65,68,67,54,40], controlled_kw: [36,46,52,55,56.2,55.8,48,37], cap_kw: 65 },
      pmv_zones: [{ zone: "Z1 South", pmv: 0.34 }, { zone: "Z2 East", pmv: 0.25 }, { zone: "Z3 North", pmv: 0.08 }, { zone: "Z4 West", pmv: 0.29 }, { zone: "Z5 Core", pmv: 0.06 }],
      shap_attributions: [{ feature: "Suction Superheat (°C)", phi: 0.43 }, { feature: "Liquid Subcooling (°C)", phi: 0.28 }, { feature: "EXV Oscillation Index", phi: 0.19 }, { feature: "Suction Pressure (kPa)", phi: 0.10 }],
      diagnosis_summary: "Refrigerant loss (~18%) collapses subcooling to 1.3 °C and drives EXV loop hunting (±18.5% oscillation, ζ = 0.34). MPC slows valve integral gain to damp cycling.",
      expected_response: "Subcooling must stay 5.0–7.5 °C with damping ratio ζ >= 0.70 so EXV settles within 10 minutes without suction oscillation."
    },
    {
      id: "ac_lowflow_freeze_guard",
      title: "Scenario 5: Low Evaporator Water Flow + Freeze-Protection Guard",
      climate: "TMY3 Shoulder Cool (14.2 °C OAT / 65% RH)",
      tariff_tier: "Off-Peak ($0.11 / kWh)",
      operating_state: "S5_LOCKOUT_GUARD",
      operating_state_label: "S5: Freeze-Risk Derate / Interlock Guard",
      stability_status: "CRITICAL_GUARD",
      severity: "Critical",
      kpis: { ac_power_kw: 29.5, baseline_ac_kw: 44.0, cooling_tons: 34.0, cop: 4.05, rated_cop: 5.15, chw_supply_c: 3.8, chw_return_c: 12.2, chw_delta_t_c: 8.4, energy_savings_pct: 14.2, pmv_variance: 0.019, physics_residual_pct: 31.4, piae_f1_pct: 94.6 },
      ac_matrix: [
        { metric: "Evaporator Leaving CHW Temp (CHWST)", value: "3.8 °C", expected: "6.5 – 8.0 °C", deviation: "-2.7 °C (Freeze Risk)", status: "Alarm" },
        { metric: "Chilled Water Loop ΔT (CHWRT − CHWST)", value: "8.4 °C", expected: "4.8 – 6.2 °C", deviation: "+2.2 °C", status: "Alarm" },
        { metric: "Chilled Water Flow Rate (GPM)", value: "112 GPM", expected: "185 – 225 GPM", deviation: "-42 % Low Flow", status: "Alarm" },
        { metric: "Evaporator Suction Saturated Temp", value: "-0.4 °C", expected: "2.0 – 4.5 °C", deviation: "Sub-Zero Watch", status: "Alarm" },
        { metric: "Primary CHW Pump VFD Speed", value: "41 %", expected: "65 – 100 %", deviation: "Strainer Foul", status: "Watch" },
        { metric: "AHU-1 Supply Air Temp (SAT)", value: "12.1 °C", expected: "12.8 – 14.2 °C", deviation: "-0.7 °C", status: "Watch" },
        { metric: "Compressor Stage Load", value: "38 % Unloaded", expected: "45 – 75 %", deviation: "Interlock Limit", status: "Watch" },
        { metric: "Condenser Saturated Pressure", value: "810 kPa", expected: "800 – 960 kPa", deviation: "Nominal", status: "Normal" }
      ],
      stability: { damping_ratio: 0.48, settling_min: 24.0, cycles_per_hr: 3.6, hunting_pct: 11.2, lyapunov_margin_pct: 54.0, error_series_min: [0,5,10,15,20,25,30,40,50,60], chw_error_c: [-1.8,-2.4,-2.7,-1.9,-1.1,-0.6,-0.3,-0.1,0.0,0.0], valve_travel_pct: [60,48,35,32,34,38,40,41,41,41] },
      load_profile: { hours: ["06:00","08:00","10:00","12:00","14:00","16:00","18:00","20:00"], baseline_kw: [26,35,41,44,43,40,34,25], controlled_kw: [24,29,31,29.5,29.0,28.5,27,23], cap_kw: 65 },
      pmv_zones: [{ zone: "Z1 South", pmv: -0.18 }, { zone: "Z2 East", pmv: -0.21 }, { zone: "Z3 North", pmv: -0.28 }, { zone: "Z4 West", pmv: -0.19 }, { zone: "Z5 Core", pmv: -0.24 }],
      shap_attributions: [{ feature: "CHW Flow Rate (GPM)", phi: 0.49 }, { feature: "Evaporator Leaving Temp", phi: 0.29 }, { feature: "Chilled Water ΔT", phi: 0.14 }, { feature: "Pump Differential Press", phi: 0.08 }],
      diagnosis_summary: "Low CHW flow (112 GPM, likely clogged strainer) drives evaporator CHWST down to 3.8 °C. Freeze-protection governor unloads compressor & opens bypass.",
      expected_response: "Minimum 175 GPM flow must be maintained whenever compressor runs so CHWST stays >= 5.5 °C above freeze trip."
    }
  ],
  assets_lifecycle: [
    { id: "ac_chiller_01", name: "Centrifugal Chiller #1 (90-Ton VFD)", subsystem: "Vapor Compression Plant", operating_hours: 14200, rated_life_hours: 22000, health_pct: 78.6, rul_hours: 1420, color: "#0B192C", lifecycle_curve: [{hours:0,health:100},{hours:4000,health:97},{hours:8000,health:93},{hours:12000,health:86},{hours:14200,health:78.6},{hours:15620,health:60}] },
    { id: "ac_ahu_01", name: "AHU-1 Cooling Coil & Damper Box", subsystem: "Air Handling Unit", operating_hours: 11500, rated_life_hours: 20000, health_pct: 81.0, rul_hours: 1850, color: "#047857", lifecycle_curve: [{hours:0,health:100},{hours:4000,health:96},{hours:8000,health:90},{hours:11500,health:81.0},{hours:13350,health:60}] },
    { id: "ac_ct_01", name: "Cooling Tower & Condenser Pump Loop", subsystem: "Heat Rejection Loop", operating_hours: 13400, rated_life_hours: 20000, health_pct: 85.4, rul_hours: 2480, color: "#D97706", lifecycle_curve: [{hours:0,health:100},{hours:4000,health:97},{hours:8000,health:94},{hours:13400,health:85.4},{hours:15880,health:60}] },
    { id: "ac_vav_fleet", name: "VAV Zone Terminal Boxes (Zones 1–5)", subsystem: "Zone Air Distribution", operating_hours: 10800, rated_life_hours: 24000, health_pct: 92.2, rul_hours: 5600, color: "#1D4ED8", lifecycle_curve: [{hours:0,health:100},{hours:5000,health:98},{hours:10800,health:92.2},{hours:16400,health:60}] }
  ],
  expected_issues: [
    { id: "ac_iss_01", scenario_id: "ac_condenser_fouling", asset: "Centrifugal Chiller #1 Condenser", issue_title: "Condenser Tube Biofilm & Scale Fouling", severity: "Warning", rul_hours: 1420, physics_violation: "25.2% Heat Balance Residual (+3.4 °C Approach)", expected_impact: "COP drops 4.95 -> 3.55 (+14.5 kW Compressor Draw)", recommended_action: "Brush-clean condenser tubes during weekend window; maintain CT fan VFD override >= 85%." },
    { id: "ac_iss_02", scenario_id: "ac_refrigerant_hunting", asset: "Chiller EXV & Refrigerant Circuit", issue_title: "Refrigerant Undercharge & EXV Loop Hunting", severity: "Critical", rul_hours: 520, physics_violation: "28.6% Enthalpy Drift (Subcooling 1.3 °C, ζ = 0.34)", expected_impact: "±18.5% EXV Oscillation & 5.2 Compressor Starts/hr", recommended_action: "Perform electronic leak check on flare joints, recharge refrigerant to 6.0 °C subcooling, retune EXV PID." },
    { id: "ac_iss_03", scenario_id: "ac_lowflow_freeze_guard", asset: "Evaporator Pump & Strainer Loop", issue_title: "Low Chilled-Water Flow / Freeze Risk", severity: "Critical", rul_hours: 410, physics_violation: "31.4% Flow-Thermal Mismatch (ΔT = 8.4 °C, 112 GPM)", expected_impact: "CHWST drops to 3.8 °C risking evaporator tube freeze trip", recommended_action: "Flush Y-strainer basket, verify differential pressure switch, keep CHWSP >= 6.8 °C." },
    { id: "ac_iss_04", scenario_id: "ac_ahu_stuck_damper", asset: "AHU-1 Outdoor Damper Actuator", issue_title: "Outdoor Air Damper Seized at 90% Open", severity: "Warning", rul_hours: 1850, physics_violation: "22.1% Psychrometric Mixing Error (+4.8 °C MAT)", expected_impact: "Cooling coil saturates at 99% open; Zone RH rises to 64%", recommended_action: "Free damper linkage actuator & recalibrate 0–10 V position feedback." }
  ],
  override_logs: JSON.parse(localStorage.getItem("smm_ac_override_logs") || "[]")
};

if (SEED_DB.override_logs.length === 0) {
  SEED_DB.override_logs.push({
    id: "ac_log_init",
    scenario_id: "ac_condenser_fouling",
    asset: "Centrifugal Chiller #1 (CHW SP)",
    parameter: "CHW Supply Setpoint",
    value: 7.4,
    governor_status: "APPROVED (Inside 5.5–9.0 °C Envelope)",
    admin_email: "admin@iitm-smm.edu",
    timestamp: "2026-12-02T16:40:00Z"
  });
}

let isLiveFirebase = false;
let fbAuth = null;
let fbDb = null;
let fbFns = null;
let currentAdminUser = null;

let DB = { scenarios: [], assets_lifecycle: [], expected_issues: [], override_logs: [] };
let activeScenario = null;
let activeCollection = "scenarios";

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
      console.warn("Firebase init error, using Local Demo Mode:", err);
      activateLocalDemoMode();
    }
  } else {
    activateLocalDemoMode();
  }

  wireEvents();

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
      DB.scenarios = scnSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.ac_matrix);
      DB.assets_lifecycle = assetSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.id.startsWith("ac_"));
      DB.expected_issues = issSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(i => i.id.startsWith("ac_"));
      DB.override_logs = logSnap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.timestamp || "").localeCompare(a.timestamp || ""));

      if (DB.scenarios.length === 0) {
        document.getElementById("db-action-status").textContent =
          "Firestore connected, AC documents not seeded yet. Click 'Admin: Push AC Seed Data to Firestore'.";
        DB = JSON.parse(JSON.stringify(SEED_DB));
      }
    } catch (err) {
      document.getElementById("db-action-status").textContent = `Firestore Read Error: ${err.message}`;
      diagBanner.className = "alert-banner alert-crit";
      diagBanner.textContent = `Firestore Read Error (${err.message}) — displaying local AC fallback data.`;
      DB = JSON.parse(JSON.stringify(SEED_DB));
    }
  } else {
    DB = JSON.parse(JSON.stringify(SEED_DB));
  }

  populateScenarioDropdown();
  if (DB.scenarios.length > 0) {
    activeScenario = DB.scenarios.find(s => s.id === "ac_condenser_fouling") || DB.scenarios[0];
    scenarioSelect.value = activeScenario.id;
    renderAll();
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
        loginError.textContent = "Invalid credentials. Use admin@iitm-smm.edu / Admin@123.";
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
    statusEl.textContent = "Running in Local Demo Store. Serve via Firebase Hosting to push to Cloud Firestore.";
    return;
  }
  try {
    for (const colName of ["scenarios", "assets_lifecycle", "expected_issues"]) {
      for (const item of SEED_DB[colName]) {
        await fbFns.setDoc(fbFns.doc(fbDb, colName, item.id), item);
      }
    }
    statusEl.style.color = "#047857";
    statusEl.textContent = "AC scenarios, lifecycle assets & expected issues seeded to Cloud Firestore!";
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
  if (asset.includes("CHW")) { hint.textContent = "°C (Safe: 5.5–9.0)"; inp.value = "7.0"; }
  else if (asset.includes("SAT")) { hint.textContent = "°C (Safe: 12.0–17.0)"; inp.value = "13.5"; }
  else if (asset.includes("Tower")) { hint.textContent = "% Speed (Safe: 35–100)"; inp.value = "85"; }
  else { hint.textContent = "% FLA (Safe: 50–100)"; inp.value = "80"; }
}

async function handleOverrideSubmit(e) {
  e.preventDefault();
  if (!currentAdminUser) return;
  const asset = document.getElementById("ov-asset").value;
  const rawVal = parseFloat(document.getElementById("ov-value").value);
  const fb = document.getElementById("override-feedback");

  let min = 5.5, max = 9.0, param = "CHW Supply Setpoint";
  if (asset.includes("SAT")) { min = 12.0; max = 17.0; param = "AHU Supply Air SP"; }
  else if (asset.includes("Tower")) { min = 35; max = 100; param = "CT Fan VFD Speed %"; }
  else if (asset.includes("Demand")) { min = 50; max = 100; param = "Compressor FLA Cap %"; }

  const clamped = Math.min(max, Math.max(min, rawVal));
  const status = rawVal === clamped
    ? `APPROVED (Inside ${min}–${max} Envelope)`
    : `CLAMPED BY SAFETY GOVERNOR (${rawVal} -> ${clamped})`;

  const entry = {
    scenario_id: activeScenario ? activeScenario.id : "ac_condenser_fouling",
    asset, parameter: param, value: clamped, governor_status: status,
    admin_email: currentAdminUser.email, timestamp: new Date().toISOString()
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
    localStorage.setItem("smm_ac_override_logs", JSON.stringify(SEED_DB.override_logs.slice(0, 15)));
  }

  DB.override_logs.unshift(entry);
  fb.style.color = rawVal === clamped ? "#047857" : "#B45309";
  fb.textContent = `Logged to Firestore (override_logs): ${asset} = ${clamped} — ${status}`;
  renderOverrideLogs();
  renderFirestoreInspector();
}

function renderAll() {
  const s = activeScenario;
  if (!s) return;
  const k = s.kpis;
  scenarioMeta.textContent = `${s.climate} | ${s.tariff_tier}`;

  document.getElementById("kpi-power").textContent = `${k.ac_power_kw} kW`;
  document.getElementById("kpi-power-sub").textContent = `vs ${k.baseline_ac_kw} kW uncontrolled (${k.cooling_tons} RT)`;
  document.getElementById("kpi-cop").textContent = `${k.cop.toFixed(2)}`;
  const kwPerTon = (k.ac_power_kw / k.cooling_tons).toFixed(2);
  document.getElementById("kpi-cop-sub").textContent = `Rated: ${k.rated_cop.toFixed(2)} COP (${kwPerTon} kW/RT)`;
  document.getElementById("kpi-deltat").textContent = `${k.chw_delta_t_c.toFixed(1)} °C`;
  document.getElementById("kpi-deltat-sub").textContent = `Supply ${k.chw_supply_c}°C / Return ${k.chw_return_c}°C`;
  document.getElementById("kpi-state").textContent = s.stability_status;
  document.getElementById("kpi-stability-sub").textContent = `Margin: ${s.stability.lyapunov_margin_pct}% | ζ: ${s.stability.damping_ratio}`;
  document.getElementById("kpi-pmv").textContent = k.pmv_variance.toFixed(3);
  document.getElementById("kpi-residual-sub").textContent = `Physics Residual: ${k.physics_residual_pct}% (F1 ${k.piae_f1_pct}%)`;

  diagBanner.className = "alert-banner " + (s.severity === "Critical" ? "alert-crit" : s.severity === "Warning" ? "alert-warn" : "alert-ok");
  diagBanner.textContent = `${s.operating_state_label} — ${s.diagnosis_summary}`;

  document.getElementById("active-state-pill").textContent = `Active: ${s.operating_state_label}`;
  document.getElementById("stability-pill").textContent = `${s.stability_status} (Margin ${s.stability.lyapunov_margin_pct}%)`;
  document.getElementById("physics-residual-desc").textContent =
    `Physics Conservation Residual: ${k.physics_residual_pct}% | Top AC sensor attributions:`;

  renderAcMatrix(s.ac_matrix);
  renderLoadChart(s.load_profile);
  renderPmvChart(s.pmv_zones);
  renderStateMachine(s.operating_state);
  renderStabilityChart(s.stability);
  renderStatesTable(s.operating_state);
  renderStabilityCards(s.stability);
  renderAssetCards();
  renderExpectedCopChart(s);
  renderExpectedBehaviour(s);
  renderLifecycleChart();
  renderScenariosTable();
  renderShapChart(s.shap_attributions);
  renderIssuesTable();
  renderOverrideLogs();
  renderFirestoreInspector();
}

function renderAcMatrix(rows) {
  document.getElementById("ac-matrix-tbody").innerHTML = rows.map(r => `
    <tr>
      <td><b>${r.metric}</b></td>
      <td><b>${r.value}</b></td>
      <td>${r.expected}</td>
      <td>${r.deviation}</td>
      <td><span class="sev-pill sev-${r.status}">${r.status}</span></td>
    </tr>`).join("");
}

function renderLoadChart(lp) {
  const W = 540, H = 225, padL = 46, padR = 20, padT = 22, padB = 34;
  const cw = W - padL - padR, ch = H - padT - padB, maxY = 95;
  const xStep = cw / (lp.hours.length - 1);
  const yPos = v => padT + ch - (v / maxY) * ch;
  const basePts = lp.baseline_kw.map((v, i) => `${padL + i * xStep},${yPos(v)}`).join(" ");
  const ctrlPts = lp.controlled_kw.map((v, i) => `${padL + i * xStep},${yPos(v)}`).join(" ");
  const capY = yPos(lp.cap_kw);

  let grid = "";
  [0, 20, 40, 60, 80].forEach(val => {
    const y = yPos(val);
    grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#E2E8F0" stroke-dasharray="3,3"/>`;
    grid += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#475569">${val}</text>`;
  });
  const xLabels = lp.hours.map((hr, i) => `<text x="${padL + i * xStep}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#475569">${hr}</text>`).join("");

  document.getElementById("chart-load").innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%">
      ${grid}
      <line x1="${padL}" y1="${capY}" x2="${W - padR}" y2="${capY}" stroke="#B91C1C" stroke-width="1.6" stroke-dasharray="6,4"/>
      <text x="${W - padR - 4}" y="${capY - 5}" text-anchor="end" font-size="10" font-weight="bold" fill="#B91C1C">AC Peak Cap (${lp.cap_kw} kW)</text>
      <polyline fill="none" stroke="#94A3B8" stroke-width="2.2" stroke-dasharray="5,3" points="${basePts}"/>
      <polyline fill="none" stroke="#0B192C" stroke-width="3" points="${ctrlPts}"/>
      ${lp.controlled_kw.map((v, i) => `<circle cx="${padL + i * xStep}" cy="${yPos(v)}" r="3.5" fill="#047857"/>`).join("")}
      ${xLabels}
      <rect x="${padL + 10}" y="4" width="12" height="3" fill="#94A3B8"/><text x="${padL + 26}" y="9" font-size="10" fill="#334155">Uncontrolled AC</text>
      <rect x="${padL + 135}" y="4" width="12" height="3" fill="#0B192C"/><text x="${padL + 151}" y="9" font-size="10" font-weight="bold" fill="#0B192C">MPC AC Control</text>
    </svg>`;
}

function renderPmvChart(zones) {
  const W = 540, H = 200, padL = 44, padR = 20, padT = 18, padB = 34;
  const cw = W - padL - padR, ch = H - padT - padB, midY = padT + ch / 2, scaleY = (ch / 2) / 0.55;
  const barW = 48, step = cw / zones.length;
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
      <text x="${W - padR}" y="${padT + 10}" text-anchor="end" font-size="9.5" fill="#047857" font-weight="bold">Target Comfort Band (|PMV| <= 0.30)</text>
      ${bars}
    </svg>`;
}

function renderStateMachine(activeId) {
  const coords = [
    { id: "S0_STANDBY", title: "S0: Standby", sub: "Night Setback", x: 18, y: 20 },
    { id: "S1_ECONOMIZER", title: "S1: Economizer", sub: "Free Cooling", x: 192, y: 20 },
    { id: "S2_NOMINAL", title: "S2: Nominal", sub: "Standard Chiller", x: 366, y: 20 },
    { id: "S3_PEAK_SHED", title: "S3: Peak Shed", sub: "Tariff Demand Cap", x: 18, y: 120 },
    { id: "S4_DERATED", title: "S4: Derated", sub: "Fault / Stability", x: 192, y: 120 },
    { id: "S5_LOCKOUT_GUARD", title: "S5: Safety Guard", sub: "Freeze / Flow Trip", x: 366, y: 120 }
  ];
  const w = 152, h = 68;
  const arrows = `
    <line x1="170" y1="54" x2="192" y2="54" stroke="#64748B" stroke-width="2"/>
    <line x1="344" y1="54" x2="366" y2="54" stroke="#64748B" stroke-width="2"/>
    <line x1="442" y1="88" x2="94" y2="120" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="4,3"/>
    <line x1="170" y1="154" x2="192" y2="154" stroke="#64748B" stroke-width="2"/>
    <line x1="344" y1="154" x2="366" y2="154" stroke="#B91C1C" stroke-width="2"/>`;
  const nodes = coords.map(n => {
    const isAct = n.id === activeId;
    const fill = isAct ? "#0B192C" : "#F8FAFC";
    const stroke = isAct ? "#D4AF37" : "#94A3B8";
    const txt = isAct ? "#FFFFFF" : "#0F172A";
    const subCol = isAct ? "#FDE68A" : "#475569";
    return `
      <rect x="${n.x}" y="${n.y}" width="${w}" height="${h}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${isAct ? 3 : 1.5}"/>
      <text x="${n.x + w/2}" y="${n.y + 28}" text-anchor="middle" font-size="12" font-weight="bold" fill="${txt}">${n.title}</text>
      <text x="${n.x + w/2}" y="${n.y + 47}" text-anchor="middle" font-size="10.5" fill="${subCol}">${isAct ? "● ACTIVE STATE" : n.sub}</text>`;
  }).join("");
  document.getElementById("chart-state-machine").innerHTML = `<svg viewBox="0 0 536 210" width="100%">${arrows}${nodes}</svg>`;
}

function renderStabilityChart(st) {
  const W = 540, H = 210, padL = 46, padR = 44, padT = 22, padB = 34;
  const cw = W - padL - padR, ch = H - padT - padB;
  const xStep = cw / (st.error_series_min.length - 1);
  const yErr = v => padT + ch / 2 - (v / 3.0) * (ch / 2);
  const yVal = p => padT + ch - (p / 105) * ch;

  const errPts = st.chw_error_c.map((v, i) => `${padL + i * xStep},${yErr(v)}`).join(" ");
  const valPts = st.valve_travel_pct.map((v, i) => `${padL + i * xStep},${yVal(v)}`).join(" ");
  const midY = yErr(0);

  document.getElementById("chart-stability").innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%">
      <rect x="${padL}" y="${yErr(0.5)}" width="${cw}" height="${yErr(-0.5) - yErr(0.5)}" fill="#ECFDF5" opacity="0.8"/>
      <line x1="${padL}" y1="${midY}" x2="${W - padR}" y2="${midY}" stroke="#94A3B8" stroke-dasharray="3,3"/>
      <text x="${padL - 6}" y="${midY + 4}" text-anchor="end" font-size="10" fill="#475569">0°C</text>
      <text x="${padL - 6}" y="${padT + 8}" text-anchor="end" font-size="10" fill="#475569">+3°C</text>
      <text x="${padL - 6}" y="${padT + ch}" text-anchor="end" font-size="10" fill="#475569">-3°C</text>
      <polyline fill="none" stroke="#D97706" stroke-width="2" stroke-dasharray="4,3" points="${valPts}"/>
      <polyline fill="none" stroke="#0B192C" stroke-width="2.8" points="${errPts}"/>
      ${st.error_series_min.map((m, i) => `<text x="${padL + i * xStep}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#475569">${m}m</text>`).join("")}
      <rect x="${padL + 8}" y="4" width="12" height="3" fill="#0B192C"/><text x="${padL + 24}" y="9" font-size="10" font-weight="bold" fill="#0B192C">CHW Temp Error (°C)</text>
      <rect x="${padL + 150}" y="4" width="12" height="3" fill="#D97706"/><text x="${padL + 166}" y="9" font-size="10" fill="#B45309">EXV / Coil Valve Travel (%)</text>
    </svg>`;
}

function renderStatesTable(activeId) {
  document.getElementById("states-tbody").innerHTML = AC_OPERATING_STATES.map(st => {
    const isAct = st.id === activeId;
    return `
      <tr class="${isAct ? "selected-row" : ""}">
        <td><b>${st.label}</b></td>
        <td>${st.trigger}</td>
        <td>${st.action}</td>
        <td>${st.band}</td>
        <td><span class="sev-pill ${isAct ? "sev-Active" : "sev-Standby"}">${isAct ? "ACTIVE" : "ARMED"}</span></td>
      </tr>`;
  }).join("");
}

function renderStabilityCards(st) {
  const items = [
    { label: "Damping Ratio (ζ)", val: st.damping_ratio.toFixed(2), note: st.damping_ratio >= 0.7 ? "Well-Damped (>= 0.70)" : "Under-Damped Oscillation" },
    { label: "Settling Time", val: `${st.settling_min} min`, note: "Target <= 12 min" },
    { label: "Compressor Cycling", val: `${st.cycles_per_hr} / hr`, note: "Limit <= 2.5 starts/hr" },
    { label: "Valve Hunting Swing", val: `±${st.hunting_pct}%`, note: "Lyapunov Margin: " + st.lyapunov_margin_pct + "%" }
  ];
  document.getElementById("stability-cards").innerHTML = items.map(i => `
    <div class="asset-card">
      <h3>${i.label}: ${i.val}</h3>
      <p>${i.note}</p>
    </div>`).join("");
}

function renderAssetCards() {
  document.getElementById("asset-cards").innerHTML = DB.assets_lifecycle.map(a => `
    <div class="asset-card" style="border-left-color: ${a.color || '#0B192C'};">
      <h3>${a.name}</h3>
      <p><b>Health:</b> ${a.health_pct}% &nbsp;|&nbsp; <b>RUL:</b> ${a.rul_hours} hrs</p>
      <p><b>Hours:</b> ${Number(a.operating_hours).toLocaleString()} / ${Number(a.rated_life_hours).toLocaleString()}</p>
    </div>`).join("");
}

function renderExpectedCopChart(s) {
  const W = 540, H = 220, padL = 46, padR = 20, padT = 20, padB = 34;
  const cw = W - padL - padR, ch = H - padT - padB;
  const temps = [15, 20, 25, 30, 35, 40];
  const idealCop = [5.35, 5.15, 4.95, 4.78, 4.60, 4.38];
  const xPos = t => padL + ((t - 12) / 30) * cw;
  const yPos = c => padT + ch - ((c - 3.0) / 2.6) * ch;
  const curvePts = temps.map((t, i) => `${xPos(t)},${yPos(idealCop[i])}`).join(" ");

  const oatMatch = s.climate.match(/([0-9]+\.[0-9]+)\s*°C/);
  const curOat = oatMatch ? parseFloat(oatMatch[1]) : 28.0;
  const curCop = s.kpis.cop;
  const dotCol = Math.abs(s.kpis.rated_cop - curCop) > 0.7 ? "#B91C1C" : "#047857";

  document.getElementById("chart-expected-cop").innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%">
      ${[3.5, 4.0, 4.5, 5.0, 5.5].map(c => `<line x1="${padL}" y1="${yPos(c)}" x2="${W - padR}" y2="${yPos(c)}" stroke="#E2E8F0" stroke-dasharray="3,3"/><text x="${padL - 6}" y="${yPos(c) + 4}" text-anchor="end" font-size="10" fill="#475569">${c.toFixed(1)}</text>`).join("")}
      ${temps.map(t => `<text x="${xPos(t)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#475569">${t}°C</text>`).join("")}
      <polyline fill="none" stroke="#047857" stroke-width="2.6" stroke-dasharray="6,3" points="${curvePts}"/>
      <circle cx="${xPos(curOat)}" cy="${yPos(curCop)}" r="6.5" fill="${dotCol}" stroke="#FFFFFF" stroke-width="2"/>
      <text x="${curOat > 28 ? xPos(curOat) - 10 : xPos(curOat) + 10}" y="${yPos(curCop) + 4}" text-anchor="${curOat > 28 ? 'end' : 'start'}" font-size="10.5" font-weight="bold" fill="${dotCol}">Measured (${curOat}°C, COP ${curCop.toFixed(2)})</text>
      <text x="${W - padR}" y="${padT + 10}" text-anchor="end" font-size="10" font-weight="bold" fill="#047857">--- Expected Clean-Plant COP Curve</text>
    </svg>`;
}

function renderExpectedBehaviour(s) {
  document.getElementById("expected-narrative").innerHTML = `
    <b>Active Scenario Expected Envelope (${s.climate}):</b><br/>
    ${s.expected_response}<br/><br/>
    <b>Current Measured vs Rated:</b> Plant COP <b>${s.kpis.cop.toFixed(2)}</b> vs Expected Rated <b>${s.kpis.rated_cop.toFixed(2)}</b> | CHW &Delta;T <b>${s.kpis.chw_delta_t_c.toFixed(1)} °C</b> (Nominal 4.8–6.2 °C).`;

  document.getElementById("expected-behaviour-tbody").innerHTML = EXPECTED_BEHAVIOUR_MATRIX.map(b => `
    <tr>
      <td><b>${b.component}</b></td>
      <td>${b.nominal}</td>
      <td><code>${b.law}</code></td>
      <td>${b.envelope}</td>
      <td>${b.signature}</td>
    </tr>`).join("");
}

function renderLifecycleChart() {
  const W = 540, H = 175, padL = 44, padR = 20, padT = 18, padB = 30;
  const cw = W - padL - padR, ch = H - padT - padB;
  const xPos = h => padL + (h / 24000) * cw;
  const yPos = hp => padT + ch - ((hp - 40) / 65) * ch;
  const lines = DB.assets_lifecycle.map(a => {
    const pts = (a.lifecycle_curve || []).map(pt => {
      const h = Array.isArray(pt) ? pt[0] : pt.hours;
      const hp = Array.isArray(pt) ? pt[1] : pt.health;
      return `${xPos(h)},${yPos(hp)}`;
    }).join(" ");
    return `<polyline fill="none" stroke="${a.color || '#0B192C'}" stroke-width="2.4" points="${pts}"/>`;
  }).join("");
  const eolY = yPos(60);
  document.getElementById("chart-lifecycle").innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%">
      <line x1="${padL}" y1="${eolY}" x2="${W - padR}" y2="${eolY}" stroke="#B91C1C" stroke-dasharray="5,4" stroke-width="1.5"/>
      <text x="${W - padR}" y="${eolY - 5}" text-anchor="end" font-size="9.5" font-weight="bold" fill="#B91C1C">60% Service Threshold</text>
      ${[60, 80, 100].map(v => `<text x="${padL - 6}" y="${yPos(v) + 4}" text-anchor="end" font-size="10" fill="#475569">${v}%</text>`).join("")}
      ${[0, 6000, 12000, 18000, 24000].map(h => `<text x="${xPos(h)}" y="${H - 8}" text-anchor="middle" font-size="9.5" fill="#475569">${h/1000}k h</text>`).join("")}
      ${lines}
    </svg>`;
}

function renderScenariosTable() {
  const tbody = document.getElementById("scenarios-tbody");
  tbody.innerHTML = DB.scenarios.map(s => {
    const isSel = activeScenario && s.id === activeScenario.id;
    return `
      <tr class="clickable-row ${isSel ? "selected-row" : ""}" data-scn="${s.id}">
        <td><b>${s.title}</b></td>
        <td>${s.climate}<br/><small>${s.tariff_tier}</small></td>
        <td>${s.operating_state_label}</td>
        <td><b>${s.kpis.ac_power_kw} kW</b> / COP ${s.kpis.cop.toFixed(2)}</td>
        <td>${s.kpis.chw_delta_t_c.toFixed(1)} °C</td>
        <td>${s.kpis.physics_residual_pct}%</td>
        <td><span class="sev-pill sev-${s.severity}">${s.severity}</span></td>
      </tr>`;
  }).join("");
  tbody.querySelectorAll("tr[data-scn]").forEach(row => {
    row.addEventListener("click", () => {
      activeScenario = DB.scenarios.find(x => x.id === row.dataset.scn);
      scenarioSelect.value = activeScenario.id;
      renderAll();
    });
  });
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

function renderIssuesTable() {
  document.getElementById("issues-tbody").innerHTML = DB.expected_issues.map(iss => `
    <tr>
      <td><b>${iss.asset}</b></td>
      <td>${iss.issue_title}<br/><small>${iss.physics_violation}</small></td>
      <td><span class="sev-pill sev-${iss.severity}">${iss.severity}</span></td>
      <td><b>${iss.rul_hours} h</b></td>
      <td>${iss.expected_impact}<br/><small>${iss.recommended_action}</small></td>
    </tr>`).join("");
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

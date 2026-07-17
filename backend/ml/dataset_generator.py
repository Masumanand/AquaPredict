import numpy as np
import pandas as pd
import random
import os
from datetime import datetime, timedelta

def generate_full_digital_twin_dataset(num_samples=15000):
    print(f"Generating {num_samples} records for full Digital Twin ML suite...")
    
    data = []
    
    # Base configuration for Bengaluru sources
    sources = [
        {'id': 'src-1', 'type': 'river', 'base_wqi': 60},
        {'id': 'src-2', 'type': 'treatment', 'base_wqi': 95},
        {'id': 'src-3', 'type': 'well', 'base_wqi': 90},
        {'id': 'src-4', 'type': 'lake', 'base_wqi': 55},
        {'id': 'src-5', 'type': 'canal', 'base_wqi': 75},
        {'id': 'src-6', 'type': 'rain', 'base_wqi': 80},
    ]

    for i in range(num_samples):
        src = random.choice(sources)
        
        # ── 1. Core Physicochemical (Features) ───────────────────────────────
        # Add random noise and seasonal factors
        day_of_year = random.randint(0, 365)
        seasonal_factor = 0.5 * np.sin(2 * np.pi * day_of_year / 365)
        
        # Base distributions per type
        if src['type'] == 'river':
            ph = np.random.normal(7.1, 0.4)
            turbidity = np.random.normal(12.0, 5.0)
            tds = np.random.normal(450, 100)
            do2 = np.random.normal(6.5, 1.5)
            temp = np.random.normal(24.0, 3.0)
            chlorine = np.random.normal(0.4, 0.2)
            conductivity = np.random.normal(700, 150)
            hardness = np.random.normal(200, 50)
        elif src['type'] == 'treatment':
            ph = np.random.normal(7.2, 0.1)
            turbidity = np.random.normal(0.8, 0.3)
            tds = np.random.normal(150, 30)
            do2 = np.random.normal(9.0, 0.5)
            temp = np.random.normal(21.0, 1.0)
            chlorine = np.random.normal(2.0, 0.5)
            conductivity = np.random.normal(250, 50)
            hardness = np.random.normal(100, 20)
        else: # Generic safe-ish water
            ph = np.random.normal(7.0, 0.3)
            turbidity = np.random.normal(3.0, 1.0)
            tds = np.random.normal(300, 50)
            do2 = np.random.normal(8.0, 1.0)
            temp = np.random.normal(23.0, 2.0)
            chlorine = np.random.normal(1.0, 0.4)
            conductivity = np.random.normal(400, 80)
            hardness = np.random.normal(150, 30)

        # ── 2. Anomalies & Pollution (Targets) ────────────────────────────────
        is_anomaly = random.random() < 0.12
        pollution_type = 'None'   # FIX Bug 2: use string "None" not Python None
        if is_anomaly:
            atype = random.choice(['Industrial', 'Sewage', 'Agricultural', 'Chemical'])
            pollution_type = atype
            if atype == 'Industrial':
                ph -= 1.5; tds += 400; conductivity += 500; do2 -= 2.0
            elif atype == 'Sewage':
                turbidity += 15; do2 -= 4.0; chlorine = 0.05; tds += 200
            elif atype == 'Agricultural':
                turbidity += 8; hardness += 150; tds += 100
            elif atype == 'Chemical':
                ph += 2.5; tds += 600; conductivity += 800

        # ── 3. Environmental & Context (Features) ────────────────────────────
        rainfall = np.random.exponential(5.0) if random.random() < 0.3 else 0
        humidity = np.random.uniform(40, 95)
        pop_density = np.random.uniform(1000, 15000)
        demand = np.random.normal(5000, 1000)
        supply = np.random.normal(5500, 800)
        
        # ── 4. Derived Targets ───────────────────────────────────────────────
        
        # ─── FIX Bug 1: Recalibrated WQI formula ────────────────────────────
        # Each sub-index scored 0-100, then weighted. WHO/EPA-inspired ranges.
        #   pH: ideal 6.5–8.5, severe <5.5 or >9.5
        #   Turbidity: ideal <1 NTU, bad >10
        #   TDS: ideal <300, bad >1000
        #   DO: ideal >8, bad <4
        #   Chlorine: ideal 0.5–2.5, bad <0.1 or >4.0
        
        # pH sub-index (0-100): best at 7.0-7.5
        if 6.5 <= ph <= 8.5:
            ph_score = 100 - (abs(ph - 7.0) / 1.5) * 30
        elif 5.5 <= ph < 6.5 or 8.5 < ph <= 9.5:
            ph_score = max(0, 40 - abs(ph - 7.0) * 10)
        else:
            ph_score = 0
        
        # Turbidity sub-index (0-100): best at 0
        if turbidity <= 1.0:
            turb_score = 100
        elif turbidity <= 5.0:
            turb_score = 100 - (turbidity - 1.0) * 10
        elif turbidity <= 15.0:
            turb_score = 60 - (turbidity - 5.0) * 4
        else:
            turb_score = max(0, 20 - (turbidity - 15.0) * 2)
        
        # TDS sub-index (0-100): best at <150
        if tds <= 150:
            tds_score = 100
        elif tds <= 500:
            tds_score = 100 - (tds - 150) * (40 / 350)
        elif tds <= 1000:
            tds_score = 60 - (tds - 500) * (50 / 500)
        else:
            tds_score = max(0, 10 - (tds - 1000) * 0.01)
        
        # DO sub-index (0-100): best at >8.0
        if do2 >= 8.0:
            do_score = 100
        elif do2 >= 6.0:
            do_score = 100 - (8.0 - do2) * 20
        elif do2 >= 4.0:
            do_score = 60 - (6.0 - do2) * 25
        else:
            do_score = max(0, 10 - (4.0 - do2) * 5)
        
        # Chlorine sub-index (0-100): best at 0.5–2.5
        if 0.5 <= chlorine <= 2.5:
            cl_score = 100
        elif 0.2 <= chlorine < 0.5:
            cl_score = 70
        elif 2.5 < chlorine <= 4.0:
            cl_score = 60
        elif chlorine < 0.1:
            cl_score = 30
        else:
            cl_score = max(0, 20 - abs(chlorine - 1.5) * 5)
        
        # Weighted WQI (weights sum to 1.0)
        wqi = (
            ph_score * 0.20 +
            turb_score * 0.25 +
            tds_score * 0.20 +
            do_score * 0.25 +
            cl_score * 0.10
        )
        wqi = max(0, min(100, wqi))
        
        # ─── Short-term Risk (Regression 0-100) ─────────────────────────────
        # Inversely correlated with WQI, boosted by rainfall
        rainfall_boost = min(25, rainfall * 0.8) if rainfall > 5 else 0
        risk_24h = max(0, min(100, (100 - wqi) * 0.85 + rainfall_boost + random.gauss(0, 3)))
        
        # ─── Health Risk (Classification) ────────────────────────────────────
        # FIX Bug 1: adjusted thresholds for better class balance
        health_risk = 'Safe'
        if wqi < 30:
            health_risk = 'Critical'
        elif wqi < 55:
            health_risk = 'High'
        elif wqi < 75:
            health_risk = 'Moderate'
        
        # Disease Prediction (Multi-label proxy)
        disease_stomach = 1 if turbidity > 10 or do2 < 4 else 0
        disease_skin = 1 if ph < 6.0 or ph > 9.0 or chlorine > 4.0 else 0
        disease_organ = 1 if tds > 1000 or hardness > 500 else 0
        
        # ─── FIX Bug 3: Rescaled outbreak risk formula ──────────────────────
        # Much gentler formula so values spread across 0-100
        base_health_risk_score = {'Safe': 0, 'Moderate': 15, 'High': 35, 'Critical': 55}
        pop_factor = (pop_density / 15000) * 20  # 0-20 contribution
        wqi_factor = (100 - wqi) * 0.15          # 0-15 contribution  
        complaint_noise = random.gauss(0, 5)
        outbreak_risk = max(0, min(100,
            base_health_risk_score[health_risk] + pop_factor + wqi_factor + complaint_noise
        ))
        
        # Scarcity Index (0-100)
        scarcity_index = max(0, min(100, (demand/supply)*50 + (100-wqi)*0.2))
        
        # ─── FIX Bug 4: Continuous degradation rate ─────────────────────────
        # Base rate depends on source type, with continuous noise
        if src['type'] in ['river', 'lake']:
            base_deg = -0.08 + random.gauss(0, 0.03)
        elif src['type'] == 'treatment':
            base_deg = 0.02 + random.gauss(0, 0.01)
        else:
            base_deg = 0.0 + random.gauss(0, 0.02)
        
        # Anomalies accelerate degradation
        if is_anomaly:
            base_deg -= abs(random.gauss(0.3, 0.15))
        
        # WQI influences: poor water degrades faster
        wqi_effect = -(100 - wqi) * 0.002
        degradation_rate = base_deg + wqi_effect

        # Geo Spread Risk
        dist_to_hazard = np.random.uniform(0.5, 10.0)
        spread_prob = max(0, min(100, 100 - dist_to_hazard * 15 - (wqi/2)))

        # ── 5. Forecasting Targets (Shifted values) ─────────────────────────
        # In a real scenario, we'd use historical windows. For synthetic data,
        # we'll just simulate a trend + noise for the next 24h.
        next_ph = ph + (random.random() - 0.5) * 0.2
        next_turbidity = turbidity + (random.random() - 0.5) * 2.0
        next_tds = tds + (random.random() - 0.5) * 20.0
        next_do2 = do2 + (random.random() - 0.5) * 0.5

        data.append({
            'timestamp': (datetime.now() - timedelta(minutes=i*15)).isoformat(),
            'source_id': src['id'],
            'source_type': src['type'],
            'ph': round(ph, 3),
            'turbidity': round(max(0, turbidity), 3),
            'tds': round(max(0, tds), 3),
            'do2': round(max(0, do2), 3),
            'temp': round(temp, 3),
            'chlorine': round(max(0, chlorine), 3),
            'conductivity': round(max(0, conductivity), 3),
            'hardness': round(max(0, hardness), 3),
            'rainfall': round(max(0, rainfall), 3),
            'humidity': round(humidity, 3),
            'pop_density': round(pop_density, 3),
            'demand': round(demand, 3),
            'supply': round(supply, 3),
            'wqi': round(wqi, 2),
            'risk_24h': round(risk_24h, 2),
            'health_risk': health_risk,
            'disease_stomach': disease_stomach,
            'disease_skin': disease_skin,
            'disease_organ': disease_organ,
            'scarcity_index': round(scarcity_index, 2),
            'outbreak_risk': round(outbreak_risk, 2),
            'degradation_rate': round(degradation_rate, 4),
            'spread_prob': round(spread_prob, 2),
            'is_anomaly': int(is_anomaly),
            'pollution_type': pollution_type,
            'next_ph': round(next_ph, 3),
            'next_turbidity': round(max(0, next_turbidity), 3),
            'next_tds': round(max(0, next_tds), 3),
            'next_do2': round(max(0, next_do2), 3),
        })

    df = pd.DataFrame(data)
    # Reverse to keep chronological order if needed, but for training it doesn't matter much
    df = df.iloc[::-1].reset_index(drop=True)
    
    save_path = os.path.join(os.path.dirname(__file__), 'digital_twin_master_dataset.csv')
    df.to_csv(save_path, index=False)
    print(f"Master dataset saved to: {save_path}")
    return df

if __name__ == "__main__":
    generate_full_digital_twin_dataset(20000) # Increased sample size for better accuracy

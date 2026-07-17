"""
AquaPredict — Simulation Engine
=================================
Generates realistic sensor readings with:
  - Gaussian noise per tick
  - Gradual sensor drift (monotonic degradation over 10+ ticks)
  - Sudden contamination spikes (large delta over 1–2 ticks)
  - Per-source base profiles
  - SQLite persistence (SensorReading + HistoricalData)
"""

import threading
import time
import random
import datetime
import logging

logger = logging.getLogger("aquapredict.simulation")

# Late-import session factory to avoid circular imports at module load time
def _get_session():
    from backend.database.session import SessionLocal
    return SessionLocal()

from backend.models_sqlite import SensorReading, HistoricalData

SOURCES = [
    {"id": "src-1", "name": "Vrishabhavathi River",   "type": "Surface Water"},
    {"id": "src-2", "name": "TK Halli Treatment Plant",  "type": "Processed Water"},
    {"id": "src-3", "name": "Whitefield Groundwater",     "type": "Groundwater"},
    {"id": "src-4", "name": "Bellandur Lake",         "type": "Lake Water"},
    {"id": "src-5", "name": "Cauvery Stage IV Plant",      "type": "Processed Water"},
    {"id": "src-6", "name": "Peenya Industrial Drain",  "type": "Waste Effluent"},
]

# WHO/EPA safe ranges used for clamping
SAFE_RANGES = {
    "ph":               {"min": 6.5,  "max": 8.5},
    "turbidity":        {"min": 0.0,  "max": 5.0},
    "tds":              {"min": 0.0,  "max": 500.0},
    "dissolved_oxygen": {"min": 6.0,  "max": 14.0},
    "temperature":      {"min": 10.0, "max": 30.0},
    "chlorine":         {"min": 0.2,  "max": 4.0},
}

# Base values per source type
BASE_VALUES = {
    "src-1": {"ph": 7.1, "turbidity": 8.0,  "tds": 380, "dissolved_oxygen": 7.0,  "temperature": 24, "chlorine": 0.3, "conductivity": 680, "hardness": 220, "rainfall": 0.0, "humidity": 65},
    "src-2": {"ph": 7.2, "turbidity": 0.8,  "tds": 180, "dissolved_oxygen": 9.0,  "temperature": 21, "chlorine": 2.0, "conductivity": 300, "hardness": 120, "rainfall": 0.0, "humidity": 55},
    "src-3": {"ph": 7.6, "turbidity": 1.5,  "tds": 310, "dissolved_oxygen": 6.5,  "temperature": 20, "chlorine": 0.1, "conductivity": 500, "hardness": 250, "rainfall": 0.0, "humidity": 60},
    "src-4": {"ph": 7.4, "turbidity": 3.0,  "tds": 280, "dissolved_oxygen": 8.5,  "temperature": 22, "chlorine": 0.5, "conductivity": 450, "hardness": 180, "rainfall": 0.0, "humidity": 70},
    "src-5": {"ph": 7.2, "turbidity": 0.6,  "tds": 160, "dissolved_oxygen": 9.2,  "temperature": 21, "chlorine": 2.2, "conductivity": 280, "hardness": 110, "rainfall": 0.0, "humidity": 58},
    "src-6": {"ph": 6.8, "turbidity": 18.0, "tds": 620, "dissolved_oxygen": 4.5,  "temperature": 26, "chlorine": 0.0, "conductivity": 950, "hardness": 320, "rainfall": 0.0, "humidity": 75},
}

# Noise magnitude per parameter (normal operation)
NOISE = {
    "ph": 0.05, "turbidity": 0.15, "tds": 4.0,
    "dissolved_oxygen": 0.08, "temperature": 0.1, "chlorine": 0.05,
    "conductivity": 5.0, "hardness": 2.0, "rainfall": 0.01, "humidity": 0.5,
}


class SimulationEngine:
    def __init__(self):
        self.is_running = False
        self.thread = None
        self.cache: dict = {}

        # Drift state per source: tracks direction and remaining ticks
        self._drift_state: dict = {}

        # Initialise cache from base values
        for src in SOURCES:
            sid = src["id"]
            base = BASE_VALUES[sid]
            self.cache[sid] = {k: v + random.uniform(-0.1, 0.1) for k, v in base.items()}
            self._drift_state[sid] = {"active": False, "ticks_left": 0, "direction": {}}

    # ── Lifecycle ─────────────────────────────────────────────────────────────

    def start(self):
        if not self.is_running:
            self.is_running = True
            self.thread = threading.Thread(target=self._run_loop, daemon=True)
            self.thread.start()
            print("Simulation Engine started.")

    def stop(self):
        self.is_running = False
        if self.thread:
            self.thread.join(timeout=10)
            print("Simulation Engine stopped.")

    # ── Noise & Anomaly Helpers ───────────────────────────────────────────────

    def _clamp(self, val: float, param: str) -> float:
        r = SAFE_RANGES.get(param, {"min": 0, "max": 9999})
        return max(r["min"] * 0.5, min(r["max"] * 2.0, val))

    def _apply_noise(self, val: float, param: str) -> float:
        return val + random.gauss(0, NOISE.get(param, 0.1))

    def _inject_contamination_spike(self, cache: dict, src_id: str):
        """Sudden large delta on turbidity, TDS, and pH — mimics effluent dump."""
        print(f"  [SIM] Contamination spike injected -> {src_id}")
        cache["turbidity"] += random.uniform(8.0, 20.0)
        cache["tds"]       += random.uniform(100, 300)
        cache["ph"]        += random.choice([-1, 1]) * random.uniform(0.8, 1.5)
        cache["dissolved_oxygen"] -= random.uniform(1.5, 3.0)

    def _start_drift(self, src_id: str):
        """Begin a gradual monotonic drift on a random parameter."""
        param = random.choice(["ph", "turbidity", "dissolved_oxygen"])
        direction = random.choice([-1, 1])
        ticks = random.randint(10, 20)
        self._drift_state[src_id] = {
            "active": True,
            "ticks_left": ticks,
            "param": param,
            "direction": direction,
            "step": NOISE.get(param, 0.05) * 1.5,
        }
        print(f"  [SIM] Sensor drift started -> {src_id} | param={param} dir={direction:+d} ticks={ticks}")

    def _apply_drift(self, cache: dict, src_id: str):
        state = self._drift_state[src_id]
        if not state["active"]:
            return
        param = state["param"]
        cache[param] += state["direction"] * state["step"]
        state["ticks_left"] -= 1
        if state["ticks_left"] <= 0:
            state["active"] = False
            print(f"  [SIM] Sensor drift ended -> {src_id}")

    # ── Main Loop ─────────────────────────────────────────────────────────────

    def _run_loop(self):
        db = _get_session()
        try:
            # Create tables if they don't exist
            from backend.models_sqlite import Base
            from backend.database.session import engine
            Base.metadata.create_all(bind=engine)

            if db.query(HistoricalData).count() == 0:
                print("Pre-filling historical database (24h)...")
                self._generate_historical(db)

            counter = 0
            while self.is_running:
                for src in SOURCES:
                    sid = src["id"]
                    c = self.cache[sid]

                    # ── Event injection (per tick probabilities) ──────────────
                    roll = random.random()
                    if roll < 0.005:                          # 0.5% -> spike
                        self._inject_contamination_spike(c, sid)
                    elif roll < 0.010 and not self._drift_state[sid]["active"]:
                        self._start_drift(sid)               # 0.5% -> start drift

                    # ── Apply active drift ────────────────────────────────────
                    self._apply_drift(c, sid)

                    # ── Apply Gaussian noise ──────────────────────────────────
                    for param in NOISE:
                        c[param] = self._clamp(self._apply_noise(c[param], param), param)

                    # ── Persist sensor reading ────────────────────────────────
                    reading = SensorReading(
                        source_id=sid,
                        ph=round(c["ph"], 3),
                        turbidity=round(c["turbidity"], 3),
                        tds=round(c["tds"], 2),
                        dissolved_oxygen=round(c["dissolved_oxygen"], 3),
                        temperature=round(c["temperature"], 2),
                        chlorine=round(c["chlorine"], 3),
                        conductivity=round(c.get("conductivity", 0), 2),
                        hardness=round(c.get("hardness", 0), 2),
                        rainfall=round(c.get("rainfall", 0), 2),
                        humidity=round(c.get("humidity", 0), 2),
                    )
                    db.add(reading)

                    # ── Historical snapshot every 60 ticks (~5 min) ───────────
                    if counter % 60 == 0:
                        hist = HistoricalData(
                            source_id=sid,
                            ph=round(c["ph"], 3),
                            turbidity=round(c["turbidity"], 3),
                            tds=round(c["tds"], 2),
                            dissolved_oxygen=round(c["dissolved_oxygen"], 3),
                            temperature=round(c["temperature"], 2),
                            chlorine=round(c["chlorine"], 3),
                            conductivity=round(c.get("conductivity", 0), 2),
                            hardness=round(c.get("hardness", 0), 2),
                            rainfall=round(c.get("rainfall", 0), 2),
                            humidity=round(c.get("humidity", 0), 2),
                        )
                        db.add(hist)

                db.commit()
                counter += 1
                time.sleep(5)

        except Exception as e:
            print(f"Simulation error: {e}")
            import traceback; traceback.print_exc()
        finally:
            db.close()

    def _generate_historical(self, db):
        """Pre-fill 24h of historical data at 1-minute resolution."""
        now = datetime.datetime.utcnow()
        for i in range(24 * 60):
            dt = now - datetime.timedelta(minutes=(24 * 60) - i)
            for src in SOURCES:
                sid = src["id"]
                base = BASE_VALUES[sid]
                hist = HistoricalData(
                    source_id=sid,
                    timestamp=dt,
                    ph=round(base["ph"] + random.gauss(0, 0.15), 3),
                    turbidity=round(max(0, base["turbidity"] + random.gauss(0, 0.5)), 3),
                    tds=round(base["tds"] + random.gauss(0, 10), 2),
                    dissolved_oxygen=round(base["dissolved_oxygen"] + random.gauss(0, 0.2), 3),
                    temperature=round(base["temperature"] + random.gauss(0, 0.3), 2),
                    chlorine=round(max(0, base["chlorine"] + random.gauss(0, 0.05)), 3),
                    conductivity=round(base.get("conductivity", 500) + random.gauss(0, 20), 2),
                    hardness=round(base.get("hardness", 200) + random.gauss(0, 10), 2),
                    rainfall=0.0,
                    humidity=round(base.get("humidity", 60) + random.gauss(0, 5), 2),
                )
                db.add(hist)
        db.commit()
        print("Historical pre-fill complete.")


# Singleton
simulator = SimulationEngine()

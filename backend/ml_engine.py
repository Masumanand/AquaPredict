"""
AquaPredict — ML Inference Engine
===================================
Loads versioned model packages and exposes:
  - predict_health()    → health risk classification + XAI
  - predict_anomaly()   → isolation forest + time-series context (spike vs drift)
  - predict_insights()  → combined XAI payload for the AI Insights panel

Time-series state: stores the trailing 15 readings per source in memory so the
anomaly engine can distinguish sudden contamination spikes from gradual sensor drift.
"""

import os
import json
import joblib
import numpy as np
import pandas as pd
from collections import deque
from pydantic import BaseModel, Field
from typing import Optional


# ─────────────────────────────────────────────────────────────────────────────
# Pydantic schemas
# ─────────────────────────────────────────────────────────────────────────────

class WaterFeatures(BaseModel):
    """Core physicochemical sensor reading."""
    ph: float = Field(..., ge=0, le=14)
    turbidity: float = Field(..., ge=0)
    tds: float = Field(..., ge=0)
    do2: float = Field(..., ge=0)          # dissolved oxygen
    temp: float = Field(..., ge=0, le=50)
    chlorine: float = Field(..., ge=0)
    conductivity: Optional[float] = 0.0
    hardness: Optional[float] = 0.0
    rainfall: Optional[float] = 0.0
    humidity: Optional[float] = 0.0
    source_id: Optional[str] = "unknown"


class PollutionFeatures(BaseModel):
    """Extended features including heavy metals and BOD for pollution model."""
    ph: float = Field(..., ge=0, le=14)
    turbidity: float = Field(..., ge=0)
    temperature: float = Field(..., ge=0, le=50)
    do: float = Field(..., ge=0)
    bod: float = Field(0.0, ge=0)
    lead: float = Field(0.0, ge=0)
    mercury: float = Field(0.0, ge=0)
    arsenic: float = Field(0.0, ge=0)
    source_id: Optional[str] = "unknown"


# ─────────────────────────────────────────────────────────────────────────────
# ML Engine
# ─────────────────────────────────────────────────────────────────────────────

class MLEngine:
    # Number of trailing readings kept per source for time-series analysis
    HISTORY_LEN = 15

    def __init__(self):
        models_dir = os.path.join(os.path.dirname(__file__), 'ml', 'models')
        self.ready = False
        self._pkgs = {}
        self._config = {}

        # Per-source rolling window: source_id → deque of feature dicts
        self._source_history: dict[str, deque] = {}

        self._load_models(models_dir)

    # ── Model Loading ─────────────────────────────────────────────────────────

    def _load_models(self, models_dir: str):
        manifest_path = os.path.join(models_dir, 'manifest.json')
        if not os.path.exists(manifest_path):
            print("Warning: manifest.json not found. Run backend/ml/train.py first.")
            return

        with open(manifest_path) as f:
            manifest = json.load(f)

        try:
            for key, filename in manifest['models'].items():
                path = os.path.join(models_dir, filename)
                if os.path.exists(path):
                    self._pkgs[key] = joblib.load(path)
            
            self._config = manifest
            self.ready = True
            print(f"ML Engine ready  {len(self._pkgs)} models loaded — version: {manifest.get('version', 'unknown')}")

            # Load anomaly detection config from model_config.yaml
            try:
                import yaml
                cfg_path = os.path.join(os.path.dirname(__file__), 'ml', 'model_config.yaml')
                with open(cfg_path) as f:
                    ml_cfg = yaml.safe_load(f)
                self._config['anomaly_detection'] = ml_cfg.get('anomaly_detection', {})
            except Exception:
                pass
        except Exception as e:
            print(f"Warning: ML Models failed to load — {e}")

    # ── Time-Series State ─────────────────────────────────────────────────────

    def _push_reading(self, source_id: str, feature_dict: dict):
        if source_id not in self._source_history:
            self._source_history[source_id] = deque(maxlen=self.HISTORY_LEN)
        self._source_history[source_id].append(feature_dict)

    def _get_history(self, source_id: str) -> list:
        return list(self._source_history.get(source_id, []))

    # ── Internal Predictor ───────────────────────────────────────────────────

    def _predict_raw(self, model_key: str, features: WaterFeatures) -> tuple:
        if model_key not in self._pkgs:
            return None, None, None
        
        pkg = self._pkgs[model_key]
        feat_names = pkg['features']
        pipeline = pkg['pipeline']
        
        raw = features.dict()
        # Handle renaming for models that expect 'temperature' or 'do'
        raw['temperature'] = raw.get('temp')
        raw['do'] = raw.get('do2')
        
        X = pd.DataFrame([[raw.get(f, 0.0) for f in feat_names]], columns=feat_names)
        return pipeline, X, pkg

    # ── Core Prediction Methods ───────────────────────────────────────────────

    def predict_health(self, features: WaterFeatures) -> dict:
        pipeline, X, pkg = self._predict_raw('health', features)
        if pipeline is None: return {"error": "Model not loaded"}

        proba = pipeline.predict_proba(X)[0]
        pred_idx = int(np.argmax(proba))
        confidence = float(np.max(proba))
        classes = pkg.get('classes', [])
        pred_label = classes[pred_idx] if classes else str(pred_idx)

        xai = pkg.get('explainability', [])
        top = xai[0] if xai else {}
        return {
            "prediction": pred_label,
            "confidence": round(confidence, 3),
            "model_version": self._config.get('version', 'v1'),
            "explainability": {
                "primary_factor": top.get('feature', 'unknown'),
                "contribution": f"{top.get('importance', 0):.0f}%",
                "reasoning": top.get('reasoning', ''),
                "all_factors": xai[:4],
            }
        }

    def predict_anomaly(self, features: WaterFeatures) -> dict:
        pipeline, X, pkg = self._predict_raw('anomaly', features)
        if pipeline is None: return {"error": "Model not loaded"}

        iso_pred = pipeline.predict(X)[0]
        score = float(pipeline.decision_function(X)[0])
        is_anomaly = iso_pred == -1

        # Push reading to history BEFORE time-series analysis
        feat_dict = features.dict()
        self._push_reading(features.source_id, feat_dict)
        history = self._get_history(features.source_id)

        anomaly_type = "normal"
        type_confidence = 0.0

        if is_anomaly and len(history) >= 3:
            # Extract turbidity and TDS deltas for spike/drift detection
            cfg = self._config.get("anomaly_detection", {})
            spike_z = cfg.get("spike_z_threshold", 2.5)
            drift_ratio = cfg.get("drift_monotonic_ratio", 0.8)
            short_horizon = cfg.get("short_horizon", 2)
            long_horizon = cfg.get("long_horizon", 10)

            turb_vals = [h.get("turbidity", 0) for h in history]
            tds_vals  = [h.get("tds", 0) for h in history]

            def _z_delta(vals, horizon):
                if len(vals) < horizon + 1:
                    return 0.0
                recent = vals[-horizon:]
                baseline = vals[:-horizon]
                if not baseline:
                    return 0.0
                mu = float(np.mean(baseline))
                sigma = float(np.std(baseline)) or 1.0
                return abs(recent[-1] - mu) / sigma

            def _monotonic_ratio(vals, horizon):
                if len(vals) < horizon:
                    return 0.0
                seg = vals[-horizon:]
                diffs = [seg[i+1] - seg[i] for i in range(len(seg)-1)]
                if not diffs:
                    return 0.0
                pos = sum(1 for d in diffs if d > 0)
                return pos / len(diffs)

            turb_spike_z = _z_delta(turb_vals, short_horizon)
            tds_spike_z  = _z_delta(tds_vals, short_horizon)
            turb_drift   = _monotonic_ratio(turb_vals, min(long_horizon, len(turb_vals)))
            tds_drift    = _monotonic_ratio(tds_vals, min(long_horizon, len(tds_vals)))

            if max(turb_spike_z, tds_spike_z) >= spike_z:
                anomaly_type = "contamination_spike"
                type_confidence = round(min(1.0, max(turb_spike_z, tds_spike_z) / (spike_z * 2)), 3)
            elif max(turb_drift, tds_drift) >= drift_ratio:
                anomaly_type = "sensor_drift"
                type_confidence = round(max(turb_drift, tds_drift), 3)
            else:
                anomaly_type = "anomaly"
                type_confidence = round(max(0.0, min(1.0, (-score + 0.2) / 0.6)), 3)

        return {
            "detected": bool(is_anomaly),
            "confidence": round(max(0.0, min(1.0, (-score + 0.2) / 0.6)), 3),
            "anomaly_score": round(score, 4),
            "anomaly_type": anomaly_type,
            "type_confidence": type_confidence,
        }

    def predict_regression(self, key: str, features: WaterFeatures) -> dict:
        pipeline, X, pkg = self._predict_raw(key, features)
        if pipeline is None: return {"error": f"Model {key} not loaded"}

        val = float(pipeline.predict(X)[0])
        xai = pkg.get('explainability', [])
        
        return {
            "value": round(val, 2),
            "explainability": {"primary_factor": xai[0]['feature'] if xai else 'unknown', "all_factors": xai[:4]}
        }

    def predict_disease(self, features: WaterFeatures) -> dict:
        pipeline, X, pkg = self._predict_raw('disease', features)
        if pipeline is None: return {"error": "Model not loaded"}

        preds = pipeline.predict(X)[0]
        targets = pkg.get('targets', [])
        
        return {targets[i]: bool(preds[i]) for i in range(len(targets))}

    def predict_forecast(self, features: WaterFeatures) -> dict:
        pipeline, X, pkg = self._predict_raw('forecast', features)
        if pipeline is None: return {"error": "Model not loaded"}

        preds = pipeline.predict(X)[0]
        targets = pkg.get('targets', [])
        
        return {targets[i].replace('next_', ''): round(float(preds[i]), 3) for i in range(len(targets))}

    def predict_pollution(self, features: PollutionFeatures) -> dict:
        # Re-use predict_raw but with custom features
        pkg = self._pkgs.get('pollution')
        if not pkg: return {"error": "Model not loaded"}
        
        feat_names = pkg['features']
        pipeline = pkg['pipeline']
        raw = features.dict()
        X = pd.DataFrame([[raw.get(f, 0.0) for f in feat_names]], columns=feat_names)
        
        proba = pipeline.predict_proba(X)[0]
        pred_idx = int(np.argmax(proba))
        pred_label = pkg['classes'][pred_idx]
        
        pollution_index = round(sum(proba[i] * (i / max(len(pkg['classes']) - 1, 1)) for i in range(len(proba))) * 100, 1)
        
        return {
            "prediction": pred_label,
            "pollution_index": pollution_index,
            "confidence": round(float(np.max(proba)), 3)
        }

    def predict_insights(self, features: WaterFeatures) -> dict:
        health = self.predict_health(features)
        anomaly = self.predict_anomaly(features)
        short_term = self.predict_regression('short_term', features)

        # Enrich health with model_version and cv_accuracy for AI Insights panel
        health['model_version'] = self._config.get('version', 'v1')
        if 'explainability' in health and health['explainability']:
            xai = health['explainability']
            factors = xai.get('all_factors', [])
            if factors:
                top = factors[0]
                health['explainability']['contribution'] = f"{top.get('importance', 0):.0f}%"
                health['explainability']['reasoning'] = top.get('reasoning', '')

        return {
            "health": health,
            "anomaly": anomaly,
            "short_term": short_term,
            "summary": {
                "prediction": health.get('prediction'),
                "confidence": health.get('confidence'),
                "anomaly_detected": anomaly.get('detected'),
                "anomaly_type": anomaly.get('anomaly_type', 'normal'),
                "risk_24h": short_term.get('value')
            }
        }


# Singleton
ml_engine = MLEngine()

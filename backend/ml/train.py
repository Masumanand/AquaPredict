import os
import sys
import json
import joblib
import numpy as np
import pandas as pd

from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.ensemble import IsolationForest, RandomForestClassifier, RandomForestRegressor
from sklearn.multioutput import MultiOutputClassifier
from sklearn.model_selection import train_test_split, StratifiedKFold, KFold, cross_val_score
from sklearn.metrics import classification_report, confusion_matrix, mean_absolute_error, r2_score

# ── resolve imports whether run as module or script ──────────────────────────
try:
    from backend.ml.schema_mapper import schema_mapper
except ImportError:
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))
    from backend.ml.schema_mapper import schema_mapper


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

def extract_feature_importance(model, feature_names: list) -> list:
    """Extracts ranked feature importances from a fitted forest model."""
    if not hasattr(model, 'feature_importances_'):
        return []
    importances = model.feature_importances_
    indices = np.argsort(importances)[::-1]
    result = []
    for i in indices:
        imp = float(importances[i])
        if imp > 0.005:
            result.append({
                "feature": feature_names[i],
                "importance": round(imp * 100, 1),
                "reasoning": schema_mapper.get_reasoning(feature_names[i])
            })
    return result


def save_model_package(path: str, pipeline, features: list,
                       explainability: list, extra: dict = None):
    """Serialises a model package to disk."""
    package = {
        "pipeline": pipeline,
        "features": features,
        "explainability": explainability,
    }
    if extra:
        package.update(extra)
    joblib.dump(package, path)
    print(f"  [Saved] {os.path.basename(path)}")


def print_section(title: str):
    print(f"\n{'='*60}")
    print(f"  {title}")
    print('='*60)


# ─────────────────────────────────────────────────────────────────────────────
# Main Training Pipeline
# ─────────────────────────────────────────────────────────────────────────────

def train_pipeline():
    config = schema_mapper.config
    version = config['version']
    rf_params = config['training']['rf_params']
    iso_params = config['training']['iso_forest_params']
    cv_folds = config['training']['cv_folds']
    test_size = config['training']['test_size']
    random_state = config['training']['random_state']

    print_section(f"AquaPredict Full Digital Twin Training — Model {version}")

    # Resolve paths
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    master_path = os.path.join(os.path.dirname(__file__), 'digital_twin_master_dataset.csv')
    models_dir = os.path.join(os.path.dirname(__file__), 'models')
    os.makedirs(models_dir, exist_ok=True)

    if not os.path.exists(master_path):
        print(f"  [ERROR] Master dataset not found. Run dataset_generator.py first.")
        return

    df = pd.read_csv(master_path)
    print(f"  Loaded {len(df)} rows from master dataset.")

    # Base Features (Inputs)
    # Using core sensors + environment
    input_features = [
        'ph', 'turbidity', 'tds', 'do2', 'temp', 'chlorine', 
        'conductivity', 'hardness', 'rainfall', 'humidity'
    ]
    
    # ─────────────────────────────────────────────────────────────────────────
    # 1. Anomaly Detection (Isolation Forest)
    # ─────────────────────────────────────────────────────────────────────────
    print("\n[1] Training Anomaly Detection")
    iso_pipeline = Pipeline([
        ('imputer', SimpleImputer(strategy='median')),
        ('scaler', StandardScaler()),
        ('iso_forest', IsolationForest(
            contamination=iso_params['contamination'],
            n_estimators=iso_params['n_estimators'],
            random_state=random_state
        ))
    ])
    iso_pipeline.fit(df[input_features])
    save_model_package(
        os.path.join(models_dir, f"anomaly_pipeline_{version}.joblib"),
        iso_pipeline, input_features, []
    )

    # ─────────────────────────────────────────────────────────────────────────
    # 2. Health Risk Classifier
    # ─────────────────────────────────────────────────────────────────────────
    print("\n[2] Training Health Risk Classifier")
    le_health = LabelEncoder()
    y_health = le_health.fit_transform(df['health_risk'])
    health_pipeline = Pipeline([
        ('imputer', SimpleImputer(strategy='median')),
        ('scaler', StandardScaler()),
        ('rf', RandomForestClassifier(**rf_params, random_state=random_state))
    ])
    health_pipeline.fit(df[input_features], y_health)
    xai_health = extract_feature_importance(health_pipeline.named_steps['rf'], input_features)
    save_model_package(
        os.path.join(models_dir, f"health_model_package_{version}.joblib"),
        health_pipeline, input_features, xai_health,
        {"classes": list(le_health.classes_)}
    )

    # ─────────────────────────────────────────────────────────────────────────
    # 3. Pollution Type Classifier
    # ─────────────────────────────────────────────────────────────────────────
    print("\n[3] Training Pollution Type Classifier")
    le_poll = LabelEncoder()
    # Handle NaN values explicitly (Bug 2 fix)
    y_poll = le_poll.fit_transform(df['pollution_type'].fillna('None'))
    poll_pipeline = Pipeline([
        ('imputer', SimpleImputer(strategy='median')),
        ('scaler', StandardScaler()),
        ('rf', RandomForestClassifier(**rf_params, random_state=random_state))
    ])
    poll_pipeline.fit(df[input_features], y_poll)
    xai_poll = extract_feature_importance(poll_pipeline.named_steps['rf'], input_features)
    save_model_package(
        os.path.join(models_dir, f"pollution_model_package_{version}.joblib"),
        poll_pipeline, input_features, xai_poll,
        {"classes": list(le_poll.classes_)}
    )

    # ─────────────────────────────────────────────────────────────────────────
    # 4. Regression Models (Risk, Scarcity, Degradation, Spread)
    # ─────────────────────────────────────────────────────────────────────────
    reg_targets = {
        'short_term_risk': 'risk_24h',
        'outbreak_risk': 'outbreak_risk',
        'scarcity_index': 'scarcity_index',
        'degradation_rate': 'degradation_rate',
        'geo_spread_risk': 'spread_prob'
    }
    
    for name, target in reg_targets.items():
        print(f"\n[Reg] Training {name} Predictor")
        reg_pipeline = Pipeline([
            ('imputer', SimpleImputer(strategy='median')),
            ('scaler', StandardScaler()),
            ('rf', RandomForestRegressor(n_estimators=100, random_state=random_state))
        ])
        reg_pipeline.fit(df[input_features], df[target])
        
        # Add basic evaluation
        score = reg_pipeline.score(df[input_features], df[target])
        print(f"    R2 Score: {score:.4f}")
        
        save_model_package(
            os.path.join(models_dir, f"{name}_package_{version}.joblib"),
            reg_pipeline, input_features, 
            extract_feature_importance(reg_pipeline.named_steps['rf'], input_features)
        )

    # ─────────────────────────────────────────────────────────────────────────
    # 5. Disease Multi-output Prediction
    # ─────────────────────────────────────────────────────────────────────────
    print("\n[5] Training Multi-label Disease Predictor")
    disease_targets = ['disease_stomach', 'disease_skin', 'disease_organ']
    disease_pipeline = Pipeline([
        ('imputer', SimpleImputer(strategy='median')),
        ('scaler', StandardScaler()),
        ('rf', MultiOutputClassifier(RandomForestClassifier(n_estimators=50, random_state=random_state)))
    ])
    disease_pipeline.fit(df[input_features], df[disease_targets])
    save_model_package(
        os.path.join(models_dir, f"disease_package_{version}.joblib"),
        disease_pipeline, input_features, [],
        {"targets": disease_targets}
    )

    # ─────────────────────────────────────────────────────────────────────────
    # 6. Parameter Forecasting
    # ─────────────────────────────────────────────────────────────────────────
    print("\n[6] Training Parameter Forecasting")
    forecast_targets = ['next_ph', 'next_turbidity', 'next_tds', 'next_do2']
    forecast_pipeline = Pipeline([
        ('imputer', SimpleImputer(strategy='median')),
        ('scaler', StandardScaler()),
        ('rf', RandomForestRegressor(n_estimators=100, random_state=random_state))
    ])
    forecast_pipeline.fit(df[input_features], df[forecast_targets])
    save_model_package(
        os.path.join(models_dir, f"forecast_package_{version}.joblib"),
        forecast_pipeline, input_features, [],
        {"targets": forecast_targets}
    )

    # ─────────────────────────────────────────────────────────────────────────
    # Write model registry manifest
    # ─────────────────────────────────────────────────────────────────────────
    print_section("Step 3/3 — Writing Model Registry Manifest")
    manifest = {
        "version": version,
        "models": {
            "anomaly": f"anomaly_pipeline_{version}.joblib",
            "health": f"health_model_package_{version}.joblib",
            "pollution": f"pollution_model_package_{version}.joblib",
            "short_term": f"short_term_risk_package_{version}.joblib",
            "outbreak": f"outbreak_risk_package_{version}.joblib",
            "scarcity": f"scarcity_index_package_{version}.joblib",
            "degradation": f"degradation_rate_package_{version}.joblib",
            "geo_spread": f"geo_spread_risk_package_{version}.joblib",
            "disease": f"disease_package_{version}.joblib",
            "forecast": f"forecast_package_{version}.joblib"
        }
    }
    manifest_path = os.path.join(models_dir, "manifest.json")
    with open(manifest_path, 'w') as f:
        json.dump(manifest, f, indent=2)
    # Fix Unicode issue by avoiding the arrow character
    print(f"  [Saved] manifest.json -> {manifest_path}")

    print_section("Training Complete")


if __name__ == "__main__":
    train_pipeline()

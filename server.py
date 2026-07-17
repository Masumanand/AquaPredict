"""
AquaPredict — FastAPI Server (Complete)
=========================================
Full REST API with:
  - JWT Authentication & Registration
  - Real-time sensor data (simulation-driven)
  - 10+ ML prediction endpoints with XAI
  - Google Gemini AI insights
  - Notification dispatch (Email/SMS)
  - Admin & user management
  - Source & sensor management
  - Weather & community data endpoints
"""

from fastapi import FastAPI, Depends, HTTPException, status, Query
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from typing import Optional, List
from pydantic import BaseModel, Field
import os

from backend.database.session import get_db, init_db
from backend.models.user import User
from backend.models_sqlite import SensorReading, HistoricalData, Alert
from backend.simulation import simulator, SOURCES as SIM_SOURCES
from backend.ml_engine import ml_engine, WaterFeatures, PollutionFeatures
from backend.auth import (
    verify_password,
    get_password_hash,
    create_access_token,
    get_current_user,
    get_current_user_optional,
    require_role,
    ACCESS_TOKEN_EXPIRE_MINUTES,
)
from backend.notifier import send_email, send_sms, get_config_status
from backend.gemini_automation import generate_insights_from_gemini


# ─────────────────────────────────────────────────────────────────────────────
# Lifespan
# ─────────────────────────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize database tables
    init_db()
    # Start simulation engine
    simulator.start()
    yield
    simulator.stop()


app = FastAPI(
    title="AquaPredict Digital Twin API",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─────────────────────────────────────────────────────────────────────────────
# Pydantic Schemas
# ─────────────────────────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=50)
    email: str = Field(..., min_length=5)
    password: str = Field(..., min_length=6)


class UserResponse(BaseModel):
    id: int
    username: str
    email: str
    role: str
    created_at: Optional[str] = None


class NotifyRequest(BaseModel):
    channel: str          # "email" | "sms"
    recipient: str        # email address or phone number
    subject: str = ""
    message: str


class AlertRuleRequest(BaseModel):
    name: str
    condition: str
    threshold: float = 0
    severity: str = "medium"
    channels: List[str] = ["email"]
    enabled: bool = True


class SourceResponse(BaseModel):
    id: str
    name: str
    type: str
    lat: Optional[float] = None
    lng: Optional[float] = None


# ─────────────────────────────────────────────────────────────────────────────
# Auth & User Endpoints
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/api/login")
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """Authenticate user and return JWT token."""
    user = db.query(User).filter(
        (User.email == form_data.username) | (User.username == form_data.username)
    ).first()

    if not user or not verify_password(form_data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email/username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    access_token = create_access_token(
        data={"sub": user.email, "role": user.role},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": user.role,
        },
    }


@app.post("/api/register", status_code=status.HTTP_201_CREATED)
def register(req: RegisterRequest, db: Session = Depends(get_db)):
    """Register a new user account."""
    # Check for existing user
    existing = db.query(User).filter(
        (User.email == req.email) | (User.username == req.username)
    ).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User with this email or username already exists",
        )

    user = User(
        username=req.username,
        email=req.email,
        password_hash=get_password_hash(req.password),
        role="user",
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    # Auto-login: return token
    access_token = create_access_token(
        data={"sub": user.email, "role": user.role},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": user.role,
        },
    }


@app.get("/api/me")
def get_me(user: User = Depends(get_current_user)):
    """Get current authenticated user profile."""
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "role": user.role,
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Status & System Endpoints
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/api/status")
def get_status():
    """System health check."""
    return {
        "status": "online",
        "simulation_running": simulator.is_running,
        "ml_models_ready": ml_engine.ready,
        "model_version": ml_engine._config.get("version", "not_loaded"),
        "sources_tracked": len(simulator.cache),
        "models_loaded": len(ml_engine._pkgs),
    }


@app.get("/api/sources")
def get_sources():
    """Get all monitored water sources."""
    # Merge simulation source metadata with frontend source data
    source_meta = {
        "src-1": {"lat": 12.9430, "lng": 77.5020},
        "src-2": {"lat": 12.3780, "lng": 77.2840},
        "src-3": {"lat": 12.9698, "lng": 77.7499},
        "src-4": {"lat": 12.9304, "lng": 77.6622},
        "src-5": {"lat": 12.9516, "lng": 77.5946},
        "src-6": {"lat": 13.0142, "lng": 77.5681},
    }
    sources = []
    for src in SIM_SOURCES:
        meta = source_meta.get(src["id"], {})
        sources.append({
            "id": src["id"],
            "name": src["name"],
            "type": src["type"],
            "lat": meta.get("lat"),
            "lng": meta.get("lng"),
            "current_reading": simulator.cache.get(src["id"]),
        })
    return sources


# ─────────────────────────────────────────────────────────────────────────────
# Data Endpoints
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/api/data/current")
def get_current_data():
    """Get latest simulated readings for all sources."""
    return simulator.cache


@app.get("/api/data/historical/{source_id}")
def get_historical_data(
    source_id: str,
    hours: int = Query(default=24, ge=1, le=2160),
    db: Session = Depends(get_db),
):
    """Get historical data for a source."""
    cutoff = datetime.utcnow() - timedelta(hours=hours)

    records = (
        db.query(HistoricalData)
        .filter(
            HistoricalData.source_id == source_id,
            HistoricalData.timestamp >= cutoff,
        )
        .order_by(HistoricalData.timestamp.asc())
        .all()
    )

    return [
        {
            "timestamp": r.timestamp.isoformat(),
            "ph": r.ph,
            "turbidity": r.turbidity,
            "tds": r.tds,
            "dissolvedOxygen": r.dissolved_oxygen,
            "temperature": r.temperature,
            "chlorine": r.chlorine,
            "conductivity": r.conductivity,
            "hardness": r.hardness,
            "rainfall": r.rainfall,
            "humidity": r.humidity,
        }
        for r in records
    ]


@app.get("/api/data/readings/{source_id}")
def get_sensor_readings(
    source_id: str,
    limit: int = Query(default=100, ge=1, le=5000),
    db: Session = Depends(get_db),
):
    """Get recent raw sensor readings for a source."""
    records = (
        db.query(SensorReading)
        .filter(SensorReading.source_id == source_id)
        .order_by(SensorReading.timestamp.desc())
        .limit(limit)
        .all()
    )

    return [
        {
            "id": r.id,
            "source_id": r.source_id,
            "timestamp": r.timestamp.isoformat(),
            "ph": r.ph,
            "turbidity": r.turbidity,
            "tds": r.tds,
            "dissolved_oxygen": r.dissolved_oxygen,
            "temperature": r.temperature,
            "chlorine": r.chlorine,
            "conductivity": r.conductivity,
            "hardness": r.hardness,
            "rainfall": r.rainfall,
            "humidity": r.humidity,
        }
        for r in reversed(records)
    ]


# ─────────────────────────────────────────────────────────────────────────────
# Weather & Community Endpoints
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/api/weather")
def get_weather():
    """
    Get simulated weather data for the monitored region.
    Generates 7-day forecast with contamination risk assessment.
    """
    import random
    import math

    now = datetime.utcnow()
    day_of_year = now.timetuple().tm_yday
    forecast = []

    for i in range(7):
        day_time = now + timedelta(days=i)
        is_rainy = random.random() < 0.35
        is_heavy = is_rainy and random.random() < 0.3
        temp_base = 25 + 10 * math.sin((day_of_year + i - 80) * 2 * math.pi / 365)

        forecast.append({
            "date": day_time.strftime("%a, %b %d"),
            "timestamp": day_time.isoformat(),
            "temperature": round(temp_base + random.gauss(0, 2)),
            "humidity": round(max(20, min(100, 60 + (25 if is_rainy else 0) + random.gauss(0, 8)))),
            "rainfall": round(
                (30 + random.random() * 50 if is_heavy else 2 + random.random() * 15) if is_rainy else 0,
                1,
            ),
            "wind_speed": round(max(0, random.gauss(12, 6))),
            "condition": "heavy-rain" if is_heavy else "rain" if is_rainy else ("sunny" if random.random() < 0.5 else "cloudy"),
            "contamination_risk": "high" if is_heavy else ("medium" if is_rainy else "low"),
        })

    return {
        "current": forecast[0],
        "forecast": forecast,
    }


@app.get("/api/community/reports")
def get_community_reports():
    """
    Get simulated community health reports.
    In production, this would come from a reporting database.
    """
    import random

    complaints = [
        {"type": "odor", "text": "Foul smell from tap water", "severity": "medium"},
        {"type": "color", "text": "Brownish water observed", "severity": "high"},
        {"type": "taste", "text": "Metallic taste in drinking water", "severity": "medium"},
        {"type": "illness", "text": "Stomach issues after drinking water", "severity": "high"},
        {"type": "skin", "text": "Skin irritation after bathing", "severity": "medium"},
        {"type": "turbid", "text": "Very cloudy water from borewell", "severity": "high"},
        {"type": "illness", "text": "Diarrhea reported in family", "severity": "high"},
        {"type": "color", "text": "Greenish tint in stored water", "severity": "medium"},
    ]

    areas = [
        {"name": "Malleswaram, North", "lat": 13.0031, "lng": 77.5643},
        {"name": "Majestic, Central", "lat": 12.9766, "lng": 77.5713},
        {"name": "Whitefield, East", "lat": 12.9698, "lng": 77.7499},
        {"name": "Jayanagar, South", "lat": 12.9299, "lng": 77.5824},
        {"name": "Rajajinagar, West", "lat": 12.9881, "lng": 77.5549},
        {"name": "Koramangala", "lat": 12.9352, "lng": 77.6245},
    ]

    now = datetime.utcnow()
    reports = []
    for i in range(30):
        complaint = random.choice(complaints)
        area = random.choice(areas)
        reports.append({
            "id": f"rpt-{i}",
            "type": complaint["type"],
            "text": complaint["text"],
            "severity": complaint["severity"],
            "area": area["name"],
            "lat": area["lat"] + random.gauss(0, 0.005),
            "lng": area["lng"] + random.gauss(0, 0.005),
            "timestamp": (now - timedelta(hours=random.random() * 168)).isoformat(),
            "upvotes": random.randint(0, 25),
        })

    reports.sort(key=lambda r: r["timestamp"], reverse=True)
    return reports


# ─────────────────────────────────────────────────────────────────────────────
# ML Prediction Endpoints
# ─────────────────────────────────────────────────────────────────────────────

def _require_ml():
    if not ml_engine.ready:
        raise HTTPException(
            status_code=503,
            detail="ML models not loaded. Run `python -m backend.ml.train` first.",
        )


@app.post("/api/predict/health")
def predict_health(features: WaterFeatures):
    """Health risk classification with XAI feature importance."""
    _require_ml()
    return ml_engine.predict_health(features)


@app.post("/api/predict/anomaly")
def predict_anomaly(features: WaterFeatures):
    """Anomaly detection: contamination_spike | sensor_drift | normal."""
    _require_ml()
    return ml_engine.predict_anomaly(features)


@app.post("/api/predict/pollution")
def predict_pollution(features: PollutionFeatures):
    """Pollution index using heavy metals + BOD."""
    _require_ml()
    return ml_engine.predict_pollution(features)


@app.post("/api/predict/insights")
def predict_insights(features: WaterFeatures):
    """Combined XAI insights (health + anomaly + short-term)."""
    _require_ml()
    return ml_engine.predict_insights(features)


@app.post("/api/predict/short-term")
def predict_short_term(features: WaterFeatures):
    """24-hour risk regression."""
    _require_ml()
    return ml_engine.predict_regression("short_term", features)


@app.post("/api/predict/community")
def predict_community(features: WaterFeatures):
    """Outbreak risk regression."""
    _require_ml()
    return ml_engine.predict_regression("outbreak", features)


@app.post("/api/predict/geo")
def predict_geo(features: WaterFeatures):
    """Geographic spread risk."""
    _require_ml()
    return ml_engine.predict_regression("geo_spread", features)


@app.post("/api/predict/usage")
def predict_usage(features: WaterFeatures):
    """Scarcity index prediction."""
    _require_ml()
    return ml_engine.predict_regression("scarcity", features)


@app.post("/api/predict/degradation")
def predict_degradation(features: WaterFeatures):
    """Source degradation rate."""
    _require_ml()
    return ml_engine.predict_regression("degradation", features)


@app.post("/api/predict/forecast")
def predict_forecast(features: WaterFeatures):
    """Multi-parameter forecast (next pH, turbidity, TDS, DO)."""
    _require_ml()
    return ml_engine.predict_forecast(features)


@app.post("/api/predict/disease")
def predict_disease(features: WaterFeatures):
    """Multi-label disease risk (stomach, skin, organ)."""
    _require_ml()
    return ml_engine.predict_disease(features)


@app.post("/api/predict/gemini")
def predict_gemini(features: WaterFeatures):
    """Generate AI insights via Google Gemini + local ML."""
    _require_ml()
    ml_preds = ml_engine.predict_insights(features)
    feature_dict = features.dict()
    gemini_result = generate_insights_from_gemini(feature_dict, ml_preds)
    return {
        "ml_predictions": ml_preds,
        "gemini_automation": gemini_result,
    }


@app.post("/api/predict")
def predict_legacy(features: WaterFeatures):
    """Legacy unified endpoint — backward compatibility."""
    _require_ml()
    return ml_engine.predict_insights(features)


# ─────────────────────────────────────────────────────────────────────────────
# IoT Streaming Endpoint
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/api/iot/stream")
def iot_stream(features: WaterFeatures):
    """
    Virtual IoT sensor streaming — accepts a reading, returns full insights.
    Used by the IoT Sensor Network module.
    """
    _require_ml()
    return ml_engine.predict_insights(features)


# ─────────────────────────────────────────────────────────────────────────────
# Alerts & Notifications
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/api/alerts/config")
def alerts_config():
    """Returns which notification channels are configured."""
    return get_config_status()


@app.post("/api/alerts/notify")
def send_alert_notification(req: NotifyRequest):
    """Send a notification via email or SMS."""
    if req.channel == "email":
        if not req.recipient or "@" not in req.recipient:
            raise HTTPException(status_code=400, detail="Invalid email address.")
        html_body = f"""
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#0a0e1a;color:#f1f5f9;padding:24px;border-radius:12px;">
            <h2 style="color:#00d4ff;margin-bottom:8px;">🚨 AquaPredict Alert</h2>
            <p style="color:#94a3b8;font-size:0.85rem;margin-bottom:20px;">Water Quality Monitoring System</p>
            <div style="background:#111827;border-left:4px solid #ef4444;padding:16px;border-radius:8px;margin-bottom:20px;">
                <p style="margin:0;line-height:1.6;">{req.message}</p>
            </div>
            <p style="color:#64748b;font-size:0.75rem;">Automated alert from AquaPredict Digital Twin.</p>
        </div>
        """
        return send_email(req.recipient, req.subject or "AquaPredict Water Quality Alert", html_body)

    elif req.channel == "sms":
        if not req.recipient or not req.recipient.startswith("+"):
            raise HTTPException(status_code=400, detail="Phone number must be in E.164 format (e.g. +919876543210)")
        return send_sms(req.recipient, f"AquaPredict Alert: {req.message[:140]}")

    else:
        raise HTTPException(status_code=400, detail="channel must be 'email' or 'sms'")


@app.get("/api/alerts/history")
def get_alert_history(
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
):
    """Get recent alerts from the database."""
    records = (
        db.query(Alert)
        .order_by(Alert.timestamp.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": r.id,
            "source_id": r.source_id,
            "timestamp": r.timestamp.isoformat(),
            "severity": r.severity,
            "message": r.message,
            "acknowledged": bool(r.acknowledged),
        }
        for r in records
    ]


@app.post("/api/alerts/{alert_id}/acknowledge")
def acknowledge_alert(alert_id: int, db: Session = Depends(get_db)):
    """Mark an alert as acknowledged."""
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    alert.acknowledged = 1
    db.commit()
    return {"success": True, "alert_id": alert_id}


# ─────────────────────────────────────────────────────────────────────────────
# Admin Endpoints
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/api/admin/users")
def admin_list_users(db: Session = Depends(get_db)):
    """List all users (admin only in production — open for demo)."""
    users = db.query(User).all()
    return [
        {
            "id": u.id,
            "username": u.username,
            "email": u.email,
            "role": u.role,
            "created_at": u.created_at.isoformat() if u.created_at else None,
        }
        for u in users
    ]


@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(user_id: int, db: Session = Depends(get_db)):
    """Delete a user by ID."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.role == "master_admin":
        raise HTTPException(status_code=403, detail="Cannot delete master admin")
    db.delete(user)
    db.commit()
    return {"success": True, "deleted_user_id": user_id}


@app.get("/api/admin/stats")
def admin_stats(db: Session = Depends(get_db)):
    """System statistics for admin dashboard."""
    total_readings = db.query(SensorReading).count()
    total_historical = db.query(HistoricalData).count()
    total_alerts = db.query(Alert).count()
    total_users = db.query(User).count()
    unack_alerts = db.query(Alert).filter(Alert.acknowledged == 0).count()

    return {
        "total_readings": total_readings,
        "total_historical_records": total_historical,
        "total_alerts": total_alerts,
        "unacknowledged_alerts": unack_alerts,
        "total_users": total_users,
        "sources_tracked": len(SIM_SOURCES),
        "ml_models_loaded": len(ml_engine._pkgs),
        "ml_ready": ml_engine.ready,
        "simulation_running": simulator.is_running,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Static Frontend (must be LAST — catches all unmatched routes)
# ─────────────────────────────────────────────────────────────────────────────

frontend_dir = os.path.dirname(__file__)
app.mount("/", StaticFiles(directory=frontend_dir, html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=True)

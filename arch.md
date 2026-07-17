# AquaPredict: System Architecture & Logic Flow

## Executive Summary
AquaPredict is a full-stack AI Digital Twin designed to simulate, monitor, and analyze water quality across multiple geographic sources in real-time. This document outlines the structural organization, data flow, and underlying logic of the platform.

---

## 1. System Architecture Overview

The system operates as a hybrid monolith comprising a local Python backend (serving both the REST API and the ML inference engine) and a Vanilla Javascript/CSS frontend. It employs a real-time data flow driven by a background simulation loop.

### Core Components
1.  **Frontend Dashboard**: Real-time Vanilla JS/CSS client connecting to backend endpoints.
2.  **FastAPI Backend**: The central orchestrator that exposes endpoints, manages database sessions, and coordinates predictions.
3.  **IoT Simulator**: A background process that simulates realistic water quality data, modeling diurnal cycles and weather events.
4.  **ML Inference Engine**: The core logic hub powered by scikit-learn models (Isolation Forest, Random Forests) assessing water health, pollution risks, and forecasting.
5.  **GenAI Automation**: Google Gemini API integration to synthesize model outputs into actionable insights.

---

## 2. Complete Directory Structure

```text
AquaPredict/
├── backend/                  # Python Backend Logic & Data Models
│   ├── ml/                   # Machine Learning Pipeline
│   │   ├── models/           # Serialized .joblib models & manifest.json
│   │   ├── dataset_generator.py # Generates synthetic training datasets
│   │   └── train.py          # Script to train 10+ ML models locally
│   ├── database.py           # SQLite connection & session management
│   ├── gemini_automation.py  # Google Gemini API integration logic
│   ├── ml_engine.py          # ML coordinator: routes feature data to models
│   ├── models.py             # SQLAlchemy schemas (SensorReading, HistoricalData)
│   ├── notifier.py           # SMS (Twilio) & Email (SMTP) alert dispatchers
│   └── simulation.py         # Multi-threaded real-time background IoT simulator
├── datasets/                 # CSV files for training and historical analysis
├── js/                       # Frontend Javascript Modules
│   ├── components/           # UI components (Charts, Maps, Modals)
│   ├── modules/              # 14 distinct feature modules (Risk, Degradation, etc.)
│   ├── data_engine.js        # Manages frontend state and polling updates
│   └── prediction_engine.js  # Client-side rules/heuristics mapping
├── index.css                 # Custom glassmorphic Vanilla CSS stylesheet
├── index.html                # Single Page Application (SPA) entry point
├── app.js                    # SPA Router, Event listeners, Real-time charting
├── server.py                 # FastAPI application, REST endpoints, Static serving
└── requirements.txt          # Python dependencies
```

---

## 3. Workflow & Data Flow

### A. Real-Time Telemetry Pipeline
1.  **Simulation Tick**: Every few seconds, `simulation.py` runs a tick. It generates a new reading for each monitored source, factoring in natural decay, time of day, and active weather conditions.
2.  **State Cache**: The new reading is cached in memory (FastAPI memory) and concurrently persisted into SQLite via `database.py`.
3.  **Frontend Polling**: `app.js` polls `/api/data/current` every 5 seconds. The `DataEngine` receives this data and updates the global frontend state.
4.  **UI Render**: The dashboard charts and parameter grids (pH, Turbidity, TDS) update instantly. Alerts or badges are triggered if thresholds are breached.

### B. Machine Learning Inference Pipeline
1.  **User/System Request**: The user visits a specific module (e.g., Health Risk) or the dashboard queries the backend `/api/predict/...` endpoints.
2.  **Feature Extraction**: `ml_engine.py` receives the water features (pH, Turbidity, etc.) via Pydantic schemas.
3.  **Model Execution**: The `MLEngine` class loads the relevant pre-trained model from memory and processes the input.
    *   For time-series logic (like Anomaly Detection), it maintains a rolling queue of the last 15 readings per source to calculate z-scores or detect monotonic drift.
4.  **Response**: The backend responds with structured JSON, often including Explainable AI (XAI) feature importances, which the frontend renders as risk gauges or charts.

### C. Automated AI Insights (Gemini)
1.  **Trigger**: Navigating to the "AI Insights" module triggers a call to `/api/predict/gemini`.
2.  **Aggregation**: The backend first runs all local ML models to gather a comprehensive prediction profile (health, anomaly, short-term risk).
3.  **Prompt Synthesis**: `gemini_automation.py` compiles the raw data and the ML predictions into a structured prompt.
4.  **LLM Generation**: Google Gemini processes the context and returns a 3-sentence summary, scientific analysis, and recommended action.

---

## 4. Business Logic & ML Models

The system employs a layered approach to logic, using rules where appropriate and ML where pattern recognition is needed.

### 1. Water Quality Index (WQI)
*   **Logic**: A deterministic mathematical formula combining weighted parameters (pH, DO, TDS, Turbidity). Calculated locally on both the frontend (`DataEngine`) and backend to classify the water status from "Excellent" to "Unsafe".

### 2. Anomaly Detection (Spike vs. Drift)
*   **Logic**: Uses an **Isolation Forest** to identify outliers. If an outlier is flagged, a secondary time-series analysis occurs:
    *   *Spike*: High Z-score indicating sudden contamination.
    *   *Drift*: Monotonic trend over the last 15 ticks indicating gradual sensor failure or systemic degradation.

### 3. Pollution Source Detection
*   **Logic**: Random Forest Classifiers analyze trace heavy metals (Lead, Mercury, Arsenic) and Biochemical Oxygen Demand (BOD) to categorize pollution types (e.g., Industrial Runoff vs. Sewage Leak).

### 4. Health & Community Risk
*   **Logic**: Classification models assess the immediate physiological risk of consumption (Safe, Warning, Critical) based on pathogen proxies (Turbidity + Temperature) and chemical hazards (Chlorine, pH). Regression models predict outbreak coefficients for waterborne diseases.

### 5. Weather Impact & Scarcity
*   **Logic**: Translates external variables (rainfall, humidity) into future predictions of turbidity spikes (washouts) and TDS dilution. Scarcity is modeled dynamically against usage and capacity stress tests.

---

## 5. Security & Isolation

- **Frontend/Backend Decoupling**: The system uses a strict API layer. The UI only communicates via REST, preventing direct database access from the client.
- **Stateless ML Execution**: The `MLEngine` loads models into memory on startup and evaluates stateless payloads, avoiding memory leaks during high-frequency IoT streaming.
- **API Guardrails**: Notification endpoints require explicit schema validation and channel verification before triggering external SMS/Email APIs.

# AquaPredict — AI Digital Twin for Water Quality

AquaPredict is a premium, full-stack AI-powered Digital Twin platform designed to simulate, monitor, and analyze water quality across multiple geographic sources in real-time. Built with a FastAPI backend and a custom interactive Vanilla JS/CSS dashboard, it features 14 intelligent analysis modules powered by a suite of 10 co-dependent Machine Learning models and Google Gemini API automation.

---

## 🚀 System Architecture

```mermaid
graph TD
    A[IoT Sensor Simulator / Admin Panel] -->|Mock Stream| B(FastAPI Server)
    B -->|Current Data / Status| C[Vanilla JS Frontend Dashboard]
    B -->|Features| D[ML Inference Engine]
    D -->|Isolation Forest| E[Anomaly Detection: Spike vs Drift]
    D -->|Random Forest Classifiers| F[Health & Pollution Risk Models]
    D -->|Random Forest Regressors| G[Scarcity, Outbreak, Degradation & Forecast]
    D -->|Pydantic Schemas| B
    D -->|Predictions| H[Google Gemini API]
    H -->|Automated AI Insights| C
    B -->|Alert Rules| I[Notifier System: Email / SMS]
```

### 📂 Key Files & Structure
* **`server.py`**: The central FastAPI application. Serves the REST API endpoints and mounts the interactive static web interface.
* **`backend/`**:
  * **`database.py`**: SQLite database configuration, schema init, and session helpers.
  * **`models.py`**: SQLAlchemy database schemas for storing sensor readings and historical logs.
  * **`simulation.py`**: A multi-source real-time background simulator that updates water metrics, weather effects, and runs local triggers.
  * **`notifier.py`**: Logic for dispatching alert messages via SMTP (Email) and Twilio (SMS).
  * **`gemini_automation.py`**: Integrates the Google GenAI SDK to generate structured JSON insights combining local predictions.
  * **`ml_engine.py`**: The core ML inference coordinator, maintaining rolling state queues (15 readings per source) to compute z-scores and monotonic drift.
* **`backend/ml/`**:
  * **`train.py`**: Retrains all 10 models (Isolation Forest, Classifiers, Regressors) on the local dataset.
  * **`dataset_generator.py`**: Generates synthetic CSV records modeling realistic water scenarios.
  * **`models/`**: Serialization directory containing fitted `.joblib` model packages and the `manifest.json` model registry.
* **`js/` & `index.html` & `index.css`**: The premium frontend application, styled with a high-fidelity glassmorphic dark-mode palette and fully animated micro-interactions.

---

## 💎 Features & Modules

1. **Dashboard (Overview)**: Real-time telemetry monitoring (WQI, Health Risk, Active Anomalies, Monitored Sources) and interactive live parameter line charts built with Chart.js.
2. **Short-Term Risk**: Regressor forecasting probability of safe/critical states over the next 24 hours.
3. **Health Risk**: Classifies risk into *Safe*, *Warning*, or *Critical* levels, displaying Explainable AI (XAI) feature importance rankings.
4. **Source Degradation**: Estimates the physical/chemical depreciation rate of the target water body.
5. **Pollution Source**: Predicts the presence of specific pollutive discharges (Chemical Outflow, Sewage, Industrial) using heavy metal thresholds (Lead, Mercury, Arsenic) and BOD.
6. **Weather Impact**: Translates precipitation and humidity metrics into immediate predictions of turbidity spikes and TDS washouts.
7. **Community Health**: Computes risk coefficients for waterborne disease outbreaks (Stomach, Skin, Organ issues).
8. **Usage & Stress**: Tracks demand vs capacity to forecast the local water scarcity index.
9. **Parameter Forecast**: Looks ahead to predict the next values of pH, Turbidity, TDS, and DO.
10. **Anomaly Detection**: An Isolation Forest algorithm that flags outliers. An active time-series queue classifies anomalies into *sudden contamination spikes* (based Z-Score thresholds) or *gradual sensor drift* (monotonic analysis).
11. **Geo Risk Map**: Interactive Leaflet.js map depicting geographic coordinates of monitored reservoirs, color-coded by real-time safety status.
12. **AI Insights**: Queries Gemini 2.0 to write a 3-sentence summary, scientific analysis, and recommended action based on combined telemetry.
13. **Alert Center**: Set thresholds and toggle real-time notifications via Twilio SMS or SMTP email.
14. **IoT Sensor Network**: Virtual streaming playground where parameters can be toggled manually to see how the twin behaves.
15. **Admin Panel**: Adjust baseline parameters, simulate specific environmental scenarios (rain, industrial dump, filter failure), and control background thread cycles.

---

## 🛠️ Installation & Setup

1. **Clone the Repository**:
   ```bash
   git clone https://github.com/Masumanand/AquaPredict.git
   cd AquaPredict
   ```

2. **Install Dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

3. **Retrain ML Models**:
   To ensure complete compatibility with your local scikit-learn version, retrain the models:
   ```bash
   python -m backend.ml.train
   ```

4. **Set Up API Keys (Optional)**:
   For Gemini Automated Insights, export your API key:
   ```bash
   # Windows PowerShell
   $env:GEMINI_API_KEY="your_api_key_here"
   
   # Linux/macOS
   export GEMINI_API_KEY="your_api_key_here"
   ```

5. **Run the Application**:
   ```bash
   python server.py
   ```
   Open your browser and navigate to **`http://localhost:8000`** to view the active platform.

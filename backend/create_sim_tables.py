"""
This script creates the legacy simulation tables (sensor_readings, historical_data, alerts)
in Neon PostgreSQL using the models from models_sqlite.py.
These tables are used by the SimulationEngine for live data persistence.
"""
import os
import sys

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.database.session import engine
from backend.models_sqlite import Base

print("Creating simulation tables in Neon PostgreSQL...")
Base.metadata.create_all(bind=engine)
print("Done! Tables created: sensor_readings, historical_data, alerts")

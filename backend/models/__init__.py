from backend.database.base import Base
from backend.models.user import User
from backend.models.source import Source
from backend.models.sensor import Sensor
from backend.models.sensor_reading import SensorReading
from backend.models.weather_event import WeatherEvent
from backend.models.prediction import Prediction
from backend.models.alert import Alert
from backend.models.notification import Notification
from backend.models.audit_log import AuditLog
from backend.models.model_registry import ModelRegistry

# This file imports all the models so that Alembic and create_tables.py can find them easily.

from sqlalchemy import Column, Integer, String, Float, DateTime
from sqlalchemy.ext.declarative import declarative_base
import datetime

Base = declarative_base()

class SensorReading(Base):
    __tablename__ = "sensor_readings"

    id = Column(Integer, primary_key=True, index=True)
    source_id = Column(String, index=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    
    # Water quality parameters
    ph = Column(Float)
    turbidity = Column(Float)
    tds = Column(Float)
    dissolved_oxygen = Column(Float)
    temperature = Column(Float)
    chlorine = Column(Float)
    conductivity = Column(Float)
    hardness = Column(Float)
    rainfall = Column(Float)
    humidity = Column(Float)

class HistoricalData(Base):
    __tablename__ = "historical_data"
    
    id = Column(Integer, primary_key=True, index=True)
    source_id = Column(String, index=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    
    ph = Column(Float)
    turbidity = Column(Float)
    tds = Column(Float)
    dissolved_oxygen = Column(Float)
    temperature = Column(Float)
    chlorine = Column(Float)
    conductivity = Column(Float)
    hardness = Column(Float)
    rainfall = Column(Float)
    humidity = Column(Float)

class Alert(Base):
    __tablename__ = "alerts"
    
    id = Column(Integer, primary_key=True, index=True)
    source_id = Column(String, index=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)
    severity = Column(String) # 'info', 'warning', 'critical'
    message = Column(String)
    acknowledged = Column(Integer, default=0) # SQLite doesn't have native boolean

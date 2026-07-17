from sqlalchemy import Column, Integer, String, Float
from sqlalchemy.orm import relationship
from backend.database.base import Base

class Source(Base):
    __tablename__ = "sources"

    id = Column(Integer, primary_key=True, index=True)
    source_name = Column(String, index=True, nullable=False)
    location = Column(String)
    latitude = Column(Float)
    longitude = Column(Float)

    # Relationships
    sensors = relationship("Sensor", back_populates="source", cascade="all, delete-orphan")
    sensor_readings = relationship("SensorReading", back_populates="source", cascade="all, delete-orphan")
    predictions = relationship("Prediction", back_populates="source", cascade="all, delete-orphan")
    alerts = relationship("Alert", back_populates="source", cascade="all, delete-orphan")

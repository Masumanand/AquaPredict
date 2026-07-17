from sqlalchemy import Column, Integer, Float, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from backend.database.base import Base

class SensorReading(Base):
    __tablename__ = "app_sensor_readings"

    id = Column(Integer, primary_key=True, index=True)
    source_id = Column(Integer, ForeignKey("sources.id"), nullable=False)
    timestamp = Column(DateTime, index=True, nullable=False)
    
    ph = Column(Float)
    turbidity = Column(Float)
    tds = Column(Float)
    dissolved_oxygen = Column(Float)
    temperature = Column(Float)
    chlorine = Column(Float)
    bod = Column(Float)

    # Relationships
    source = relationship("Source", back_populates="sensor_readings")

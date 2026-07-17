from sqlalchemy import Column, Integer, Float, String, DateTime
from backend.database.base import Base

class WeatherEvent(Base):
    __tablename__ = "weather_events"

    id = Column(Integer, primary_key=True, index=True)
    rainfall = Column(Float)
    humidity = Column(Float)
    weather_type = Column(String)
    timestamp = Column(DateTime, index=True, nullable=False)

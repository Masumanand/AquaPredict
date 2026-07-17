from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from backend.database.base import Base

class Prediction(Base):
    __tablename__ = "predictions"

    id = Column(Integer, primary_key=True, index=True)
    source_id = Column(Integer, ForeignKey("sources.id"), nullable=False)
    model_name = Column(String, nullable=False)
    model_version = Column(String)
    prediction_type = Column(String, nullable=False)
    confidence = Column(Float)
    output = Column(String)
    timestamp = Column(DateTime, index=True, nullable=False)

    # Relationships
    source = relationship("Source", back_populates="predictions")

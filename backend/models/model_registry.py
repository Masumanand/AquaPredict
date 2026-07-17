from sqlalchemy import Column, Integer, String, DateTime, Boolean
from datetime import datetime
from backend.database.base import Base

class ModelRegistry(Base):
    __tablename__ = "model_registry"

    id = Column(Integer, primary_key=True, index=True)
    model_name = Column(String, nullable=False, index=True)
    version = Column(String, nullable=False)
    metrics = Column(String)
    trained_at = Column(DateTime, default=datetime.utcnow)
    active = Column(Boolean, default=False)

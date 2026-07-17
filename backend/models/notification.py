from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from backend.database.base import Base

class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    alert_id = Column(Integer, ForeignKey("app_alerts.id"), nullable=False)
    channel = Column(String, nullable=False)
    status = Column(String, default="pending")
    sent_at = Column(DateTime)

    # Relationships
    alert = relationship("Alert", back_populates="notifications")

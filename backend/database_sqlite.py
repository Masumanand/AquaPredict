from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from backend.models_sqlite import Base
import os

# Create SQLite database in the backend directory
DB_PATH = os.path.join(os.path.dirname(__file__), "aquapredict.db")
SQLALCHEMY_DATABASE_URL = f"sqlite:///{DB_PATH}"

# Connect args needed for SQLite to avoid threading issues
engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False}
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def init_db():
    Base.metadata.create_all(bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

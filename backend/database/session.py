import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Load environment variables from .env file
root_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
env_path = os.path.join(root_dir, '.env')
load_dotenv(dotenv_path=env_path)

# Use SQLite as primary DB (local, no external dependency needed)
# Falls back from DATABASE_URL if it's a PostgreSQL connection (requires network)
_db_url = os.getenv("DATABASE_URL", "")

if _db_url and _db_url.startswith("sqlite"):
    DATABASE_URL = _db_url
else:
    # Default to local SQLite for standalone operation
    _db_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "aquapredict.db")
    DATABASE_URL = f"sqlite:///{_db_path}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if "sqlite" in DATABASE_URL else {},
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Create all tables for both model systems."""
    from backend.models_sqlite import Base as SimBase
    from backend.database.base import Base as AppBase
    # Import all models so they register with their respective Base metadata
    import backend.models  # noqa: F401

    SimBase.metadata.create_all(bind=engine)
    AppBase.metadata.create_all(bind=engine)

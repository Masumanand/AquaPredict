import os
import sys
from sqlalchemy import text

# Add the project root directory to the python path so imports work correctly
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.database.session import SessionLocal

def test_connection():
    try:
        # Create a database session
        db = SessionLocal()
        # Execute a simple query
        db.execute(text("SELECT 1"))
        print("Database connected successfully")
    except Exception as e:
        print(f"Failed to connect to the database: {e}")
    finally:
        db.close()

if __name__ == "__main__":
    test_connection()

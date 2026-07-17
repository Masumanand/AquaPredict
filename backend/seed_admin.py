import os
import sys

# Add the project root directory to the python path so imports work correctly
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.database.session import SessionLocal
from backend.models.user import User
from backend.auth import get_password_hash

def seed_admin():
    db = SessionLocal()
    try:
        # Check if the master admin already exists
        admin = db.query(User).filter(User.email == "admin@aquapredict.com").first()
        
        if admin:
            print("Master admin already exists. Updating password just in case...")
            admin.password_hash = get_password_hash("aquapredict456")
            admin.role = "master_admin"
        else:
            print("Creating master admin account...")
            admin = User(
                username="master_admin",
                email="admin@aquapredict.com",
                password_hash=get_password_hash("aquapredict456"),
                role="master_admin"
            )
            db.add(admin)
        
        db.commit()
        print("Master admin seeded successfully!")
        print("Email: admin@aquapredict.com")
        print("Password: aquapredict456")
    except Exception as e:
        print(f"Error seeding admin: {e}")
        db.rollback()
    finally:
        db.close()

if __name__ == "__main__":
    seed_admin()

"""
Firestore Database & Admin Auth Seeder for Smart Machine Management MVP (Version A)
=================================================================================
Usage:
    pip install firebase-admin
    python seed_firestore.py --cred path/to/serviceAccountKey.json --admin_email admin@iitm-smm.edu --admin_password StrongPassword123
"""

import json
import argparse

def ensure_admin_user(auth_mod, email: str, password: str):
    """Creates or updates the Firebase Admin account and assigns admin=True custom claim."""
    try:
        user = auth_mod.get_user_by_email(email)
        auth_mod.update_user(user.uid, password=password)
        print(f"Updated existing admin user: {email} (uid={user.uid})")
    except auth_mod.UserNotFoundError:
        user = auth_mod.create_user(email=email, password=password, email_verified=True)
        print(f"Created new admin user: {email} (uid={user.uid})")

    auth_mod.set_custom_user_claims(user.uid, {"admin": True})
    print(f"Assigned custom claim {{'admin': True}} to {email}")

def main():
    parser = argparse.ArgumentParser(description="Seed Firebase Firestore & create Admin user for Smart Machine Management MVP.")
    parser.add_argument("--cred", type=str, required=True, help="Path to Firebase Admin SDK serviceAccountKey.json")
    parser.add_argument("--seed_file", type=str, default="seed_firestore_scenarios.json", help="Path to seed JSON")
    parser.add_argument("--admin_email", type=str, default="admin@iitm-smm.edu", help="Admin login email")
    parser.add_argument("--admin_password", type=str, default="Admin@123", help="Admin login password (min 6 chars)")
    args = parser.parse_args()

    import firebase_admin
    from firebase_admin import credentials, firestore, auth

    cred = credentials.Certificate(args.cred)
    firebase_admin.initialize_app(cred)
    db = firestore.client()

    ensure_admin_user(auth, args.admin_email, args.admin_password)

    with open(args.seed_file, "r", encoding="utf-8") as f:
        data = json.load(f)

    for collection_name in ["scenarios", "assets_lifecycle", "expected_issues"]:
        items = data.get(collection_name, [])
        for doc in items:
            doc_id = doc["id"]
            db.collection(collection_name).document(doc_id).set(doc)
        print(f"Seeded {len(items)} documents into '{collection_name}' collection.")

    print("Firestore MVP database seeding & Admin Auth provisioning completed.")

if __name__ == "__main__":
    main()

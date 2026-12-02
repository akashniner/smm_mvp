# Firebase Hosting, Admin Auth & Cloud Firestore Setup Guide (MVP Version A)

This folder contains the **Smart Machine Management MVP Dashboard**, configured for **Firebase Hosting**, **Firebase Authentication (Admin Login)**, and **Cloud Firestore (Live Database)**.

---

## 1. Security & Data Architecture
- **Firebase Authentication (`Email/Password`)**:
  - Operators sign in via the **Admin Login** gate (`admin@iitm-smm.edu` or your configured admin email).
  - Admin accounts carry `{ admin: true }` custom claims assigned by `seed_firestore.py`.
- **Cloud Firestore (`firestore.rules`)**:
  - All dashboard data (`scenarios`, `assets_lifecycle`, `expected_issues`, `override_logs`) is read directly from Cloud Firestore (`getDocs` + real-time `onSnapshot` listener on `override_logs`) once authenticated.
  - Only verified Admin users can write setpoint overrides (`override_logs`) or modify scenarios.
- **Instant Local Demo Mode (Zero Setup)**:
  - If `public/firebase-config.js` still has `"YOUR_FIREBASE_API_KEY"`, the app runs in **Local Demo Mode** with a built-in **Demo Admin Login** (`admin@iitm-smm.edu` / `Admin@123`) so you can test the complete login-gated workflow locally.

---

## 2. Step-by-Step Live Firebase Project Creation & Deployment

1. **Prerequisites**:
   - Install [Node.js LTS](https://nodejs.org/) (provides `npm` and `firebase-tools`).
   - Have a Google account for [Firebase Console](https://console.firebase.google.com/).
2. **Create Project & Enable Services**:
   - In Firebase Console, create project `smart-machine-mgmt-mvp` (or run `.\deploy_firebase.ps1`).
   - Enable **Authentication** $\to$ Sign-in method $\to$ **Email/Password**.
   - Enable **Firestore Database** (Production mode).
   - Enable **Hosting**.
3. **Configure Web App (`public/firebase-config.js`)**:
   - In Firebase Console $\to$ Project Settings $\to$ Your Apps $\to$ Add Web App, copy the `firebaseConfig` object into `public/firebase-config.js`.
4. **Download Service Account Key & Deploy**:
   - Project Settings $\to$ Service Accounts $\to$ **Generate new private key** $\to$ save as `serviceAccountKey.json` in `Version_A_MVP\firebase_mvp_app\`.
   - Run:
     ```powershell
     .\deploy_firebase.ps1 -ProjectId "your-unique-project-id"
     ```
5. **Sign In & Verify**:
   - Open `https://your-unique-project-id.web.app`.
   - Sign in with `admin@iitm-smm.edu` / `Admin@123` (or your custom admin credentials).
   - Verify the header badge turns green: **`Firestore: Live Connected`** and **`Admin: admin@iitm-smm.edu`**.

---

## 3. GitHub $\to$ Firebase Auto-Deploy (CI/CD Workflow)

This repository includes [`.github/workflows/firebase-deploy.yml`](.github/workflows/firebase-deploy.yml), which automatically deploys **Firestore Rules/Indexes** and **Firebase Hosting** whenever you push to `main` (and creates Hosting preview channels on Pull Requests).

1. **Create an empty GitHub repository** (e.g., `smart-machine-mgmt-mvp`).
2. **Add GitHub Repository Secret & Variable** (`Settings` $\to$ `Secrets and variables` $\to$ `Actions`):
   - **Secret** `FIREBASE_SERVICE_ACCOUNT`: Paste the full contents of the Firebase Service Account JSON generated in Firebase Console (`Project Settings` $\to$ `Service Accounts` $\to$ `Generate new private key`). *(Never commit this JSON file to Git; `.gitignore` already excludes `serviceAccount*.json`.)*
   - **Variable (Optional)** `FIREBASE_PROJECT_ID`: Set to your exact Firebase Project ID if different from `smart-machine-mgmt-mvp`.
3. **Update `public/firebase-config.js`** with your Firebase Web App config and commit it:
   ```powershell
   git add public/firebase-config.js .firebaserc
   git commit -m "Configure Firebase Web App and project ID"
   ```
4. **Push to GitHub** to trigger the live deployment:
   ```powershell
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```

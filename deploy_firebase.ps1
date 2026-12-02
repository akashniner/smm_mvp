<#
.SYNOPSIS
    Automated Firebase Project Creation, Firestore Seeding, Admin Provisioning & Hosting Deploy
.DESCRIPTION
    Run from Version_A_MVP\firebase_mvp_app\ after installing Node.js and downloading your
    Firebase Admin serviceAccountKey.json from Firebase Console -> Project Settings -> Service Accounts.
#>

param(
    [string]$ProjectId = "smart-machine-mgmt-mvp",
    [string]$ServiceAccountPath = ".\serviceAccountKey.json",
    [string]$AdminEmail = "admin@iitm-smm.edu",
    [string]$AdminPassword = "Admin@123"
)

$ErrorActionPreference = "Stop"

Write-Host "1. Checking Firebase CLI..." -ForegroundColor Cyan
if (-not (Get-Command firebase -ErrorAction SilentlyContinue)) {
    Write-Host "Installing firebase-tools globally via npm..."
    npm install -g firebase-tools
}

Write-Host "2. Authenticating with Google/Firebase..." -ForegroundColor Cyan
firebase login

Write-Host "3. Creating or Selecting Firebase Project ($ProjectId)..." -ForegroundColor Cyan
try {
    firebase projects:create $ProjectId --display-name "Smart Machine Management MVP"
} catch {
    Write-Host "Project may already exist; selecting $ProjectId..." -ForegroundColor Yellow
}
firebase use $ProjectId

Write-Host "4. Deploying Firestore Rules & Indexes..." -ForegroundColor Cyan
firebase deploy --only firestore

if (Test-Path $ServiceAccountPath) {
    Write-Host "5. Provisioning Admin User & Seeding Firestore DB..." -ForegroundColor Cyan
    pip install firebase-admin
    python seed_firestore.py --cred $ServiceAccountPath --admin_email $AdminEmail --admin_password $AdminPassword
} else {
    Write-Warning "serviceAccountKey.json not found at $ServiceAccountPath. Download it from Firebase Console and run seed_firestore.py manually."
}

Write-Host "6. Deploying Web App to Firebase Hosting..." -ForegroundColor Cyan
firebase deploy --only hosting

Write-Host "Deployment complete! Visit https://$ProjectId.web.app" -ForegroundColor Green

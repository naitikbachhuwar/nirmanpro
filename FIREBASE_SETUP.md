# Connecting Your Own Firebase Project to NirmanPro

NirmanPro works immediately in **offline-local mode on this device** so you can test every feature right away. When you are ready for multi-device Cloud Firestore sync and Google Sign-In, follow these steps:

1. **Create your Firebase Project** at [console.firebase.google.com](https://console.firebase.google.com) under your own Google account.
2. **Enable Authentication** → Sign-in method → enable **Google**.
3. **Create a Cloud Firestore Database** (production mode) in your preferred region (for India, `asia-south1` Mumbai is recommended). *(Note: NirmanPro uses Cloud Firestore only — if you enabled Realtime Database, leave it unused with read/write locked to `false`.)*
4. **Apply Security Rules**: Open **Firestore Database → Rules**, paste the latest contents of `firestore.rules` from this project, and click **Publish**.
5. **Register a Web App** (Project Settings → General → Add Web App `</>`) and copy the config values into AI Studio **Secrets** (or a local `.env` file — never commit secret values to git):
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_DATABASE_ID` (leave blank for `(default)`)
6. **Authorized Domains**: In Firebase Authentication → Settings → Authorized domains, add your deployed app domain (and preview URL if testing inside AI Studio).

Once those variables are set, NirmanPro automatically enables Google Sign-In and Cloud Firestore with persistent multi-tab offline caching.

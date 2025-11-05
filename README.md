Ullas Fitness — Firebase Setup

This small web app includes optional Firebase integration for storing workout logs and showing real-time stats.

Quick overview
- The page will work offline/without Firebase for UI and local calorie calculation.
- To enable saving and real-time stats you must provide a Firebase project configuration and enable Authentication + Firestore.

Two ways to connect Firebase

1) Development (in-browser) — use the floating Dev panel
- Open `index.html` in your browser.
- Click the small ⚡ floating button (bottom-right) to open the Dev Firebase panel.
- Paste your `firebaseConfig` object (the JavaScript object from the Firebase console that contains apiKey, authDomain, projectId, etc.) into the textarea.
- Optionally paste a custom auth token if you use custom tokens. Leave empty to sign in anonymously.
- Click "Init Firebase". Watch the browser console for initialization logs.

2) Production / Embedded — provide `__firebase_config` before the module runs
- Build a small script tag before the main module that sets the global `__firebase_config` string. Example:

  <script>
    window.__firebase_config = JSON.stringify({
      apiKey: "...",
      authDomain: "...",
      projectId: "...",
      // rest of keys
    });
  </script>

- The page attempts to auto-initialize when `__firebase_config` is present.

What the integration does
- Auth: signs in anonymously by default, or with a provided custom token.
- Firestore: writes workout logs under `artifacts/{appId}/users/{userId}/workout_logs`.
- Real-time: listens to that collection and updates the stats panels.

Security notes
- Never store sensitive server keys in a public client. Use Firebase rules to protect your data.
- For production consider using server-side auth or custom tokens issued by your backend.

Troubleshooting
- If nothing saves after init: open the browser console to see initialization errors.
- Ensure Firestore is enabled and your Firestore rules permit reads/writes for the authenticated user.
- Check network permissions and CORS — Firebase hosts should be reachable from the client.

Next steps (optional)
- Add form validation UX improvements and offline caching.
- Add role-based user profiles and secure write rules.

If you'd like, I can also:
- Add a small sample `firebase.rules` snippet for Firestore.
- Add an automated test or a local dev Docker container.

Firestore rules and deploy

1) Example rules file
- I added a `firebase.rules` file in the project root. It allows authenticated users to read/write only their own workout logs under `artifacts/{appId}/users/{userId}/workout_logs`.

2) Deploy rules using Firebase CLI (PowerShell commands)

Install Firebase CLI (if not installed):

  npm install -g firebase-tools

Login and initialize (one-time):

  firebase login
  firebase init firestore

Deploy only rules (from the project root):

  firebase deploy --only firestore:rules

Local hosting for quick testing

Serve `index.html` locally (PowerShell):

  # Simple Python HTTP server (if Python is installed)
  python -m http.server 8000

  # Or use a small npm dev server
  npx serve -s . -l 5000

Then open http://localhost:8000 or http://localhost:5000 depending on the command you used.

Security reminder
- These rules are intentionally minimal. Review and test them thoroughly before using in production. Add rate-limiting, validation, and additional checks as needed.

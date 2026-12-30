MY LIFE v0.3 — prototype

Files:
- index.html: app structure
- style.css: responsive mobile-first UI
- app.js: IndexedDB persistence, habits, status logs, goals, tasks, time entries, JSON backup/restore
- manifest.webmanifest: PWA manifest
- sw.js: offline app-shell cache

Run locally:
Serve this folder over HTTPS or localhost (service workers require a secure context). Open index.html through the local server.
For iPhone installation, deploy the folder to an HTTPS host, open it in Safari, then Share > Add to Home Screen.

Important prototype limitations:
- This is a functional prototype, not a production-hardened app.
- Browser storage can be cleared by iOS/browser; export JSON backups regularly.
- No cloud sync, account, push notifications, encryption, or automated backup.
- Test backup/restore and offline behavior before relying on it.

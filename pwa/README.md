# Docket frontend PWAs

Each client has a separate manifest identity, service-worker scope and role-specific Workbox precache. Customer uses `/`, Driver `/driver/` and Admin `/admin/`. Existing routing and API prefixes stay unchanged.

The install control appears when the browser supplies an install prompt. On iOS it explains Safari's Share → Add to Home Screen flow. The installed app uses standalone display. Updates wait for the user to choose **Update app**; an update never silently reloads an open delivery form.

Only build-time static assets and the app shell are precached. API calls, authentication responses, private driver documents, delivery evidence and chat are not runtime cached. Customer/Admin server-backed actions still need a connection. Driver's existing IndexedDB outbox remains the only owner of offline delivery records and synchronization.

The root Customer service worker explicitly excludes `/driver/`, `/admin/`, `/api/`, `/identity/` and `/delivery/` navigation fallbacks. Workbox's broad cross-scope outdated-cache cleanup is disabled so updating one client cannot remove another client's precache.

## Local test

Browsers do not enable service workers or normal PWA installation on `http://192.168.1.8`. Keep the LAN deployment on HTTP and use an SSH tunnel on the laptop:

```bash
ssh -N -L 127.0.0.1:18080:127.0.0.1:80 basil@192.168.1.8
```

Keep the tunnel running and open:

- Customer: `http://localhost:18080/`
- Driver: `http://localhost:18080/driver/`
- Admin: `http://localhost:18080/admin/`

Chrome/Edge can offer their native app installation menu when browser policy permits it. Safari uses Add to Home Screen. Use the same localhost hostname and port for later visits: changing origin creates a different installation and different local storage. The tunnel is laptop-local; a phone using the raw HTTP LAN IP will not become installable through this laptop tunnel.

An installed app can open its cached shell offline after its first successful online visit. That does not make every authenticated workflow available offline. No API or credential caching is added here.

## Build/deployment

Run `npm ci && npm run build` in each client. Deploy **all** files in its `dist/` directory, including `sw.js`, Workbox chunks, manifest and PNG icons. Keep HTML, service workers and manifests revalidated rather than assigning an immutable cache lifetime. Fingerprinted static bundles can use long-lived immutable caching. Keep the established SPA fallbacks and role paths.

PWA metadata and icons derive their colors from `design-system/tokens.css`; there is no separate client palette. App icons reuse the existing parcel mark. `vite-plugin-pwa` is pinned in each client's package/lockfile and the shared build options live in `pwa/config.mts`.

For later HTTPS deployment, the same code works on the existing domain paths without hard-coded LAN/AWS addresses. This work does not change or deploy any AWS or GitHub resources.

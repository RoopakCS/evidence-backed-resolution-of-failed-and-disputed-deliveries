# LAN PWA validation

Verified on 8 December 2026 against the frontend builds served by `basil@192.168.1.8`. No push, GitHub operation or AWS deployment was performed for this change.

- Customer, Driver and Admin production builds passed, including generated service workers/manifests.
- Existing Customer tests: **50 passed**.
- Existing Driver tests: **13 passed**.
- Real Chromium PWA/browser checks: **14 passed**.
- Chromium reported no installability errors for each app in a fresh regular test profile, through the localhost SSH tunnel. Installation is disabled in private/incognito browser contexts.
- Each app had its own active service-worker controller, scope, manifest identity and precache. All three coexisted on the same origin.
- Cold navigations loaded the cached app shells while offline. API calls failed normally offline, rather than returning cached shell HTML. No API/private-document URLs were cached.
- Raw HTTP LAN access continued to work without falsely offering installation.
- A waiting worker update did not reload a form or discard its input. Clicking **Update app** activated/reloaded it; sibling caches survived. This update was simulated using an isolated laptop proxy, without modifying the deployed worker or server data.
- No uncaught application errors were detected during the browser checks.

The tested Chromium install criteria and prompt availability do not guarantee that every browser/device policy permits installation. Existing Driver device restrictions and offline delivery synchronization remain unchanged.

## Repeat browser checks

Keep the localhost tunnel in the README running. Install temporary Playwright tooling outside the repository; do not add it to a production client dependency set:

```bash
npm install --prefix /tmp/docket-pwa-browser playwright
node /tmp/docket-pwa-browser/node_modules/playwright/cli.js install chromium
PWA_TEST_TOOLS=/tmp/docket-pwa-browser node pwa/browser-tests.mjs
```

The harness uses localhost ports 18080 (SSH tunnel) and 18081 (isolated update-test proxy), synthetic form text, and a fresh temporary browser profile. It does not log in or submit delivery/customer data. Screenshots are written under ignored `pwa/test-results/`.

## Changes ready for review

Review `git diff` and `git status` in `/home/basil/Docket`. Include the new shared `pwa/` directory, each client's icon PNGs and `pwa-env.d.ts`, plus modified Vite configs, HTML entries, main entries and package/lockfiles if committing later. Generated `dist/` files remain build output.

Nginx changes live outside Git. The supplied `nginx-lan.conf.example` records the six metadata/worker locations used locally. The deployment backed up the full prior Nginx configuration and previous frontend assets at `/var/backups/docket-pwa/20261208T141405Z/`. No backend services were restarted.

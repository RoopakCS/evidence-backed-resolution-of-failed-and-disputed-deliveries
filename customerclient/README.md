# React + TypeScript + Vite

## Docket AI Assistant

The authenticated `/assistant` page uses the shared customer sidebar and the existing
`fetchWithAuth` JWT/refresh flow. It calls only `GET /api/chat/history` and
`POST /api/chat/messages` (`{ "message": "..." }`). Backend numeric sender values are
0 (customer), 1 (assistant), and 2 (internal tool; not displayed).

For local development, Vite routes `/api/chat` to `http://localhost:5004` before the
general IdentityService proxy. Set `VITE_CHATBOT_API_URL` in the Vite process environment
to use another ChatbotService URL. Restart Vite after changing that environment variable.
This is a server-side proxy target; browsers continue calling the portal origin.
In production, the portal's API gateway/reverse proxy must route `/api/chat` to
ChatbotService. If `VITE_API_BASE_URL` is set, it must identify the common API gateway
that also routes chat, rather than IdentityService alone. No chatbot key belongs in
frontend configuration.

The current backend returns one complete reply and exposes no streaming/tool-status
events. The UI therefore selects one general activity line per pending request; it
does not simulate tools or a final-answer phase. Lines are randomly selected with
the previous line excluded. Light humour is restricted to clearly casual English
greetings/shipment-list requests; serious and ambiguous questions get neutral wording.

History remains owned by the backend (one conversation selected by authenticated user;
no conversation ID in POST). No transcript is kept in browser storage. A user-scoped
draft is retained in sessionStorage across network failures or reauthentication and
cleared after a confirmed successful reply. Failed submissions require a history
reload before resending because the backend can persist a user message before a later
failure; the client does not automatically retry network failures. Navigating away
cancels the request, and reopening the page reloads persisted history.

Assistant Markdown supports paragraphs, emphasis, lists and tables. Raw HTML and remote
images are disabled; only HTTP(S) links are clickable. The existing DTO supplies text
and optional citations, not typed shipment-card data or tool events. The UI never
derives shipment records from invented fields or calls internal tools directly.

Run `npm test` (Node 22.6+ with type stripping), `npm run build`, and `npm run lint`.
The chat contract/activity tests use Node's built-in test runner, with no added test
framework. The installed `.agents` skill contains its own showcase source, which is
outside application coverage and may trigger the repository-wide lint rule; use
`node node_modules/eslint/bin/eslint.js src vite.config.ts eslint.config.js tests/chat.test.mjs`
to lint the application and chat tests independently.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

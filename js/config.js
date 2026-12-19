/* ============================================================
   config.js — Central configuration for the Termio client
   ============================================================
   Edit this file to point the client at your backend.

   ── CORS NOTE (important) ───────────────────────────────────
   Browsers block cross-origin requests unless the backend
   explicitly allows the client's origin. Your Django settings
   currently allow only:

       CORS_ALLOWED_ORIGINS = [
           "http://localhost:3000",
           "http://127.0.0.1:3000",
       ]

   The client is served from a DIFFERENT origin (for example
   http://127.0.0.1:8765 when running `python -m http.server 8765`,
   or any file/static host). That is why fetch() fails with
   "Failed to fetch" — the browser blocked the request.

   FIX (pick ONE):

   1) Add the client's origin to Django's CORS_ALLOWED_ORIGINS.
      Example (.env):
         CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://127.0.0.1:8765,http://localhost:8765

   2) Serve the client from one of the already-allowed origins
      (port 3000) — e.g. `python -m http.server 3000` from the
      client folder.

   3) During development only, set in Django settings:
         CORS_ALLOW_ALL_ORIGINS = True
      (do NOT use this in production)

   Also make sure `django-cors-headers` is installed and added to
   INSTALLED_APPS + MIDDLEWARE, and that `CORS_ORIGIN_ALLOW_ALL`
   is not overriding your list.
   ============================================================ */

window.TermioConfig = {
  // Backend schedule-generation endpoint.
  // Change this if your backend lives at a different host/port.
  API_ENDPOINT: 'https://termino-service-z0j-termino1.runflare.cloud/api/v1/schedules/generate/',

  // Fallback sample response (used when the backend is unreachable,
  // so the UI can still be previewed). Set to null to disable.
  SAMPLE_RESPONSE_URL: 'data/sample-response.json',

  // Request timeout in milliseconds.
  REQUEST_TIMEOUT_MS: 45000,

  // Set to true to skip the backend entirely and always use the
  // sample response (useful for UI-only demos).
  FORCE_SAMPLE: false
};
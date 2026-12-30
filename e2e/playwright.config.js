// E2E + accessibility tests. Starts its own backend (fresh SQLite DB) and static frontend on separate ports,
// so it never touches a developer's running servers or dev.db.
const { defineConfig } = require("@playwright/test");
const fs = require("fs");
const os = require("os");
const path = require("path");

const API_PORT = 8001, WEB_PORT = 5174;
const backend = path.join(__dirname, "..", "backend");
const venv = path.join(backend, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const python = process.env.PYTHON || (fs.existsSync(venv) ? venv : "python");
const db = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "nagaria-e2e-")), "e2e.db");

// Test-only admin for the throwaway database above (same pattern as backend/tests/conftest.py).
process.env.E2E_ADMIN_EMAIL = "e2e-admin@example.com";
process.env.E2E_ADMIN_PASSWORD = "e2e-admin-pass-123";
process.env.E2E_API = `http://localhost:${API_PORT}`;

module.exports = defineConfig({
  testDir: "tests",
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  // Locally: the installed Chrome (no browser download). CI installs Playwright's Chromium.
  use: { baseURL: `http://localhost:${WEB_PORT}`, locale: "he-IL", trace: "retain-on-failure",
         channel: process.env.CI ? undefined : "chrome" },
  webServer: [
    {
      command: `"${python}" -m uvicorn app.main:app --port ${API_PORT}`,
      cwd: backend,
      url: `http://localhost:${API_PORT}/health`,
      env: { ...process.env, APP_ENV: "development", DATABASE_URL: `sqlite:///${db}`, AI_ENABLED: "false",
             CORS_ORIGINS: `http://localhost:${WEB_PORT}`, FRONTEND_URL: `http://localhost:${WEB_PORT}`,
             PUBLIC_API_URL: `http://localhost:${API_PORT}`,
             ADMIN_EMAIL: process.env.E2E_ADMIN_EMAIL, ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD },
      reuseExistingServer: false,
    },
    {
      // http.server queues only 5 connections and refuses the rest, which fails random tests when workers run in parallel.
      command: `"${python}" -c "import runpy, socketserver, sys; socketserver.TCPServer.request_queue_size = 128; sys.argv = ['http.server', '${WEB_PORT}']; runpy.run_module('http.server', run_name='__main__')"`,
      cwd: path.join(__dirname, "..", "frontend"),
      url: `http://localhost:${WEB_PORT}/index.html`,
      reuseExistingServer: false,
    },
  ],
});

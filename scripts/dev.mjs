import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { ensurePythonBackendEnv } from './ensure-backend.mjs';

const rootDir = process.cwd();
const backendDir = path.join(rootDir, 'backend');
const backendPort = process.env.BACKEND_PORT || '8001';

const backendEnv = {
  ...process.env,
  PYTHONUNBUFFERED: '1',
};

const frontendEnv = {
  ...process.env,
  BACKEND_API_URL: process.env.BACKEND_API_URL || `http://127.0.0.1:${backendPort}`,
};

// Always start Next.js immediately so port 3000 responds to pre-warming without delay.
const nextBin = path.join(rootDir, 'node_modules', '.bin', 'next');
const frontendProc = spawn(nextBin, ['dev', '-p', '3000'], {
  cwd: rootDir,
  env: frontendEnv,
  stdio: 'inherit',
});

let backendProc = null;
let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (backendProc && !backendProc.killed) {
    try {
      backendProc.kill(signal);
    } catch {
      // ignore
    }
  }
  if (!frontendProc.killed) {
    try {
      frontendProc.kill(signal);
    } catch {
      // ignore
    }
  }
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

frontendProc.on('error', (err) => {
  console.error('[StockShield] Failed to launch Next.js dev server:', err);
  if (!shuttingDown) {
    shutdown('SIGTERM');
    process.exit(1);
  }
});

frontendProc.on('exit', (code) => {
  if (!shuttingDown) {
    shutdown('SIGTERM');
    process.exit(code ?? 0);
  }
});

async function isBackendHealthy() {
  try {
    const res = await fetch(`http://127.0.0.1:${backendPort}/api/v1/health`, {
      signal: AbortSignal.timeout(1000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function startBackend() {
  try {
    const { venvUvicorn, venvPython } = await ensurePythonBackendEnv();
    if (shuttingDown || (await isBackendHealthy())) return;

    const cmd = existsSync(venvUvicorn) ? venvUvicorn : venvPython;
    const args = existsSync(venvUvicorn)
      ? ['app.main:app', '--host', '127.0.0.1', '--port', backendPort]
      : ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', backendPort];

    backendProc = spawn(cmd, args, {
      cwd: backendDir,
      env: backendEnv,
      stdio: 'inherit',
    });

    backendProc.on('error', (err) => {
      console.error('[StockShield] Backend process spawn error:', err);
    });

    backendProc.on('exit', (code) => {
      if (!shuttingDown) {
        console.error(`[StockShield] Python backend exited with code ${code}; on-demand supervisor remains active.`);
      }
    });
  } catch (err) {
    console.error('[StockShield] Failed to bootstrap Python backend:', err);
  }
}

void startBackend();

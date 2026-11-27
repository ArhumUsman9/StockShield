import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const DEFAULT_LOCAL_PORT = process.env.BACKEND_PORT || '8001';
const DEFAULT_LOCAL_URL = `http://127.0.0.1:${DEFAULT_LOCAL_PORT}`;

type SupervisorState = {
  readyPromise: Promise<string> | null;
  lastReadyAt: number;
};

const g = globalThis as typeof globalThis & {
  __stockshieldBackendSupervisor?: SupervisorState;
};

if (!g.__stockshieldBackendSupervisor) {
  g.__stockshieldBackendSupervisor = {
    readyPromise: null,
    lastReadyAt: 0,
  };
}

function getConfiguredBackendBase(): string {
  return (process.env.BACKEND_API_URL || DEFAULT_LOCAL_URL).replace(/\/+$/, '');
}

function isLocalLoopback(url: string): boolean {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(url);
}

async function isHealthy(baseUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/api/v1/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function ensureBackendReady(): Promise<string> {
  const baseUrl = getConfiguredBackendBase();
  if (!isLocalLoopback(baseUrl)) {
    return baseUrl;
  }

  const state = g.__stockshieldBackendSupervisor!;
  if (Date.now() - state.lastReadyAt < 10_000 && (await isHealthy(baseUrl))) {
    return baseUrl;
  }

  if (!state.readyPromise) {
    state.readyPromise = (async () => {
      if (await isHealthy(baseUrl)) {
        state.lastReadyAt = Date.now();
        return baseUrl;
      }

      const rootDir = process.cwd();
      const backendDir = path.join(rootDir, 'backend');
      const venvPython = path.join(backendDir, '.venv', 'bin', 'python');
      const venvAlembic = path.join(backendDir, '.venv', 'bin', 'alembic');
      const venvUvicorn = path.join(backendDir, '.venv', 'bin', 'uvicorn');
      const bootstrapScript = path.join(rootDir, 'scripts', 'ensure-backend.mjs');

      if (!existsSync(venvUvicorn) && existsSync(bootstrapScript)) {
        await execFileAsync('node', [bootstrapScript], {
          cwd: rootDir,
          env: { ...process.env, PYTHONUNBUFFERED: '1' },
          timeout: 120_000,
        }).catch(() => undefined);
      }

      const pythonBin = existsSync(venvPython) ? venvPython : 'python3';
      const uvicornBin = existsSync(venvUvicorn) ? venvUvicorn : 'uvicorn';
      const dbFile = path.join(backendDir, 'stockshield_dev.db');

      if (!existsSync(dbFile) && existsSync(venvAlembic)) {
        await execFileAsync(venvAlembic, ['upgrade', 'head'], {
          cwd: backendDir,
          env: { ...process.env, PYTHONUNBUFFERED: '1' },
          timeout: 30_000,
        }).catch(() => undefined);
      }

      const parsedPort = new URL(baseUrl).port || DEFAULT_LOCAL_PORT;
      const args = existsSync(venvUvicorn)
        ? ['app.main:app', '--host', '127.0.0.1', '--port', parsedPort]
        : ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', parsedPort];
      const cmd = existsSync(venvUvicorn) ? uvicornBin : pythonBin;

      let spawnFailed = false;
      const proc = spawn(cmd, args, {
        cwd: backendDir,
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
        stdio: 'ignore',
        detached: true,
      });
      proc.on('error', () => {
        spawnFailed = true;
      });
      proc.on('exit', () => {
        spawnFailed = true;
      });
      proc.unref();

      for (let attempt = 0; attempt < 40; attempt += 1) {
        if (await isHealthy(baseUrl)) {
          state.lastReadyAt = Date.now();
          return baseUrl;
        }
        if (spawnFailed) {
          break;
        }
        await new Promise((r) => setTimeout(r, 250));
      }

      return baseUrl;
    })().finally(() => {
      state.readyPromise = null;
    });
  }

  return state.readyPromise;
}

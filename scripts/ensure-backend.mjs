import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const rootDir = process.cwd();
const backendDir = path.join(rootDir, 'backend');
const venvDir = path.join(backendDir, '.venv');
const venvPython = path.join(venvDir, 'bin', 'python');
const venvPip = path.join(venvDir, 'bin', 'pip');
const venvAlembic = path.join(venvDir, 'bin', 'alembic');
const venvUvicorn = path.join(venvDir, 'bin', 'uvicorn');
const lockDir = '/tmp/stockshield-venv-bootstrap.lock';

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function acquireLock(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      mkdirSync(lockDir);
      return true;
    } catch {
      sleepMs(500);
    }
  }
  return false;
}

function releaseLock() {
  try {
    rmSync(lockDir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors
  }
}

export async function ensurePythonBackendEnv() {
  if (!existsSync(venvUvicorn)) {
    const acquired = acquireLock();
    try {
      if (!existsSync(venvUvicorn)) {
        if (!existsSync(venvPython)) {
          execFileSync('python3', ['-m', 'venv', '--without-pip', venvDir], {
            cwd: rootDir,
            stdio: 'inherit',
          });
        }

        if (!existsSync(venvPip)) {
          const getPipPath = '/tmp/stockshield-get-pip.py';
          if (!existsSync(getPipPath)) {
            const res = await fetch('https://bootstrap.pypa.io/get-pip.py');
            if (!res.ok) {
              throw new Error(`Failed to download get-pip.py (${res.status})`);
            }
            const buf = Buffer.from(await res.arrayBuffer());
            writeFileSync(getPipPath, buf);
          }
          execFileSync(venvPython, [getPipPath, '--no-warn-script-location'], {
            cwd: rootDir,
            stdio: 'inherit',
          });
        }

        execFileSync(
          venvPip,
          ['install', '--no-cache-dir', '--no-warn-script-location', '-r', 'requirements.txt'],
          {
            cwd: backendDir,
            stdio: 'inherit',
          }
        );
      }
    } finally {
      if (acquired) releaseLock();
    }
  }

  if (existsSync(venvAlembic)) {
    const dbFile = path.join(backendDir, 'stockshield_dev.db');
    if (!existsSync(dbFile)) {
      execFileSync(venvAlembic, ['upgrade', 'head'], {
        cwd: backendDir,
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
        stdio: 'inherit',
      });
    }
  }

  return { venvPython, venvUvicorn, venvAlembic };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  ensurePythonBackendEnv().catch((err) => {
    console.error('[StockShield] Backend environment bootstrap failed:', err);
    process.exit(1);
  });
}

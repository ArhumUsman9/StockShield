import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const backendDir = path.join(rootDir, 'backend');
const venvUvicorn = path.join(backendDir, '.venv', 'bin', 'uvicorn');
const uvicornBin = existsSync(venvUvicorn) ? venvUvicorn : 'uvicorn';

const backendEnv = {
  ...process.env,
  PYTHONUNBUFFERED: '1',
};

const frontendEnv = {
  ...process.env,
  BACKEND_API_URL: process.env.BACKEND_API_URL || 'http://127.0.0.1:8000',
};

const backendProc = spawn(
  uvicornBin,
  ['app.main:app', '--host', '127.0.0.1', '--port', '8000'],
  {
    cwd: backendDir,
    env: backendEnv,
    stdio: 'inherit',
  }
);

const nextBin = path.join(rootDir, 'node_modules', '.bin', 'next');
const frontendProc = spawn(nextBin, ['dev', '-p', '3000'], {
  cwd: rootDir,
  env: frontendEnv,
  stdio: 'inherit',
});

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (!backendProc.killed) backendProc.kill(signal);
  if (!frontendProc.killed) frontendProc.kill(signal);
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

backendProc.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`Backend process exited unexpectedly with code ${code}`);
    shutdown('SIGTERM');
    process.exit(code ?? 1);
  }
});

frontendProc.on('exit', (code) => {
  if (!shuttingDown) {
    shutdown('SIGTERM');
    process.exit(code ?? 0);
  }
});

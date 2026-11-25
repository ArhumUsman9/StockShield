#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"

echo "[StockShield] Installing Node.js dependencies..."
cd "$ROOT_DIR"
npm install

echo "[StockShield] Preparing Python 3 virtual environment..."
cd "$BACKEND_DIR"
if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi

.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt

echo "[StockShield] Running Alembic database migrations..."
.venv/bin/alembic upgrade head

echo "[StockShield] Setup complete. Start locally with: npm run dev"

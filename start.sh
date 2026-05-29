#!/usr/bin/env bash
# Inicia os três servidores: Dash (Tab 1), FastAPI backend, React frontend
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Load nvm if available
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

# Determine python
PYTHON=$(command -v python3 || command -v python)
# Determine npm
NPM=$(command -v npm)

echo "==> Iniciando Dash (Alocação) na porta 8050..."
"$PYTHON" app.py &
DASH_PID=$!

echo "==> Iniciando FastAPI (Planning API) na porta 8051..."
"$PYTHON" -m uvicorn planning_backend:app --host 0.0.0.0 --port 8051 --reload &
API_PID=$!

echo "==> Iniciando React frontend na porta 3000..."
cd frontend
"$NPM" run dev &
FRONT_PID=$!
cd ..

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Abre o navegador em: http://localhost:3000"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "  [Ctrl+C para parar todos os servidores]"
echo ""

trap "kill $DASH_PID $API_PID $FRONT_PID 2>/dev/null; exit" INT TERM
wait

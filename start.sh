#!/bin/bash
set -e

# ─────────────────────────────────────────────────────────────
#  Real-Time Multilingual Voice AI Agent — Start Script
#  Runs the fully containerized stack via Docker Compose
# ─────────────────────────────────────────────────────────────

# ── 1. Load .env if present ───────────────────────────────────
if [ -f ".env" ]; then
    echo "📦 Loading environment from .env..."
    set -a && source .env && set +a
fi

# ── 2. Validate required env vars ────────────────────────────
if [ -z "$GROQ_API_KEY" ] || [ "$GROQ_API_KEY" = "your_groq_api_key_here" ]; then
    echo ""
    echo "❌ ERROR: GROQ_API_KEY is not set or is still the placeholder."
    echo "   → Open .env and set your key from https://console.groq.com"
    echo ""
    exit 1
fi

echo "✅ GROQ_API_KEY loaded"

# ── 3. Check Docker is running ────────────────────────────────
if ! docker info > /dev/null 2>&1; then
    echo ""
    echo "❌ ERROR: Docker is not running."
    echo "   → Start Docker Desktop and try again."
    echo ""
    exit 1
fi

echo "✅ Docker is running"

# ── 4. Launch the stack ───────────────────────────────────────
PORT="${PORT:-7860}"

echo ""
echo "🚀 Starting Voice AI Agent stack..."
echo "   → App:       http://localhost:$PORT"
echo "   → WebSocket: ws://localhost:$PORT/ws/voice"
echo "   → Health:    http://localhost:$PORT/health"
echo ""

docker compose up --build "$@"

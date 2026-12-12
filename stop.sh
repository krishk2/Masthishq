#!/usr/bin/env bash
# ==============================================================================
# Masthishq - Quick Stop Script
# Kills running backend (port 7860) and frontend (port 5173) processes.
# ==============================================================================

echo "Stopping Masthishq services..."

# Kill by ports
for PORT in 7860 5173; do
    fuser -k -9 "${PORT}/tcp" 2>/dev/null || true
    PID=$(lsof -ti :$PORT 2>/dev/null)
    if [ -n "$PID" ]; then
        echo "Killing process on port $PORT (PID: $PID)..."
        kill -9 $PID 2>/dev/null || true
    fi
done

# Kill by process names
pkill -9 -f "uvicorn app.main:app" 2>/dev/null || true
pkill -9 -f "vite" 2>/dev/null || true

echo "Done! All Masthishq services stopped."

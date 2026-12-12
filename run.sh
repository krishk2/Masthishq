#!/usr/bin/env bash
# ==============================================================================
# Masthishq - Quick Start Launcher
# Launches both Backend (Python FastAPI in .venv) and Frontend (Vite React)
# in separate terminal windows.
# ==============================================================================

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_PORT=7860
FRONTEND_PORT=5173

# Ensure Node/NVM is available in PATH (critical for desktop/GUI launchers)
if [ -d "$HOME/.nvm" ]; then
    export NVM_DIR="$HOME/.nvm"
    [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
fi
export PATH="$HOME/.local/bin:$PATH"

# Virtual Environment Path
VENV_ACTIVATE="$PROJECT_DIR/.venv/bin/activate"

# Release existing processes and ports
for PORT in $BACKEND_PORT $FRONTEND_PORT; do
    fuser -k -9 "${PORT}/tcp" 2>/dev/null || true
    OCCUPIED_PID=$(lsof -ti :$PORT 2>/dev/null)
    if [ -n "$OCCUPIED_PID" ]; then
        kill -9 $OCCUPIED_PID 2>/dev/null || true
    fi
done
pkill -9 -f "uvicorn app.main:app" 2>/dev/null || true
pkill -9 -f "vite" 2>/dev/null || true

# Detect installed terminal emulator
detect_terminal() {
    # If no display server is available, fallback to console mode
    if [ -z "$DISPLAY" ] && [ -z "$WAYLAND_DISPLAY" ]; then
        echo ""
        return
    fi

    if command -v gnome-terminal >/dev/null 2>&1; then
        echo "gnome-terminal"
    elif command -v x-terminal-emulator >/dev/null 2>&1; then
        echo "x-terminal-emulator"
    elif command -v xfce4-terminal >/dev/null 2>&1; then
        echo "xfce4-terminal"
    elif command -v konsole >/dev/null 2>&1; then
        echo "konsole"
    elif command -v kitty >/dev/null 2>&1; then
        echo "kitty"
    elif command -v alacritty >/dev/null 2>&1; then
        echo "alacritty"
    elif command -v xterm >/dev/null 2>&1; then
        echo "xterm"
    else
        echo ""
    fi
}

TERM_CMD=$(detect_terminal)

# Backend command script executed inside the Backend terminal window
BACKEND_SCRIPT="
echo '=======================================================';
echo '   🧠  MASTHISHQ BACKEND SERVER (FastAPI + Uvicorn)    ';
echo '=======================================================';
echo 'Directory   : $PROJECT_DIR';
echo 'Environment : Activating .venv ...';
cd '$PROJECT_DIR';
if [ -f '$VENV_ACTIVATE' ]; then
    source '$VENV_ACTIVATE';
    PYTHON_EXEC='$PROJECT_DIR/.venv/bin/python';
else
    PYTHON_EXEC='python';
fi
echo 'Python      : '\$PYTHON_EXEC;
echo 'Port        : http://0.0.0.0:$BACKEND_PORT';
echo '-------------------------------------------------------';
echo 'Starting server with auto-reload...';
\$PYTHON_EXEC -m uvicorn app.main:app --host 0.0.0.0 --port $BACKEND_PORT --reload;
echo '';
echo '-------------------------------------------------------';
echo 'Backend process stopped.';
read -p 'Press [Enter] to close this window...'
"

# Frontend command script executed inside the Frontend terminal window
FRONTEND_SCRIPT="
echo '=======================================================';
echo '   ⚛️   MASTHISHQ FRONTEND SERVER (Vite + React)        ';
echo '=======================================================';
echo 'Directory   : $PROJECT_DIR/frontend';
echo 'Local URL   : http://localhost:'$FRONTEND_PORT;
echo 'Network URL : http://'\$(hostname -I | awk '{print \$1}')':$FRONTEND_PORT';
echo '-------------------------------------------------------';
if [ -d \"\$HOME/.nvm\" ]; then
    export NVM_DIR=\"\$HOME/.nvm\";
    [ -s \"\$NVM_DIR/nvm.sh\" ] && \. \"\$NVM_DIR/nvm.sh\";
fi
export PATH=\"\$HOME/.local/bin:\$PATH\";
cd '$PROJECT_DIR/frontend';
echo 'Node version: '\$(node -v 2>/dev/null || echo 'not found');
echo 'Starting Vite development server...';
npm run dev;
echo '';
echo '-------------------------------------------------------';
echo 'Frontend process stopped.';
read -p 'Press [Enter] to close this window...'
"

# Launch both terminal windows
case "$TERM_CMD" in
    gnome-terminal)
        gnome-terminal --title="Masthishq Backend (Port $BACKEND_PORT)" -- bash -c "$BACKEND_SCRIPT"
        sleep 0.8
        gnome-terminal --title="Masthishq Frontend (Port $FRONTEND_PORT)" -- bash -c "$FRONTEND_SCRIPT"
        ;;
    x-terminal-emulator)
        x-terminal-emulator -T "Masthishq Backend" -e bash -c "$BACKEND_SCRIPT" &
        sleep 0.3
        x-terminal-emulator -T "Masthishq Frontend" -e bash -c "$FRONTEND_SCRIPT" &
        ;;
    xfce4-terminal)
        xfce4-terminal --title="Masthishq Backend" -e "bash -c \"$BACKEND_SCRIPT\"" &
        sleep 0.3
        xfce4-terminal --title="Masthishq Frontend" -e "bash -c \"$FRONTEND_SCRIPT\"" &
        ;;
    konsole)
        konsole --new-tab -p tabtitle="Masthishq Backend" -e bash -c "$BACKEND_SCRIPT" &
        sleep 0.3
        konsole --new-tab -p tabtitle="Masthishq Frontend" -e bash -c "$FRONTEND_SCRIPT" &
        ;;
    kitty)
        kitty --title "Masthishq Backend" bash -c "$BACKEND_SCRIPT" &
        sleep 0.3
        kitty --title "Masthishq Frontend" bash -c "$FRONTEND_SCRIPT" &
        ;;
    alacritty)
        alacritty --title "Masthishq Backend" -e bash -c "$BACKEND_SCRIPT" &
        sleep 0.3
        alacritty --title "Masthishq Frontend" -e bash -c "$FRONTEND_SCRIPT" &
        ;;
    xterm)
        xterm -title "Masthishq Backend" -e bash -c "$BACKEND_SCRIPT" &
        sleep 0.3
        xterm -title "Masthishq Frontend" -e bash -c "$FRONTEND_SCRIPT" &
        ;;
    *)
        echo "No graphical terminal emulator found. Running in background..."
        cd "$PROJECT_DIR"
        source "$VENV_ACTIVATE"
        python -m uvicorn app.main:app --host 0.0.0.0 --port $BACKEND_PORT --reload &
        BACKEND_PID=$!
        cd "$PROJECT_DIR/frontend"
        npm run dev &
        FRONTEND_PID=$!
        echo "Backend PID: $BACKEND_PID"
        echo "Frontend PID: $FRONTEND_PID"
        trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit" INT TERM
        wait
        ;;
esac

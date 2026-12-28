# Stage 1: Build the React + Vite frontend into /build/dist
FROM node:22-slim AS frontend-builder
WORKDIR /build

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src

RUN npm run build


# Stage 2: Production single-server runtime (FastAPI + React dist/ + Node 22 Lilo engine)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    NODE_ENV=production

WORKDIR /app

# Install native runtime libs for onnxruntime/Pillow/scipy + Node.js 22 for Lilo digitization worker
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gnupg \
    libgomp1 \
    libglib2.0-0 \
    && mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
       | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" \
       > /etc/apt/sources.list.d/nodesource.list \
    && apt-get update && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# Install Python backend dependencies (FastAPI, rembg, onnxruntime, pyembroidery, vtracer)
COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --upgrade pip && pip install -r backend/requirements.txt

# Install esbuild at repo root so backend/workers/lilo_bridge.mjs can bundle @lilo/engine
# (Copy package.json after installing esbuild so npm does not pull frontend-only packages here)
RUN npm install --no-save --no-package-lock esbuild
COPY package.json ./package.json

# Copy @lilo/engine runtime code + thread/font data and install production Node dependencies
COPY tools/lilo/LICENSE tools/lilo/NOTICE.md ./tools/lilo/
COPY tools/lilo/data ./tools/lilo/data
COPY tools/lilo/engine/package.json tools/lilo/engine/package-lock.json ./tools/lilo/engine/
RUN npm --prefix tools/lilo/engine ci --omit=dev
COPY tools/lilo/engine/src ./tools/lilo/engine/src
COPY tools/lilo/engine/tsconfig.json ./tools/lilo/engine/tsconfig.json

# Copy backend source and pre-built frontend dist/
COPY backend ./backend
COPY --from=frontend-builder /build/dist ./dist

# Pre-compile @lilo/engine bundle and pre-cache free high-accuracy silueta (~43 MB) outside volume mount
ENV REMBG_HOME=/opt/rembg_models \
    REMBG_MODEL=silueta \
    MAX_REMBG_EDGE=1024
RUN mkdir -p /opt/rembg_models \
    && node backend/workers/lilo_bridge.mjs --list-threads > /dev/null \
    && python -c "import rembg; rembg.new_session('silueta')"

# Prepare private storage directories (mount a persistent volume at /app/backend/storage on Railway/Render)
RUN mkdir -p \
    /app/backend/storage/designs \
    /app/backend/storage/catalog \
    /app/backend/storage/premade \
    /app/backend/storage/rembg_models \
    /app/backend/storage/dev_outbox

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
    CMD curl -fsS http://127.0.0.1:${PORT:-8000}/api/health || exit 1

CMD ["sh", "-c", "uvicorn main:app --app-dir backend --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]

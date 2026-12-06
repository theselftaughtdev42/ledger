# One container: builds the React app, then serves it and the API with FastAPI.
# Base images are pinned by digest; Dependabot keeps tags and digests current.
FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM ghcr.io/astral-sh/uv:0.13.13@sha256:b22461f453ec935bce4a4c3f81f6a0b108868936a28d19ba268187a561bb27af AS uv

# Python's standard sqlite3 module is included: Frank's backups run it from this image.
FROM python:3.15-slim@sha256:08a4c22c92b79ec821a7ad49768480039ee5b7accac3955228e75366e30abc8e
WORKDIR /app/backend
COPY --from=uv /uv /bin/uv
COPY backend/pyproject.toml backend/uv.lock backend/.python-version ./
RUN uv sync --locked --no-dev --no-cache
ENV PATH="/app/backend/.venv/bin:$PATH"
COPY backend/app ./app
COPY --from=frontend /app/backend/static ./static
ENV LEDGER_DATABASE_URL=sqlite:////data/ledger.db
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4)"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

# One container: builds the React app, then serves it and the API with FastAPI.
FROM node:22-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim
WORKDIR /app/backend
COPY --from=ghcr.io/astral-sh/uv:0.13.0 /uv /bin/uv
COPY backend/pyproject.toml backend/uv.lock backend/.python-version ./
RUN uv sync --locked --no-dev --no-cache
ENV PATH="/app/backend/.venv/bin:$PATH"
COPY backend/app ./app
COPY --from=frontend /app/backend/static ./static
ENV LEDGER_DATABASE_URL=sqlite:////data/ledger.db
VOLUME /data
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

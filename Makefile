# Matches the Dockerfile. Any 3.12+ works: make install PYTHON=python3.12
PYTHON ?= python3.13
IMAGE  ?= ledger
PORT   ?= 8000

VENV := backend/.venv
VENV_STAMP := $(VENV)/.installed
NODE_STAMP := frontend/node_modules/.installed

.DEFAULT_GOAL := help
.PHONY: help install dev api web test typecheck check build serve docker-build docker-run clean

help: ## List commands
	@awk -F ':.*## ' '/^[a-z-]+:.*## /{printf "  %-14s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

install: $(VENV_STAMP) $(NODE_STAMP) ## Install backend and frontend dependencies

$(VENV_STAMP): backend/requirements.txt backend/requirements-dev.txt
	$(PYTHON) -m venv $(VENV)
	$(VENV)/bin/pip install -q -r backend/requirements-dev.txt
	@touch $@

$(NODE_STAMP): frontend/package.json frontend/package-lock.json
	cd frontend && npm ci
	@touch $@

dev: install ## Run API (:8000) and frontend (:5173) with hot reload
	@$(MAKE) -j2 api web

api: $(VENV_STAMP) ## Run the API only
	cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000

web: $(NODE_STAMP) ## Run the frontend only
	cd frontend && npm run dev

test: $(VENV_STAMP) ## Run API tests
	cd backend && .venv/bin/pytest

typecheck: $(NODE_STAMP) ## Typecheck the frontend
	cd frontend && npm run typecheck

check: test typecheck ## Run tests and typecheck

build: $(NODE_STAMP) ## Build the frontend into backend/static
	cd frontend && npm run build

serve: build $(VENV_STAMP) ## Build, then serve everything from FastAPI
	cd backend && .venv/bin/uvicorn app.main:app --port $(PORT)

docker-build: ## Build the Docker image
	docker build -t $(IMAGE) .

docker-run: docker-build ## Build and run the image, data in the ledger-data volume
	docker run --rm -p $(PORT):8000 -v ledger-data:/data $(IMAGE)

clean: ## Remove dependencies and build output (keeps the database)
	rm -rf $(VENV) frontend/node_modules backend/static backend/.pytest_cache
	find frontend -name '*.tsbuildinfo' -delete
	find backend -name __pycache__ -type d -prune -exec rm -rf {} +

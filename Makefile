IMAGE ?= ledger
PORT  ?= 8000

NODE_STAMP := frontend/node_modules/.installed
E2E_STAMP  := e2e/node_modules/.installed

# Locally you're signed in as an admin called "dev" (LEDGER_DEV_ADMIN=0 for a
# non-admin), unless you point Ledger at a real OIDC provider with
# LEDGER_OIDC_ISSUER (see README).
DEV_LOGIN := $(if $(LEDGER_OIDC_ISSUER),,LEDGER_DEV_LOGIN_AS=$(or $(LEDGER_DEV_LOGIN_AS),dev))

.DEFAULT_GOAL := help
.PHONY: help install dev api web design test test-api test-web typecheck check e2e game build serve migration docker-build docker-run clean

help: ## List commands
	@awk -F ':.*## ' '/^[a-z-]+:.*## /{printf "  %-14s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

install: $(NODE_STAMP) ## Install backend and frontend dependencies
	cd backend && uv sync --locked

$(NODE_STAMP): frontend/package.json frontend/package-lock.json
	cd frontend && npm ci
	@touch $@

dev: install ## Run API (:8000) and frontend (:5173) with hot reload
	@$(MAKE) -j2 api web

api: ## Run the API only
	cd backend && $(DEV_LOGIN) uv run --locked uvicorn app.main:app --reload --port 8000

web: $(NODE_STAMP) ## Run the frontend only
	cd frontend && npm run dev

design: $(NODE_STAMP) ## Open the design system page (dev only, no API needed)
	cd frontend && npm run dev -- --open /design-system.html

test: test-api test-web ## Run all tests

test-api: ## Run API tests
	cd backend && uv run --locked pytest

test-web: $(NODE_STAMP) ## Run frontend unit tests (Node's test runner)
	cd frontend && npm test

typecheck: $(NODE_STAMP) ## Typecheck the frontend
	cd frontend && npm run typecheck

check: test typecheck ## Run tests and typecheck

$(E2E_STAMP): e2e/package.json e2e/package-lock.json
	cd e2e && npm ci
	@touch $@

e2e: install build $(E2E_STAMP) ## Run end-to-end tests in a browser, at phone and desktop width
	cd e2e && npx playwright test

game: ## Start a new built-in game: make game key=wingspan name="Wingspan" scoring=highest_score
	@test -n "$(key)" -a -n "$(name)" || (echo 'Usage: make game key=wingspan name="Wingspan" scoring=highest_score' && exit 1)
	cd backend && uv run --locked python ../scripts/new_game.py "$(key)" "$(name)" "$(or $(scoring),highest_score)"

build: $(NODE_STAMP) ## Build the frontend into backend/static
	cd frontend && npm run build

serve: build ## Build, then serve everything from FastAPI
	cd backend && uv run --locked uvicorn app.main:app --port $(PORT)

migration: ## Make a migration from model changes: make migration m="add winner flag"
	@test -n "$(m)" || (echo 'Say what changed: make migration m="..."' && exit 1)
	cd backend && uv run --locked python -c 'import sys; from app.db import new_migration; new_migration(sys.argv[1])' "$(m)"

docker-build: ## Build the Docker image
	docker build -t $(IMAGE) .

docker-run: docker-build ## Build and run the image, data in the ledger-data volume
	docker run --rm -p $(PORT):8000 -v ledger-data:/data $(IMAGE)

clean: ## Remove dependencies and build output (keeps the database)
	rm -rf backend/.venv frontend/node_modules backend/static backend/.pytest_cache e2e/node_modules e2e/test-results e2e/playwright-report
	find frontend -name '*.tsbuildinfo' -delete
	find backend -name __pycache__ -type d -prune -exec rm -rf {} +

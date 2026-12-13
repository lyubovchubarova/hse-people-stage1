.PHONY: install build test demo container
install:
	cd apps/portal && npm ci
build:
	cd apps/portal && npm run typecheck && npm run build
test:
	cd apps/portal && npm test
	PYTHONPATH=prototype python3 -m unittest discover -s prototype/tests -v
	python3 -m unittest discover -s tests -v
demo:
	cd apps/portal && npm run seed -- --if-empty && npm start
container:
	docker compose up --build

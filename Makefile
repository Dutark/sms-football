.PHONY: install build test serve clean
install:
	pip install --require-hashes --only-binary :all: -r requirements.txt
build:
	python3 -m builder.build
test:
	python3 -m pytest -q
serve: build
	python3 -m http.server 8000 --directory dist
clean:
	rm -rf dist

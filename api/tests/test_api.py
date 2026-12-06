"""API tests: call the routes through FastAPI's TestClient (no server, no network).
Run from the repo root: python -m pytest api/tests -q"""
import pytest
from fastapi.testclient import TestClient

from api.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:   # "with" runs your lifespan: engine loaded and warmed up
        yield c                   # the tests run here, then the "with" closes (your "stopping" log)


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_recommend_returns_top_3(client):
    response = client.post("/recommend", json={"answers": {"description": "a fresh citrus scent for summer"}})
    assert response.status_code == 200
    results = response.json()["results"]
    assert len(results) == 3
    for r in results:
        assert r["name"]
        assert 0 <= r["score"] <= 1


def test_recommend_rejects_empty_sentence(client):
    # description has Field(min_length=1) in main.py, so pydantic refuses it before the engine runs
    response = client.post("/recommend", json={"answers": {"description": ""}})
    assert response.status_code == 422


def test_interpret_finds_woody(client):
    response = client.post("/interpret", json={"text": "something woody"})
    assert response.status_code == 200
    ids = [chip["id"] for chip in response.json()["chips"]]
    assert "accord:woody" in ids


def test_recommend_respects_removed_readings(client):
    body = {"answers": {"description": "something woody with vanilla"}}
    kept = client.post("/recommend", json=body).json()["profileSummary"]
    removed = client.post("/recommend", json={**body, "chips": {"removed": ["accord:vanilla"]}}).json()["profileSummary"]
    assert "vanilla" in kept and "vanilla" not in removed

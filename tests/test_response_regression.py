"""Malformed nested provider data must never escape as an unhandled 500."""
import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.services import mapquest


@pytest.fixture
def upstream(monkeypatch):
    original = httpx.AsyncClient

    def install(body):
        monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: original(
            transport=httpx.MockTransport(lambda request: httpx.Response(200, json=body)), **kw))
    return install


@pytest.mark.parametrize("path,value", [
    (("info",), None), (("info", "statuscode"), "0"),
    (("route",), None), (("route", "legs"), {}),
    (("route", "legs", 0), None),
    (("route", "legs", 0, "maneuvers"), {}),
    (("route", "legs", 0, "maneuvers", 0, "narrative"), None),
    (("route", "distance"), -1), (("route", "distance"), "NaN"),
    (("route", "time"), "Infinity"),
])
def test_malformed_nested_route_returns_sanitized_502(upstream, path, value):
    body = {"info": {"statuscode": 0}, "route": {"distance": 1, "time": 60,
        "legs": [{"maneuvers": [{"narrative": "Continue", "distance": 1, "time": 60}]}]}}
    parent = body
    for key in path[:-1]:
        parent = parent[key]
    parent[path[-1]] = value
    upstream(body)
    response = TestClient(app, raise_server_exceptions=False).post('/api/route', json={
        'origin': 'UST', 'destination': 'UP', 'origin_coords': '14.6,121',
        'destination_coords': '14.65,121.06'})
    assert response.status_code == 502
    assert response.json() == {'detail': 'MapQuest returned an invalid route response. Please try again.'}


@pytest.mark.parametrize('body', [None, [], {'features': None}, {'features': {}}])
def test_photon_invalid_container_returns_empty(upstream, body):
    upstream(body)
    assert asyncio.run(mapquest.get_location_suggestions('UP')) == []


def test_photon_mixed_features_preserves_valid_result(upstream):
    upstream({'features': [None, {'properties': None}, {'properties': {}, 'geometry': None},
        {'properties': {'name': 'Bad coordinates'}, 'geometry': {'coordinates': ['oops', 14]}},
        {'properties': {'name': 'Out of range'}, 'geometry': {'coordinates': [181, 91]}},
        {'properties': {'name': 'UP'}, 'geometry': {'coordinates': [121.06, 14.65]}}]})
    assert asyncio.run(mapquest.get_location_suggestions('UP')) == [
        {'display_name': 'UP', 'coords': '14.65,121.06'}]


def test_empty_instructions_rejected_before_frontend_timer(upstream):
    upstream({'info': {'statuscode': 0}, 'route': {'legs': [{'maneuvers': []}]}})
    with pytest.raises(mapquest.MapQuestError) as caught:
        asyncio.run(mapquest.get_route_directions('UST', 'UP', '14.6,121', '14.65,121.06'))
    assert caught.value.status_code == 404

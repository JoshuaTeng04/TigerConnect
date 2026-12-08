"""Tests for the MapQuest route service, Photon suggestions, and /api/route."""
import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

import backend.main as main
from backend.services import mapquest

client = TestClient(main.app)

# Coordinates are passed in directly so the route tests never call Photon
UST = "14.6099,120.9896"
INTRAMUROS = "14.5896,120.9747"


def fake_api(monkeypatch, handler):
    """Send every httpx request to handler instead of the real internet."""
    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        mapquest.httpx,
        "AsyncClient",
        lambda **kwargs: real_client(transport=httpx.MockTransport(handler), **kwargs),
    )


def mapquest_route(time=1200, real_time=1500):
    """A small MapQuest response with three maneuvers (the last one has no text)."""
    return {
        "info": {"statuscode": 0, "messages": []},
        "route": {
            "distance": 4.6,
            "time": time,
            "realTime": real_time,
            "legs": [
                {
                    "maneuvers": [
                        {"narrative": "Head south on Espana Blvd.", "distance": 2.5, "time": 650},
                        {"narrative": "Turn right onto Quezon Blvd.", "distance": 2.1, "time": 550},
                        {"narrative": "", "distance": 0.0, "time": 0},
                    ]
                }
            ],
        },
    }


def get_route(vehicle_type):
    return asyncio.run(
        mapquest.get_route_directions(
            "UST",
            "Intramuros",
            origin_coords=UST,
            destination_coords=INTRAMUROS,
            vehicle_type=vehicle_type,
        )
    )


def test_route_steps_and_traffic_time(monkeypatch):
    seen = {}

    def fake_mapquest(request):
        seen.update(request.url.params)
        return httpx.Response(200, json=mapquest_route())

    fake_api(monkeypatch, fake_mapquest)
    route = get_route("car")

    # Driving requests ask MapQuest for traffic
    assert seen["routeType"] == "fastest"
    assert seen["useTraffic"] == "true"
    # The maneuver without text is skipped
    assert [s["maneuver"] for s in route["steps"]] == [
        "Head south on Espana Blvd.",
        "Turn right onto Quezon Blvd.",
    ]
    assert route["steps"][0]["durationSec"] == 650
    assert route["steps"][0]["durationMin"] == 11
    # The total uses the traffic-adjusted time
    assert route["totalDurationSec"] == 1500
    assert route["totalDistanceKm"] == 4.6


def test_walking_route_ignores_traffic(monkeypatch):
    seen = {}

    def fake_mapquest(request):
        seen.update(request.url.params)
        return httpx.Response(200, json=mapquest_route())

    fake_api(monkeypatch, fake_mapquest)
    route = get_route("walk")

    assert seen["routeType"] == "pedestrian"
    assert "useTraffic" not in seen
    assert route["totalDurationSec"] == 1200


def test_closed_road_uses_normal_time(monkeypatch):
    # MapQuest returns a realTime above 10,000,000 when a road on the route is closed
    fake_api(
        monkeypatch,
        lambda request: httpx.Response(200, json=mapquest_route(real_time=10_000_001)),
    )
    route = get_route("car")
    assert route["totalDurationSec"] == 1200


def test_mapquest_route_error(monkeypatch):
    body = {"info": {"statuscode": 402, "messages": ["Unable to calculate route."]}}
    fake_api(monkeypatch, lambda request: httpx.Response(200, json=body))
    with pytest.raises(mapquest.MapQuestError) as error:
        get_route("car")
    assert error.value.status_code == 400
    assert "Unable to calculate route." in str(error.value)


def test_mapquest_server_error(monkeypatch):
    fake_api(monkeypatch, lambda request: httpx.Response(500))
    with pytest.raises(mapquest.MapQuestError) as error:
        get_route("car")
    assert error.value.status_code == 502


def test_suggestions_are_formatted(monkeypatch):
    photon = {
        "features": [
            {
                "properties": {
                    "name": "Intramuros",
                    "city": "Manila",
                    "state": "Manila",
                    "country": "Philippines",
                },
                "geometry": {"coordinates": [120.9747, 14.5896]},
            }
        ]
    }
    fake_api(monkeypatch, lambda request: httpx.Response(200, json=photon))
    suggestions = asyncio.run(mapquest.get_location_suggestions("intramuros"))
    # Repeated parts like "Manila, Manila" are removed, and coordinates become "lat,lng"
    assert suggestions == [
        {"display_name": "Intramuros, Manila, Philippines", "coords": "14.5896,120.9747"}
    ]


def test_route_endpoint_rejects_same_locations():
    response = client.post("/api/route", json={"origin": "UST", "destination": "ust"})
    assert response.status_code == 400

    
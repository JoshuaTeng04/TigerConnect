"""Additional contract and failure tests. All external traffic is mocked."""
import asyncio
from datetime import datetime
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

import backend.main as main
from backend.config import Settings
from backend.services import mapquest, webex


@pytest.fixture
def client():
    return TestClient(main.app, raise_server_exceptions=False)


@pytest.fixture
def transport(monkeypatch):
    original = httpx.AsyncClient

    def install(handler):
        monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: original(
            transport=httpx.MockTransport(handler), **kw))
    return install


def route_body():
    return {"info": {"statuscode": 0}, "route": {
        "distance": 3.456, "time": 121, "realTime": 180,
        "legs": [{"maneuvers": [
            {"narrative": "Head north", "distance": 3.456, "time": 121},
            {"narrative": "Arrive", "distance": 0, "time": 0}]}]}}


def route_call():
    return asyncio.run(mapquest.get_route_directions(
        "UST", "UP Diliman", origin_coords="14.6,121.0",
        destination_coords="14.65,121.06"))


@pytest.mark.parametrize("payload,status", [
    ({}, 422), ({"origin": "UST"}, 422),
    ({"origin": "", "destination": "UP"}, 422),
    ({"origin": "UST", "destination": ""}, 422),
    ({"origin": "  ", "destination": "UP"}, 400),
    ({"origin": "UST", "destination": "  "}, 400),
    ({"origin": "UST", "destination": "UP", "vehicle_type": "bike"}, 422),
])
def test_route_invalid_inputs_never_call_service(client, monkeypatch, payload, status):
    service = AsyncMock()
    monkeypatch.setattr(main, "get_route_directions", service)
    assert client.post("/api/route", json=payload).status_code == status
    service.assert_not_awaited()


@pytest.mark.parametrize("mode", ["car", "walk"])
def test_route_endpoint_forwards_clean_inputs(client, monkeypatch, mode):
    service = AsyncMock(return_value={"steps": [], "vehicleType": mode})
    monkeypatch.setattr(main, "get_route_directions", service)
    response = client.post("/api/route", json={"origin": " UST ",
        "destination": " UP ", "origin_coords": "14.6,121", "vehicle_type": mode})
    assert response.status_code == 200
    assert response.json()["vehicleType"] == mode
    service.assert_awaited_once_with(origin="UST", destination="UP",
        origin_coords="14.6,121", destination_coords=None, vehicle_type=mode)


@pytest.mark.parametrize("status", [400, 404, 502, 503, 504])
def test_route_endpoint_maps_service_errors(client, monkeypatch, status):
    monkeypatch.setattr(main, "get_route_directions", AsyncMock(
        side_effect=mapquest.MapQuestError("Synthetic upstream failure", status)))
    response = client.post("/api/route", json={"origin": "UST", "destination": "UP"})
    assert response.status_code == status
    assert response.json() == {"detail": "Synthetic upstream failure"}


@pytest.mark.parametrize("query", ["", "?q=x"])
def test_suggest_rejects_missing_or_short_query(client, monkeypatch, query):
    service = AsyncMock()
    monkeypatch.setattr(main, "get_location_suggestions", service)
    assert client.get("/api/suggest" + query).status_code == 422
    service.assert_not_awaited()


def test_suggest_endpoint_contract(client, monkeypatch):
    result = [{"display_name": "UP Diliman", "coords": "14.65,121.06"}]
    monkeypatch.setattr(main, "get_location_suggestions", AsyncMock(return_value=result))
    assert client.get("/api/suggest?q=UP").json() == {"suggestions": result}


@pytest.mark.parametrize("error,status", [(httpx.ReadTimeout, 504), (httpx.ConnectError, 503)])
def test_mapquest_transport_errors(transport, error, status):
    def fail(request):
        raise error("Synthetic network failure", request=request)
    transport(fail)
    with pytest.raises(mapquest.MapQuestError) as caught:
        route_call()
    assert caught.value.status_code == status


def test_route_rounding_zero_step_and_minutes(transport):
    transport(lambda request: httpx.Response(200, json=route_body()))
    route = route_call()
    assert route["totalDistanceKm"] == 3.46
    assert route["totalDurationMin"] == 3
    assert route["steps"][0]["durationMin"] == 3
    assert route["steps"][1]["durationSec"] == 0
    assert route["steps"][1]["durationMin"] == 0


def test_missing_route_legs_returns_not_found(transport):
    transport(lambda request: httpx.Response(200, json={"info": {"statuscode": 0}, "route": {}}))
    with pytest.raises(mapquest.MapQuestError) as caught:
        route_call()
    assert caught.value.status_code == 404


@pytest.mark.parametrize("kind", ["timeout", "http"])
def test_photon_failure_returns_empty_suggestions(transport, kind):
    def fail(request):
        if kind == "timeout":
            raise httpx.ReadTimeout("Synthetic timeout", request=request)
        return httpx.Response(503)
    transport(fail)
    assert asyncio.run(mapquest.get_location_suggestions("UP")) == []


def test_photon_deduplicates_and_skips_incomplete_features(transport):
    valid = {"properties": {"name": "UP", "country": "Philippines"},
             "geometry": {"coordinates": [121.06, 14.65]}}
    transport(lambda request: httpx.Response(200, json={"features": [valid, valid, {},
        {"properties": {"name": "No coordinates"}}]}))
    assert asyncio.run(mapquest.get_location_suggestions("UP")) == [
        {"display_name": "UP, Philippines", "coords": "14.65,121.06"}]


def test_fallback_resolves_unselected_location(monkeypatch):
    lookup = AsyncMock(return_value=[{"display_name": "UP Diliman", "coords": "14.65,121.06"}])
    monkeypatch.setattr(mapquest, "get_location_suggestions", lookup)
    assert asyncio.run(mapquest.resolve_location_fallback("UP", None)) == ("UP Diliman", "14.65,121.06")
    lookup.assert_awaited_once_with("UP", limit=1)
    lookup.return_value = []
    assert asyncio.run(mapquest.resolve_location_fallback("Unknown", None)) == ("Unknown", "Unknown")


@pytest.mark.parametrize("case", ["bad_json", "wrong_shape", "bad_number"])
def test_malformed_mapquest_response_is_controlled(client, transport, case):
    body = route_body()
    if case == "bad_number":
        body["route"]["distance"] = "not-a-number"
    response = httpx.Response(200, text="not-json") if case == "bad_json" else httpx.Response(
        200, json=[] if case == "wrong_shape" else body)
    transport(lambda request: response)
    result = client.post("/api/route", json={"origin": "UST", "destination": "UP",
        "origin_coords": "14.6,121", "destination_coords": "14.65,121.06"})
    assert result.status_code == 502
    assert "detail" in result.json()


def test_malformed_photon_response_fails_gracefully(client, transport):
    transport(lambda request: httpx.Response(200, text="not-json"))
    response = client.get("/api/suggest?q=UP")
    assert response.status_code == 200
    assert response.json() == {"suggestions": []}


@pytest.mark.parametrize("error,status", [(httpx.ReadTimeout, 504), (httpx.ConnectError, 503), (None, 502)])
def test_webex_transport_errors(transport, error, status):
    def fail(request):
        if error:
            raise error("Synthetic failure", request=request)
        return httpx.Response(401)
    transport(fail)
    with pytest.raises(webex.WebexError) as caught:
        asyncio.run(webex.send_webex_message("Synthetic QA message"))
    assert caught.value.status_code == status


def test_delay_message_checkpoint_and_recalibrated_eta():
    message = webex.build_trip_message("delay", "SM Fairview", "SM Mall of Asia",
        remaining_distance_km=3.2, remaining_seconds=901, step_number=2,
        total_steps=4, current_step="Turn left", now=datetime(2026, 12, 11, 12, tzinfo=webex.PH_TIME))
    assert "Reported location: Step 2 of 4: Turn left" in message
    assert "3.2 km, about 16 mins" in message
    assert "new arrival around 12:15 PM" in message


@pytest.mark.parametrize("change", [
    {"origin": ""}, {"destination": ""}, {"remaining_seconds": -1},
    {"remaining_distance_km": -0.1}, {"step_number": 0}, {"total_steps": 0},
    {"unit": "yards"}, {"vehicle_type": "bus"},
])
def test_notify_invalid_input_never_sends(client, monkeypatch, change):
    sender = AsyncMock()
    monkeypatch.setattr(main, "send_webex_message", sender)
    payload = {"event": "progress", "origin": "UST", "destination": "UP", **change}
    assert client.post("/api/notify", json=payload).status_code == 422
    sender.assert_not_awaited()


@pytest.mark.parametrize("event", ["departure", "progress", "arrival"])
def test_notify_event_delivery_contract(client, monkeypatch, event):
    sender = AsyncMock()
    monkeypatch.setattr(main, "send_webex_message", sender)
    response = client.post("/api/notify", json={"event": event, "origin": "UST", "destination": "UP"})
    assert response.json() == {"status": "sent"}
    sender.assert_awaited_once()
    assert webex.EVENT_HEADINGS[event] in sender.call_args.args[0]


def test_missing_configuration_is_rejected_without_reading_env(monkeypatch):
    for name in ("MAPQUEST_API_KEY", "WEBEX_BOT_TOKEN", "WEBEX_ROOM_ID"):
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(ValidationError) as caught:
        Settings(_env_file=None)
    assert {e["loc"][0] for e in caught.value.errors()} == {
        "mapquest_api_key", "webex_bot_token", "webex_room_id"}

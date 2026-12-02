"""Tests for the Webex trip messages and the /api/notify endpoint."""
import asyncio
import json
from datetime import datetime

import httpx
from fastapi.testclient import TestClient

import backend.main as main
from backend.config import settings
from backend.services import webex

client = TestClient(main.app)

# A fixed time so the expected clock times never change
FIXED_NOW = datetime(2026, 12, 3, 14, 20, tzinfo=webex.PH_TIME)


def test_departure_message():
    message = webex.build_trip_message(
        "departure",
        origin="University of Santo Tomas",
        destination="Intramuros",
        remaining_distance_km=4.62,
        remaining_seconds=1500,
        now=FIXED_NOW,
    )
    assert "Trip started" in message
    assert "University of Santo Tomas → Intramuros" in message
    assert "Distance: 4.6 km" in message
    assert "25 mins (arrival around 2:45 PM)" in message


def test_progress_message_uses_miles_and_estimated_step():
    message = webex.build_trip_message(
        "progress",
        origin="UST",
        destination="Intramuros",
        unit="mi",
        remaining_distance_km=2.0,
        remaining_seconds=720,
        step_number=3,
        total_steps=12,
        current_step="Turn right onto Padre Burgos Ave",
        now=FIXED_NOW,
    )
    assert "Estimated location: Step 3 of 12: Turn right onto Padre Burgos Ave" in message
    assert "1.24 mi" in message
    assert "arrival around 2:32 PM" in message


def test_arrival_message_credits_the_facilitator():
    message = webex.build_trip_message(
        "arrival", origin="UST", destination="Intramuros", now=FIXED_NOW
    )
    assert "Arrived" in message
    assert "facilitator confirmed arrival at 2:20 PM" in message


def test_send_webex_message_posts_to_the_room(monkeypatch):
    seen = {}

    def fake_webex(request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers["Authorization"]
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"id": "message-1"})

    # Route the bot's request to fake_webex instead of the real Webex API
    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        webex.httpx,
        "AsyncClient",
        lambda **kwargs: real_client(transport=httpx.MockTransport(fake_webex), **kwargs),
    )
    asyncio.run(webex.send_webex_message("Hello"))

    assert seen["url"] == "https://webexapis.com/v1/messages"
    assert seen["auth"] == f"Bearer {settings.webex_bot_token}"
    assert seen["body"] == {"roomId": settings.webex_room_id, "markdown": "Hello"}


def test_notify_sends_message(monkeypatch):
    sent = []

    async def fake_send(text):
        sent.append(text)

    monkeypatch.setattr(main, "send_webex_message", fake_send)
    response = client.post(
        "/api/notify",
        json={
            "event": "delay",
            "origin": "UST",
            "destination": "Intramuros",
            "remaining_distance_km": 2.1,
            "remaining_seconds": 720,
            "step_number": 3,
            "total_steps": 12,
            "current_step": "Turn right",
        },
    )
    assert response.status_code == 200
    assert response.json() == {"status": "sent"}
    assert "Delay reported" in sent[0]


def test_notify_rejects_unknown_event():
    response = client.post(
        "/api/notify",
        json={"event": "party", "origin": "UST", "destination": "Intramuros"},
    )
    assert response.status_code == 422


def test_notify_reports_webex_failure(monkeypatch):
    async def failing_send(text):
        raise webex.WebexError("Webex returned HTTP 401.", status_code=502)

    monkeypatch.setattr(main, "send_webex_message", failing_send)
    response = client.post(
        "/api/notify",
        json={"event": "arrival", "origin": "UST", "destination": "Intramuros"},
    )
    assert response.status_code == 502
    assert response.json()["detail"] == "Webex returned HTTP 401."
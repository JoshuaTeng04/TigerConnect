"""Shared test setup."""
import os
import socket
import pytest

# Dummy values so the app can load its settings without a real .env file.
# Tests never need the real keys.
os.environ["MAPQUEST_API_KEY"] = "test-mapquest-key"
os.environ["WEBEX_BOT_TOKEN"] = "test-webex-token"
os.environ["WEBEX_ROOM_ID"] = "test-room-id"


@pytest.fixture(autouse=True)
def prevent_external_network(monkeypatch):
    """Fail closed if a test accidentally bypasses its HTTP mock."""
    original = socket.socket.connect

    def guarded_connect(sock, address):
        if isinstance(address, tuple) and address[0] not in ("127.0.0.1", "::1", "localhost"):
            raise AssertionError("External network disabled in unit tests")
        return original(sock, address)

    monkeypatch.setattr(socket.socket, "connect", guarded_connect)

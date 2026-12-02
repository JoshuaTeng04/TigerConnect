"""Shared test setup."""
import os

# Dummy values so the app can load its settings without a real .env file.
# Tests never need the real keys.
os.environ.setdefault("MAPQUEST_API_KEY", "test-mapquest-key")
os.environ.setdefault("WEBEX_BOT_TOKEN", "test-webex-token")
os.environ.setdefault("WEBEX_ROOM_ID", "test-room-id")
# # Import Path to dynamically locate the root directory containing the .env file
from pathlib import Path
# Import BaseSettings and SettingsConfigDict to manage and validate environment variables
from pydantic_settings import BaseSettings, SettingsConfigDict

# Resolve the absolute path to the .env file located one level above backend/ (TigerConnect/.env)
env_file_path = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseSettings):
    # MapQuest API key required for fetching route directions and telemetry
    mapquest_api_key: str
    # Webex Bot access token used to authenticate automated notification requests
    webex_bot_token: str
    # Target Webex Room ID where OSA and SWDC monitoring alerts will be posted
    webex_room_id: str

    # Configure Pydantic to load variables from the resolved .env file path
    model_config = SettingsConfigDict(
        # Point directly to the root .env file regardless of current working directory
        env_file=env_file_path,
        # Specify UTF-8 encoding to prevent character decoding issues across platforms
        env_file_encoding="utf-8",
        # Ignore any extra environment variables not explicitly declared in this class
        extra="ignore",
    )


# Instantiate a single reusable settings object to be imported across backend services
settings = Settings()
"""Send TigerConnect trip updates to the team's Webex room through the bot."""
# Import math to round seconds up into whole minutes
import math
# Import datetime tools to show clock times in Philippine time
from datetime import datetime, timedelta, timezone
# Import Optional for fields that only some messages use
from typing import Optional

# Import httpx for asynchronous HTTP requests to the Webex API
import httpx

# Import the settings that hold the bot token and room ID from .env
from backend.config import settings

# Webex REST API endpoint for posting a message to a room
WEBEX_MESSAGES_URL = "https://webexapis.com/v1/messages"
# Philippine time is UTC+8 all year, with no daylight saving
PH_TIME = timezone(timedelta(hours=8))
# Conversion constant: 1 kilometer = 0.621371 miles (same as the frontend)
KM_TO_MILES = 0.621371

# First line of each type of message
EVENT_HEADINGS = {
    "departure": "🟢 **Trip started**",
    "progress": "🔵 **Trip update**",
    "delay": "🟠 **Delay reported**",
    "arrival": "✅ **Arrived**",
}


class WebexError(Exception):
    """Raised when a message cannot be posted to the Webex room."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        # Pass the error message to the base Exception class
        super().__init__(message)
        # Save the HTTP status code for the API layer
        self.status_code = status_code


def format_distance(distance_km: float, unit: str) -> str:
    """Format a distance in the unit the user picked ('km' or 'mi')."""
    if unit == "mi":
        return f"{distance_km * KM_TO_MILES:.2f} mi"
    return f"{distance_km:.1f} km"


def format_duration(total_seconds: int) -> str:
    """Format seconds as '25 mins' or '1 hr 15 mins', like the frontend."""
    total_minutes = math.ceil(total_seconds / 60)
    if total_minutes < 60:
        return "1 min" if total_minutes == 1 else f"{total_minutes} mins"
    hours, minutes = divmod(total_minutes, 60)
    hour_label = "hr" if hours == 1 else "hrs"
    return f"{hours} {hour_label}" if minutes == 0 else f"{hours} {hour_label} {minutes} mins"


def format_clock(moment: datetime) -> str:
    """Format a time as '3:45 PM'."""
    return moment.strftime("%I:%M %p").lstrip("0")


def build_trip_message(
    event: str,
    origin: str,
    destination: str,
    vehicle_type: str = "car",
    unit: str = "km",
    remaining_distance_km: float = 0.0,
    remaining_seconds: int = 0,
    step_number: Optional[int] = None,
    total_steps: Optional[int] = None,
    current_step: Optional[str] = None,
    now: Optional[datetime] = None,
) -> str:
    """Build the markdown text for a departure, progress, delay or arrival message."""
    # Use the current Philippine time unless a test passes a fixed time
    now = now or datetime.now(PH_TIME)
    route_line = f"{origin} → {destination}"

    # Arrival only needs the destination and the time the facilitator confirmed it
    if event == "arrival":
        return (
            f"{EVENT_HEADINGS['arrival']}: {destination}\n"
            f"- The facilitator confirmed arrival at {format_clock(now)}.\n"
            f"- Route: {route_line}"
        )

    # Format the remaining distance, time and expected arrival clock time
    mode_label = "Walk" if vehicle_type == "walk" else "Car"
    distance_text = format_distance(remaining_distance_km, unit)
    duration_text = format_duration(remaining_seconds)
    arrival_text = format_clock(now + timedelta(seconds=remaining_seconds))

    lines = [f"{EVENT_HEADINGS[event]}: {route_line}"]
    if event == "departure":
        lines.append(f"- Mode: {mode_label}")
        lines.append(f"- Distance: {distance_text}")
        lines.append(f"- Estimated travel time: {duration_text} (arrival around {arrival_text})")
    else:
        # Progress steps are estimated from time; delay steps are picked by the facilitator
        location_label = "Estimated location" if event == "progress" else "Reported location"
        arrival_label = "arrival around" if event == "progress" else "new arrival around"
        if step_number and total_steps and current_step:
            lines.append(f"- {location_label}: Step {step_number} of {total_steps}: {current_step}")
        lines.append(f"- Remaining: {distance_text}, about {duration_text} ({arrival_label} {arrival_text})")
    return "\n".join(lines)


async def send_webex_message(markdown: str) -> None:
    """Post a markdown message to the Webex room set in .env."""
    # Authenticate as the TigerConnect bot
    headers = {"Authorization": f"Bearer {settings.webex_bot_token}"}
    # Send the message to the monitoring room
    body = {"roomId": settings.webex_room_id, "markdown": markdown}

    try:
        # Open an async HTTP client with a 10-second timeout
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(WEBEX_MESSAGES_URL, json=body, headers=headers)
            response.raise_for_status()
    except httpx.TimeoutException as exc:
        raise WebexError("Webex timed out. Please try again.", status_code=504) from exc
    except httpx.HTTPStatusError as exc:
        raise WebexError(
            f"Webex returned HTTP {exc.response.status_code}.",
            status_code=502,
        ) from exc
    except httpx.RequestError as exc:
        raise WebexError(
            "Unable to reach Webex. Check your internet connection.",
            status_code=503,
        ) from exc
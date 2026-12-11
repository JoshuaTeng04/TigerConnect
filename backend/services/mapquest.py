# Import math to round maneuver durations cleanly into whole minutes
import math
# Import Any and Optional type hints for clear, maintainable function signatures
from typing import Any, Optional
# Import httpx for asynchronous, non-blocking HTTP requests to MapQuest and Photon
import httpx

# Import the centralized settings instance containing the MapQuest API key
from backend.config import settings

# Define the official MapQuest Directions API v2 route endpoint
MAPQUEST_ROUTE_URL = "https://www.mapquestapi.com/directions/v2/route"
# Photon (OpenStreetMap) supplies live autocomplete suggestions.
PHOTON_SEARCH_URL = "https://photon.komoot.io/api/"
# Define UST España coordinates to bias Photon results toward Metro Manila / Philippines
UST_BIAS_LAT = 14.6099
UST_BIAS_LON = 120.9896


class MapQuestError(Exception):
    """Custom exception raised when MapQuest API fails or cannot compute a route."""

    # Store an optional HTTP status code to help FastAPI return accurate error responses
    def __init__(self, message: str, status_code: int = 400) -> None:
        # Pass the error message to the base Exception class
        super().__init__(message)
        # Save the suggested HTTP status code for the API layer
        self.status_code = status_code

def _format_photon_label(properties: dict[str, Any]) -> str:
    """Build a clean, deduplicated human-readable address from Photon GeoJSON properties."""
    # Extract the most useful address components in order from specific to general
    raw_parts = [
        properties.get("name"),
        properties.get("street"),
        properties.get("district"),
        properties.get("city") or properties.get("county"),
        properties.get("state"),
        properties.get("country"),
    ]
    # Keep only non-empty, unique segments to avoid repeats like "Manila, Manila"
    unique_parts: list[str] = []
    seen_lower: set[str] = set()
    for part in raw_parts:
        if not part:
            continue
        clean_part = str(part).strip()
        if clean_part and clean_part.lower() not in seen_lower:
            unique_parts.append(clean_part)
            seen_lower.add(clean_part.lower())

    # Join the cleaned address parts with commas
    return ", ".join(unique_parts)


async def get_location_suggestions(query: str, limit: int = 6) -> list[dict[str, str]]:
    """Fetch live place and POI autosuggestions from Photon (OpenStreetMap)."""
    # Clean whitespace from the incoming search query
    clean_query = query.strip()
    # Require at least 2 characters before querying Photon
    if len(clean_query) < 2:
        return []

    # Build query parameters for the Photon forward search API
    search_params = {
        # Pass the user's partial place name or address query
        "q": clean_query,
        # Limit results to keep the Bootstrap dropdown compact
        "limit": limit,
        # Bias results near UST Manila so local Philippine POIs appear first
        "lat": UST_BIAS_LAT,
        "lon": UST_BIAS_LON,
        # Request English place names when available
        "lang": "en",
    }

    # Include a descriptive User-Agent header following OpenStreetMap / Photon etiquette
    request_headers = {"User-Agent": "TigerConnect-UST-RouteAnalyzer/1.0"}
    # Initialize the list of formatted suggestions
    suggestions: list[dict[str, str]] = []
    # Track formatted labels to prevent duplicate dropdown rows
    seen_labels: set[str] = set()

    try:
        # Execute an async GET request with an 8-second timeout
        async with httpx.AsyncClient(timeout=8.0) as client:
            response = await client.get(
                PHOTON_SEARCH_URL,
                params=search_params,
                headers=request_headers,
            )
            response.raise_for_status()
            raw_data = response.json()

        if not isinstance(raw_data, dict) or not isinstance(raw_data.get("features", []), list):
            return []
        # Ignore malformed features without discarding other valid suggestions.
        for feature in raw_data.get("features", []):
            if not isinstance(feature, dict):
                continue
            # Extract feature properties and [longitude, latitude] geometry
            properties = feature.get("properties", {})
            geometry = feature.get("geometry", {})
            if not isinstance(properties, dict) or not isinstance(geometry, dict):
                continue
            coords_list = geometry.get("coordinates", [])
            if not isinstance(coords_list, list) or len(coords_list) < 2:
                continue
            if any(isinstance(n, bool) or not isinstance(n, (int, float)) or not math.isfinite(n)
                   for n in coords_list[:2]):
                continue
            if not (-180 <= coords_list[0] <= 180 and -90 <= coords_list[1] <= 90):
                continue

            # Format the human-readable display label
            display_label = _format_photon_label(properties)
            # Skip entries missing a valid label, coordinates, or already added
            if not display_label or len(coords_list) < 2:
                continue
            if display_label.lower() in seen_labels:
                continue

            # Convert GeoJSON [lon, lat] into "lat,lng" format for MapQuest Directions API
            lat_lng_str = f"{coords_list[1]},{coords_list[0]}"
            suggestions.append(
                {
                    "display_name": display_label,
                    "coords": lat_lng_str,
                }
            )
            seen_labels.add(display_label.lower())
    except (httpx.HTTPError, ValueError):
        # Return an empty list gracefully if Photon times out or is unreachable
        return []

    return suggestions
  
  
async def resolve_location_fallback(location_text: str, explicit_coords: Optional[str]) -> tuple[str, str]:
    """Return (display_label, routable_target), auto-resolving coordinates if none were clicked."""
    # If coordinates were already selected from the dropdown, use them directly
    if explicit_coords:
        return location_text, explicit_coords

    # Otherwise, query Search Ahead for the top matching location near UST Manila
    matches = await get_location_suggestions(location_text, limit=1)
    if matches:
        return matches[0]["display_name"], matches[0]["coords"]

    # Fall back to the raw text string if Search Ahead returns no results
    return location_text, location_text


async def get_route_directions(
    origin: str,
    destination: str,
    origin_coords: Optional[str] = None,
    destination_coords: Optional[str] = None,
    vehicle_type: str = "car",
) -> dict[str, Any]:
    """Fetch turn-by-turn directions from MapQuest for driving ('car') or walking ('walk')."""
    # Auto-resolve origin and destination coordinates if the user didn't click a dropdown item
    display_origin, resolved_origin = await resolve_location_fallback(origin, origin_coords)
    display_destination, resolved_destination = await resolve_location_fallback(
        destination, destination_coords
    )

    # Map the frontend vehicle_type ('walk' / 'car') to MapQuest's routeType parameter
    is_walking = vehicle_type == "walk"
    mq_route_type = "pedestrian" if is_walking else "fastest"

    # Build base query parameters for the MapQuest Directions API v2 Free Tier
    query_params: dict[str, Any] = {
        # Authenticate the request using the API key loaded from .env
        "key": settings.mapquest_api_key,
        # Pass the resolved starting coordinates or address
        "from": resolved_origin,
        # Pass the resolved destination coordinates or address
        "to": resolved_destination,
        # Request distances in kilometers so the frontend can toggle km/mi locally
        "unit": "k",
        # Request standard plain-text turn-by-turn instructions
        "narrativeType": "text",
        # Set 'pedestrian' for walking routes or 'fastest' for driving routes
        "routeType": mq_route_type,
        # Request JSON output format explicitly
        "outFormat": "json",
    }

    if is_walking:
        # Set walking speed in km/h (adheres to unit='k'; 4.5 km/h is a realistic group pace)
        query_params["walkingSpeed"] = 4.5
    else:
        # Enable live/historical traffic estimation only for driving routes
        query_params["useTraffic"] = "true"
        query_params["timeType"] = "1"

    try:
        # Open an async HTTP client with a 15-second timeout to prevent hanging requests
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(MAPQUEST_ROUTE_URL, params=query_params)
            response.raise_for_status()
            raw_data = response.json()
    except httpx.TimeoutException as exc:
        raise MapQuestError(
            "MapQuest API timed out. Please try again in a moment.",
            status_code=504,
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise MapQuestError(
            f"MapQuest API returned HTTP {exc.response.status_code}.",
            status_code=502,
        ) from exc
    except httpx.RequestError as exc:
        raise MapQuestError(
            "Unable to reach MapQuest servers. Check your internet connection.",
            status_code=503,
        ) from exc
    except ValueError as exc:
        raise MapQuestError("MapQuest returned an invalid route response. Please try again.", 502) from exc

    try:
        return _parse_route_response(raw_data, display_origin, display_destination, vehicle_type)
    except (ValueError, TypeError, AttributeError, KeyError, IndexError, OverflowError) as exc:
        # Never expose the upstream body, request URL, or credentials in errors.
        raise MapQuestError("MapQuest returned an invalid route response. Please try again.", 502) from exc


def _nonnegative_number(value: Any) -> float:
    """Reject invalid distances/times before they reach JSON or browser timers."""
    if isinstance(value, bool):
        raise ValueError("Boolean is not a route measurement")
    number = float(value)
    if not math.isfinite(number) or number < 0:
        raise ValueError("Invalid route measurement")
    return number


def _parse_route_response(raw_data: Any, display_origin: str,
                          display_destination: str, vehicle_type: str) -> dict[str, Any]:
    """Normalize provider data; the caller maps malformed payloads to a safe 502."""
    is_walking = vehicle_type == "walk"
    if not isinstance(raw_data, dict) or not isinstance(raw_data.get("info"), dict):
        raise ValueError("Missing status metadata")

    # Extract the MapQuest internal status metadata block
    info_block = raw_data.get("info", {})
    # Check MapQuest's internal status code (0 indicates a successful route calculation)
    mq_status_code = info_block["statuscode"]
    if isinstance(mq_status_code, bool) or not isinstance(mq_status_code, int):
        raise ValueError("Invalid provider status")

    if mq_status_code != 0:
        messages = info_block.get("messages", [])
        if not isinstance(messages, list) or any(not isinstance(m, str) for m in messages):
            raise ValueError("Invalid provider messages")
        error_detail = "; ".join(messages) if messages else "Unable to calculate route for the given locations."
        raise MapQuestError(error_detail, status_code=400)

    # Extract the main route object and legs from the MapQuest response
    route_data = raw_data.get("route", {})
    legs = route_data.get("legs", [])
    if not isinstance(legs, list):
        raise ValueError("Invalid route legs")

    if not legs:
        raise MapQuestError("No route found between these locations.", status_code=404)

    # Extract all turn-by-turn maneuvers from the first route leg
    raw_maneuvers = legs[0].get("maneuvers", [])
    if not isinstance(raw_maneuvers, list):
        raise ValueError("Invalid maneuvers")
    formatted_steps: list[dict[str, Any]] = []

    for maneuver in raw_maneuvers:
        narrative = maneuver.get("narrative", "").strip()
        if not narrative:
            continue

        # Read maneuver distance in kilometers and round to 2 decimal places
        distance_km = round(_nonnegative_number(maneuver.get("distance", 0.0)), 2)
        # Read maneuver duration in seconds and convert to whole minutes
        duration_seconds = int(_nonnegative_number(maneuver.get("time", 0)))
        duration_min = max(1, math.ceil(duration_seconds / 60)) if duration_seconds > 0 else 0

        formatted_steps.append(
            {
                "maneuver": narrative,
                "distanceKm": distance_km,
                "durationMin": duration_min,
                "durationSec": duration_seconds,
            }
        )

    # Calculate total route distance in kilometers rounded to 2 decimal places
    if not formatted_steps:
        raise MapQuestError("No route instructions found between these locations.", 404)
    total_distance_km = round(_nonnegative_number(route_data.get("distance", 0.0)), 2)
    # Prefer traffic-adjusted realTime 
    raw_time_sec = int(_nonnegative_number(route_data.get("time", 0)))
    raw_real_time_sec = int(route_data.get("realTime", -1))
    effective_seconds = (
        raw_real_time_sec
        if (not is_walking and 0 < raw_real_time_sec < 10_000_000)
        else raw_time_sec
    )
    # Convert effective total seconds into whole minutes
    total_duration_min = max(1, math.ceil(effective_seconds / 60))

    # Return the structured payload ready for both the frontend table and Webex alerts
    return {
        "origin": display_origin,
        "destination": display_destination,
        "vehicleType": vehicle_type,
        "totalDistanceKm": total_distance_km,
        "totalDurationMin": total_duration_min,
        "totalDurationSec": effective_seconds,
        "steps": formatted_steps,
    }

# Import Optional and Literal for  Pydantic model field typing
from typing import Literal, Optional
# Import FastAPI, HTTPException, and Query for API routing and parameter validation
from fastapi import FastAPI, HTTPException, Query
# Import StaticFiles to serve the HTML, CSS, and JS frontend from FastAPI
from fastapi.staticfiles import StaticFiles
# Import BaseModel and Field from Pydantic for strict incoming request validation
from pydantic import BaseModel, Field

# Import the MapQuest service functions and custom exception class
from backend.services.mapquest import (
    MapQuestError,
    get_location_suggestions,
    get_route_directions,
)

# Import the Webex service functions and custom exception class
from backend.services.webex import WebexError, build_trip_message, send_webex_message


# Initialize the main FastAPI application instance
app = FastAPI(title="TigerConnect API")


class RouteRequest(BaseModel):
    """Pydantic schema validating incoming route calculation requests."""

    # Require a non-empty starting location string
    origin: str = Field(..., min_length=1, description="Starting location or address")
    # Require a non-empty destination string
    destination: str = Field(..., min_length=1, description="Target destination or address")
    # Optional verified "lat,lng" coordinates for the starting location
    origin_coords: Optional[str] = Field(default=None, description="Optional origin lat,lng")
    # Optional verified "lat,lng" coordinates for the destination
    destination_coords: Optional[str] = Field(default=None, description="Optional destination lat,lng")
    vehicle_type: Literal["car", "walk"] = Field(
        default="car",
        description="Transportation mode: 'car' (driving) or 'walk' (pedestrian)",
    )


class NotifyRequest(BaseModel):
    """Pydantic schema validating trip updates sent to the Webex room."""

    # Which message to send
    event: Literal["departure", "progress", "delay", "arrival"]
    # Trip start and end labels shown in the message
    origin: str = Field(..., min_length=1)
    destination: str = Field(..., min_length=1)
    # Transportation mode and the unit picked on the page
    vehicle_type: Literal["car", "walk"] = "car"
    unit: Literal["km", "mi"] = "km"
    # Distance and time left from the group's current or estimated step
    remaining_distance_km: float = Field(default=0.0, ge=0)
    remaining_seconds: int = Field(default=0, ge=0)
    # Current step details for progress and delay messages
    step_number: Optional[int] = Field(default=None, ge=1)
    total_steps: Optional[int] = Field(default=None, ge=1)
    current_step: Optional[str] = None


@app.get("/api/health")
def health() -> dict[str, str]:
    """Simple check that the backend is running."""
    return {"status": "ok"}


@app.get("/api/suggest")
async def suggest_locations(
    q: str = Query(..., min_length=2, description="Partial location name or PH acronym")
) -> dict:
    """Return hybrid autosuggest locations for the starting point and destination inputs."""
    # Fetch combined PH alias and MapQuest Search Ahead predictions
    suggestions = await get_location_suggestions(q)
    # Return the list wrapped in a JSON object
    return {"suggestions": suggestions}


@app.post("/api/route")
async def calculate_route(request_payload: RouteRequest) -> dict:
    """Fetch live turn-by-turn route directions from MapQuest."""
    # Strip leading and trailing whitespace from both location inputs
    clean_origin = request_payload.origin.strip()
    clean_destination = request_payload.destination.strip()

    # Reject requests where either field is blank after stripping whitespace
    if not clean_origin or not clean_destination:
        raise HTTPException(
            status_code=400,
            detail="Both starting location and destination are required.",
        )

    # Reject identical origin and destination inputs on the server side
    if clean_origin.lower() == clean_destination.lower():
        raise HTTPException(
            status_code=400,
            detail="Starting location and destination cannot be the same.",
        )

    try:
        # Query the MapQuest Directions API asynchronously using coordinates when available
        route_result = await get_route_directions(
            origin=clean_origin,
            destination=clean_destination,
            origin_coords=request_payload.origin_coords,
            destination_coords=request_payload.destination_coords,
            vehicle_type=request_payload.vehicle_type,
        )
        # Return the normalized route payload directly to the frontend
        return route_result
    except MapQuestError as exc:
        # Forward MapQuest-specific errors with their mapped HTTP status code
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@app.post("/api/notify")
async def notify_webex(update: NotifyRequest) -> dict[str, str]:
    """Post a departure, progress, delay or arrival message to the Webex room."""
    # Build the message text from the trip details
    message = build_trip_message(**update.model_dump())
    try:
        # Send it to the room as the TigerConnect bot
        await send_webex_message(message)
    except WebexError as exc:
        # Forward Webex errors so the page can show what went wrong
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    return {"status": "sent"}


# Serve the frontend (index.html, css, js). Keep this below the API routes.
app.mount("/", StaticFiles(directory="frontend", html=True), name="frontend")
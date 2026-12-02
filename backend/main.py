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


# Serve the frontend (index.html, css, js). Keep this below the API routes.
app.mount("/", StaticFiles(directory="frontend", html=True), name="frontend")
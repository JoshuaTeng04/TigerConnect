# Tiger Connect

Tiger Connect is an enhanced MapQuest route analyzer with Webex notifications for University of Santo Tomas (UST) off-campus activities. A trip facilitator enters a starting point and destination, picks a transportation mode and unit, and gets a color-coded route table. Once the trip starts, a Webex bot posts the updates to the monitoring room, so nobody has to type them in a group chat.

## Features

- Route table with turn-by-turn steps, distance, and estimated travel time from the MapQuest Directions API
- Car and walking modes, with kilometers or miles
- Place suggestions while typing (Photon, based on OpenStreetMap)
- Automatic Webex messages: departure, 15-minute progress, delay, and arrival
- ETA countdown with a pop-up when time is up: confirm arrival or report a delay
- Delay recalibration: click the group's current step and the remaining ETA is recalculated, including traffic
- Demo mode that runs trips 60 times faster
- Responsive layout for phones, tablets, and laptops

## Tech stack

| Part | Tools |
|---|---|
| Backend | Python 3.14, FastAPI, Uvicorn, httpx |
| Frontend | HTML, CSS, JavaScript, Bootstrap 5, SweetAlert2 |
| APIs | MapQuest Directions, Webex Messages, Photon |
| Tests | pytest, Node test runner |
| CI | Jenkins |

## Project structure

```text
TigerConnect/
    backend/
        main.py            FastAPI app and routes, serves the frontend
        config.py          loads settings from .env
        services/
            mapquest.py    MapQuest routes and place suggestions
            webex.py       builds and sends Webex messages
    frontend/
        index.html
        css/style.css
        js/app.js          route table, countdown, progress updates
    tests/                 pytest and Node tests
    docs/                  QA summary and presentation guide
    Jenkinsfile            Jenkins pipeline
    .env.example           template for the three required keys
    requirements.txt
```

## Getting started

You need Python 3.11 or newer (the team uses 3.14), Git, and the three keys below.

```powershell
git clone https://github.com/JoshuaTeng04/TigerConnect.git
cd TigerConnect
py -V:3.14 -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

On macOS or Linux, use `python3 -m venv venv`, `source venv/bin/activate`, and `cp .env.example .env`.

Open `.env` and fill in the values:

```text
MAPQUEST_API_KEY=
WEBEX_BOT_TOKEN=
WEBEX_ROOM_ID=
```

| Variable | Where to get it |
|---|---|
| `MAPQUEST_API_KEY` | developer.mapquest.com, under Manage Keys |
| `WEBEX_BOT_TOKEN` | developer.webex.com, by creating a bot |
| `WEBEX_ROOM_ID` | the bot must be a member of the room, then list its rooms with the Webex API |

Never commit `.env`. It is already listed in `.gitignore`.

## Running the app

```powershell
uvicorn backend.main:app --reload
```

Then open http://127.0.0.1:8000. To try a full trip in about a minute, open http://127.0.0.1:8000/?demo, which runs trips 60 times faster. The route and Webex calls are still real, so demo trips use MapQuest credits and post to your Webex room.

## API endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Check that the backend is running |
| GET | `/api/suggest?q=` | Place suggestions for the search boxes |
| POST | `/api/route` | Get a route for an origin, destination, and mode |
| POST | `/api/notify` | Post a departure, progress, delay, or arrival message to Webex |

Interactive API docs are available at http://127.0.0.1:8000/docs while the app is running.

## Testing

```powershell
python -m pytest -v
node --test tests/frontend_timer.test.cjs
```

The Python suite has 76 tests. MapQuest, Photon, and Webex are replaced with fake responses, and `tests/conftest.py` provides dummy keys. The tests need no `.env`, use no MapQuest credits, and never post to Webex. The Node tests cover the frontend countdown and use only built-in modules, so there is nothing extra to install.

A summary of the QA work is in [docs/QA_SUMMARY.md](docs/QA_SUMMARY.md).

## Continuous integration

The `Jenkinsfile` defines a pipeline that checks GitHub for new commits every five minutes, installs the requirements in a virtual environment, runs pytest, and publishes the JUnit results. Jenkins runs in Docker on the DEVASC virtual machine, so the pipeline polls GitHub instead of using webhooks. The JavaScript tests are not part of the pipeline yet.

## Git workflow

`main` is protected. Create a branch for each change (`feature/` for new work, `fix/` for bug fixes), push it, and open a pull request. A teammate must approve it before it is merged.

## Limitations

- Progress updates are estimated from elapsed time and MapQuest step durations, not from GPS.
- Updates are sent from the facilitator's browser, so the page must stay open during the trip.
- The app uses MapQuest's free transactions, and live traffic accuracy depends on MapQuest's data for the area.
- The app is meant to run locally. Do not host it publicly, since anyone could then use your MapQuest credits and post to your Webex room.

## Team

Cabrera, Carl Jason A. | Clemente, Francisco III V. | Hadap, Liam Ashlie C. | Teng, Joshua Immanuel T.

BS Information Technology, University of Santo Tomas. Course: ICS26210 System Integration and Architecture.

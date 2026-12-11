# Final QA presentation guide

Use these two test-case slides within the group's presentation. Results are from the December 11, 2026 regression session. This guide is text, not an exported slide deck.

## Slide 1 — Successful trip: UST to UP Diliman

- Expected: route, consistent km/mi totals, departure tracking, ETA question and arrival.
- Actual: selected UP Diliman Varsity Training Center; 12 steps; **10.4 km / 6.46 mi**; initial **31:50**; arrived.
- Before/after: summary/confirmation **10.2/10.4 km → 10.4/10.4 km**.
- Caption: “Live demo; campus POI; Webex API acceptance observed, independent room receipt unverified.”

Use exactly these two primary images from the retained local academic package:

1. `qa_reports/screenshots/regression/trip1-confirm.jpg` — show the confirmation's 10.4 km and origin/destination.
2. `qa_reports/screenshots/regression/trip1-arrived.jpg` — show the zero ETA and arrival state.

Backup for a question about the full route: `qa_reports/screenshots/regression/route-1920.jpg`.

## Slide 2 — Delay: SM Fairview to SM Mall of Asia

- Expected: delay selection, manual checkpoint, recalculated ETA, resumed tracking and arrival.
- Actual: 33 steps; **37.9 km**, initial **1:16:46**; checkpoint **20** at the Skyway Stage 3 exit → **21.4 km / 33:28**; resumed and arrived.
- Regression footer: **76 Python passed; 30 JS passed + 1 failing TODO; five confirmed defects resolved**.
- Caption: “60× simulated monitoring; manual checkpoint, not GPS; live values vary.”

Use exactly these two primary images:

1. `qa_reports/screenshots/regression/trip2-recalibrated.jpg` — crop to the remaining distance/ETA and selected checkpoint.
2. `qa_reports/screenshots/regression/trip2-arrived.jpg` — show final arrival and zero ETA.

Backup for mobile layout: `qa_reports/screenshots/regression/checkpoint-390.jpg`. Crop to representative rows with the fixed icon and hint layout. Do not alter values. The images are deliberately retained locally rather than committed as generated evidence.

## Final narration (approximately 75–90 seconds)

My QA work began by checking the environment and running the team's original fifteen tests, which all passed. I expanded testing with mocked APIs so automated runs did not spend credits or send messages.

For UST to a selected UP Diliman campus location, the corrected summary and confirmation both showed 10.4 kilometers. Departure started tracking, the ETA question appeared, and arrival was confirmed.

For SM Fairview to Mall of Asia, I selected a delay and checkpoint twenty. Remaining distance became 21.4 kilometers and ETA became 33 minutes 28 seconds. Tracking resumed and reached arrival. Mobile checkpoint hints now stay inside their cells.

Five confirmed defects were fixed and retested. All seventy-six Python tests passed. Thirty JavaScript tests passed, with one failing TODO retained because normal user reachability was not established. Webex receipts and Jenkins evidence remain unverified. This work was AI-assisted under my direction and review, and the application estimates checkpoints rather than using GPS.

## Personal review before recording

Verify all claims and explain one mocked test yourself. A TODO failure is not a pass. Independent Webex receipts/timing and Jenkins build evidence remain outstanding. Confirm the selected campus POI meets the instructor's requirement. Disclose AI assistance according to course rules; do not claim independent authorship of generated work or the team's original tests. Keep .env, credentials and unrelated room messages off screen.

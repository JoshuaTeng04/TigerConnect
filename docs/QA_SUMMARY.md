# Tiger Connect QA contribution

Reviewed on December 11, 2026 on `feature/qa-testing`. A fresh fetch confirmed `origin/main` remains at baseline `5413f7308c6848be5416596744e4aa21cd6169e5`; no integration changes were needed.

## Reproduce automated checks

From the repository root with the project dependencies installed:

```text
python -m pytest -v --junitxml=test-results.xml
node --test tests/frontend_timer.test.cjs
```

Validated environment: Python 3.14.11, Node 24.13.0. Node tests use built-in modules and require no npm dependencies. The retained DEF-03 TODO executes a failing assertion but does not fail Node's exit status; report it explicitly.

| Suite | Before fixes | After fixes |
|---|---|---|
| Original Python baseline | 15 passed | All original tests still pass unchanged |
| Expanded Python | 56 pass, 4 xfail / 60 | 76 pass, no fail/skip/xfail |
| JavaScript | 22 pass, 3 failing TODO / 25 | 30 pass, 1 failing TODO / 31 |

Production scope: provider parsing, arrival helper status, total-distance selection and mobile checkpoint layout. Test scope: four files, including dummy credentials, network guard and deterministic provider/frontend regressions. No dependencies, API endpoints or active Jenkins configuration changed.

The optional [Jenkins proposal](proposals/Jenkinsfile-js-tests.patch) adds a Node stage only; it is not applied. Existing-agent Node availability and Jenkins execution remain unverified. Do not infer JS execution from the Python JUnit report.

The complete academic reports, raw results and screenshots are preserved locally in `qa_reports/` and excluded from this concise documentation commit. [Presentation guide](QA_PRESENTATION.md) identifies exact local screenshot filenames.

## Formal documentation insertion

Tiger Connect was evaluated using repository inspection, mocked automated tests, live browser workflows and responsive viewport checks. The original 15 Python tests passed unchanged. Additional tests covered invalid inputs, provider failures, response parsing, notification events, distance conversion, timer boundaries and checkpoint recalibration. Mocks and dummy credentials kept automated tests from consuming MapQuest credits or sending Webex messages.

Before defect resolution, the expanded Python suite had 56 passes and four expected failures out of 60 cases. JavaScript had 22 passes and three failing TODO assertions out of 25. Five confirmed defects were identified: malformed MapQuest responses caused uncontrolled errors; malformed Photon JSON broke autocomplete; arrival text could falsely claim Webex delivery; summary and confirmation distances disagreed; and mobile checkpoint hints crowded adjacent cells.

Minimal fixes added controlled provider parsing, graceful autocomplete fallback, response-dependent arrival status, consistent provider totals before manual checkpoints, and a stable mobile grid layout. After adding targeted regressions, all 76 Python tests passed. JavaScript had 30 passes and one retained failing TODO out of 31. The combined assertion pass rate was 106/107 (99.07%), not a code-coverage measurement. Four expected-failure and two TODO markers were removed only after their assertions passed.

Both functional scenarios were repeated in 60× demo mode. UST to the selected UP Diliman Varsity Training Center produced 12 steps, consistent 10.4 km in summary and confirmation, 6.46 mi, and an initial ETA of 31:50; departure tracking reached the ETA question and arrival. SM City Fairview to SM Mall of Asia produced 33 steps, 37.9 km and an initial ETA of 1:16:46. Choosing delay and checkpoint 20 recalibrated the remaining route to 21.4 km and 33:28; tracking resumed and reached arrival. These were browser simulations, not physical travel. Live route values may vary. Progress is time-estimated, not GPS, and recalibration reuses existing route data.

Route and checkpoint layouts were checked at 390×844, 768×1024, 1366×768 and 1920×1080. No page overflow or maneuver-child intrusion into adjacent cells was measured across the 33 checkpoint rows. Mobile icons retained 22-pixel width and hints appeared below directions. Physical-device testing remains pending.

DEF-03 remains a programmatic expired-ETA re-render candidate. Its TODO assertion still fails, but normal browser reachability was not established: the ETA dialog retained focus, Escape did not dismiss it, and normal unit changes during delay selection and after arrival kept zero. No speculative production fix was applied.

Independent Webex receipts, progress timestamps and absence of post-arrival messages remain unverified because room-message listing returned HTTP 403. Application/API acceptance and mocked timer termination do not prove room delivery. The existing Jenkinsfile runs pytest and publishes JUnit; historical build #3 and execution of the updated suite remain unverified. A JavaScript stage is proposed only, pending Node availability on the DEVASC agent.

Francisco V. Clemente III directed the QA scope, confirmed the designated testing room and authorized the local fixes. Environment assessment, additional tests, fixes, browser execution, evidence collection and report drafting were AI-assisted under his direction and require his review. The original application and 15-test suite remain attributed to the team.

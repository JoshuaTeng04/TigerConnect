/* =====================================================================
   TIGER CONNECT — FRONT-END INTERACTIVE LOGIC
   ===================================================================== */

// Conversion constant: 1 kilometer = 0.621371 miles
const KM_TO_MILES = 0.621371;

// Preset Origin & Coordinates
const PRESET_ORIGIN = "University of Santo Tomas";
const PRESET_ORIGIN_COORDS = "14.6099,120.9896";

// Application State
let currentUnit = "km"; // 'km' (Metric) or 'mi' (English)
let isCustomStartMode = false;
let selectedVehicleType = "car"; // 'car' or 'walk'
let activeRouteData = null;
let countdownAnimationId = null;
let countdownEndTimestamp = null;
let isSelectingLocation = false;
let currentStepIndex = 0;
let hasManualCheckpoint = false;
let isTripCompleted = false;
let progressTimerId = null;
let legStartTimestamp = null; // when the current leg began (departure or last delay report)
let legDurationSec = 0; // trip seconds expected for the current leg
let legStartStepIndex = 0; // step the group was on when the current leg began

// Demo mode: open the page as /?demo to run trips 60 times faster
const DEMO_MODE = new URLSearchParams(window.location.search).has("demo");
const TIME_SCALE = DEMO_MODE ? 60 : 1;
// Send an estimated progress update to Webex every 15 minutes of trip time
const PROGRESS_INTERVAL_MS = (15 * 60 * 1000) / TIME_SCALE;

// DOM Elements
const routeForm = document.getElementById("routeForm");
const startDropdownWrapper = document.getElementById("startDropdownWrapper");
const startLocationDropdownBtn = document.getElementById(
  "startLocationDropdownBtn",
);
const selectUstOption = document.getElementById("selectUstOption");
const selectCustomStartOption = document.getElementById(
  "selectCustomStartOption",
);
const customStartWrapper = document.getElementById("customStartWrapper");
const startLocationInput = document.getElementById("startLocationInput");
const customDropdownBtn = document.getElementById("customDropdownBtn");
const customMenuUstOption = document.getElementById("customMenuUstOption");
const customMenuCustomOption = document.getElementById(
  "customMenuCustomOption",
);
const destInput = document.getElementById("destinationLocation");
const vehicleTypeDropdownBtn = document.getElementById(
  "vehicleTypeDropdownBtn",
);
const selectedVehicleIcon = document.getElementById("selectedVehicleIcon");
const selectedVehicleLabel = document.getElementById("selectedVehicleLabel");
const selectCarOption = document.getElementById("selectCarOption");
const selectWalkOption = document.getElementById("selectWalkOption");
const startRouteBtn = document.getElementById("startRouteBtn");
const unitMetricBtn = document.getElementById("unitMetricBtn");
const unitEnglishBtn = document.getElementById("unitEnglishBtn");
const emptyStateBox = document.getElementById("emptyStateBox");
const routeSummarySection = document.getElementById("routeSummarySection");
const routeUnderwayPill = document.getElementById("routeUnderwayPill");
const overviewOrigin = document.getElementById("overviewOrigin");
const overviewDestination = document.getElementById("overviewDestination");
const overviewVehicleType = document.getElementById("overviewVehicleType");
const overviewDistance = document.getElementById("overviewDistance");
const overviewTime = document.getElementById("overviewTime");
const selectionPromptBanner = document.getElementById("selectionPromptBanner");
const routeTableContainer = document.getElementById("routeTableContainer");
const routeTableBody = document.getElementById("routeTableBody");
const actionHelperText = document.getElementById("actionHelperText");
const confirmRouteBtn = document.getElementById("confirmRouteBtn");
const cancelRouteBtn = document.getElementById("cancelRouteBtn");

/**
 * Attach a debounced Bootstrap autosuggest dropdown to any text input.
 * Stores verified "lat,lng" coordinates in inputElement.dataset.coords upon selection.
 */
function attachLocationAutocomplete(inputElement) {
  const parentContainer = inputElement.parentElement;
  parentContainer.style.position = "relative";

  const dropdown = document.createElement("div");
  dropdown.className = "list-group position-absolute w-100 shadow-sm d-none";
  dropdown.style.top = "100%";
  dropdown.style.left = "0";
  dropdown.style.zIndex = "1050";
  dropdown.style.maxHeight = "240px";
  dropdown.style.overflowY = "auto";
  parentContainer.appendChild(dropdown);

  let debounceTimer = null;

  inputElement.addEventListener("input", () => {
    delete inputElement.dataset.coords;
    const query = inputElement.value.trim();

    clearTimeout(debounceTimer);

    if (query.length < 2) {
      dropdown.classList.add("d-none");
      dropdown.innerHTML = "";
      return;
    }

    debounceTimer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(query)}`);
        if (!res.ok) return;
        const data = await res.json();
        const items = data.suggestions || [];

        if (items.length === 0) {
          dropdown.classList.add("d-none");
          dropdown.innerHTML = "";
          return;
        }

        dropdown.innerHTML = "";
        items.forEach((item) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className =
            "list-group-item list-group-item-action d-flex justify-content-between align-items-center py-2 px-3 small";
          btn.innerHTML = `
            <span class="text-truncate">${escapeHtml(item.display_name)}</span>
          `;

          btn.addEventListener("click", () => {
            inputElement.value = item.display_name;
            inputElement.dataset.coords = item.coords;
            dropdown.classList.add("d-none");
          });

          dropdown.appendChild(btn);
        });

        dropdown.classList.remove("d-none");
      } catch (err) {
        dropdown.classList.add("d-none");
      }
    }, 300);
  });

  document.addEventListener("click", (event) => {
    if (!parentContainer.contains(event.target)) {
      dropdown.classList.add("d-none");
    }
  });
}

/**
 * Return the active Starting Location (either preset UST or custom typed input).
 */
function getStartingLocation() {
  if (isCustomStartMode) {
    return startLocationInput.value.trim();
  }
  return PRESET_ORIGIN;
}

/**
 * Switch Starting Location back to the starred UST preset dropdown.
 */
function usePresetStartDropdown() {
  isCustomStartMode = false;
  customStartWrapper.classList.add("d-none");
  startDropdownWrapper.classList.remove("d-none");
  selectUstOption.classList.add("active");
}

/**
 * Switch Starting Location into free-text custom input mode.
 */
function useCustomStartInput() {
  isCustomStartMode = true;
  selectUstOption.classList.remove("active");
  startDropdownWrapper.classList.add("d-none");
  customStartWrapper.classList.remove("d-none");
  startLocationInput.focus();
}

/**
 * Switch Vehicle Type ('car' or 'walk') and update the dropdown button icon & label.
 */
function setVehicleType(type) {
  selectedVehicleType = type;

  if (type === "walk") {
    selectedVehicleIcon.className = "bi bi-person-walking";
    selectedVehicleLabel.textContent = "Walk";
    selectWalkOption.classList.add("active");
    selectCarOption.classList.remove("active");
  } else {
    selectedVehicleIcon.className = "bi bi-car-front-fill";
    selectedVehicleLabel.textContent = "Car";
    selectCarOption.classList.add("active");
    selectWalkOption.classList.remove("active");
  }
}

/**
 * Return formatted icon + label HTML for the active vehicle type ('car' or 'walk').
 */
function getVehicleDisplayHtml(vehicleType) {
  if (vehicleType === "walk") {
    return `<i class="bi bi-person-walking me-1"></i> Walk`;
  }
  return `<i class="bi bi-car-front-fill me-1"></i> Car`;
}

// Starting Location Dropdown & Custom Input Event Listeners
selectUstOption.addEventListener("click", () => {
  usePresetStartDropdown();
});

selectCustomStartOption.addEventListener("click", () => {
  useCustomStartInput();
});

customMenuUstOption.addEventListener("click", () => {
  usePresetStartDropdown();
});

customMenuCustomOption.addEventListener("click", () => {
  startLocationInput.focus();
});

// Vehicle Type Dropdown Event Listeners
selectCarOption.addEventListener("click", () => {
  setVehicleType("car");
});

selectWalkOption.addEventListener("click", () => {
  setVehicleType("walk");
});

/**
 * Format distance according to the active unit ('km' or 'mi').
 */
function formatDistance(distanceKm, unit) {
  if (unit === "mi") {
    const miles = distanceKm * KM_TO_MILES;
    return `${miles.toFixed(2)} mi`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

/**
 * Format total minutes cleanly for modals (e.g., "1 hr 15 mins" or "25 mins").
 */
function formatTotalTime(totalMinutes) {
  if (totalMinutes < 60) {
    return `${totalMinutes} mins`;
  }
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const hrLabel = hrs === 1 ? "hr" : "hrs";
  return mins === 0 ? `${hrs} ${hrLabel}` : `${hrs} ${hrLabel} ${mins} mins`;
}

/**
 * Format milliseconds into HH:MM:SS (Hours : Minutes : Seconds).
 */
function formatCountdownMs(remainingMs) {
  const safeMs = Math.max(0, Math.floor(remainingMs));
  const hours = Math.floor(safeMs / 3600000);
  const minutes = Math.floor((safeMs % 3600000) / 60000);
  const seconds = Math.floor((safeMs % 60000) / 1000);

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  return `${hh}:${mm}:${ss}`;
}

/**
 * Fire celebratory UST Gold, Black & Green confetti upon arrival.
 */
function fireArrivalConfetti() {
  if (typeof confetti !== "function") return;

  const colors = ["#f5b800", "#111111", "#15803d", "#ffffff"];

  confetti({
    particleCount: 90,
    spread: 75,
    origin: { y: 0.6 },
    colors: colors,
  });

  setTimeout(() => {
    confetti({
      particleCount: 55,
      angle: 60,
      spread: 60,
      origin: { x: 0, y: 0.65 },
      colors: colors,
    });
    confetti({
      particleCount: 55,
      angle: 120,
      spread: 60,
      origin: { x: 1, y: 0.65 },
      colors: colors,
    });
  }, 250);
}

/**
 * Start live countdown (Hours, Minutes, Seconds).
 * Triggers the "Have you arrived?" modal once it hits 00:00:00.
 */
function startEtaCountdown(durationMs) {
  stopEtaCountdown();
  // In demo mode the trip runs TIME_SCALE times faster
  countdownEndTimestamp = Date.now() + durationMs / TIME_SCALE;

  function updateFrame() {
    const remaining = (countdownEndTimestamp - Date.now()) * TIME_SCALE;
    if (remaining <= 0) {
      overviewTime.textContent = "00:00:00";
      countdownAnimationId = null;
      handleEtaExpired();
      return;
    }
    overviewTime.textContent = formatCountdownMs(remaining);
    countdownAnimationId = requestAnimationFrame(updateFrame);
  }

  countdownAnimationId = requestAnimationFrame(updateFrame);
}

/**
 * Stop the live ETA countdown timer.
 */
function stopEtaCountdown() {
  if (countdownAnimationId !== null) {
    cancelAnimationFrame(countdownAnimationId);
    countdownAnimationId = null;
  }
  countdownEndTimestamp = null;
}

/* =====================================================================
   WEBEX NOTIFICATIONS
   ===================================================================== */

/**
 * Return a step's duration in seconds.
 */
function getStepSeconds(step) {
  return step.durationSec ?? step.durationMin * 60;
}

/**
 * Send a departure, progress, delay or arrival update to the Webex room
 * through the backend. Returns true if Webex accepted it.
 */
async function sendWebexUpdate(event, details = {}) {
  if (!activeRouteData) return false;

  try {
    const response = await fetch("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event,
        origin: activeRouteData.origin,
        destination: activeRouteData.destination,
        vehicle_type: activeRouteData.vehicleType,
        unit: currentUnit,
        ...details,
      }),
    });
    return response.ok;
  } catch (error) {
    return false;
  }
}

/**
 * Return the black Webex status banner, or a warning if the update failed.
 */
function getWebexBannerHtml(sent, iconClass, successText) {
  if (sent) {
    return `
      <div class="webex-status-banner">
        <i class="bi ${iconClass}"></i>
        <span>${successText}</span>
      </div>
    `;
  }
  return `
    <div class="webex-status-banner">
      <i class="bi bi-exclamation-octagon-fill"></i>
      <span>Webex update failed. Please post this update in the room manually.</span>
    </div>
  `;
}

/**
 * Estimate where the group is using time-based route interpolation:
 * the share of the leg's time that has passed is spread over the
 * remaining steps according to their MapQuest durations.
 */
function estimateTripProgress() {
  const legSteps = activeRouteData.steps.slice(legStartStepIndex);

  // Trip seconds that have passed since departure or the last delay report
  const elapsedSec = ((Date.now() - legStartTimestamp) / 1000) * TIME_SCALE;
  const remainingSec = Math.max(0, Math.round(legDurationSec - elapsedSec));
  const shareDone =
    legDurationSec > 0 ? Math.min(elapsedSec / legDurationSec, 1) : 1;

  // Walk through the steps until the elapsed share of step time is used up
  const legStepSec = legSteps.reduce((sum, s) => sum + getStepSeconds(s), 0);
  let secToPlace = shareDone * legStepSec;
  let offset = 0;
  while (
    offset < legSteps.length - 1 &&
    secToPlace >= getStepSeconds(legSteps[offset])
  ) {
    secToPlace -= getStepSeconds(legSteps[offset]);
    offset += 1;
  }

  // Remaining distance = the unfinished part of this step + every step after it
  const currentStep = legSteps[offset];
  const currentStepSec = getStepSeconds(currentStep);
  const currentStepDone =
    currentStepSec > 0 ? Math.min(secToPlace / currentStepSec, 1) : 0;
  const kmFromCurrentStep = legSteps
    .slice(offset)
    .reduce((sum, s) => sum + s.distanceKm, 0);

  return {
    stepIndex: legStartStepIndex + offset,
    remainingKm: Math.max(
      0,
      kmFromCurrentStep - currentStep.distanceKm * currentStepDone,
    ),
    remainingSec,
  };
}

/**
 * Send one estimated progress update. Runs every 15 minutes of trip time.
 */
function sendProgressUpdate() {
  if (!activeRouteData || isTripCompleted) return;

  const progress = estimateTripProgress();
  // Stop once the ETA has passed; the arrival pop-up takes over from there
  if (progress.remainingSec <= 0) {
    stopProgressUpdates();
    return;
  }

  const step = activeRouteData.steps[progress.stepIndex];
  sendWebexUpdate("progress", {
    remaining_distance_km: progress.remainingKm,
    remaining_seconds: progress.remainingSec,
    step_number: progress.stepIndex + 1,
    total_steps: activeRouteData.steps.length,
    current_step: step.maneuver,
  });
}

/**
 * Start the 15-minute progress updates for one leg of the trip:
 * from departure, or from the step picked after a delay.
 */
function startProgressUpdates(durationSec, fromStepIndex) {
  stopProgressUpdates();
  legStartTimestamp = Date.now();
  legDurationSec = durationSec;
  legStartStepIndex = fromStepIndex;
  progressTimerId = setInterval(sendProgressUpdate, PROGRESS_INTERVAL_MS);
}

/**
 * Stop the 15-minute progress updates.
 */
function stopProgressUpdates() {
  if (progressTimerId !== null) {
    clearInterval(progressTimerId);
    progressTimerId = null;
  }
}

/**
 * Pop-up when ETA countdown hits 00:00:00:
 * - Yes -> Arrival celebration + confetti + Webex arrival confirmation
 * - No -> Traffic delay prompt -> Select location on route table to recalibrate ETA
 */
function handleEtaExpired() {
  if (!activeRouteData) return;
  // The ETA has passed, so the estimated progress updates stop here
  stopProgressUpdates();

  Swal.fire({
    icon: "question",
    title: "ETA Reached!",
    html: `Have you arrived at <strong>${escapeHtml(activeRouteData.destination)}</strong>?`,
    showCancelButton: true,
    confirmButtonText: "Yes, We Have Arrived!",
    cancelButtonText: "No, Delay Has Occured",
    confirmButtonColor: "#15803d",
    cancelButtonColor: "#dc2626",
    allowOutsideClick: false,
    allowEscapeKey: false,
  }).then(async (result) => {
    if (result.isConfirmed) {
      isTripCompleted = true;
      isSelectingLocation = false;
      selectionPromptBanner.classList.add("d-none");
      routeTableContainer.classList.remove("selection-active");

      routeUnderwayPill.className = "route-underway-pill pill-arrived";
      routeUnderwayPill.innerHTML = `<i class="bi bi-check-circle-fill"></i> Arrived`;

      cancelRouteBtn.className = "btn-confirm-route";
      cancelRouteBtn.innerHTML = `<i class="bi bi-arrow-counterclockwise"></i> Start New Route`;

      actionHelperText.innerHTML = `
        <i class="bi bi-check-circle-fill text-success me-1"></i>
        Arrival confirmed. Sending the final status update to Webex...
      `;

      renderRouteSummary();

      // Post the arrival confirmation to the Webex room
      const sent = await sendWebexUpdate("arrival");
      actionHelperText.textContent = sent
        ? "Arrival confirmed! Final status update sent to the UST Webex Monitoring Room."
        : "Arrival confirmed. Webex update failed. Please post this update in the room manually.";
      fireArrivalConfetti();

      Swal.fire({
        icon: "success",
        title: `You Have Arrived at ${escapeHtml(activeRouteData.destination)}!`,
        html: `
          <p class="mb-2">All students and facilitators have safely reached the destination.</p>
          ${getWebexBannerHtml(sent, "bi-check-circle-fill", "Arrival Confirmation Posted to UST Webex Room")}
        `,
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true,
      });
    } else if (result.dismiss === Swal.DismissReason.cancel) {
      Swal.fire({
        icon: "warning",
        title: "Delayed",
        html: `Select where you are on the route table below to recalibrate your remaining ETA and notify Webex.`,
        confirmButtonText: "Select Current Location",
        confirmButtonColor: "#111111",
        allowOutsideClick: false,
      }).then(() => {
        enableLocationSelectionMode();
      });
    }
  });
}

/**
 * Enable interactive selection mode on the route table so the user
 * can tap/click where they currently are.
 */
function enableLocationSelectionMode() {
  isSelectingLocation = true;
  selectionPromptBanner.classList.remove("d-none");
  routeTableContainer.classList.add("selection-active");

  routeUnderwayPill.className = "route-underway-pill pill-delayed";
  routeUnderwayPill.innerHTML = `<i class="bi bi-exclamation-triangle-fill"></i> Delayed — Select Location`;

  actionHelperText.innerHTML = `
    <i class="bi bi-hand-index-thumb-fill text-danger me-1"></i>
    Click the step in the table above where the group is currently located.
  `;

  renderRouteSummary();
  routeTableContainer.scrollIntoView({ behavior: "smooth", block: "center" });
}

/**
 * Handle user clicking a step row during Traffic Delay Selection Mode.
 * Recalculates remaining distance & ETA from that step onward and notifies Webex.
 */
async function handleStepSelected(stepIndex) {
  if (!isSelectingLocation || !activeRouteData) return;

  isSelectingLocation = false;
  currentStepIndex = stepIndex;
  hasManualCheckpoint = true;
  selectionPromptBanner.classList.add("d-none");
  routeTableContainer.classList.remove("selection-active");

  const remainingSteps = activeRouteData.steps.slice(stepIndex);
  const remainingKm = remainingSteps.reduce((sum, s) => sum + s.distanceKm, 0);
  
  
  // Step times from MapQuest don't include traffic, so scale them by how much
  // slower the traffic-adjusted total was (1 when there's no traffic data)
  const normalTotalSec = activeRouteData.steps.reduce(
    (sum, s) => sum + getStepSeconds(s),
    0,
  );
  const trafficFactor =
    normalTotalSec > 0 && activeRouteData.totalDurationSec
      ? activeRouteData.totalDurationSec / normalTotalSec
      : 1;
  const remainingSec = Math.round(
    remainingSteps.reduce((sum, s) => sum + getStepSeconds(s), 0) *
      trafficFactor,
  );

  
  const remainingMins = Math.ceil(remainingSec / 60);
  const selectedStep = activeRouteData.steps[stepIndex];

  routeUnderwayPill.className = "route-underway-pill";
  routeUnderwayPill.innerHTML = `<i class="bi bi-broadcast"></i> Route Underway (Recalibrated)`;

  actionHelperText.innerHTML = `
    <i class="bi bi-broadcast text-danger me-1"></i>
    ETA recalibrated from Step ${stepIndex + 1}. Automated Webex tracking is active.
  `;

  renderRouteSummary();
  const adjustedDurationMs = remainingSec * 1000;
  startEtaCountdown(adjustedDurationMs);
  // Restart the 15-minute updates from the step the facilitator picked
  startProgressUpdates(remainingSec, stepIndex);

  // Post the delay alert to the Webex room
  const sent = await sendWebexUpdate("delay", {
    remaining_distance_km: remainingKm,
    remaining_seconds: remainingSec,
    step_number: stepIndex + 1,
    total_steps: activeRouteData.steps.length,
    current_step: selectedStep.maneuver,
  });

  const formattedRemainingDist = formatDistance(remainingKm, currentUnit);
  const formattedRemainingTime = formatTotalTime(remainingMins);
  const gridHtml = buildTripDetailsGridHtml(
    `Step ${stepIndex + 1}: ${selectedStep.maneuver}`,
    activeRouteData.destination,
    activeRouteData.vehicleType,
    formattedRemainingDist,
    formattedRemainingTime,
  );

  Swal.fire({
    icon: "info",
    title: "ETA Adjusted & Webex Updated!",
    html: `
      <p class="mb-1 text-muted small">Delay reported. Remaining travel time has been recalculated.</p>
      ${getWebexBannerHtml(sent, "bi-exclamation-triangle-fill", "Delay Alert Sent to UST Webex Room")}
      ${gridHtml}
    `,
    showConfirmButton: false,
    timer: 3400,
    timerProgressBar: true,
  });
}

/**
 * Return directional icon HTML based on maneuver keywords.
 */
function getManeuverIconHtml(maneuverText) {
  const text = maneuverText.toLowerCase();

  if (text.includes("turn left") || /\bleft\b/.test(text)) {
    return `<span class="maneuver-icon-badge" title="Turn Left"><i class="bi bi-arrow-90deg-left"></i></span>`;
  }
  if (text.includes("turn right") || /\bright\b/.test(text)) {
    return `<span class="maneuver-icon-badge" title="Turn Right"><i class="bi bi-arrow-90deg-right"></i></span>`;
  }
  return `<span class="maneuver-icon-badge" title="Continue Straight"><i class="bi bi-arrow-up"></i></span>`;
}

/**
 * Color-coding classification for Distance.
 */
function getDistanceBadgeMeta(distanceKm) {
  if (distanceKm < 1.0) {
    return { className: "pill-short", label: "Short distance" };
  }
  if (distanceKm <= 1.3) {
    return { className: "pill-neutral", label: "Neutral distance" };
  }
  return { className: "pill-long", label: "Long distance" };
}

/**
 * Color-coding classification for Step Duration.
 */
function getTimeBadgeMeta(durationMin) {
  if (durationMin <= 5) {
    return { className: "pill-short", label: "Short duration" };
  }
  if (durationMin <= 7) {
    return { className: "pill-neutral", label: "Neutral duration" };
  }
  return { className: "pill-long", label: "Long duration" };
}

/**
 * Basic HTML escaping for safe rendering.
 */
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

/**
 * Build the Trip Details Grid HTML used in SweetAlert2 Modals:
 * - Row 1: From / Current (50%) & Destination (50%)
 * - Row 2: Vehicle Type (33.33%), Distance (33.33%), Est. Time (33.33%)
 */
function buildTripDetailsGridHtml(
  origin,
  destination,
  vehicleType,
  formattedDist,
  formattedTime,
) {
  return `
    <div class="trip-details-grid">
      <div class="trip-detail-box">
        <span class="trip-detail-label">From / Current</span>
        <span class="trip-detail-value">${escapeHtml(origin)}</span>
      </div>
      <div class="trip-detail-box">
        <span class="trip-detail-label">Destination</span>
        <span class="trip-detail-value">${escapeHtml(destination)}</span>
      </div>
      <div class="trip-detail-box box-third">
        <span class="trip-detail-label">Transportation Mode</span>
        <span class="trip-detail-value">${getVehicleDisplayHtml(vehicleType)}</span>
      </div>
      <div class="trip-detail-box box-third box-highlight-gold">
        <span class="trip-detail-label">Distance</span>
        <span class="trip-detail-value">${formattedDist}</span>
      </div>
      <div class="trip-detail-box box-third box-highlight-gold">
        <span class="trip-detail-label">Est. Time</span>
        <span class="trip-detail-value">${formattedTime}</span>
      </div>
    </div>
  `;
}

/**
 * Render the Route Table Summary and Overview Strip using the active unit.
 */
function renderRouteSummary() {
  if (!activeRouteData) return;

  const remainingSteps = activeRouteData.steps.slice(currentStepIndex);
  const remainingKm = remainingSteps.reduce(
    (sum, step) => sum + step.distanceKm,
    0,
  );

  // Update overview strip
  overviewOrigin.textContent = activeRouteData.origin;
  overviewDestination.textContent = activeRouteData.destination;
  overviewVehicleType.innerHTML = getVehicleDisplayHtml(
    activeRouteData.vehicleType,
  );
  // Before a manual checkpoint, use the same provider total as confirmation.
  // After recalibration, the remaining distance is derived from remaining steps.
  const displayedKm = !hasManualCheckpoint
    ? (activeRouteData.totalDistanceKm ?? remainingKm)
    : remainingKm;
  overviewDistance.textContent = formatDistance(displayedKm, currentUnit);

  // Display the real MapQuest ETA (HH:MM:SS) before the live countdown starts
  if (
    countdownAnimationId === null &&
    !isTripCompleted &&
    !isSelectingLocation
  ) {
    const initialSeconds =
      activeRouteData.totalDurationSec || activeRouteData.totalDurationMin * 60;
    overviewTime.textContent = formatCountdownMs(initialSeconds * 1000);
  }

  // Build table rows with individual step durations & color-coded pills
  routeTableBody.innerHTML = "";

  activeRouteData.steps.forEach((step, index) => {
    const isPassed = index < currentStepIndex;
    const isCurrent = index === currentStepIndex && currentStepIndex > 0;
    const distMeta = getDistanceBadgeMeta(step.distanceKm);
    const timeMeta = getTimeBadgeMeta(step.durationMin);
    const iconHtml = getManeuverIconHtml(step.maneuver);

    let timeCellHtml = "";
    if (isPassed) {
      timeCellHtml = `<span class="badge text-bg-secondary">Passed</span>`;
    } else {
      const rangeLabel =
        step.durationMin <= 1 ? "1 min" : `1 - ${step.durationMin} mins`;
      timeCellHtml = `
        <span class="metric-pill ${timeMeta.className}" title="${timeMeta.label}">
          ${rangeLabel}
        </span>
      `;
    }

    const selectHintHtml = isSelectingLocation
      ? `<span class="tap-select-hint"><i class="bi bi-hand-index-thumb"></i> Tap if here</span>`
      : "";

    const currentBadgeHtml =
      isCurrent && !isSelectingLocation
        ? `<span class="badge text-bg-dark ms-2">Current</span>`
        : "";

    const tr = document.createElement("tr");
    if (isPassed) tr.classList.add("row-step-passed");
    if (isCurrent) tr.classList.add("row-step-current");

    tr.innerHTML = `
      <td>
        <span class="step-badge">${index + 1}</span>
      </td>
      <td class="fw-medium text-dark">
        <div class="maneuver-wrap">
          ${iconHtml}
          <span class="maneuver-text">${escapeHtml(step.maneuver)}</span>
          ${currentBadgeHtml}
          ${selectHintHtml}
        </div>
      </td>
      <td>
        <span class="metric-pill ${distMeta.className}" title="${distMeta.label}">
          ${formatDistance(step.distanceKm, currentUnit)}
        </span>
      </td>
      <td>${timeCellHtml}</td>
    `;

    tr.addEventListener("click", () => {
      if (isSelectingLocation) {
        handleStepSelected(index);
      }
    });

    routeTableBody.appendChild(tr);
  });

  emptyStateBox.classList.add("d-none");
  routeSummarySection.classList.remove("d-none");
}

/**
 * Switch active unit ('km' or 'mi') and dynamically re-render distances.
 */
function setUnit(unit) {
  currentUnit = unit;
  unitMetricBtn.classList.toggle("active", unit === "km");
  unitEnglishBtn.classList.toggle("active", unit === "mi");
  if (activeRouteData) {
    renderRouteSummary();
  }
}

// Unit Pill Switch Event Listeners
unitMetricBtn.addEventListener("click", () => setUnit("km"));
unitEnglishBtn.addEventListener("click", () => setUnit("mi"));

/**
 * Validate starting location and destination inputs, then fetch a live route from FastAPI.
 */
async function handleStartRoute() {
  const origin = getStartingLocation();
  const destination = destInput.value.trim();

  if (!origin) {
    Swal.fire({
      icon: "error",
      title: "Missing Starting Location",
      text: "Please enter a Starting Location before starting the route.",
      confirmButtonText: "Got it",
      confirmButtonColor: "#111111",
    });
    return;
  }

  if (!destination) {
    Swal.fire({
      icon: "error",
      title: "Missing Destination",
      text: "Please enter a Destination before starting the route.",
      confirmButtonText: "Got it",
      confirmButtonColor: "#111111",
    });
    return;
  }

  if (origin.toLowerCase() === destination.toLowerCase()) {
    Swal.fire({
      icon: "error",
      title: "Invalid Route",
      text: "Starting Location and Destination cannot be the same.",
      confirmButtonText: "Fix Route",
      confirmButtonColor: "#111111",
    });
    return;
  }

  Swal.fire({
    title: "Analyzing Route...",
    html: "Fetching live turn-by-turn directions from MapQuest...",
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false,
    didOpen: () => {
      Swal.showLoading();
    },
  });

  try {
    const originCoords = isCustomStartMode
      ? startLocationInput.dataset.coords || null
      : PRESET_ORIGIN_COORDS;
    const destinationCoords = destInput.dataset.coords || null;

    const response = await fetch("/api/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        origin,
        destination,
        origin_coords: originCoords,
        destination_coords: destinationCoords,
        vehicle_type: selectedVehicleType,
      }),
    });

    const routeData = await response.json();

    if (!response.ok) {
      Swal.fire({
        icon: "error",
        title: "Route Calculation Failed",
        text:
          routeData.detail || "Unable to compute a route for these locations.",
        confirmButtonText: "Try Again",
        confirmButtonColor: "#111111",
      });
      return;
    }

    Swal.close();

    stopEtaCountdown();
    isSelectingLocation = false;
    isTripCompleted = false;
    currentStepIndex = 0;
    hasManualCheckpoint = false;

    activeRouteData = {
      ...routeData,
      vehicleType:
        routeData.vehicleType || routeData.vehicle_type || selectedVehicleType,
    };

    renderRouteSummary();

    if (window.innerWidth < 768) {
      routeSummarySection.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  } catch (error) {
    Swal.fire({
      icon: "error",
      title: "Connection Error",
      text: "Could not connect to the TigerConnect server. Please check if the backend is running.",
      confirmButtonText: "OK",
      confirmButtonColor: "#111111",
    });
  }
}

// Form Submit Handler
routeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  handleStartRoute();
});

/**
 * Reset the entire application back to its initial state.
 */
function resetApplication() {
  stopEtaCountdown();
  stopProgressUpdates();
  activeRouteData = null;
  isSelectingLocation = false;
  isTripCompleted = false;
  currentStepIndex = 0;
  hasManualCheckpoint = false;

  startLocationInput.value = "";
  delete startLocationInput.dataset.coords;
  startLocationInput.disabled = false;
  startLocationDropdownBtn.disabled = false;
  customDropdownBtn.disabled = false;
  usePresetStartDropdown();

  vehicleTypeDropdownBtn.disabled = false;
  setVehicleType("car");

  destInput.value = "";
  delete destInput.dataset.coords;
  destInput.disabled = false;
  startRouteBtn.disabled = false;

  setUnit("km");

  routeTableBody.innerHTML = "";
  routeSummarySection.classList.add("d-none");
  emptyStateBox.classList.remove("d-none");
  selectionPromptBanner.classList.add("d-none");
  routeTableContainer.classList.remove("selection-active");

  routeUnderwayPill.className = "route-underway-pill d-none";
  routeUnderwayPill.innerHTML = `<i class="bi bi-broadcast"></i> Route Underway`;
  confirmRouteBtn.classList.remove("d-none");
  cancelRouteBtn.className = "btn-cancel-route d-none";
  cancelRouteBtn.innerHTML = `<i class="bi bi-x-circle-fill"></i> Cancel Route`;
  actionHelperText.innerHTML = `
    <i class="bi bi-info-circle-fill text-dark me-1"></i>
    Review the itinerary above before dispatching the summary to the UST Webex Monitoring Room.
  `;
}

/**
 * Confirm Button Workflow (SweetAlert2 Yes/No -> Confirming Route -> Webex Sent / Cancelled)
 */
confirmRouteBtn.addEventListener("click", () => {
  if (!activeRouteData) return;

  const totalKm =
    activeRouteData.totalDistanceKm ??
    activeRouteData.steps.reduce((sum, s) => sum + s.distanceKm, 0);
  const totalMins =
    activeRouteData.totalDurationMin ??
    activeRouteData.steps.reduce((sum, s) => sum + s.durationMin, 0);
  const totalSec = activeRouteData.totalDurationSec || totalMins * 60;
  const formattedDist = formatDistance(totalKm, currentUnit);
  const formattedEta = formatTotalTime(totalMins);
  const modeLabel = activeRouteData.vehicleType === "walk" ? "Walk" : "Car";
  const modeIconClass =
    activeRouteData.vehicleType === "walk"
      ? "bi-person-walking"
      : "bi-car-front-fill";
  const tripGridHtml = buildTripDetailsGridHtml(
    activeRouteData.origin,
    activeRouteData.destination,
    activeRouteData.vehicleType,
    formattedDist,
    formattedEta,
  );

  // Step 1: Yes/No Confirmation Modal
  Swal.fire({
    icon: "question",
    title: "Confirm Route?",
    html: `
      <p class="mb-1">Send this <strong>${modeLabel}</strong> trip summary to the <strong>UST Webex Monitoring Room</strong>?</p>
      ${tripGridHtml}
    `,
    showCancelButton: true,
    confirmButtonText: "Yes",
    cancelButtonText: "No",
    confirmButtonColor: "#15803d",
    cancelButtonColor: "#dc2626",
  }).then(async (result) => {
    if (result.isConfirmed) {
      // Step 2a: Loading modal while the trip summary is posted to Webex
      Swal.fire({
        title: "Confirming Route...",
        html: "Posting the trip summary to the UST Webex Monitoring Room...",
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => {
          Swal.showLoading();
        },
      });

      const sent = await sendWebexUpdate("departure", {
        remaining_distance_km: totalKm,
        remaining_seconds: totalSec,
      });

      // Stop here if Webex did not get the summary, so the user can try again
      if (!sent) {
        Swal.fire({
          icon: "error",
          title: "Webex Update Failed",
          text: "The trip summary could not be posted to the Webex room. Check your connection, then click Confirm again.",
          confirmButtonText: "OK",
          confirmButtonColor: "#111111",
        });
        return;
      }

      confirmRouteBtn.classList.add("d-none");
      routeUnderwayPill.className = "route-underway-pill";
      routeUnderwayPill.innerHTML = `<i class="bi bi-broadcast"></i> Route Underway`;
      cancelRouteBtn.classList.remove("d-none");
      startLocationDropdownBtn.disabled = true;
      startLocationInput.disabled = true;
      customDropdownBtn.disabled = true;
      vehicleTypeDropdownBtn.disabled = true;
      destInput.disabled = true;
      startRouteBtn.disabled = true;
      actionHelperText.innerHTML = `
        <i class="bi bi-broadcast text-danger me-1"></i>
        Route is currently underway. Automated Webex tracking is active.
      `;
      startEtaCountdown(totalSec * 1000);
      // Start the automated 15-minute progress updates
      startProgressUpdates(totalSec, 0);

      // Step 2b: Auto-closing "Webex Update Sent!" panel
      Swal.fire({
        icon: "success",
        title: "Webex Update Sent!",
        html: `
          <p class="mb-1 text-muted small">The trip summary has been posted to the UST Webex Room.</p>
          <div class="webex-status-banner">
            <i class="bi ${modeIconClass}"></i>
            <span>Mode: ${modeLabel} &bull; 15-min Auto-Updates Active</span>
          </div>
          ${tripGridHtml}
        `,
        showConfirmButton: false,
        timer: 2200,
        timerProgressBar: true,
      });
    } else if (result.dismiss === Swal.DismissReason.cancel) {
      Swal.fire({
        icon: "info",
        title: "Confirmation Cancelled",
        text: "Webex dispatch was cancelled. You can review or edit your route anytime.",
        confirmButtonText: "OK",
        confirmButtonColor: "#111111",
        timer: 2600,
        timerProgressBar: true,
      });
    }
  });
});

/**
 * Cancel Route / Start New Route Button
 */
cancelRouteBtn.addEventListener("click", () => {
  if (!activeRouteData) return;

  if (isTripCompleted) {
    resetApplication();
    return;
  }

  Swal.fire({
    icon: "warning",
    title: "Cancel Active Route?",
    html: `Are you sure you want to cancel the route to <strong>${escapeHtml(activeRouteData.destination)}</strong> and stop Webex tracking?`,
    showCancelButton: true,
    confirmButtonText: "Yes, Cancel Route",
    cancelButtonText: "No, Keep Route",
    confirmButtonColor: "#dc2626",
    cancelButtonColor: "#111111",
  }).then((result) => {
    if (result.isConfirmed) {
      resetApplication();

      Swal.fire({
        icon: "success",
        title: "Route Cancelled",
        text: "The active route has been cleared and the form has been reset.",
        showConfirmButton: false,
        timer: 2200,
        timerProgressBar: true,
      });
    }
  });
});

// Initialize autocomplete on both the custom Starting Location and Destination inputs
attachLocationAutocomplete(startLocationInput);
attachLocationAutocomplete(destInput);

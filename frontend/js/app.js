/* =====================================================================
   TIGER CONNECT — FRONT-END INTERACTIVE LOGIC
   ===================================================================== */

// Conversion constant: 1 kilometer = 0.621371 miles
const KM_TO_MILES = 0.621371;

// Preset Origin
const PRESET_ORIGIN = "University of Santo Tomas";

// Demo Timer Duration: Set to 5 seconds so you can test the arrival pop-up immediately
const DEMO_INITIAL_SECONDS = 5;

// Application State
let currentUnit = "km"; // 'km' (Metric) or 'mi' (English)
let isCustomStartMode = false;
let selectedVehicleType = "car"; // 'car' or 'walk'
let activeRouteData = null;
let countdownAnimationId = null;
let countdownEndTimestamp = null;
let isSelectingLocation = false;
let currentStepIndex = 0;
let isTripCompleted = false;

// Synthetic Route Data (Only UST to Intramuros retained for front-end prototype)
const UST_TO_INTRAMUROS_ROUTE = {
  origin: "University of Santo Tomas",
  destination: "Intramuros",
  steps: [
    { maneuver: "Exit UST Main Gate and head southwest on España Blvd", distanceKm: 1.2, durationMin: 6 },
    { maneuver: "Continue onto Quezon Blvd passing Quiapo", distanceKm: 1.5, durationMin: 8 },
    { maneuver: "Cross Quezon Bridge and merge onto Padre Burgos Ave", distanceKm: 1.1, durationMin: 6 },
    { maneuver: "Turn right onto Gen. Luna St into Intramuros", distanceKm: 0.8, durationMin: 5 }
  ]
};

// DOM Elements
const routeForm = document.getElementById("routeForm");
const startDropdownWrapper = document.getElementById("startDropdownWrapper");
const startLocationDropdownBtn = document.getElementById("startLocationDropdownBtn");
const selectUstOption = document.getElementById("selectUstOption");
const selectCustomStartOption = document.getElementById("selectCustomStartOption");
const customStartWrapper = document.getElementById("customStartWrapper");
const startLocationInput = document.getElementById("startLocationInput");
const customDropdownBtn = document.getElementById("customDropdownBtn");
const customMenuUstOption = document.getElementById("customMenuUstOption");
const customMenuCustomOption = document.getElementById("customMenuCustomOption");
const destInput = document.getElementById("destinationLocation");
const vehicleTypeDropdownBtn = document.getElementById("vehicleTypeDropdownBtn");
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
    colors: colors
  });

  setTimeout(() => {
    confetti({
      particleCount: 55,
      angle: 60,
      spread: 60,
      origin: { x: 0, y: 0.65 },
      colors: colors
    });
    confetti({
      particleCount: 55,
      angle: 120,
      spread: 60,
      origin: { x: 1, y: 0.65 },
      colors: colors
    });
  }, 250);
}

/**
 * Start live countdown (Hours, Minutes, Seconds).
 * Triggers the "Have you arrived?" modal once it hits 00:00:00.
 */
function startEtaCountdown(durationMs) {
  stopEtaCountdown();
  countdownEndTimestamp = performance.now() + durationMs;

  function updateFrame(now) {
    const remaining = countdownEndTimestamp - now;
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

/**
 * Pop-up when ETA countdown hits 00:00:00:
 * - Yes -> Arrival celebration + confetti + Webex arrival confirmation
 * - No -> Traffic delay prompt -> Select location on route table to recalibrate ETA
 */
function handleEtaExpired() {
  if (!activeRouteData) return;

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
    allowEscapeKey: false
  }).then((result) => {
    if (result.isConfirmed) {
      // User confirmed safe arrival
      isTripCompleted = true;
      isSelectingLocation = false;
      selectionPromptBanner.classList.add("d-none");
      routeTableContainer.classList.remove("selection-active");

      // Update status pill to green "Arrived"
      routeUnderwayPill.className = "route-underway-pill pill-arrived";
      routeUnderwayPill.innerHTML = `<i class="bi bi-check-circle-fill"></i> Arrived`;

      // Update bottom button to allow starting a fresh trip
      cancelRouteBtn.className = "btn-confirm-route";
      cancelRouteBtn.innerHTML = `<i class="bi bi-arrow-counterclockwise"></i> Start New Route`;

      actionHelperText.innerHTML = `
        <i class="bi bi-check-circle-fill text-success me-1"></i>
        Arrival confirmed! Final status update sent to the UST Webex Monitoring Room.
      `;

      renderRouteSummary();
      fireArrivalConfetti();

      Swal.fire({
        icon: "success",
        title: `You Have Arrived at ${escapeHtml(activeRouteData.destination)}!`,
        html: `
          <p class="mb-2">All students and facilitators have safely reached the destination.</p>
          <div class="webex-status-banner">
            <i class="bi bi-check-circle-fill"></i>
            <span>Arrival Confirmation Posted to UST Webex Room</span>
          </div>
        `,
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true
      });
    } else if (result.dismiss === Swal.DismissReason.cancel) {
      // User reported traffic delay -> Prompt to select current location on the route table
      Swal.fire({
        icon: "warning",
        title: "Delayed",
        html: `Select where you are on the route table below to recalibrate your remaining ETA and notify Webex.`,
        confirmButtonText: "Select Current Location",
        confirmButtonColor: "#111111",
        allowOutsideClick: false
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
function handleStepSelected(stepIndex) {
  if (!isSelectingLocation || !activeRouteData) return;

  isSelectingLocation = false;
  currentStepIndex = stepIndex;
  selectionPromptBanner.classList.add("d-none");
  routeTableContainer.classList.remove("selection-active");

  // Calculate remaining distance & duration from the selected step to the destination
  const remainingSteps = activeRouteData.steps.slice(stepIndex);
  const remainingKm = remainingSteps.reduce((sum, s) => sum + s.distanceKm, 0);
  const remainingMins = remainingSteps.reduce((sum, s) => sum + s.durationMin, 0);
  const selectedStep = activeRouteData.steps[stepIndex];

  // Update status pill back to active tracking
  routeUnderwayPill.className = "route-underway-pill";
  routeUnderwayPill.innerHTML = `<i class="bi bi-broadcast"></i> Route Underway (Recalibrated)`;

  actionHelperText.innerHTML = `
    <i class="bi bi-broadcast text-danger me-1"></i>
    ETA recalibrated from Step ${stepIndex + 1}. Automated Webex tracking is active.
  `;

  // Re-render table and restart countdown with the adjusted remaining ETA
  renderRouteSummary();
  const adjustedDurationMs = remainingMins * 60 * 1000;
  startEtaCountdown(adjustedDurationMs);

  const formattedRemainingDist = formatDistance(remainingKm, currentUnit);
  const formattedRemainingTime = formatTotalTime(remainingMins);
  const gridHtml = buildTripDetailsGridHtml(
  `Step ${stepIndex + 1}: ${selectedStep.maneuver}`,
  activeRouteData.destination,
  activeRouteData.vehicleType,
  formattedRemainingDist,
  formattedRemainingTime
);

  Swal.fire({
    icon: "info",
    title: "ETA Adjusted & Webex Updated!",
    html: `
      <p class="mb-1 text-muted small">Traffic delay reported. Remaining travel time has been recalculated.</p>
      <div class="webex-status-banner">
        <i class="bi bi-exclamation-triangle-fill"></i>
        <span>Delay Alert Sent to UST Webex Room</span>
      </div>
      ${gridHtml}
    `,
    showConfirmButton: false,
    timer: 3400,
    timerProgressBar: true
  });
}

/**
 * Return directional icon HTML based on maneuver keywords:
 * - Turn Left -> left turn arrow
 * - Turn Right -> right turn arrow
 * - Continue / Straight / Default -> straight upward arrow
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
 * Color-coding classification for Distance:
 * Green = Short (< 1.0 km), Blue = Neutral (1.0 - 1.3 km), Red = Long (> 1.3 km)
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
 * Color-coding classification for Step Duration:
 * Green = Short (<= 5 mins), Blue = Neutral (6 - 7 mins), Red = Long (>= 8 mins)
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
 * Return formatted icon + label HTML for the active vehicle type ('car' or 'walk').
 */
function getVehicleDisplayHtml(vehicleType) {
  if (vehicleType === "walk") {
    return `<i class="bi bi-person-walking me-1"></i> Walk`;
  }
  return `<i class="bi bi-car-front-fill me-1"></i> Car`;
}

/**
 * Build the Trip Details Grid HTML used in SweetAlert2 Modals:
 * - Row 1: From / Current (50%) & Destination (50%)
 * - Row 2: Vehicle Type (33.33%), Distance (33.33%), Est. Time (33.33%)
 */
function buildTripDetailsGridHtml(origin, destination, vehicleType, formattedDist, formattedTime) {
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
        <span class="trip-detail-label">Vehicle Type</span>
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

  // Calculate remaining totals from currentStepIndex onward
  const remainingSteps = activeRouteData.steps.slice(currentStepIndex);
  const remainingKm = remainingSteps.reduce((sum, step) => sum + step.distanceKm, 0);

  // Update overview strip
  overviewOrigin.textContent = activeRouteData.origin;
  overviewDestination.textContent = activeRouteData.destination;
  overviewVehicleType.innerHTML = getVehicleDisplayHtml(activeRouteData.vehicleType);
  overviewDistance.textContent = formatDistance(remainingKm, currentUnit);

  // Show initial 5-second demo countdown format if countdown hasn't started yet
  if (countdownAnimationId === null && !isTripCompleted && !isSelectingLocation) {
    overviewTime.textContent = formatCountdownMs(DEMO_INITIAL_SECONDS * 1000);
  }

  // Build table rows with individual step durations (summing to 25 mins) & color-coded pills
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
      const rangeLabel = step.durationMin <= 1 ? "1 min" : `1 - ${step.durationMin} mins`;
      timeCellHtml = `
        <span class="metric-pill ${timeMeta.className}" title="${timeMeta.label}">
          ${rangeLabel}
        </span>
      `;
    }

    const selectHintHtml = isSelectingLocation
      ? `<span class="tap-select-hint"><i class="bi bi-hand-index-thumb"></i> Tap if here</span>`
      : "";

    const currentBadgeHtml = isCurrent && !isSelectingLocation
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
          <span>${escapeHtml(step.maneuver)}</span>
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

    // Allow clicking any row when in Traffic Delay Selection Mode
    tr.addEventListener("click", () => {
      if (isSelectingLocation) {
        handleStepSelected(index);
      }
    });

    routeTableBody.appendChild(tr);
  });

  // Reveal the summary section cleanly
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
 * Validate starting location and destination inputs, then generate the route summary.
 */
function handleStartRoute() {
  const origin = getStartingLocation();
  const destination = destInput.value.trim();

  // Error 1: Empty Starting Location (when in custom input mode)
  if (!origin) {
    Swal.fire({
      icon: "error",
      title: "Missing Starting Location",
      text: "Please enter a Starting Location before starting the route.",
      confirmButtonText: "Got it",
      confirmButtonColor: "#111111"
    });
    return;
  }

  // Error 2: Empty Destination
  if (!destination) {
    Swal.fire({
      icon: "error",
      title: "Missing Destination",
      text: "Please enter a Destination before starting the route.",
      confirmButtonText: "Got it",
      confirmButtonColor: "#111111"
    });
    return;
  }

  // Error 3: Identical Starting Location and Destination
  if (origin.toLowerCase() === destination.toLowerCase()) {
    Swal.fire({
      icon: "error",
      title: "Invalid Route",
      text: "Starting Location and Destination cannot be the same.",
      confirmButtonText: "Fix Route",
      confirmButtonColor: "#111111"
    });
    return;
  }

  // =========================================================================
  // TODO: MAKE THIS DYNAMIC
  // Currently only accepting "Intramuros" for the static front-end prototype.
  // When integrating the MapQuest Directions API backend, remove this check
  // and pass selectedVehicleType ('car' -> 'fastest', 'walk' -> 'pedestrian').
  // =========================================================================
  if (destination.toLowerCase() !== "intramuros") {
    Swal.fire({
      icon: "error",
      title: "Invalid Destination",
      text: 'Currently, this prototype only accepts "Intramuros" as the destination.',
      confirmButtonText: "Try Again",
      confirmButtonColor: "#111111"
    });
    return;
  }

  // Load synthetic route with the selected or custom Starting Location & Vehicle Type
  stopEtaCountdown();
  isSelectingLocation = false;
  isTripCompleted = false;
  currentStepIndex = 0;
  activeRouteData = {
    ...UST_TO_INTRAMUROS_ROUTE,
    origin: origin,
    vehicleType: selectedVehicleType
  };
  renderRouteSummary();

  // Smoothly scroll to the summary table on smaller screens
  if (window.innerWidth < 768) {
    routeSummarySection.scrollIntoView({ behavior: "smooth", block: "start" });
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
  activeRouteData = null;
  isSelectingLocation = false;
  isTripCompleted = false;
  currentStepIndex = 0;

  startLocationInput.value = "";
  startLocationInput.disabled = false;
  startLocationDropdownBtn.disabled = false;
  customDropdownBtn.disabled = false;
  usePresetStartDropdown();

  vehicleTypeDropdownBtn.disabled = false;
  setVehicleType("car");

  destInput.value = "";
  destInput.disabled = false;
  startRouteBtn.disabled = false;

  // Reset unit back to Metric (km)
  setUnit("km");

  // Clear table and toggle UI sections back to initial state
  routeTableBody.innerHTML = "";
  routeSummarySection.classList.add("d-none");
  emptyStateBox.classList.remove("d-none");
  selectionPromptBanner.classList.add("d-none");
  routeTableContainer.classList.remove("selection-active");

  // Reset confirmation / active route UI elements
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

  const totalKm = activeRouteData.steps.reduce((sum, s) => sum + s.distanceKm, 0);
  const formattedDist = formatDistance(totalKm, currentUnit);
  const formattedDemoTime = `${DEMO_INITIAL_SECONDS} secs (Demo)`;
  const modeLabel = activeRouteData.vehicleType === "walk" ? "Walk" : "Car";
  const modeIconClass = activeRouteData.vehicleType === "walk" ? "bi-person-walking" : "bi-car-front-fill";
  const tripGridHtml = buildTripDetailsGridHtml(
  activeRouteData.origin,
  activeRouteData.destination,
  activeRouteData.vehicleType,
  formattedDist,
  formattedDemoTime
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
    cancelButtonColor: "#dc2626"
  }).then((result) => {
    if (result.isConfirmed) {
      // Step 2a: Loading "Confirming Route..." modal (~2 seconds)
      Swal.fire({
        title: "Confirming Route...",
        html: "Preparing turn-by-turn itinerary and dispatching to Webex Teams...",
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        timer: 2000,
        timerProgressBar: true,
        didOpen: () => {
          Swal.showLoading();
        }
      }).then(() => {
        // Update UI to Active / Route Underway state & start 5-second countdown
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
        startEtaCountdown(DEMO_INITIAL_SECONDS * 1000);

        // Step 2b: Auto-closing "Webex Update Sent!" panel (~2.2 seconds so you see the arrival modal right at 5s)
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
          timerProgressBar: true
        });
      });
    } else if (result.dismiss === Swal.DismissReason.cancel) {
      // Step 3: "Confirmation Cancelled" popup when "No" is clicked
      Swal.fire({
        icon: "info",
        title: "Confirmation Cancelled",
        text: "Webex dispatch was cancelled. You can review or edit your route anytime.",
        confirmButtonText: "OK",
        confirmButtonColor: "#111111",
        timer: 2600,
        timerProgressBar: true
      });
    }
  });
});

/**
 * Cancel Route / Start New Route Button
 */
cancelRouteBtn.addEventListener("click", () => {
  if (!activeRouteData) return;

  // If the trip is already completed, reset directly for a new route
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
    cancelButtonColor: "#111111"
  }).then((result) => {
    if (result.isConfirmed) {
      resetApplication();

      Swal.fire({
        icon: "success",
        title: "Route Cancelled",
        text: "The active route has been cleared and the form has been reset.",
        showConfirmButton: false,
        timer: 2200,
        timerProgressBar: true
      });
    }
  });
});
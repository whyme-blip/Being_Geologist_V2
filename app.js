// ==========================================
// 1. GLOBAL STATE INITIALIZATION
// ==========================================
let records = JSON.parse(localStorage.getItem('structuralRecords') || '[]');
let activeProjectId = localStorage.getItem('activeProjectId') || 'PROJ-001';
let projects = JSON.parse(localStorage.getItem('projectList') || '["PROJ-001"]');

if (!projects.includes(activeProjectId)) {
  projects.push(activeProjectId);
  localStorage.setItem('projectList', JSON.stringify(projects));
}

let mapInstance = null;
let mapDataGroup = null;
let liveGpsLayerGroup = null;
let osmTileLayer = null;
let kmlMapOverlayLayer = null;
let customOverlayLayer = null;
let currentOverlayUrl = null;
let currentGeoTiffLayer = null;

// (Note: GeoPDF layer & calibration state variables are isolated in geopdf-engine.js)

// Live GPS Blue Dot Handles
let liveLocationMarker = null;
let liveAccuracyCircle = null;

// High-Precision Multi-Track GPS State
let isTracking = false;
let trackWatchId = null;
let liveMapWatchId = null; // Keeps blue dot moving smoothly whenever map is open
let activeTrackPoints = JSON.parse(localStorage.getItem('activeGpsTrack') || '[]');
let activeTrackPolyline = null;
let savedTracks = JSON.parse(localStorage.getItem('savedGpsTracks') || '[]');
let savedTracksLayerGroup = null;

const TRACK_COLORS = ['#0984e3', '#e11d48', '#059669', '#d97706', '#7c3aed', '#0891b2', '#be185d'];

// 50-Second Countdown Safeguard State
let deleteCountdownVal = 50;
let deleteTimerInterval = null;
let recordsPendingDeletion = [];

// Form Element IDs to track and persist
const ids = [
  'date', 'locPrefix', 'locNo', 'loc', 'lat', 'lon', 'alt', 'accuracy', 'lith',
  'mineralization', 'alteration', 'unit', 'type', 'customStructure', 'strike', 'dip',
  'dipdir', 'trend', 'plunge', 'sense', 'movementDir', 'photo', 'sampleType',
  'samplePrefix', 'sample', 'remarks', 'linType', 'customLinType', 'linRake', 'pitchFrom', 'linTrend', 'linPlunge'
];

// ==========================================
// 2. CORE STRUCTURAL & FORMATTING HELPERS
// ==========================================
function isLinear(typeStr) {
  const t = (typeStr || '').toLowerCase();
  return t.includes('lineation') || t.includes('fold') || t.includes('axis') || t.includes('striae') || t.includes('slickenside') || t.includes('chatter');
}

function pad3(n) {
  if (n === '' || n === null || isNaN(n)) return '000';
  let x = ((Number(n) % 360) + 360) % 360;
  return String(Math.round(x)).padStart(3, '0');
}

function getQuadrant(deg) {
  if (isNaN(deg)) return '';
  const sectors = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return sectors[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}

function escapeHTML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function val(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
}

function persist() {
  localStorage.setItem('structuralRecords', JSON.stringify(records));
}

// ==========================================
// 3. PROJECT MANAGER
// ==========================================
function syncProjectDrawerLabel() {
  const label = document.getElementById('projectDrawerLabel');
  if (label) label.textContent = activeProjectId || 'PROJ-001';
}

function renderProjectDropdown() {
  const select = document.getElementById('projectIdSelect');
  if (!select) return;
  select.innerHTML = projects.map(p =>
    `<option value="${p}" ${p === activeProjectId ? 'selected' : ''}>${p}</option>`
  ).join('');
  syncProjectDrawerLabel();
}

function switchProject() {
  const select = document.getElementById('projectIdSelect');
  if (!select) return;
  activeProjectId = select.value;
  localStorage.setItem('activeProjectId', activeProjectId);
  syncProjectDrawerLabel();
  render();
  updatePreview();
}

function createNewProject() {
  const newId = prompt("Enter New Project ID (e.g. JAUNSAR-2026):");
  if (newId && newId.trim()) {
    const cleanId = newId.trim().toUpperCase().replace(/\s+/g, '-');
    if (!projects.includes(cleanId)) {
      projects.push(cleanId);
      localStorage.setItem('projectList', JSON.stringify(projects));
    }
    activeProjectId = cleanId;
    localStorage.setItem('activeProjectId', activeProjectId);
    renderProjectDropdown();
    render();
    updatePreview();
  }
}

// ==========================================
// 4. CALCULATION & VALIDATION UTILITIES
// ==========================================
function validateField(inputId, errorId, min, max) {
  const el = document.getElementById(inputId);
  const errEl = document.getElementById(errorId);
  if (!el) return true;

  const raw = el.value.trim();
  if (raw === '') {
    el.style.borderColor = '';
    el.style.backgroundColor = '';
    if (errEl) errEl.style.display = 'none';
    return true;
  }

  const num = parseFloat(raw);
  if (isNaN(num) || num < min || num > max) {
    el.style.borderColor = '#e74c3c';
    el.style.backgroundColor = '#fdebd0';
    if (errEl) errEl.style.display = 'block';
    return false;
  } else {
    el.style.borderColor = '';
    el.style.backgroundColor = '';
    if (errEl) errEl.style.display = 'none';
    return true;
  }
}

function handleLinTypeChange() {
  const select = document.getElementById('linType');
  const customDiv = document.getElementById('customLinTypeDiv');
  if (!select || !customDiv) return;

  const isOther = (select.value === 'Other');
  customDiv.classList.toggle('hidden', !isOther);

  if (!isOther) {
    const customInput = document.getElementById('customLinType');
    if (customInput) customInput.value = '';
  }
}

function toggleLineationSection() {
  const panel = document.getElementById('associatedLineationDiv');
  const btn = document.getElementById('toggleLineationBtn');
  if (!panel || !btn) return;

  const isHidden = panel.classList.contains('hidden');
  if (isHidden) {
    panel.classList.remove('hidden');
    btn.innerHTML = '➖ Remove Lineation (Pitch)';
    updatePitchFromOptions();
    calculateLineationFromPitch();
  } else {
    panel.classList.add('hidden');
    btn.innerHTML = '➕ Associated Lineation (Pitch / Rake)';
    ['linType', 'customLinType', 'linRake', 'linTrend', 'linPlunge'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    handleLinTypeChange();
    updatePreview();
  }
}

function updatePitchFromOptions() {
  const strikeVal = parseFloat(val('strike'));
  const pitchSelect = document.getElementById('pitchFrom');
  if (!pitchSelect) return;

  const currentSelection = pitchSelect.value || 'strike';

  if (!isNaN(strikeVal)) {
    const strikeDeg = pad3(strikeVal);
    const oppDeg = pad3((strikeVal + 180) % 360);

    pitchSelect.innerHTML = `
      <option value="strike">${strikeDeg}° (Strike End)</option>
      <option value="opposite">${oppDeg}° (Opposite End)</option>
    `;
    pitchSelect.value = currentSelection;
  } else {
    pitchSelect.innerHTML = `
      <option value="strike">000° (Strike End)</option>
      <option value="opposite">180° (Opposite End)</option>
    `;
    pitchSelect.value = currentSelection;
  }
}

function calculateLineationFromPitch() {
  const strike = parseFloat(val('strike'));
  const dip = parseFloat(val('dip'));
  const rake = parseFloat(val('linRake'));
  const pitchFrom = val('pitchFrom') || 'strike';

  const trendInput = document.getElementById('linTrend');
  const plungeInput = document.getElementById('linPlunge');
  if (!trendInput || !plungeInput) return;

  if (isNaN(strike) || isNaN(dip) || isNaN(rake) || rake < 0 || rake > 90 || strike < 0 || strike > 360 || dip < 0 || dip > 90) {
    trendInput.value = '';
    plungeInput.value = '';
    updatePreview();
    return;
  }

  const radDip = (dip * Math.PI) / 180;
  const radRake = (rake * Math.PI) / 180;

  // 1. Plunge: sin(plunge) = sin(dip) * sin(rake)
  const sinPlunge = Math.sin(radDip) * Math.sin(radRake);
  const plungeRad = Math.asin(Math.min(1, Math.max(-1, sinPlunge)));
  const plungeDeg = Math.round((plungeRad * 180) / Math.PI);

  // 2. Apparent horizontal angle along strike: tan(beta) = tan(rake) * cos(dip)
  const betaRad = Math.atan2(Math.tan(radRake) * Math.cos(radDip), 1);
  const betaDeg = (betaRad * 180) / Math.PI;

  // 3. True Trend calculated relative to selected strike end
  let trendDeg;
  if (pitchFrom === 'opposite') {
    trendDeg = (strike + 180 - betaDeg + 360) % 360;
  } else {
    trendDeg = (strike + betaDeg + 360) % 360;
  }

  trendDeg = Math.round(trendDeg);

  trendInput.value = pad3(trendDeg) + '°';
  plungeInput.value = String(plungeDeg).padStart(2, '0') + '°';
  updatePreview();
}

function fmt() {
  let t = val('type');
  if (t === 'Other' && val('customStructure')) t = val('customStructure');
  const se = val('sense'), md = val('movementDir');
  let dataStr = '';

  if (isLinear(val('type'))) {
    const tr = val('trend') ? pad3(val('trend')) + '°' : '---°';
    const pl = val('plunge') ? val('plunge') + '°' : '--°';
    dataStr = `${pl} → ${tr} (${getQuadrant(parseFloat(val('trend')))})`;
  } else {
    const st = val('strike') ? pad3(val('strike')) : '000';
    const dp = val('dip') ? val('dip') + '°' : '--°';
    const dd = val('strike') ? pad3((parseInt(val('strike'), 10) + 90) % 360) : '000';
    const quad = val('strike') ? getQuadrant(parseInt(dd, 10)) : '';
    dataStr = `${st}°/${dp} (DD: ${dd}° ${quad})`.trim();
  }

  let s = `${t}: ${dataStr}`;

  let linTypeName = val('linType');
  if (linTypeName === 'Other' && val('customLinType')) {
    linTypeName = val('customLinType');
  }

  if (linTypeName && val('linTrend') && val('linPlunge')) {
    const fromLabel = val('pitchFrom') === 'opposite' ? 'Opposite' : 'Strike';
    s += ` | ${linTypeName}: ${val('linPlunge')} → ${val('linTrend')} (Pitch ${val('linRake')}° from ${fromLabel})`;
  }
  if (se) s += `, ${se} sense`;
  if (md) s += ` (${md})`;
  return s;
}

function updatePreview() {
  const previewEl = document.getElementById('preview');
  if (previewEl) previewEl.innerHTML = `<span class="fmt-preview">${fmt()}</span>`;
}

let lastGpsFixTime = 0;
let lastGpsCoords = null;
let lastWakeRefreshTime = 0;
let stationDraftDirty = false;
let draftSyncReminderShown = false;
let manualCoordOverride = false;

const GPS_REMINDER_AFTER_MS = 45000;   // 45s: show reminder on first new station input
const GPS_STALE_GUARD_MS = 90000;      // 90s: warn on saveEntry()
const GPS_TICK_MS = 45000;             // 45s: gentle check when visible & not recording

function isTrackRecordingActive() {
  return Boolean(
    (typeof isTracking !== 'undefined' && isTracking) ||
    (typeof trackWatchId !== 'undefined' && trackWatchId !== null)
  );
}

function formatAgeLabel(ageMs) {
  const sec = Math.max(0, Math.floor(ageMs / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem ? `${min}m ${rem}s ago` : `${min}m ago`;
}

function markGpsFix(lat, lon, alt = null, acc = null, options = {}) {
  const { applyToForm = false } = options;
  lastGpsFixTime = Date.now();
  lastGpsCoords = {
    lat: Number(lat),
    lon: Number(lon),
    alt: alt !== null && alt !== undefined && !isNaN(Number(alt)) ? Number(alt) : null,
    acc: acc !== null && acc !== undefined && !isNaN(Number(acc)) ? Number(acc) : null
  };

  if (applyToForm && !manualCoordOverride) {
    const latEl = document.getElementById('lat');
    const lonEl = document.getElementById('lon');
    const altEl = document.getElementById('alt') || document.getElementById('elevation');
    if (latEl) latEl.value = lastGpsCoords.lat.toFixed(6);
    if (lonEl) lonEl.value = lastGpsCoords.lon.toFixed(6);
    if (altEl && lastGpsCoords.alt !== null) {
      altEl.value = lastGpsCoords.alt.toFixed(1);
    }
  }

  hideGpsSyncBanner();
  updateGpsFreshnessBadge();
}

function updateGpsFreshnessBadge() {
  const badge = document.getElementById('gpsFreshnessBadge');
  if (!badge) return;

  if (!lastGpsFixTime) {
    badge.textContent = 'GPS: No fix yet';
    badge.style.background = '#fdecea';
    badge.style.color = '#9b1c1c';
    return;
  }

  const ageMs = Date.now() - lastGpsFixTime;
  const ageText = formatAgeLabel(ageMs);
  const accText = lastGpsCoords?.acc ? ` ±${Math.round(lastGpsCoords.acc)}m` : '';
  const altNote = (lastGpsCoords?.alt === null) ? ' (elev kept)' : '';

  if (ageMs <= GPS_REMINDER_AFTER_MS) {
    badge.textContent = `Taken ${ageText}${accText}${altNote}`;
    badge.style.background = '#e8f5e9';
    badge.style.color = '#1b5e20';
  } else if (ageMs <= GPS_STALE_GUARD_MS) {
    badge.textContent = `Taken ${ageText}${accText} — Sync GPS`;
    badge.style.background = '#fff8e1';
    badge.style.color = '#8d6e00';
  } else {
    badge.textContent = `Taken ${ageText}${accText} — Stale!`;
    badge.style.background = '#fdecea';
    badge.style.color = '#9b1c1c';
  }
}

function showGpsSyncBanner(message) {
  const banner = document.getElementById('gpsSyncBanner');
  const text = document.getElementById('gpsSyncBannerText');
  if (!banner || !text) return;
  text.textContent = message;
  banner.style.display = 'inline-flex';
  banner.style.alignItems = 'center';
}

function hideGpsSyncBanner() {
  const banner = document.getElementById('gpsSyncBanner');
  if (banner) banner.style.display = 'none';
}

function syncGpsFromReminder() {
  manualCoordOverride = false;
  draftSyncReminderShown = true;
  hideGpsSyncBanner();
  if (typeof getGPS === 'function') getGPS();
}

function triggerWakeGpsRefresh(force = false) {
  updateGpsFreshnessBadge();
  if (document.hidden) return;
  if (isTrackRecordingActive()) return;

  const now = Date.now();
  if (!force && now - lastWakeRefreshTime < 8000) return;
  if (!force && lastGpsFixTime && (now - lastGpsFixTime) < GPS_REMINDER_AFTER_MS) return;

  lastWakeRefreshTime = now;
  if (typeof getGPS === 'function') getGPS();
}

function handleFirstStationInput(sourceLabel = 'station data') {
  if (stationDraftDirty) return;
  stationDraftDirty = true;

  if (draftSyncReminderShown || isTrackRecordingActive()) return;
  const ageMs = lastGpsFixTime ? (Date.now() - lastGpsFixTime) : Infinity;

  if (ageMs > GPS_REMINDER_AFTER_MS) {
    draftSyncReminderShown = true;
    const ageLabel = lastGpsFixTime ? formatAgeLabel(ageMs) : 'no fix yet';
    showGpsSyncBanner(`GPS taken ${ageLabel} before adding ${sourceLabel}.`);
  }
}

function resetStationDraftGpsState(clearManualOverride = true) {
  stationDraftDirty = false;
  draftSyncReminderShown = false;
  if (clearManualOverride) manualCoordOverride = false;
  hideGpsSyncBanner();
}

function bindGpsLifecycleAndDraftHooks() {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) triggerWakeGpsRefresh(false);
  });
  window.addEventListener('pageshow', () => triggerWakeGpsRefresh(false));
  window.addEventListener('focus', () => triggerWakeGpsRefresh(false));

  setInterval(() => {
    updateGpsFreshnessBadge();
    if (document.hidden || isTrackRecordingActive()) return;
    if (!lastGpsFixTime || (Date.now() - lastGpsFixTime) >= GPS_TICK_MS) {
      triggerWakeGpsRefresh(false);
    }
  }, GPS_TICK_MS);

  setInterval(updateGpsFreshnessBadge, 5000);

  ['lat', 'lon', 'alt', 'elevation'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => { manualCoordOverride = true; });
  });

  const watchIds = [
    ['strike', 'foliation/attitude'],
    ['dip', 'foliation/attitude'],
    ['trend', 'lineation/attitude'],
    ['plunge', 'lineation/attitude'],
    ['unit', 'formation/locality'],
    ['lith', 'lithology'],
    ['locNo', 'locality'],
    ['remarks', 'remarks'],
    ['photo', 'photo'],
    ['voiceBtn', 'voice note']
  ];
  watchIds.forEach(([id, label]) => {
    const el = document.getElementById(id);
    if (!el) return;
    const evt = (el.type === 'file' || el.tagName === 'BUTTON') ? 'click' : 'input';
    el.addEventListener(evt, () => handleFirstStationInput(label), { passive: true });
  });
}

// ==========================================
// 5. GPS POSITIONING ENGINE
// ==========================================
function getGPS() {
  const latField = document.getElementById('lat');
  const lonField = document.getElementById('lon');
  const accField = document.getElementById('accuracy');
  const altField = document.getElementById('alt');

  if (!navigator.geolocation) {
    alert('GPS Engine Error: Geolocation APIs are disabled or unsupported.');
    if (latField) latField.value = 'Unsupported';
    return;
  }

  if (latField && !latField.value) latField.value = 'Locating...';
  if (lonField && !lonField.value) lonField.value = 'Locating...';
  if (accField) accField.value = '...';

  function applyPosition(p, vibrateMs = 0) {
    const c = p.coords;
    const hasAlt = c.altitude !== null && c.altitude !== undefined && !isNaN(c.altitude);

    if (typeof markGpsFix === 'function') {
      markGpsFix(c.latitude, c.longitude, hasAlt ? c.altitude : null, c.accuracy, {
        applyToForm: false
      });
    }

    if (!manualCoordOverride) {
      if (latField) latField.value = c.latitude.toFixed(6);
      if (lonField) lonField.value = c.longitude.toFixed(6);
      if (altField) {
        if (hasAlt) {
          altField.value = c.altitude.toFixed(1);
        } else if (!altField.value || altField.value === 'N/A') {
          altField.value = 'N/A';
        }
      }
    }

    if (accField) accField.value = Math.round(c.accuracy) + 'm';
    if (typeof updatePreview === 'function') updatePreview();
    if (vibrateMs && navigator.vibrate) navigator.vibrate(vibrateMs);
  }

  navigator.geolocation.getCurrentPosition(
    function (p) {
      applyPosition(p, 60);
    },
    function (err) {
      if (err.code === 3) {
        navigator.geolocation.getCurrentPosition(
          function (p2) {
            applyPosition(p2, 0);
          },
          function (err2) {
            handleGpsFailure(err2);
          },
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
        );
      } else {
        handleGpsFailure(err);
      }
    },
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
  );

  function handleGpsFailure(err) {
    if (latField && (latField.value === 'Locating...' || latField.value === 'Fetching...')) latField.value = '';
    if (lonField && (lonField.value === 'Locating...' || lonField.value === 'Fetching...')) lonField.value = '';
    if (accField) accField.value = 'Error';

    let msg = '';
    if (err.code === 1) msg = "Permission Denied: Tap the padlock icon and enable 'Precise Location'.";
    else if (err.code === 2) msg = "Position Unavailable: GPS satellites not locked.";
    else if (err.code === 3) msg = "GPS Timeout: Tap 'Sync GPS' again.";
    else msg = err.message || "Unknown GPS error.";

    console.warn("GPS Status: " + msg);
    if (typeof updateGpsFreshnessBadge === 'function') updateGpsFreshnessBadge();
  }
}

// ==========================================
// 6. RECORD LOGGING & MANAGEMENT
// ==========================================
function distanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function saveEntry() {
  const isStrikeValid = validateField('strike', 'strikeError', 0, 360);
  const isDipValid = validateField('dip', 'dipError', 0, 90);
  const isTrendValid = validateField('trend', 'trendError', 0, 360);
  const isPlungeValid = validateField('plunge', 'plungeError', 0, 90);

  if (!isStrikeValid || !isDipValid || !isTrendValid || !isPlungeValid) {
    alert("Cannot Save Record!\n\nPlease correct the highlighted errors:\n• Strike & Trend must be between 0° and 360°\n• Dip & Plunge must be between 0° and 90°");
    return;
  }

  // Normalize Location ID if user entered a bare number in manual mode (e.g., "200" -> "JU-200")
  const prefix = val('locPrefix') || 'JU';
  const rawLocNo = val('locNo');
  let savedLocNo = rawLocNo;
  const numMatch = rawLocNo.match(/(\d+)\s*$/);
  if (rawLocNo && /^\d+$/.test(rawLocNo)) {
    savedLocNo = `${prefix}-${String(parseInt(rawLocNo, 10)).padStart(3, '0')}`;
  }

  // Duplicate / Near-Station Check against latest record in the active project
  const lastRec = records.find(rec => (rec.projectId || 'PROJ-001') === activeProjectId);
  if (lastRec) {
    const latNow = parseFloat(val('lat'));
    const lonNow = parseFloat(val('lon'));
    const latPrev = parseFloat(lastRec.lat);
    const lonPrev = parseFloat(lastRec.lon);

    const hasCoords = !isNaN(latNow) && !isNaN(lonNow) && !isNaN(latPrev) && !isNaN(lonPrev);
    const dist = hasCoords ? distanceMeters(latNow, lonNow, latPrev, lonPrev) : null;
    const isNear = dist !== null && dist <= 5;

    const currentIsLinear = isLinear(val('type'));
    const prevIsLinear = isLinear(lastRec.type);
    let isSameAttitude = false;

    if (currentIsLinear && prevIsLinear) {
      isSameAttitude =
        val('trend') !== '' &&
        val('plunge') !== '' &&
        val('trend') === String(lastRec.trend || '').trim() &&
        val('plunge') === String(lastRec.plunge || '').trim();
    } else if (!currentIsLinear && !prevIsLinear) {
      isSameAttitude =
        val('strike') !== '' &&
        val('dip') !== '' &&
        val('strike') === String(lastRec.strike || '').trim() &&
        val('dip') === String(lastRec.dip || '').trim();
    }

    if (isNear && isSameAttitude) {
      const proceed = confirm(
        `Possible duplicate reading!\n\n` +
        `This is within ${dist.toFixed(1)} m of ${lastRec.locNo || 'the previous station'} and has the exact same attitude reading.\n\n` +
        `Same reading as ${lastRec.locNo || 'previous'} — save anyway?`
      );
      if (!proceed) return;
    }
  }
// Staleness & live-position drift guard before saving
  const formLat = parseFloat(val('lat'));
  const formLon = parseFloat(val('lon'));
  const ageMs = lastGpsFixTime ? (Date.now() - lastGpsFixTime) : Infinity;
  const isGpsStale = ageMs > GPS_STALE_GUARD_MS;

  let driftMeters = null;
  if (typeof liveLocationMarker !== 'undefined' && liveLocationMarker && !isNaN(formLat) && !isNaN(formLon)) {
    const dot = liveLocationMarker.getLatLng();
    driftMeters = distanceMeters(formLat, formLon, dot.lat, dot.lng);
  }

  if (isNaN(formLat) || isNaN(formLon) || isGpsStale || (driftMeters !== null && driftMeters > 15)) {
    // Auto-expand Section 1 & the inner coordinates drawer if lat/lon are missing
    if (isNaN(formLat) || isNaN(formLon)) {
      const sec1 = document.getElementById('section1Details');
      const drawer = document.getElementById('spatialDetailsDrawer');
      if (sec1) sec1.open = true;
      if (drawer) drawer.open = true;
    }
   
    const reasons = [];
    if (isNaN(formLat) || isNaN(formLon)) reasons.push('missing coordinates');
    if (isGpsStale) reasons.push(`last GPS fix is ${formatAgeLabel(ageMs)}`);
    if (driftMeters !== null && driftMeters > 15) reasons.push(`form differs from live blue dot by ${driftMeters.toFixed(1)} m`);

    const shouldSync = confirm(
      `GPS coordinates may be outdated (${reasons.join(', ')}).\n\n` +
      `Press OK to sync GPS first, or Cancel to review/save manually.`
    );
    if (shouldSync && typeof getGPS === 'function') {
      manualCoordOverride = false;
      getGPS();
      return;
    }
    if (!confirm('Save station with the current Lat/Lon/Elevation anyway?')) return;
  }
    const r = {
    id: Date.now(),
    projectId: activeProjectId,
    formatted: fmt(),
    showOnMap: true,
    selectedForDelete: false
  };

  ids.forEach(id => r[id] = val(id));
  r.locNo = savedLocNo;

  const sampleCheckbox = document.getElementById('takeSample');
  if (!sampleCheckbox || !sampleCheckbox.checked) {
    r['sample'] = '';
    r['sampleType'] = '';
  } else {
    let sCounter = parseInt(localStorage.getItem('sampleCounter') || '1', 10);
    localStorage.setItem('sampleCounter', sCounter + 1);
  }

  records.unshift(r);

  // Always advance counter from the saved station number & auto-return to "Continue from Last"
  if (numMatch) {
    const savedNum = parseInt(numMatch[1], 10);
    localStorage.setItem('locationCounter', savedNum + 1);
  } else {
    const lCounter = parseInt(localStorage.getItem('locationCounter') || '1', 10);
    localStorage.setItem('locationCounter', lCounter + 1);
  }

  const modeEl = document.getElementById('locCountMode');
  const locNoEl = document.getElementById('locNo');
  if (modeEl) modeEl.value = 'continue';
  if (locNoEl) locNoEl.readOnly = true;

  persist();
  resetStationDraftGpsState(true);
  clearForm(false);
  updateLocationID();
  render();
  alert('Station record saved successfully!');

  if (typeof getGPS === 'function') getGPS();
}

// ==========================================
// 7. PHOTO ATTACHMENT & SEQUENTIAL NAMING
// ==========================================
let currentStationPhotos = [];

function handlePhotoCapture(event) {
  const files = event.target.files;
  if (!files || files.length === 0) return;

  const locNo = val('locNo') || 'STATION';
  const photoInputDisplay = document.getElementById('photo');

  Array.from(files).forEach((file) => {
    const photoIndex = currentStationPhotos.length + 1;
    const formattedPhotoName = `${locNo} (${photoIndex})`;
    currentStationPhotos.push(formattedPhotoName);
    savePhotoToDevice(file, `${formattedPhotoName}.jpg`);
  });

  if (photoInputDisplay) {
    photoInputDisplay.value = currentStationPhotos.join(', ');
  }

  updatePreview();
  event.target.value = '';
}

function savePhotoToDevice(file, filename) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function clearForm(resetDate = true) {
  currentStationPhotos = [];
  const photoEl = document.getElementById('photo');
  if (photoEl && resetDate) photoEl.value = '';

  const retainKeys = resetDate ? [] : ['loc', 'lith', 'unit', 'lat', 'lon', 'alt', 'accuracy'];
  ids.forEach(id => {
    if (!retainKeys.includes(id) && id !== 'locPrefix' && id !== 'samplePrefix' && id !== 'locNo' && id !== 'type') {
      const el = document.getElementById(id);
      if (el) el.value = '';
    }
  });

  ['strike', 'dip', 'trend', 'plunge'].forEach(f => {
    const el = document.getElementById(f);
    if (el) {
      el.style.borderColor = '';
      el.style.backgroundColor = '';
    }
  });
  ['strikeError', 'dipError', 'trendError', 'plungeError'].forEach(errId => {
    const errEl = document.getElementById(errId);
    if (errEl) errEl.style.display = 'none';
  });

  handleLinTypeChange();

  const takeSampleEl = document.getElementById('takeSample');
  if (takeSampleEl) {
    takeSampleEl.checked = false;
    toggleSampleState();
  }
  resetStationDraftGpsState(true);
  updatePreview();
}

function render() {
  const projectRecords = records.filter(r => (r.projectId || 'PROJ-001') === activeProjectId);
  const countEl = document.getElementById('count');
  if (countEl) countEl.textContent = projectRecords.length;

  const listEl = document.getElementById('list');
  if (!listEl) return;

  listEl.innerHTML = projectRecords.map(r => `
    <div class="entry">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <label style="font-weight:bold; font-size:13px; display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" onchange="toggleRecordSelection(${r.id}, this.checked)" ${r.selectedForDelete ? 'checked' : ''}>
          <span>Station: <b>${escapeHTML(r.locNo || 'N/A')}</b></span>
        </label>
        <label style="font-size:11px; background:#eef2f5; padding:2px 8px; border-radius:4px; cursor:pointer;">
          <input type="checkbox" onchange="toggleMapRecord(${r.id}, this.checked)" ${r.showOnMap !== false ? 'checked' : ''}>
          Map
        </label>
      </div>
      <div style="font-size:13px; font-weight:bold; color:var(--primary);">${escapeHTML(r.formatted || '')}</div>
      <div style="font-size:12px; color:#555; margin-top:2px;">
        ${r.unit ? `Formation: ${escapeHTML(r.unit)} | ` : ''}${r.lith ? `Lithology: ${escapeHTML(r.lith)}` : ''}
      </div>
      <div style="font-size:11px; color:var(--text-muted); margin-top:4px;">
        Coord: ${r.lat || '-'}, ${r.lon || '-'} | Sample: <b>${escapeHTML(r.sample || 'None')}</b>
      </div>
    </div>
  `).join('');

  updateMapDisplay();
}

function toggleRecordSelection(id, isSelected) {
  const rec = records.find(r => r.id === id);
  if (rec) {
    rec.selectedForDelete = isSelected;
    persist();
  }
}

// ==========================================
// 8. 50-SECOND TIMER SAFEGUARD
// ==========================================
function initiateDeleteSelected() {
  recordsPendingDeletion = records.filter(r => (r.projectId || 'PROJ-001') === activeProjectId && r.selectedForDelete);
  
  if (recordsPendingDeletion.length === 0) {
    alert("No records selected! Please check the box next to any station you wish to delete.");
    return;
  }

  const countDisplay = document.getElementById('deleteSelectedCount');
  if (countDisplay) countDisplay.textContent = recordsPendingDeletion.length;

  deleteCountdownVal = 50;
  const timerDisplay = document.getElementById('deleteCountdownTimer');
  const confirmBtn = document.getElementById('confirmDeleteBtn');
  
  if (timerDisplay) timerDisplay.textContent = `${deleteCountdownVal}s`;
  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.style.opacity = '0.5';
    confirmBtn.style.cursor = 'not-allowed';
  }

  const modal = document.getElementById('deleteConfirmModal');
  if (modal) modal.style.display = 'block';

  clearInterval(deleteTimerInterval);
  deleteTimerInterval = setInterval(() => {
    deleteCountdownVal--;
    if (timerDisplay) timerDisplay.textContent = `${deleteCountdownVal}s`;
    
    if (deleteCountdownVal <= 0) {
      clearInterval(deleteTimerInterval);
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.style.opacity = '1';
        confirmBtn.style.cursor = 'pointer';
      }
      if (timerDisplay) timerDisplay.textContent = 'Unlocked';
    }
  }, 1000);
}

function executeDeletion() {
  const idsToDelete = new Set(recordsPendingDeletion.map(r => r.id));
  records = records.filter(r => !idsToDelete.has(r.id));
  persist();
  abortDeletion();
  render();
  alert("Selected records permanently deleted.");
}

function abortDeletion() {
  clearInterval(deleteTimerInterval);
  const modal = document.getElementById('deleteConfirmModal');
  if (modal) modal.style.display = 'none';
}

// ==========================================
// 9. DYNAMIC SVG SYMBOLS (-90° RHR FIXED)
// ==========================================
function getPlanarSvgIcon(strike, dip, type) {
  const strikeDeg = parseFloat(strike) || 0;
  const dipVal = (dip !== undefined && dip !== '') ? dip : '';
  const structColor = getStructureColor(type);

  // Offset by -90° to align horizontal SVG base with true North (000°)
  const planarRotation = (strikeDeg - 90 + 360) % 360;

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
      <g transform="rotate(${planarRotation}, 20, 20)">
        <line x1="6" y1="20" x2="34" y2="20" stroke="${structColor}" stroke-width="3" stroke-linecap="round" />
        <line x1="20" y1="20" x2="20" y2="28" stroke="${structColor}" stroke-width="2.5" stroke-linecap="round" />
        <circle cx="20" cy="20" r="2" fill="${structColor}" />
      </g>
      <text x="24" y="14" font-size="11" font-weight="bold" fill="${structColor}" font-family="monospace">${dipVal}</text>
    </svg>
  `;

  return L.divIcon({
    html: svg,
    className: 'geo-svg-marker',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -10]
  });
}

function getLinearSvgIcon(trend, plunge, type) {
  const trendDeg = parseFloat(trend) || 0;
  const plungeVal = (plunge !== undefined && plunge !== '') ? plunge : '';
  const strokeColor = getStructureColor(type || 'Lineation');

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
      <g transform="rotate(${trendDeg}, 20, 20)">
        <line x1="20" y1="32" x2="20" y2="8" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" />
        <path d="M 15 14 L 20 6 L 25 14" fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="20" cy="20" r="2" fill="${strokeColor}" />
      </g>
      <text x="24" y="34" font-size="11" font-weight="bold" fill="${strokeColor}" font-family="monospace">${plungeVal}°</text>
    </svg>
  `;

  return L.divIcon({
    html: svg,
    className: 'geo-svg-marker',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -10]
  });
}

function getStructureColor(type) {
  const structType = type || '';
  if (structType.includes('Foliation') || structType.includes('S1') || structType.includes('S2')) return '#e67e22';
  if (structType.includes('Joint')) return '#27ae60';
  if (structType.includes('Fault') || structType.includes('Shear')) return '#c0392b';
  if (structType.includes('Bedding') || structType.includes('S0')) return '#2980b9';
  if (structType.includes('Lineation') || structType.includes('Fold')) return '#8e44ad';
  return '#2c3e50';
}

// ==========================================
// 10. POPUP MAP, CENTER RETICLE & LIVE BLUE DOT
// ==========================================
function openSpatialMap() {
  const modal = document.getElementById('mapModal');
  if (modal) modal.style.display = 'block';

  setTimeout(() => {
    const formLat = parseFloat(val('lat'));
    const formLon = parseFloat(val('lon'));
    const formAcc = parseFloat(val('accuracy')) || 10;
    const hasFormCoords = !isNaN(formLat) && !isNaN(formLon);

    const validPoints = records.filter(r => r.lat && r.lon && !isNaN(parseFloat(r.lat)) && !isNaN(parseFloat(r.lon)));
    const defaultLat = hasFormCoords ? formLat : (validPoints.length > 0 ? parseFloat(validPoints[0].lat) : 30.0);
    const defaultLon = hasFormCoords ? formLon : (validPoints.length > 0 ? parseFloat(validPoints[0].lon) : 78.0);

   if (!mapInstance) {
      mapInstance = L.map('map', { zoomControl: true }).setView([defaultLat, defaultLon], 16);

      // Metric scale bar (bottom-left)
      L.control.scale({ metric: true, imperial: false, position: 'topright' }).addTo(mapInstance);
     // Compact "Locate Me" button right under the zoom controls
      const LocateControl = L.Control.extend({
        options: { position: 'topleft' },
        onAdd: function () {
          const btn = L.DomUtil.create('button', 'leaflet-bar leaflet-control locate-me-btn');
          btn.type = 'button';
          btn.title = 'Center map on my live GPS location';
          btn.innerHTML = '🎯';
          btn.style.cssText = 'width:32px; height:32px; line-height:30px; font-size:16px; background:#fff; border:none; cursor:pointer; display:flex; align-items:center; justify-content:center; padding:0;';

          L.DomEvent.disableClickPropagation(btn);
          L.DomEvent.on(btn, 'click', function () {
            if (liveLocationMarker) {
              const ll = liveLocationMarker.getLatLng();
              mapInstance.setView(ll, Math.max(mapInstance.getZoom(), 16), { animate: true });
              updateCenterReticleCoords();
            } else if (navigator.geolocation) {
              btn.innerHTML = '⏳';
              navigator.geolocation.getCurrentPosition(
                pos => {
                  btn.innerHTML = '🎯';
                  renderBlueDotAt(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
                  mapInstance.setView([pos.coords.latitude, pos.coords.longitude], Math.max(mapInstance.getZoom(), 16), { animate: true });
                  updateCenterReticleCoords();
                },
                () => {
                  btn.innerHTML = '🎯';
                  alert('GPS location not locked yet. Try again in an open area.');
                },
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
              );
            } else {
              alert('Geolocation is not supported on this device.');
            }
          });
          return btn;
        }
      });
      new LocateControl().addTo(mapInstance);

      osmTileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors'
      });

      const otmLayer = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        attribution: 'Map data: © OpenStreetMap contributors, SRTM | Style: © OpenTopoMap'
      }).addTo(mapInstance); // Default basemap for contours & hillshading

      const esriSatLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Tiles © Esri'
      });

      L.control.layers({
        '⛰️ OpenTopoMap (Contours)': otmLayer,
        '🛰️ Esri Satellite': esriSatLayer,
        '🗺️ OpenStreetMap': osmTileLayer
      }, null, { position: 'topright' }).addTo(mapInstance);
      mapDataGroup = L.layerGroup().addTo(mapInstance);
      savedTracksLayerGroup = L.layerGroup().addTo(mapInstance);
      liveGpsLayerGroup = L.layerGroup().addTo(mapInstance);

      // Active (currently recording) track polyline in bright pulsing blue
      activeTrackPolyline = L.polyline([], {
        color: '#007aff',
        weight: 4.5,
        dashArray: '8, 6'
      }).addTo(mapInstance);

      mapInstance.on('move', updateCenterReticleCoords);
      mapInstance.on('zoom', updateCenterReticleCoords);

      mapInstance.on('locationfound', function (e) {
        renderBlueDotAt(e.latlng.lat, e.latlng.lng, e.accuracy);
        mapInstance.setView(e.latlng, Math.max(mapInstance.getZoom(), 16));
        updateCenterReticleCoords();
      });

      mapInstance.on('locationerror', function (e) {
        console.warn('Map location error: ' + e.message);
        if (hasFormCoords) {
          renderBlueDotAt(formLat, formLon, formAcc);
        }
      });
    } else {
      mapInstance.invalidateSize();
    }

    updateMapDisplay();
    renderAllGpsTracks();

    // Initialize Vector Digitizer (Polylines & Polygons over GeoPDF/GeoTIFF/KML)
    if (typeof initVectorDigitizer === 'function') {
      initVectorDigitizer();
    }

    if (hasFormCoords) {
      renderBlueDotAt(formLat, formLon, formAcc);
      mapInstance.setView([formLat, formLon], Math.max(mapInstance.getZoom(), 16));
    }

    updateCenterReticleCoords();

    mapInstance.locate({
      setView: !hasFormCoords,
      maxZoom: 17,
      enableHighAccuracy: true,
      watch: false
    });

    // Keep blue GPS dot moving smoothly in real time while map is open
    startLiveBlueDotWatcher();

  }, 200);
}

function startLiveBlueDotWatcher() {
  if (!navigator.geolocation || liveMapWatchId !== null) return;
  liveMapWatchId = navigator.geolocation.watchPosition(
    pos => {
      renderBlueDotAt(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
    },
    err => console.warn('Live blue-dot watch warning:', err.message),
    { enableHighAccuracy: true, maximumAge: 0 }
  );
}

function stopLiveBlueDotWatcher() {
  if (liveMapWatchId !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(liveMapWatchId);
    liveMapWatchId = null;
  }
}

function updateCenterReticleCoords() {
  if (!mapInstance) return;
  const center = mapInstance.getCenter();
  const hud = document.getElementById('reticleCoords');
  if (hud) {
    hud.textContent = `Lat: ${center.lat.toFixed(6)} | Lon: ${center.lng.toFixed(6)}`;
  }
}

function pinCoordinatesFromCenter() {
  if (!mapInstance) return;
  const center = mapInstance.getCenter();

  const latField = document.getElementById('lat');
  const lonField = document.getElementById('lon');
  const accField = document.getElementById('accuracy');

  if (latField) latField.value = center.lat.toFixed(6);
  if (lonField) lonField.value = center.lng.toFixed(6);
  if (accField) accField.value = 'Map Reticle';

  // Intentional map-reticle pin: treat as fresh & preserve until next explicit sync
  manualCoordOverride = true;
  if (typeof markGpsFix === 'function') {
    markGpsFix(center.lat, center.lng, null, null, { applyToForm: false });
  }

  updatePreview();
  closeSpatialMap();
  const strikeEl = document.getElementById('strike');
  if (strikeEl) strikeEl.focus();

  alert(`Pinned Reticle Coordinates:\nLat: ${center.lat.toFixed(6)}\nLon: ${center.lng.toFixed(6)}`);
}

function renderBlueDotAt(lat, lon, accuracy) {
  if (!mapInstance) return;

  if (!liveGpsLayerGroup) {
    liveGpsLayerGroup = L.layerGroup().addTo(mapInstance);
  }

  liveGpsLayerGroup.clearLayers();

  const latlng = [lat, lon];
  const radius = accuracy || 10;

  liveAccuracyCircle = L.circle(latlng, {
    radius: radius,
    color: '#007aff',
    fillColor: '#007aff',
    fillOpacity: 0.15,
    weight: 1.5
  });
  liveGpsLayerGroup.addLayer(liveAccuracyCircle);

  const blueDotHtml = `<div class="live-gps-dot-inner"></div>`;
  const blueDotIcon = L.divIcon({
    className: 'live-gps-dot',
    html: blueDotHtml,
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });

  liveLocationMarker = L.marker(latlng, {
    icon: blueDotIcon,
    zIndexOffset: 1000
  });

  liveLocationMarker.bindPopup(`
    <div style="font-family: system-ui, sans-serif; font-size: 12px; line-height: 1.4;">
      <b style="color: #007aff;">📍 Current Position</b><br>
      Lat: ${lat.toFixed(6)}<br>
      Lon: ${lon.toFixed(6)}<br>
      Accuracy: ±${Math.round(radius)}m
    </div>
  `);

  liveGpsLayerGroup.addLayer(liveLocationMarker);
}

function closeSpatialMap() {
  stopLiveBlueDotWatcher();
  const modal = document.getElementById('mapModal');
  if (modal) modal.style.display = 'none';
}

function updateMapDisplay() {
  if (!mapInstance || !mapDataGroup) return;
  mapDataGroup.clearLayers();

  const validRecords = records.filter(r =>
    (r.projectId || 'PROJ-001') === activeProjectId &&
    r.showOnMap !== false &&
    r.lat && r.lon &&
    !isNaN(parseFloat(r.lat)) && !isNaN(parseFloat(r.lon))
  );

  validRecords.forEach(r => {
    const latlng = [parseFloat(r.lat), parseFloat(r.lon)];
    let marker;

    if (isLinear(r.type) || (r.trend && r.plunge && !r.strike)) {
      marker = L.marker(latlng, { icon: getLinearSvgIcon(r.trend || r.linTrend, r.plunge || r.linPlunge, r.type) });
    } else {
      marker = L.marker(latlng, { icon: getPlanarSvgIcon(r.strike, r.dip, r.type || 'Bedding') });
    }

    const popupHtml = `
      <div style="font-size:12px; font-family:sans-serif; min-width:180px;">
        <div style="font-weight:bold; font-size:13px; color:#1f3a5f; border-bottom:1px solid #ddd; padding-bottom:3px; margin-bottom:4px;">
          📍 Station: ${escapeHTML(r.locNo || 'N/A')}
        </div>
        <div><b>Structure:</b> ${escapeHTML(r.formatted || 'N/A')}</div>
        <div><b>Lithology:</b> ${escapeHTML(r.lith || '-')}</div>
        <div><b>Formation:</b> ${escapeHTML(r.unit || '-')}</div>
        ${r.remarks ? `<div style="font-style:italic; margin-top:4px; color:#555;">${escapeHTML(r.remarks)}</div>` : ''}
        <button type="button" onclick="openStationEdit(${r.id})" class="btn-ok" style="width:100%; margin-top:8px; padding:4px 8px; font-size:11px;">
          ✏️ Edit Station Data
        </button>
      </div>
    `;

    marker.bindPopup(popupHtml);
    mapDataGroup.addLayer(marker);
  });
}

function openStationEdit(id) {
  const rec = records.find(r => r.id === id);
  if (!rec) return;

  document.getElementById('editRecordId').value = rec.id;
  document.getElementById('editLocNo').value = rec.locNo || '';
  document.getElementById('editLith').value = rec.lith || '';
  document.getElementById('editUnit').value = rec.unit || '';
  document.getElementById('editStrikeTrend').value = rec.strike || rec.trend || '';
  document.getElementById('editDipPlunge').value = rec.dip || rec.plunge || '';
  document.getElementById('editMineralization').value = rec.mineralization || '';
  document.getElementById('editRemarks').value = rec.remarks || '';

  const editModal = document.getElementById('editModal');
  if (editModal) editModal.style.display = 'block';
}

function closeEditModal() {
  const editModal = document.getElementById('editModal');
  if (editModal) editModal.style.display = 'none';
}

function saveStationEdit() {
  const id = parseInt(document.getElementById('editRecordId').value, 10);
  const rec = records.find(r => r.id === id);
  if (!rec) return;

  rec.locNo = document.getElementById('editLocNo').value.trim();
  rec.lith = document.getElementById('editLith').value.trim();
  rec.unit = document.getElementById('editUnit').value.trim();
  if (isLinear(rec.type)) {
    rec.trend = document.getElementById('editStrikeTrend').value.trim();
    rec.plunge = document.getElementById('editDipPlunge').value.trim();
  } else {
    rec.strike = document.getElementById('editStrikeTrend').value.trim();
    rec.dip = document.getElementById('editDipPlunge').value.trim();
    const stNum = parseInt(rec.strike, 10);
    rec.dipdir = (!isNaN(stNum)) ? `${pad3((stNum + 90) % 360)}° (${getQuadrant((stNum + 90) % 360)})` : '';
  }
  rec.mineralization = document.getElementById('editMineralization').value.trim();
  rec.remarks = document.getElementById('editRemarks').value.trim();

  // Rebuild formatted structural string so popup & station list stay in sync
  let t = rec.type || 'Structure';
  if (t === 'Other' && rec.customStructure) t = rec.customStructure;

  let dataStr = '';
  if (isLinear(rec.type)) {
    const tr = rec.trend !== '' && rec.trend !== undefined ? pad3(rec.trend) + '°' : '---°';
    const pl = rec.plunge !== '' && rec.plunge !== undefined ? rec.plunge + '°' : '--°';
    dataStr = `${pl} → ${tr} (${getQuadrant(parseFloat(rec.trend))})`;
  } else {
    const st = rec.strike !== '' && rec.strike !== undefined ? pad3(rec.strike) : '000';
    const dp = rec.dip !== '' && rec.dip !== undefined ? rec.dip + '°' : '--°';
    const dd = rec.strike !== '' && rec.strike !== undefined ? pad3((parseInt(rec.strike, 10) + 90) % 360) : '000';
    const quad = rec.strike !== '' && rec.strike !== undefined ? getQuadrant(parseInt(dd, 10)) : '';
    dataStr = `${st}°/${dp} (DD: ${dd}° ${quad})`.trim();
  }

  let rebuilt = `${t}: ${dataStr}`;
  let linTypeName = rec.linType || '';
  if (linTypeName === 'Other' && rec.customLinType) linTypeName = rec.customLinType;
  if (linTypeName && rec.linTrend && rec.linPlunge) {
    const fromLabel = rec.pitchFrom === 'opposite' ? 'Opposite' : 'Strike';
    rebuilt += ` | ${linTypeName}: ${rec.linPlunge} → ${rec.linTrend} (Pitch ${rec.linRake}° from ${fromLabel})`;
  }
  if (rec.sense) rebuilt += `, ${rec.sense} sense`;
  if (rec.movementDir) rebuilt += ` (${rec.movementDir})`;
  rec.formatted = rebuilt;

  persist();
  closeEditModal();
  render();
  alert("Station updated successfully!");
}

// ==========================================
// 11. MULTI-TRACK GPS TRAVERSE RECORDING & MANAGEMENT
// ==========================================
// GPS Track Filtering Thresholds (tune if needed for steep valleys/forests)
const TRACK_MAX_ACCURACY_M = 15;   // Ignore fixes with blue halo radius > 15m
const TRACK_MIN_DISTANCE_M = 8;    // Minimum meters moved before recording a new point
const TRACK_STABLE_FIXES_REQ = 2;  // Consecutive good fixes required after signal drop
const TRACK_MAX_SPEED_MPS = 15;    // Ignore impossible GPS teleport spikes (~54 km/h)

let gpsUnstableFlag = false;
let consecutiveStableFixes = 0;

function toggleGpsTracking() {
  const btn = document.getElementById('startTrackBtn');
  if (!isTracking) {
    if (!navigator.geolocation) {
      alert("GPS not supported on this device.");
      return;
    }

    isTracking = true;
    gpsUnstableFlag = false;
    consecutiveStableFixes = 0;

    if (btn) {
      btn.textContent = '⏸ Pause Track';
      btn.className = 'btn-danger btn-small';
    }

    // Immediate fix check (only records as Point #1 if accurate)
    navigator.geolocation.getCurrentPosition(
      pos => {
        const lat = parseFloat(pos.coords.latitude.toFixed(6));
        const lon = parseFloat(pos.coords.longitude.toFixed(6));
        const alt = pos.coords.altitude !== null ? parseFloat(pos.coords.altitude.toFixed(1)) : 0;
        const acc = pos.coords.accuracy || 999;

       renderBlueDotAt(lat, lon, acc);
        if (typeof markGpsFix === 'function') {
          markGpsFix(lat, lon, pos.coords.altitude, pos.coords.accuracy, { applyToForm: false });
        }
        if (mapInstance) mapInstance.panTo([lat, lon]);

        if (activeTrackPoints.length === 0 && acc <= TRACK_MAX_ACCURACY_M) {
          activeTrackPoints.push([lat, lon, alt, new Date().toISOString()]);
          localStorage.setItem('activeGpsTrack', JSON.stringify(activeTrackPoints));
          renderAllGpsTracks();
        }
      },
      err => console.warn('Initial track fix warning:', err.message),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );

    trackWatchId = navigator.geolocation.watchPosition(
      pos => {
        const lat = parseFloat(pos.coords.latitude.toFixed(6));
        const lon = parseFloat(pos.coords.longitude.toFixed(6));
        const alt = pos.coords.altitude !== null ? parseFloat(pos.coords.altitude.toFixed(1)) : 0;
        const acc = pos.coords.accuracy || 999;
        const nowIso = new Date().toISOString();

        // 1. Always update the live blue dot & accuracy halo
        renderBlueDotAt(lat, lon, acc);
        if (typeof markGpsFix === 'function') {
          markGpsFix(lat, lon, pos.coords.altitude, pos.coords.accuracy, { applyToForm: false });
        }

        const distEl = document.getElementById('trackDistance');
        const liveKm = computeTrackDistanceKm(activeTrackPoints);

        // 2. Accuracy Cap: If signal is too noisy, pause recording & flag unstable
        if (acc > TRACK_MAX_ACCURACY_M) {
          gpsUnstableFlag = true;
          consecutiveStableFixes = 0;
          if (distEl) {
            distEl.textContent = `Live: ${liveKm.toFixed(2)} km (Waiting for GPS ≤${TRACK_MAX_ACCURACY_M}m, now ±${Math.round(acc)}m)`;
          }
          return;
        }
        
        // 3. Stability Hold: After an unstable period, wait for consecutive good fixes
        if (gpsUnstableFlag) {
          consecutiveStableFixes++;
          if (consecutiveStableFixes < TRACK_STABLE_FIXES_REQ) {
            if (distEl) {
              distEl.textContent = `Live: ${liveKm.toFixed(2)} km (Stabilizing ${consecutiveStableFixes}/${TRACK_STABLE_FIXES_REQ}...)`;
            }
            return;
          }
          // Signal is stable again — resume and connect from last accurate point
          gpsUnstableFlag = false;
          consecutiveStableFixes = 0;
        }

        const newPt = [lat, lon, alt, nowIso];

        if (activeTrackPoints.length > 0) {
          const last = activeTrackPoints[activeTrackPoints.length - 1];
          const dist = L.latLng(last[0], last[1]).distanceTo(L.latLng(newPt[0], newPt[1]));

          // 4. Dynamic Minimum Distance Gate (stops zig-zag jitter while stationary)
          const requiredDist = Math.max(TRACK_MIN_DISTANCE_M, acc * 0.6);
          if (dist < requiredDist) {
            if (distEl) distEl.textContent = `Live: ${liveKm.toFixed(2)} km (±${Math.round(acc)}m)`;
            return;
          }

          // 5. Speed Sanity Check (rejects sudden satellite teleport spikes)
          const elapsedSec = Math.max(1, (Date.now() - new Date(last[3]).getTime()) / 1000);
          if ((dist / elapsedSec) > TRACK_MAX_SPEED_MPS) {
            return;
          }
        }

        activeTrackPoints.push(newPt);
        localStorage.setItem('activeGpsTrack', JSON.stringify(activeTrackPoints));
        renderAllGpsTracks();
      },
      err => console.warn('Track Error: ' + err.message),
      { enableHighAccuracy: true, maximumAge: 0 }
    );
  } else {
    isTracking = false;
    if (btn) {
      btn.textContent = '▶ Resume Track';
      btn.className = 'btn-ok btn-small';
    }
    if (trackWatchId !== null) {
      navigator.geolocation.clearWatch(trackWatchId);
      trackWatchId = null;
    }
  }
}

function computeTrackDistanceKm(points) {
  if (!points || points.length < 2) return 0;
  let totalMeters = 0;
  for (let i = 1; i < points.length; i++) {
    totalMeters += L.latLng(points[i - 1][0], points[i - 1][1]).distanceTo(L.latLng(points[i][0], points[i][1]));
  }
  return totalMeters / 1000;
}

function saveCurrentGpsTrack() {
  if (activeTrackPoints.length < 2) {
    alert("Current track needs at least 2 recorded GPS points before saving.\nWalk a few meters with 'Start Track' active first.");
    return;
  }

  // Stop active recording so the next track starts completely fresh
  if (isTracking) {
    isTracking = false;
    if (trackWatchId !== null) {
      navigator.geolocation.clearWatch(trackWatchId);
      trackWatchId = null;
    }
  }
  const btn = document.getElementById('startTrackBtn');
  if (btn) {
    btn.textContent = '▶ Start Track';
    btn.className = 'btn-ok btn-small';
  }

  const projectTracks = savedTracks.filter(t => (t.projectId || 'PROJ-001') === activeProjectId);
  const defaultName = `Traverse_${activeProjectId}_${String(projectTracks.length + 1).padStart(2, '0')}`;
  const trackName = prompt("Enter a name for this traverse track:", defaultName);
  if (trackName === null) return; // User cancelled prompt

  const distKm = computeTrackDistanceKm(activeTrackPoints);
  const color = TRACK_COLORS[projectTracks.length % TRACK_COLORS.length];

  const newTrack = {
    id: Date.now(),
    projectId: activeProjectId,
    name: (trackName.trim() || defaultName),
    color: color,
    date: new Date().toISOString(),
    distanceKm: distKm,
    visible: true,
    points: [...activeTrackPoints]
  };

  savedTracks.unshift(newTrack);
  localStorage.setItem('savedGpsTracks', JSON.stringify(savedTracks));

  // Clear active buffer so next track begins strictly at future GPS location
  activeTrackPoints = [];
  localStorage.removeItem('activeGpsTrack');

  renderAllGpsTracks();
  alert(`Track "${newTrack.name}" saved (${distKm.toFixed(2)} km)!\nReady to record a new independent track.`);
}

function renderAllGpsTracks() {
  // 1. Render active recording polyline
  if (activeTrackPolyline) {
    const activeLatLngs = activeTrackPoints.map(p => [p[0], p[1]]);
    activeTrackPolyline.setLatLngs(activeLatLngs);
  }

  const liveKm = computeTrackDistanceKm(activeTrackPoints);
  const distEl = document.getElementById('trackDistance');
  if (distEl) distEl.textContent = `Live: ${liveKm.toFixed(2)} km`;

  // 2. Render saved individual tracks for current project
  const projectTracks = savedTracks.filter(t => (t.projectId || 'PROJ-001') === activeProjectId);
  const countBadge = document.getElementById('savedTracksCount');
  if (countBadge) countBadge.textContent = projectTracks.length;

  if (!savedTracksLayerGroup) return;
  savedTracksLayerGroup.clearLayers();

  projectTracks.forEach(trk => {
    if (trk.visible === false || !trk.points || trk.points.length < 2) return;
    const latLngs = trk.points.map(p => [p[0], p[1]]);
    const poly = L.polyline(latLngs, {
      color: trk.color || '#0984e3',
      weight: 4,
      opacity: 0.9
    });

    poly.bindPopup(`
      <div style="font-family: sans-serif; font-size: 12px; min-width: 170px;">
        <div style="font-weight: bold; color: #1f3a5f; border-bottom: 1px solid #ddd; padding-bottom: 3px; margin-bottom: 4px;">
          🛰️ ${escapeHTML(trk.name)}
        </div>
        <div><b>Distance:</b> ${(trk.distanceKm || 0).toFixed(2)} km</div>
        <div><b>Points:</b> ${trk.points.length}</div>
        <div><b>Date:</b> ${new Date(trk.date).toLocaleDateString()}</div>
      </div>
    `);

    savedTracksLayerGroup.addLayer(poly);
  });
}

// ------------------------------------------
// SAVED TRACKS MANAGER & SELECTIVE DELETE MODAL
// ------------------------------------------
function openTracksManagerModal() {
  renderTracksManagerList();
  const modal = document.getElementById('tracksManagerModal');
  if (modal) modal.style.display = 'block';
}

function closeTracksManagerModal() {
  const modal = document.getElementById('tracksManagerModal');
  if (modal) modal.style.display = 'none';
}

function renderTracksManagerList() {
  const container = document.getElementById('savedTracksListContainer');
  if (!container) return;

  const projectTracks = savedTracks.filter(t => (t.projectId || 'PROJ-001') === activeProjectId);

  if (projectTracks.length === 0) {
    container.innerHTML = `<div style="text-align:center; color:#7f8c8d; padding:20px; font-size:12px;">No saved tracks for project <b>${escapeHTML(activeProjectId)}</b> yet.<br>Record a walk and tap <b>💾 Save Track</b>.</div>`;
    return;
  }

  container.innerHTML = projectTracks.map(trk => `
    <div style="display:flex; justify-content:space-between; align-items:center; background:#fff; padding:8px 10px; border-radius:6px; border:1px solid #cbd5e1; margin-bottom:6px; gap:8px; flex-wrap:wrap;">
      <label style="display:flex; align-items:center; gap:8px; cursor:pointer; flex:1; min-width:160px;">
        <input type="checkbox" class="track-delete-checkbox" value="${trk.id}" style="width:auto; margin:0;">
        <span style="display:inline-block; width:12px; height:12px; border-radius:50%; background:${trk.color || '#0984e3'}; flex-shrink:0;"></span>
        <div>
          <div style="font-weight:bold; font-size:12px; color:#1e293b;">${escapeHTML(trk.name)}</div>
          <div style="font-size:11px; color:#64748b;">${(trk.distanceKm || 0).toFixed(2)} km • ${trk.points.length} pts</div>
        </div>
      </label>

      <div style="display:flex; align-items:center; gap:4px;">
        <label style="font-size:11px; background:#f1f5f9; padding:3px 6px; border-radius:4px; cursor:pointer; display:flex; align-items:center; gap:3px;">
          <input type="checkbox" onchange="toggleSavedTrackVisibility(${trk.id}, this.checked)" ${trk.visible !== false ? 'checked' : ''} style="width:auto; margin:0;">
          Show
        </label>
        <button type="button" onclick="exportSingleTrackGPX(${trk.id})" class="btn-sec btn-small" style="padding:3px 6px; font-size:11px;">GPX</button>
        <button type="button" onclick="exportSingleTrackKML(${trk.id})" class="btn-sec btn-small" style="padding:3px 6px; font-size:11px;">KML</button>
      </div>
    </div>
  `).join('');
}

function toggleSavedTrackVisibility(trackId, isVisible) {
  const trk = savedTracks.find(t => t.id === trackId);
  if (trk) {
    trk.visible = isVisible;
    localStorage.setItem('savedGpsTracks', JSON.stringify(savedTracks));
    renderAllGpsTracks();
  }
}

function discardActiveUnsavedTrack() {
  if (activeTrackPoints.length === 0) {
    alert("There is no active unsaved track to discard.");
    return;
  }
  if (confirm("⚠️ Warning: Discard the current unsaved live track? This cannot be undone.")) {
    if (isTracking) {
      isTracking = false;
      if (trackWatchId !== null) {
        navigator.geolocation.clearWatch(trackWatchId);
        trackWatchId = null;
      }
      const btn = document.getElementById('startTrackBtn');
      if (btn) {
        btn.textContent = '▶ Start Track';
        btn.className = 'btn-ok btn-small';
      }
    }
    activeTrackPoints = [];
    localStorage.removeItem('activeGpsTrack');
    renderAllGpsTracks();
  }
}

function deleteSelectedSavedTracks() {
  const checkedBoxes = Array.from(document.querySelectorAll('.track-delete-checkbox:checked'));
  if (checkedBoxes.length === 0) {
    alert("Please check at least one saved track to delete.");
    return;
  }

  const idsToDelete = new Set(checkedBoxes.map(cb => Number(cb.value)));
  if (!confirm(`⚠️ Permanent Deletion Warning:\n\nAre you sure you want to permanently delete ${idsToDelete.size} selected track(s)?\nCleared tracks cannot be undone!`)) {
    return;
  }

  savedTracks = savedTracks.filter(t => !idsToDelete.has(t.id));
  localStorage.setItem('savedGpsTracks', JSON.stringify(savedTracks));
  renderAllGpsTracks();
  renderTracksManagerList();
}

// ------------------------------------------
// TRACK EXPORTS (INDIVIDUAL & ALL PROJECT TRACKS)
// ------------------------------------------
function exportSingleTrackGPX(trackId) {
  const trk = savedTracks.find(t => t.id === trackId);
  if (!trk || !trk.points.length) return;
  let gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="GeoLogger v2.0" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${escapeHTML(trk.name)}</name>
    <trkseg>`;
  trk.points.forEach(p => {
    gpx += `\n      <trkpt lat="${p[0]}" lon="${p[1]}"><ele>${p[2]}</ele><time>${p[3]}</time></trkpt>`;
  });
  gpx += `\n    </trkseg>\n  </trk>\n</gpx>`;
  download(`${trk.name}.gpx`, gpx, 'application/gpx+xml');
}

function exportSingleTrackKML(trackId) {
  const trk = savedTracks.find(t => t.id === trackId);
  if (!trk || !trk.points.length) return;
  const coordsStr = trk.points.map(p => `${p[1]},${p[0]},${p[2]}`).join(' ');
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeHTML(trk.name)}</name>
    <Placemark>
      <name>${escapeHTML(trk.name)}</name>
      <LineString>
        <altitudeMode>clampToGround</altitudeMode>
        <coordinates>${coordsStr}</coordinates>
      </LineString>
    </Placemark>
  </Document>
</kml>`;
  download(`${trk.name}.kml`, kml, 'application/vnd.google-earth.kml+xml');
}

function getAllProjectTracksForExport() {
  const list = savedTracks.filter(t => (t.projectId || 'PROJ-001') === activeProjectId);
  if (activeTrackPoints.length >= 2) {
    list.unshift({
      name: `Active_Live_Track_${activeProjectId}`,
      points: activeTrackPoints
    });
  }
  return list;
}

function exportTrackGPX() {
  const tracksToExport = getAllProjectTracksForExport();
  if (tracksToExport.length === 0) { alert("No recorded tracks available to export."); return; }

  let gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="GeoLogger v2.0" xmlns="http://www.topografix.com/GPX/1/1">`;
  tracksToExport.forEach(trk => {
    gpx += `\n  <trk>\n    <name>${escapeHTML(trk.name)}</name>\n    <trkseg>`;
    trk.points.forEach(p => {
      gpx += `\n      <trkpt lat="${p[0]}" lon="${p[1]}"><ele>${p[2]}</ele><time>${p[3]}</time></trkpt>`;
    });
    gpx += `\n    </trkseg>\n  </trk>`;
  });
  gpx += `\n</gpx>`;
  download(`Traverse_Tracks_${activeProjectId}.gpx`, gpx, 'application/gpx+xml');
}

function exportTrackKML() {
  const tracksToExport = getAllProjectTracksForExport();
  if (tracksToExport.length === 0) { alert("No recorded tracks available to export."); return; }

  let kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Traverse Tracks ${activeProjectId}</name>`;
  tracksToExport.forEach(trk => {
    const coordsStr = trk.points.map(p => `${p[1]},${p[0]},${p[2]}`).join(' ');
    kml += `
    <Placemark>
      <name>${escapeHTML(trk.name)}</name>
      <LineString>
        <altitudeMode>clampToGround</altitudeMode>
        <coordinates>${coordsStr}</coordinates>
      </LineString>
    </Placemark>`;
  });
  kml += `\n  </Document>\n</kml>`;
  download(`Traverse_Tracks_${activeProjectId}.kml`, kml, 'application/vnd.google-earth.kml+xml');
}

function exportTrackGeoJSON() {
  const tracksToExport = getAllProjectTracksForExport();
  if (tracksToExport.length === 0) { alert("No recorded tracks available to export."); return; }

  const geojson = {
    type: "FeatureCollection",
    features: tracksToExport.map(trk => ({
      type: "Feature",
      geometry: {
        type: "LineString",
        coordinates: trk.points.map(p => [p[1], p[0], p[2]])
      },
      properties: {
        projectId: activeProjectId,
        trackName: trk.name,
        pointCount: trk.points.length
      }
    }))
  };
  download(`Traverse_Tracks_${activeProjectId}.geojson`, JSON.stringify(geojson, null, 2), 'application/geo+json');
}

// ==========================================
// 12. OFFLINE MAP OVERLAYS (GEOTIFF / KML / IMAGE)
// (All GeoPDF logic is managed inside geopdf-engine.js)
// ==========================================
function loadGeoTIFFOverlay() {
  const fileInput = document.getElementById('geotiffFileInput');
  const file = fileInput ? fileInput.files[0] : null;

  if (!file) {
    alert("Please select a GeoTIFF (.tif/.tiff) file first.");
    return;
  }
  if (!mapInstance) {
    alert("Please open the field map first.");
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    const arrayBuffer = e.target.result;
    if (typeof parseGeoraster === 'undefined') {
      alert("GeoTIFF engine not ready. Ensure CDN scripts are loaded in index.html.");
      return;
    }

    parseGeoraster(arrayBuffer).then(georaster => {
      removeGeoTIFFOverlay(false);

      currentGeoTiffLayer = new GeoRasterLayer({
        georaster: georaster,
        opacity: 0.85,
        resolution: 256
      });

      currentGeoTiffLayer.addTo(mapInstance);
      mapInstance.fitBounds(currentGeoTiffLayer.getBounds());
      alert("GeoTIFF map sheet rendered successfully!");
    }).catch(err => {
      alert("Error parsing GeoTIFF: " + err.message);
    });
  };
  reader.readAsArrayBuffer(file);
}

function removeGeoTIFFOverlay(showAlert = true) {
  if (currentGeoTiffLayer && mapInstance) {
    mapInstance.removeLayer(currentGeoTiffLayer);
    currentGeoTiffLayer = null;
    const fileInput = document.getElementById('geotiffFileInput');
    if (fileInput) fileInput.value = '';
    if (showAlert) alert("GeoTIFF map sheet removed.");
  }
}

function parseKmlCoordString(coordStr) {
  if (!coordStr) return [];
  return coordStr
    .trim()
    .split(/\s+/)
    .map(tuple => {
      const parts = tuple.split(',').map(Number);
      // KML order is lon,lat[,alt] -> GeoJSON order is [lon, lat]
      if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        return [parts[0], parts[1]];
      }
      return null;
    })
    .filter(Boolean);
}

function kmlToGeoJson(xmlDoc) {
  const features = [];
  const placemarks = xmlDoc.getElementsByTagName("Placemark");

  for (let i = 0; i < placemarks.length; i++) {
    const pm = placemarks[i];
    const name = pm.getElementsByTagName("name")[0]?.textContent?.trim() || `Feature ${i + 1}`;
    const desc = pm.getElementsByTagName("description")[0]?.textContent?.trim() || "";

    // 1. Points
    const points = pm.getElementsByTagName("Point");
    for (let j = 0; j < points.length; j++) {
      const coords = parseKmlCoordString(points[j].getElementsByTagName("coordinates")[0]?.textContent);
      if (coords.length > 0) {
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: coords[0] },
          properties: { name, desc }
        });
      }
    }

    // 2. Polylines (Contacts, Faults, Fold Axes, Tracks)
    const lines = pm.getElementsByTagName("LineString");
    for (let j = 0; j < lines.length; j++) {
      const coords = parseKmlCoordString(lines[j].getElementsByTagName("coordinates")[0]?.textContent);
      if (coords.length >= 2) {
        features.push({
          type: "Feature",
          geometry: { type: "LineString", coordinates: coords },
          properties: { name, desc }
        });
      }
    }

    // 3. Polygons (Lithological Units, Geofences, Alteration Zones)
    const polys = pm.getElementsByTagName("Polygon");
    for (let j = 0; j < polys.length; j++) {
      const outerBoundary = polys[j].getElementsByTagName("outerBoundaryIs")[0];
      const outerCoordsStr = outerBoundary
        ? outerBoundary.getElementsByTagName("coordinates")[0]?.textContent
        : polys[j].getElementsByTagName("coordinates")[0]?.textContent;

      const outerRing = parseKmlCoordString(outerCoordsStr);
      if (outerRing.length >= 3) {
        const rings = [outerRing];

        // Optional inner holes
        const innerBoundaries = polys[j].getElementsByTagName("innerBoundaryIs");
        for (let k = 0; k < innerBoundaries.length; k++) {
          const innerRing = parseKmlCoordString(innerBoundaries[k].getElementsByTagName("coordinates")[0]?.textContent);
          if (innerRing.length >= 3) rings.push(innerRing);
        }

        features.push({
          type: "Feature",
          geometry: { type: "Polygon", coordinates: rings },
          properties: { name, desc }
        });
      }
    }
  }

  return { type: "FeatureCollection", features };
}

function applyKMLOverlay() {
  const fileInput = document.getElementById('kmlOverlayFile');
  const file = fileInput ? fileInput.files[0] : null;
  if (!file) { alert("Please select a KML (.kml) file first."); return; }
  if (!mapInstance) { alert("Please open the field map first."); return; }

  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const xmlDoc = new DOMParser().parseFromString(e.target.result, "text/xml");
      const parseErr = xmlDoc.getElementsByTagName("parsererror");
      if (parseErr.length > 0) {
        alert("Invalid KML XML file.");
        return;
      }

      const geojson = kmlToGeoJson(xmlDoc);
      if (!geojson.features || geojson.features.length === 0) {
        alert("No valid Points, Polylines, or Polygons found inside this KML file.");
        return;
      }

      removeKMLOverlay(false);

      // Render in digitizerPane (zIndex 650) if available so KML stays above GeoPDF/GeoTIFF rasters
      const targetPane = mapInstance.getPane('digitizerPane') ? 'digitizerPane' : 'overlayPane';

      kmlMapOverlayLayer = L.geoJSON(geojson, {
        pane: targetPane,
        style: function (feature) {
          const isLine = feature.geometry.type === 'LineString' || feature.geometry.type === 'MultiLineString';
          return isLine
            ? { color: '#e11d48', weight: 3.5, opacity: 0.95 }
            : { color: '#7c3aed', fillColor: '#8b5cf6', fillOpacity: 0.25, weight: 2.5 };
        },
        pointToLayer: (f, latlng) => L.circleMarker(latlng, {
          pane: targetPane,
          radius: 6,
          fillColor: '#8e44ad',
          color: '#fff',
          weight: 1.5,
          fillOpacity: 0.9
        }),
        onEachFeature: (feature, layer) => {
          const p = feature.properties || {};
          layer.bindPopup(`
            <div style="font-family: sans-serif; font-size: 12px; min-width: 160px;">
              <div style="font-weight: bold; color: #1f3a5f; border-bottom: 1px solid #ddd; padding-bottom: 3px; margin-bottom: 4px;">
                🌍 ${escapeHTML(p.name || 'KML Feature')}
              </div>
              ${p.desc ? `<div style="white-space: pre-line; color: #444;">${escapeHTML(p.desc)}</div>` : '<div>KML Vector Feature</div>'}
            </div>
          `);
        }
      }).addTo(mapInstance);

      if (kmlMapOverlayLayer.getBounds().isValid()) {
        mapInstance.fitBounds(kmlMapOverlayLayer.getBounds());
      }
      alert(`KML Overlaid! (${geojson.features.length} feature(s) loaded)`);
    } catch (err) {
      alert("KML Error: " + err.message);
    }
  };
  reader.readAsText(file);
}

function removeKMLOverlay(showAlert = true) {
  if (kmlMapOverlayLayer && mapInstance) {
    mapInstance.removeLayer(kmlMapOverlayLayer);
    kmlMapOverlayLayer = null;
    const fileInput = document.getElementById('kmlOverlayFile');
    if (fileInput) fileInput.value = '';
    if (showAlert) alert("KML Overlay cleared.");
  }
}

function applyCustomMapOverlay() {
  const fileInput = document.getElementById('customMapFile');
  const file = fileInput ? fileInput.files[0] : null;
  if (!file) { alert('Select an image file first.'); return; }

  let minLat = parseFloat(document.getElementById('ovMinLat')?.value);
  let maxLat = parseFloat(document.getElementById('ovMaxLat')?.value);
  let minLon = parseFloat(document.getElementById('ovMinLon')?.value);
  let maxLon = parseFloat(document.getElementById('ovMaxLon')?.value);

  if (isNaN(minLat) || isNaN(maxLat) || isNaN(minLon) || isNaN(maxLon)) {
    alert('Please enter valid bounding coordinates.');
    return;
  }

  const bounds = [[minLat, minLon], [maxLat, maxLon]];
  removeCustomMapOverlay();

  currentOverlayUrl = URL.createObjectURL(file);
  customOverlayLayer = L.imageOverlay(currentOverlayUrl, bounds, { opacity: 0.8 }).addTo(mapInstance);
  mapInstance.fitBounds(bounds);
}

function removeCustomMapOverlay() {
  if (customOverlayLayer && mapInstance) {
    mapInstance.removeLayer(customOverlayLayer);
    customOverlayLayer = null;
  }
  if (currentOverlayUrl) {
    URL.revokeObjectURL(currentOverlayUrl);
    currentOverlayUrl = null;
  }
}

// ==========================================
// 13. DATA EXPORTS & DATABASE SYNC (CLEAN CSV)
// ==========================================
function cleanNumeric(v) {
  if (v === null || v === undefined) return '';
  const cleaned = String(v).replace(/[^\d.-]/g, '').trim();
  return isNaN(parseFloat(cleaned)) ? '' : cleaned;
}

function cleanText(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/[°Â]/g, '').replace(/\s+/g, ' ').trim();
}

function exportCSV() {
  const projectRecords = records.filter(r => (r.projectId || 'PROJ-001') === activeProjectId);
  if (projectRecords.length === 0) {
    alert(`No station data found for active project: ${activeProjectId}`);
    return;
  }

  const headers = [
    'Project_ID', 'Station_ID', 'Date', 'Latitude', 'Longitude', 'Altitude_m',
    'GPS_Accuracy_m', 'Structure_Type', 'Strike', 'Dip', 'Dip_Direction',
    'Trend', 'Plunge', 'Associated_Lineation_Type', 'Pitch_Rake', 'Pitch_Measured_From',
    'Associated_Trend', 'Associated_Plunge', 'Sense_of_Movement', 'Lithology',
    'Stratigraphic_Unit', 'Mineralization', 'Alteration', 'Sample_ID', 'Sample_Type',
    'Photo_References', 'Remarks'
  ];

  const rows = projectRecords.map(r => {
    const strikeNum = parseFloat(cleanNumeric(r.strike));
    const dipDirNum = !isNaN(strikeNum) ? (Math.round(strikeNum + 90) % 360) : '';

    let resolvedLinType = r.linType || '';
    if (resolvedLinType === 'Other' && r.customLinType) {
      resolvedLinType = r.customLinType;
    }

    const resolvedStructureType = (r.type === 'Other' && r.customStructure) ? r.customStructure : (r.type || '');

    return [
      `"${cleanText(r.projectId || activeProjectId)}"`,
      `"${cleanText(r.locNo)}"`,
      `"${cleanText(r.date)}"`,
      cleanNumeric(r.lat),
      cleanNumeric(r.lon),
      cleanNumeric(r.alt),
      cleanNumeric(r.accuracy),
      `"${cleanText(resolvedStructureType)}"`,
      cleanNumeric(r.strike),
      cleanNumeric(r.dip),
      dipDirNum !== '' ? dipDirNum : '',
      cleanNumeric(r.trend),
      cleanNumeric(r.plunge),
      `"${cleanText(resolvedLinType)}"`,
      cleanNumeric(r.linRake),
      `"${cleanText(r.pitchFrom || '')}"`,
      cleanNumeric(r.linTrend),
      cleanNumeric(r.linPlunge),
      `"${cleanText(r.sense)}"`,
      `"${cleanText(r.lith)}"`,
      `"${cleanText(r.unit)}"`,
      `"${cleanText(r.mineralization)}"`,
      `"${cleanText(r.alteration)}"`,
      `"${cleanText(r.sample)}"`,
      `"${cleanText(r.sampleType)}"`,
      `"${cleanText(r.photo)}"`,
      `"${cleanText(r.remarks).replace(/"/g, '""')}"`
    ].join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(',')].concat(rows).join('\r\n');
  const fileName = `${activeProjectId}_Stations_${new Date().toISOString().slice(0, 10)}.csv`;

  download(fileName, csvContent, 'text/csv;charset=utf-8;');
}

function exportGeoJSON() {
  const valid = records.filter(r => (r.projectId || 'PROJ-001') === activeProjectId && r.lat && r.lon);
  const geojson = {
    type: "FeatureCollection",
    features: valid.map(r => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [parseFloat(r.lon), parseFloat(r.lat)] },
      properties: { ...r }
    }))
  };
  download(`traverse_${activeProjectId}.geojson`, JSON.stringify(geojson, null, 2), 'application/geo+json');
}

function exportKML() {
  const valid = records.filter(r => (r.projectId || 'PROJ-001') === activeProjectId && r.lat && r.lon);
  let kml = `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${activeProjectId}</name>`;
  valid.forEach(r => {
    kml += `<Placemark><name>${escapeHTML(r.locNo)}</name><description>${escapeHTML(r.formatted)}</description><Point><coordinates>${r.lon},${r.lat},${r.alt || 0}</coordinates></Point></Placemark>`;
  });
  kml += `</Document></kml>`;
  download(`traverse_${activeProjectId}.kml`, kml, 'application/vnd.google-earth.kml+xml');
}

async function shareTraverseFile() {
  const projectRecords = records.filter(r => (r.projectId || 'PROJ-001') === activeProjectId);
  if (projectRecords.length === 0) {
    alert(`No station data available to share for active project: ${activeProjectId}`);
    return;
  }

  const headers = [
    'Project_ID', 'Station_ID', 'Date', 'Latitude', 'Longitude', 'Altitude_m',
    'GPS_Accuracy_m', 'Structure_Type', 'Strike', 'Dip', 'Dip_Direction',
    'Trend', 'Plunge', 'Associated_Lineation_Type', 'Pitch_Rake', 'Pitch_Measured_From',
    'Associated_Trend', 'Associated_Plunge', 'Sense_of_Movement', 'Lithology',
    'Stratigraphic_Unit', 'Mineralization', 'Alteration', 'Sample_ID', 'Sample_Type',
    'Photo_References', 'Remarks'
  ];

  const rows = projectRecords.map(r => {
    const strikeNum = parseFloat(cleanNumeric(r.strike));
    const dipDirNum = !isNaN(strikeNum) ? (Math.round(strikeNum + 90) % 360) : '';

    let resolvedLinType = r.linType || '';
    if (resolvedLinType === 'Other' && r.customLinType) {
      resolvedLinType = r.customLinType;
    }

    const resolvedStructureType = (r.type === 'Other' && r.customStructure) ? r.customStructure : (r.type || '');

    return [
      `"${cleanText(r.projectId || activeProjectId)}"`,
      `"${cleanText(r.locNo)}"`,
      `"${cleanText(r.date)}"`,
      cleanNumeric(r.lat),
      cleanNumeric(r.lon),
      cleanNumeric(r.alt),
      cleanNumeric(r.accuracy),
      `"${cleanText(resolvedStructureType)}"`,
      cleanNumeric(r.strike),
      cleanNumeric(r.dip),
      dipDirNum !== '' ? dipDirNum : '',
      cleanNumeric(r.trend),
      cleanNumeric(r.plunge),
      `"${cleanText(resolvedLinType)}"`,
      cleanNumeric(r.linRake),
      `"${cleanText(r.pitchFrom || '')}"`,
      cleanNumeric(r.linTrend),
      cleanNumeric(r.linPlunge),
      `"${cleanText(r.sense)}"`,
      `"${cleanText(r.lith)}"`,
      `"${cleanText(r.unit)}"`,
      `"${cleanText(r.mineralization)}"`,
      `"${cleanText(r.alteration)}"`,
      `"${cleanText(r.sample)}"`,
      `"${cleanText(r.sampleType)}"`,
      `"${cleanText(r.photo)}"`,
      `"${cleanText(r.remarks).replace(/"/g, '""')}"`
    ].join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(',')].concat(rows).join('\r\n');
  const fileName = `${activeProjectId}_Stations_${new Date().toISOString().slice(0, 10)}.csv`;

  // Clean MIME type without ';charset=utf-8;' so Android/iOS Web Share API accepts it
  const csvFile = new File([csvContent], fileName, { type: 'text/csv' });

  // Build concise plain-text summary as backup / share caption
  const summaryLines = projectRecords.slice(0, 25).map(r =>
    `• ${r.locNo || 'STN'} (${r.lat || '-'}, ${r.lon || '-'}): ${r.formatted || ''}${r.lith ? ' | ' + r.lith : ''}`
  );
  const shareText = `📁 *${activeProjectId}* (${projectRecords.length} Stations)\n\n${summaryLines.join('\n')}${projectRecords.length > 25 ? '\n... (see attached CSV)' : ''}`;

  // 1. Try Native File Share (opens Android/iOS Share Sheet -> WhatsApp with CSV attached)
  if (navigator.share && navigator.canShare && navigator.canShare({ files: [csvFile] })) {
    try {
      await navigator.share({
        files: [csvFile],
        title: `Field Data: ${activeProjectId}`,
        text: `Station CSV export for ${activeProjectId} (${projectRecords.length} records)`
      });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return; // User closed share sheet intentionally
      console.warn('File share fallback:', err);
    }
  }

  // 2. Try Native Text Share if file sharing is blocked on the browser
  if (navigator.share) {
    try {
      await navigator.share({
        title: `Field Data: ${activeProjectId}`,
        text: shareText
      });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }

  // 3. Desktop / Unsupported Browser Fallback: Download CSV + Open WhatsApp Web/App with summary
  download(fileName, csvContent, 'text/csv;charset=utf-8;');
  const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  window.open(waUrl, '_blank');
}

function exportRawDatabase() {
  if (records.length === 0 && savedTracks.length === 0) {
    alert("No records or GPS tracks in database.");
    return;
  }
  const dbDump = {
    backupDate: new Date().toISOString(),
    activeProjectId,
    projectList: projects,
    records,
    savedTracks
  };
  download(`GeoLogger_DB_${new Date().toISOString().slice(0,10)}.json`, JSON.stringify(dbDump, null, 2), 'application/json');
}

function importRawDatabase(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const data = JSON.parse(e.target.result);
      if (data && (Array.isArray(data.records) || Array.isArray(data.savedTracks))) {
        const recCount = Array.isArray(data.records) ? data.records.length : 0;
        const trkCount = Array.isArray(data.savedTracks) ? data.savedTracks.length : 0;

        if (confirm(`Restore ${recCount} station(s) and ${trkCount} GPS track(s) from backup? Existing data will be merged safely.`)) {
          if (Array.isArray(data.projectList)) {
            data.projectList.forEach(p => {
              if (!projects.includes(p)) projects.push(p);
            });
            localStorage.setItem('projectList', JSON.stringify(projects));
          }

          if (Array.isArray(data.records)) {
            const existingIds = new Set(records.map(r => r.id));
            data.records.forEach(r => {
              if (!existingIds.has(r.id)) records.push(r);
            });
            persist();
          }

          if (Array.isArray(data.savedTracks)) {
            const existingTrackIds = new Set(savedTracks.map(t => t.id));
            data.savedTracks.forEach(t => {
              if (!existingTrackIds.has(t.id)) savedTracks.push(t);
            });
            localStorage.setItem('savedGpsTracks', JSON.stringify(savedTracks));
          }

          renderProjectDropdown();
          updateLocationID();
          render();
          renderAllGpsTracks();
          alert(`Database restored! (${recCount} stations, ${trkCount} tracks processed)`);
        }
      } else {
        alert("Invalid file format.");
      }
    } catch (err) {
      alert("Import Failed: " + err.message);
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
}

function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
}

function toggleMapRecord(id, isChecked) {
  const rec = records.find(r => r.id === id);
  if (rec) {
    rec.showOnMap = isChecked;
    persist();
    updateMapDisplay();
  }
}

function toggleSelectAllMap(isChecked) {
  records.forEach(r => {
    if ((r.projectId || 'PROJ-001') === activeProjectId) r.showOnMap = isChecked;
  });
  persist();
  render();
}

function handleLocModeChange() {
  const mode = document.getElementById('locCountMode')?.value;
  const locNo = document.getElementById('locNo');
  if (!locNo) return;

  if (mode === 'manual') {
    locNo.readOnly = false;
    locNo.focus();
    locNo.select();
  } else {
    locNo.readOnly = true;
    updateLocationID();
  }
}

function updateLocationID() {
  const prefix = val('locPrefix') || 'JU';
  const storedNum = parseInt(localStorage.getItem('locationCounter') || '1', 10);

  // Also scan saved records in the active project so the counter can never fall behind
  let maxFromRecords = 0;
  records.forEach(r => {
    if ((r.projectId || 'PROJ-001') !== activeProjectId) return;
    const m = String(r.locNo || '').match(/(\d+)\s*$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxFromRecords) maxFromRecords = n;
    }
  });

  const nextNum = Math.max(storedNum, maxFromRecords + 1);
  localStorage.setItem('locationCounter', nextNum);

  const locNo = document.getElementById('locNo');
  if (locNo) locNo.value = `${prefix}-${String(nextNum).padStart(3, '0')}`;
}

function toggleSampleState() {
  const isChecked = document.getElementById('takeSample')?.checked;
  ['sampleType', 'samplePrefix', 'sampleCounterBtn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !isChecked;
  });
  const sample = document.getElementById('sample');
  if (sample) sample.value = isChecked ? `DD-${String(localStorage.getItem('sampleCounter') || '1').padStart(3, '0')}` : 'No Sample Collected';
}

function setSampleCounter() {
  const input = prompt("Set next starting sample sequence number:");
  if (input !== null) {
    localStorage.setItem('sampleCounter', parseInt(input, 10) || 1);
    toggleSampleState();
  }
}

function startVoiceNote() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { alert("Voice recognition not supported."); return; }
  const rec = new SR();
  rec.lang = 'en-IN';
  rec.onresult = e => {
    const rawTranscript = e.results[0][0].transcript;
    const cleanedTranscript = (typeof applyGeoDictionary === 'function')
      ? applyGeoDictionary(rawTranscript)
      : rawTranscript;
    const remarksEl = document.getElementById('remarks');
    remarksEl.value += (remarksEl.value ? ' ' : '') + cleanedTranscript.trim();
  };
  rec.start();
}

// ==========================================
// 14. DOM BINDINGS & LIFECYCLE INITIALIZATION
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  const dateEl = document.getElementById('date');
  if (dateEl && !dateEl.value) dateEl.valueAsDate = new Date();

  // Attach live preview updates to all registered field IDs
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', updatePreview);
  });

  // Toggle planar vs linear fields based on structure type
  const typeEl = document.getElementById('type');
  if (typeEl) {
    typeEl.addEventListener('change', function () {
      const isLin = isLinear(this.value);
      document.getElementById('planarFields')?.classList.toggle('hidden', isLin);
      document.getElementById('linearFields')?.classList.toggle('hidden', !isLin);
      document.getElementById('customStructureDiv')?.classList.toggle('hidden', this.value !== 'Other');
      updatePreview();
    });
  }

  // Strike validation (0 to 360) & auto RHR Dip Direction
  const strikeEl = document.getElementById('strike');
  if (strikeEl) {
    strikeEl.addEventListener('input', function () {
      const isValid = validateField('strike', 'strikeError', 0, 360);
      const ddEl = document.getElementById('dipdir');

      if (!isValid) {
        if (ddEl) ddEl.value = 'Invalid Strike';
        return;
      }

      const strikeVal = parseInt(this.value, 10);
      if (!isNaN(strikeVal) && ddEl) {
        const dd = (strikeVal + 90) % 360;
        ddEl.value = `${pad3(dd)}° (${getQuadrant(dd)})`;
      } else if (ddEl) {
        ddEl.value = '';
      }

      updatePitchFromOptions();
      calculateLineationFromPitch();
      updatePreview();
    });
  }

  // Dip validation (0 to 90) & Pitch calculation
  const dipEl = document.getElementById('dip');
  if (dipEl) {
    dipEl.addEventListener('input', function () {
      const isValid = validateField('dip', 'dipError', 0, 90);
      if (!isValid) {
        const linTrend = document.getElementById('linTrend');
        const linPlunge = document.getElementById('linPlunge');
        if (linTrend) linTrend.value = '';
        if (linPlunge) linPlunge.value = '';
        return;
      }

      calculateLineationFromPitch();
      updatePreview();
    });
  }

  // Trend validation (0 to 360)
  const trendEl = document.getElementById('trend');
  if (trendEl) {
    trendEl.addEventListener('input', function () {
      validateField('trend', 'trendError', 0, 360);
      updatePreview();
    });
  }

  // Plunge validation (0 to 90)
  const plungeEl = document.getElementById('plunge');
  if (plungeEl) {
    plungeEl.addEventListener('input', function () {
      validateField('plunge', 'plungeError', 0, 90);
      updatePreview();
    });
  }

  // Pitch/Rake listener
  const linRakeEl = document.getElementById('linRake');
  if (linRakeEl) linRakeEl.addEventListener('input', calculateLineationFromPitch);

  // Reference End dropdown listener
  const pitchFromEl = document.getElementById('pitchFrom');
  if (pitchFromEl) pitchFromEl.addEventListener('change', calculateLineationFromPitch);

  // Associated Lineation Type dropdown listener
  const linTypeEl = document.getElementById('linType');
  if (linTypeEl) {
    linTypeEl.addEventListener('change', function () {
      handleLinTypeChange();
      updatePreview();
    });
  }

// Auto-resize Leaflet map when any accordion inside the map modal expands/collapses
  document.querySelectorAll('#mapModal details').forEach((detailsEl) => {
    detailsEl.addEventListener('toggle', () => {
      if (mapInstance) {
        setTimeout(() => mapInstance.invalidateSize(), 150);
      }
    });
  });

  // Initialize UI State
  renderProjectDropdown();
  updateLocationID();
  toggleSampleState();
  render();
  updatePreview();

  // Initialize Drag & Touch functionality on the Nudge HUD from geopdf-engine.js
  if (typeof makeNudgeHudDraggable === 'function') {
    makeNudgeHudDraggable();
  }

  // Automatic GPS Pre-warming loop
  bindGpsLifecycleAndDraftHooks();
  triggerWakeGpsRefresh(true);
});

// Window resize handler for Leaflet canvas
window.addEventListener('resize', () => {
  if (mapInstance) {
    mapInstance.invalidateSize();
  }
});

// Service Worker Registration for PWA Offline Functionality
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => {
        reg.onupdatefound = () => {
          const installingWorker = reg.installing;
          installingWorker.onstatechange = () => {
            if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
              if (confirm('New version available! Reload to apply updates?')) {
                window.location.reload();
              }
            }
          };
        };
      })
      .catch(err => console.error('SW Registration Error:', err));
  });
}

// ==========================================
// 15. OPTIONAL ANONYMOUS USAGE PING (SUPABASE)
// ==========================================
const SUPABASE_URL = 'https://mlujsiwheresbnjzhbnd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_uv7zIdqTvHUoqCxJTGmZOg_hRwGpPxn';

function getOrCreateInstallId() {
  let id = localStorage.getItem('geo_install_id');
  if (!id) {
    id = 'inst_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    localStorage.setItem('geo_install_id', id);
  }
  return id;
}

function toggleTelemetryOptIn(isEnabled) {
  localStorage.setItem('geo_telemetry_opt_in', isEnabled ? 'true' : 'false');
  if (isEnabled) {
    sendUsagePingIfAllowed();
  }
}

function sendUsagePingIfAllowed() {
  if (localStorage.getItem('geo_telemetry_opt_in') !== 'true') return;
  if (!navigator.onLine || !navigator.geolocation) return;

  navigator.geolocation.getCurrentPosition(
    async pos => {
      try {
        // Round to 2 decimal places (~1.1 km grid) to protect exact outcrop/user privacy
        const approxLat = Math.round(pos.coords.latitude * 100) / 100;
        const approxLon = Math.round(pos.coords.longitude * 100) / 100;

        const payload = {
          install_id: getOrCreateInstallId(),
          lat: approxLat,
          lon: approxLon,
          app_version: 'v3.11',
          user_label: (localStorage.getItem('geo_user_label') || '').trim() || null,
          last_seen: new Date().toISOString()
        };

        await fetch(`${SUPABASE_URL}/rest/v1/usage_pings?on_conflict=install_id`, {
          method: 'POST',
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates'
          },
          body: JSON.stringify(payload)
        });
      } catch (err) {
        // Silent fail: never interrupt offline field logging
      }
    },
    () => {},
    { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }
  );
}

// Initialize opt-in checkbox state & fire a single silent ping when online
document.addEventListener('DOMContentLoaded', () => {
  const cb = document.getElementById('telemetryOptIn');
  if (cb) cb.checked = localStorage.getItem('geo_telemetry_opt_in') === 'true';
  sendUsagePingIfAllowed();
});

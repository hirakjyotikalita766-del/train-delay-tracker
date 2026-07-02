/**
 * Train Delay Tracker
 * Loads train data, applies filters/sorting, paginates results,
 * updates statistics, and handles navigation.
 */

/* ── Constants ── */

const ROWS_PER_PAGE = 5;
const LOADING_DELAY_MS = 350;
const EMPTY_STATS = { total: 0, delayed: 0, ontime: 0, critical: 0, average: 0, maximum: 0 };
const NAVBAR_OFFSET = 72;

/* ── DOM references ── */

const searchInput = document.getElementById("train-search");
const searchForm = document.querySelector(".search");
const clearButton = document.getElementById("search-clear");
const tableBody = document.getElementById("train-table-body");
const tableLoading = document.getElementById("table-loading");
const tableWrapper = document.getElementById("table-wrapper");
const stationFilter = document.getElementById("station-filter");
const statusFilter = document.getElementById("status-filter");
const sortFilter = document.getElementById("sort-filter");
const lastUpdated = document.getElementById("last-updated");
const pagePrev = document.getElementById("page-prev");
const pageNext = document.getElementById("page-next");
const paginationInfo = document.getElementById("pagination-info");
const navToggle = document.getElementById("nav-toggle");
const mainNav = document.getElementById("main-nav");
const navbar = document.querySelector(".navbar");
const navLinks = document.querySelectorAll("[data-nav]");
const navbarLinks = document.querySelectorAll(".navbar__link[data-nav]");

const statTotal = document.getElementById("stat-total");
const statDelayed = document.getElementById("stat-delayed");
const statOntime = document.getElementById("stat-ontime");
const statCritical = document.getElementById("stat-critical");
const statAverage = document.getElementById("stat-average");
const statMaximum = document.getElementById("stat-maximum");
const delayDistribution = document.getElementById("delay-distribution");
const statusSummary = document.getElementById("status-summary");
const stationStatsBody = document.getElementById("station-stats-body");

/* ── State ── */

let allTrains = [];
let currentPage = 1;
let renderTimer = null;
let loadingStartedAt = 0;

/* ── Data loading ── */

async function loadTrains() {
  showLoading();

  try {
    const response = await fetch("data/trains.json");
    if (!response.ok) throw new Error(`Failed to load train data (${response.status})`);

    const data = await response.json();
    allTrains = data.trains;
    populateStationFilter(allTrains);
    updateLastUpdated();
    renderReports(allTrains);
    currentPage = 1;
    scheduleRender();
  } catch (error) {
    console.error("Error loading trains:", error);
    hideLoading();
    tableBody.innerHTML = createErrorRow();
    updatePagination(0);
  }
}

function populateStationFilter(trains) {
  const stations = [...new Set(trains.map((t) => t.station))].sort();
  stationFilter.innerHTML =
    '<option value="">All Stations</option>' +
    stations.map((s) => `<option value="${s}">${s}</option>`).join("");
}

function updateLastUpdated() {
  const now = new Date();
  lastUpdated.textContent = now.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  lastUpdated.setAttribute("datetime", now.toISOString());
}

/* ── Filtering & sorting ── */

function getTrainStatus(minutes) {
  if (minutes === 0) return "ontime";
  if (minutes >= 60) return "critical";
  return "delayed";
}

function filterBySearch(trains, query) {
  const term = query.trim().toLowerCase();
  if (!term) return trains;
  return trains.filter(
    (t) =>
      t.trainNo.toLowerCase().includes(term) ||
      t.trainName.toLowerCase().includes(term) ||
      t.station.toLowerCase().includes(term)
  );
}

function filterByStation(trains, station) {
  return station ? trains.filter((t) => t.station === station) : trains;
}

function filterByStatus(trains, status) {
  return status ? trains.filter((t) => getTrainStatus(t.delayMinutes) === status) : trains;
}

function sortTrains(trains, sortBy) {
  const sorted = [...trains];
  const byNum = (a, b) => a.trainNo.localeCompare(b.trainNo, undefined, { numeric: true });
  const byName = (a, b) => a.trainName.localeCompare(b.trainName, undefined, { sensitivity: "base" });

  const sorters = {
    highest: (a, b) => b.delayMinutes - a.delayMinutes,
    lowest: (a, b) => a.delayMinutes - b.delayMinutes,
    "trainNo-asc": byNum,
    "trainNo-desc": (a, b) => byNum(b, a),
    "name-asc": byName,
    "name-desc": (a, b) => byName(b, a),
  };

  return sorted.sort(sorters[sortBy] || sorters.highest);
}

function getFilteredTrains() {
  let results = filterBySearch(allTrains, searchInput.value);
  results = filterByStation(results, stationFilter.value);
  results = filterByStatus(results, statusFilter.value);
  return sortTrains(results, sortFilter.value);
}

function isFilterActive() {
  return (
    searchInput.value.trim().length > 0 ||
    stationFilter.value !== "" ||
    statusFilter.value !== ""
  );
}

/* ── Pagination ── */

function getTotalPages(count) {
  return Math.max(1, Math.ceil(count / ROWS_PER_PAGE));
}

function getPageSlice(trains) {
  const start = (currentPage - 1) * ROWS_PER_PAGE;
  return trains.slice(start, start + ROWS_PER_PAGE);
}

function updatePagination(totalItems) {
  const totalPages = getTotalPages(totalItems);

  if (currentPage > totalPages) currentPage = totalPages;

  paginationInfo.textContent =
    totalItems === 0 ? "No results" : `Page ${currentPage} of ${totalPages}`;

  pagePrev.disabled = currentPage <= 1 || totalItems === 0;
  pageNext.disabled = currentPage >= totalPages || totalItems === 0;
}

function goToPage(page) {
  const totalPages = getTotalPages(getFilteredTrains().length);
  currentPage = Math.min(Math.max(1, page), totalPages);
  scheduleRender(false);
}

/* ── Statistics ── */

function calculateStats(trains) {
  if (trains.length === 0) return { ...EMPTY_STATS };

  const delayedTrains = trains.filter((t) => t.delayMinutes > 0);
  const ontime = trains.filter((t) => t.delayMinutes === 0).length;
  const critical = trains.filter((t) => t.delayMinutes >= 60).length;
  const delayed = delayedTrains.length;
  const totalDelay = delayedTrains.reduce((sum, t) => sum + t.delayMinutes, 0);

  return {
    total: trains.length,
    delayed,
    ontime,
    critical,
    average: delayed > 0 ? Math.round(totalDelay / delayed) : 0,
    maximum: trains.reduce((max, t) => Math.max(max, t.delayMinutes), 0),
  };
}

function updateStats(stats) {
  statTotal.textContent = stats.total;
  statDelayed.textContent = stats.delayed;
  statOntime.textContent = stats.ontime;
  statCritical.textContent = stats.critical;
  statAverage.textContent = formatDelayMinutes(stats.average);
  statMaximum.textContent = formatDelayMinutes(stats.maximum);
}

const DELAY_BUCKETS = [
  { label: "On Time", min: 0, max: 0, barClass: "progress-bar__fill--green" },
  { label: "1 – 15 min", min: 1, max: 15, barClass: "progress-bar__fill--amber" },
  { label: "16 – 30 min", min: 16, max: 30, barClass: "progress-bar__fill--orange" },
  { label: "31 – 59 min", min: 31, max: 59, barClass: "progress-bar__fill--high" },
  { label: "60+ min (Critical)", min: 60, max: Infinity, barClass: "progress-bar__fill--red" },
];

function countInBucket(trains, min, max) {
  return trains.filter((t) => t.delayMinutes >= min && t.delayMinutes <= max).length;
}

function renderDelayDistribution(trains) {
  if (trains.length === 0) {
    delayDistribution.innerHTML = '<p class="reports-empty">No data available</p>';
    return;
  }

  const total = trains.length;
  delayDistribution.innerHTML = DELAY_BUCKETS.map((bucket) => {
    const count = countInBucket(trains, bucket.min, bucket.max);
    const pct = Math.round((count / total) * 100);
    return `
      <div class="progress-row">
        <div class="progress-row__header">
          <span class="progress-row__label">${bucket.label}</span>
          <span class="progress-row__count">${count} train${count !== 1 ? "s" : ""} (${pct}%)</span>
        </div>
        <div class="progress-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${bucket.label}: ${count} trains">
          <div class="progress-bar__fill ${bucket.barClass}" style="width: ${pct}%"></div>
        </div>
      </div>`;
  }).join("");
}

function renderStatusSummary(trains) {
  if (trains.length === 0) {
    statusSummary.innerHTML = '<p class="reports-empty">No data available</p>';
    return;
  }

  const total = trains.length;
  const categories = [
    {
      key: "ontime",
      label: "On Time",
      desc: "Running as scheduled",
      iconClass: "status-card__icon--green",
      cardClass: "status-card--ontime",
      count: trains.filter((t) => getTrainStatus(t.delayMinutes) === "ontime").length,
    },
    {
      key: "delayed",
      label: "Delayed",
      desc: "Behind schedule (< 60 min)",
      iconClass: "status-card__icon--amber",
      cardClass: "status-card--delayed",
      count: trains.filter((t) => getTrainStatus(t.delayMinutes) === "delayed").length,
    },
    {
      key: "critical",
      label: "Critical",
      desc: "Severe delay (60+ min)",
      iconClass: "status-card__icon--red",
      cardClass: "status-card--critical",
      count: trains.filter((t) => getTrainStatus(t.delayMinutes) === "critical").length,
    },
  ];

  statusSummary.innerHTML = categories
    .map((cat) => {
      const pct = Math.round((cat.count / total) * 100);
      return `
        <article class="status-card ${cat.cardClass}">
          <div class="status-card__header">
            <div class="status-card__icon ${cat.iconClass}" aria-hidden="true">
              <span class="status-card__dot"></span>
            </div>
            <div>
              <p class="status-card__label">${cat.label}</p>
              <p class="status-card__desc">${cat.desc}</p>
            </div>
          </div>
          <div class="status-card__metrics">
            <span class="status-card__count">${cat.count}</span>
            <span class="status-card__pct">${pct}% of total</span>
          </div>
          <div class="progress-bar progress-bar--sm" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
            <div class="progress-bar__fill progress-bar__fill--${cat.key === "ontime" ? "green" : cat.key === "delayed" ? "amber" : "red"}" style="width: ${pct}%"></div>
          </div>
        </article>`;
    })
    .join("");
}

function calculateStationStats(trains) {
  const map = new Map();

  trains.forEach((train) => {
    if (!map.has(train.station)) {
      map.set(train.station, { station: train.station, total: 0, ontime: 0, delayed: 0, critical: 0, delays: [] });
    }
    const entry = map.get(train.station);
    entry.total += 1;
    const status = getTrainStatus(train.delayMinutes);
    if (status === "ontime") entry.ontime += 1;
    else if (status === "critical") entry.critical += 1;
    else entry.delayed += 1;
    if (train.delayMinutes > 0) entry.delays.push(train.delayMinutes);
  });

  return [...map.values()]
    .map((entry) => ({
      ...entry,
      avgDelay: entry.delays.length > 0 ? Math.round(entry.delays.reduce((a, b) => a + b, 0) / entry.delays.length) : 0,
      maxDelay: entry.delays.length > 0 ? Math.max(...entry.delays) : 0,
    }))
    .sort((a, b) => a.station.localeCompare(b.station));
}

function renderStationStats(trains) {
  if (trains.length === 0) {
    stationStatsBody.innerHTML = `
      <tr class="table-empty">
        <td colspan="7"><p class="table-empty__message">No station data available</p></td>
      </tr>`;
    return;
  }

  stationStatsBody.innerHTML = calculateStationStats(trains)
    .map(
      (s) => `
      <tr>
        <td class="station-stats-table__station">${s.station}</td>
        <td>${s.total}</td>
        <td class="station-stats-table__ontime">${s.ontime}</td>
        <td class="station-stats-table__delayed">${s.delayed}</td>
        <td class="station-stats-table__critical">${s.critical}</td>
        <td>${formatDelayMinutes(s.avgDelay)}</td>
        <td class="delay ${getDelayClass(s.maxDelay)}">${formatDelayMinutes(s.maxDelay)}</td>
      </tr>`
    )
    .join("");
}

function renderReports(trains) {
  const stats = calculateStats(trains);
  updateStats(stats);
  renderDelayDistribution(trains);
  renderStatusSummary(trains);
  renderStationStats(trains);
}

/* ── Formatting ── */

function formatDelayMinutes(minutes) {
  if (minutes === 0) return "0 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

function getDelayClass(minutes) {
  if (minutes === 0) return "delay--none";
  if (minutes < 30) return "delay--moderate";
  if (minutes < 60) return "delay--high";
  return "delay--critical";
}

function getStatusInfo(minutes) {
  const status = getTrainStatus(minutes);
  const map = {
    ontime: { badgeClass: "badge--ontime", label: "On Time", delayText: "On time" },
    critical: {
      badgeClass: "badge--critical",
      label: "Critical",
      delayText: formatDelayMinutes(minutes),
    },
    delayed: {
      badgeClass: "badge--delayed",
      label: "Delayed",
      delayText: formatDelayMinutes(minutes),
    },
  };
  return map[status];
}

function getRowClass(minutes) {
  const status = getTrainStatus(minutes);
  if (status === "delayed") return "delay-table__row delay-table__row--delayed";
  if (status === "critical") return "delay-table__row delay-table__row--critical";
  return "delay-table__row";
}

/* ── Rendering ── */

function createTrainRow(train) {
  const { badgeClass, label, delayText } = getStatusInfo(train.delayMinutes);
  return `
    <tr class="${getRowClass(train.delayMinutes)}">
      <td>${train.trainNo}</td>
      <td>${train.trainName}</td>
      <td>${train.station}</td>
      <td>${train.scheduled}</td>
      <td>${train.actual}</td>
      <td class="delay ${getDelayClass(train.delayMinutes)}">${delayText}</td>
      <td><span class="badge ${badgeClass}">${label}</span></td>
    </tr>`;
}

function createEmptyRow() {
  return `
    <tr class="table-empty">
      <td colspan="7">
        <p class="table-empty__message">No train found</p>
        <p class="table-empty__hint">Try changing your search or filters.</p>
      </td>
    </tr>`;
}

function createErrorRow() {
  return `
    <tr class="table-empty">
      <td colspan="7">
        <p class="table-empty__message">Unable to load train data</p>
        <p class="table-empty__hint">Please refresh the page and try again.</p>
      </td>
    </tr>`;
}

function renderDashboard(trains, filterActive) {
  updatePagination(trains.length);

  if (trains.length === 0 && filterActive) {
    tableBody.innerHTML = createEmptyRow();
    return;
  }

  if (trains.length === 0) {
    tableBody.innerHTML = "";
    return;
  }

  tableBody.innerHTML = getPageSlice(trains).map(createTrainRow).join("");
}

/* ── Loading state ── */

function showLoading() {
  loadingStartedAt = Date.now();
  tableLoading.classList.add("table-loading--visible");
  tableLoading.setAttribute("aria-hidden", "false");
  tableWrapper.classList.add("table-wrapper--loading");
}

function hideLoading() {
  tableLoading.classList.remove("table-loading--visible");
  tableLoading.setAttribute("aria-hidden", "true");
  tableWrapper.classList.remove("table-wrapper--loading");
}

function scheduleRender(resetPage = true) {
  clearTimeout(renderTimer);
  if (resetPage) currentPage = 1;
  showLoading();

  renderTimer = setTimeout(() => {
    const remaining = Math.max(0, LOADING_DELAY_MS - (Date.now() - loadingStartedAt));

    setTimeout(() => {
      const filterActive = isFilterActive();
      clearButton.hidden = searchInput.value.trim().length === 0;
      renderDashboard(getFilteredTrains(), filterActive);
      hideLoading();
    }, remaining);
  }, 50);
}

/* ── Navigation ── */

function closeMobileNav() {
  navToggle.setAttribute("aria-expanded", "false");
  mainNav.classList.remove("navbar__nav--open");
}

function setActiveNav(sectionId) {
  navbarLinks.forEach((link) => {
    const isActive = link.dataset.nav === sectionId;
    link.classList.toggle("navbar__link--active", isActive);
    link.setAttribute("aria-current", isActive ? "page" : null);
  });
}

function scrollToSection(target) {
  const section = document.getElementById(target);
  if (!section) return;

  const top = section.getBoundingClientRect().top + window.scrollY - NAVBAR_OFFSET;
  window.scrollTo({ top, behavior: "smooth" });
  section.focus({ preventScroll: true });
}

function initNavigation() {
  navLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      const target = link.dataset.nav;
      const href = link.getAttribute("href");

      if (href?.startsWith("#") && target) {
        event.preventDefault();
        setActiveNav(target);
        scrollToSection(target);
        closeMobileNav();
      }
    });
  });

  navToggle.addEventListener("click", () => {
    const isOpen = navToggle.getAttribute("aria-expanded") === "true";
    navToggle.setAttribute("aria-expanded", String(!isOpen));
    mainNav.classList.toggle("navbar__nav--open", !isOpen);
  });

  const sections = ["dashboard", "stations", "reports", "about"];
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) setActiveNav(entry.target.id);
      });
    },
    { rootMargin: `-${NAVBAR_OFFSET}px 0px -55% 0px`, threshold: 0 }
  );

  sections.forEach((id) => {
    const el = document.getElementById(id);
    if (el) observer.observe(el);
  });

  window.addEventListener("scroll", () => {
    navbar.classList.toggle("navbar--scrolled", window.scrollY > 8);
  }, { passive: true });
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeMobileNav();
  if (event.target !== document.body) return;
  if (event.key === "ArrowLeft") goToPage(currentPage - 1);
  if (event.key === "ArrowRight") goToPage(currentPage + 1);
});

/* ── Event handlers ── */

function clearSearch() {
  searchInput.value = "";
  clearButton.hidden = true;
  scheduleRender();
  searchInput.focus();
}

searchInput.addEventListener("input", () => scheduleRender());
searchForm.addEventListener("submit", (e) => { e.preventDefault(); scheduleRender(); });
clearButton.addEventListener("click", clearSearch);
stationFilter.addEventListener("change", () => scheduleRender());
statusFilter.addEventListener("change", () => scheduleRender());
sortFilter.addEventListener("change", () => scheduleRender());
pagePrev.addEventListener("click", () => goToPage(currentPage - 1));
pageNext.addEventListener("click", () => goToPage(currentPage + 1));

/* ── Init ── */

initNavigation();
loadTrains();

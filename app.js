(() => {
  "use strict";

  // Public Google OAuth Client ID only.
  // Never put TOKEN_SECRET or Adzuna keys in this file.
  const GOOGLE_CLIENT_ID = "166818538446-p3bkblj4fvolo92pj4afhdld2q8jdamc.apps.googleusercontent.com";

  const API_BASE = "https://ramanan-ai-job-search-v23.ramanank333.workers.dev";
  const STORAGE_KEY = "ramanan_ai_jobs_v23";
  const SESSION_KEY = "ramanan_ai_session_v23";

  const EXCLUDED_COMPANIES = [
    "HCLTech", "HCL Technologies", "Flex", "Cognizant",
    "Standard Chartered", "TVS Electronics", "Accenture",
    "Capgemini", "Teleperformance", "Gradiant",
    "White House Business Solutions", "DHL", "IBM", "EXL",
    "Wipro", "CMA CGM", "Maersk", "EY", "GEODIS",
    "Asbri", "Alldigi", "DLF", "Willware", "GoGoX"
  ];

  const STATUSES = [
    "To review", "Interested", "Applied", "Under review",
    "Interview", "Rejected", "Offer", "Not available"
  ];

  const $ = id => document.getElementById(id);
  let searchResults = [];

  // SESSION MANAGEMENT
  function getSession() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    } catch {
      return null;
    }
  }

  function setSession(value) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
  }

  // JOB STORAGE
  function loadJobs() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function saveJobs(items) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    renderTracker();
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  // MESSAGES
  function setAuthMessage(message, isError = false) {
    $("authMessage").textContent = message;
    $("authMessage").classList.toggle("error", isError);
  }

  function setSearchMessage(message) {
    $("searchMessage").textContent = message;
  }

  // AUTHENTICATION UI
  function showWorkspace(signedIn) {
    $("authPanel").classList.toggle("hidden", signedIn);
    $("workspace").classList.toggle("hidden", !signedIn);
    $("signOutBtn").classList.toggle("hidden", !signedIn);

    $("connectionStatus").classList.toggle("connected", signedIn);

    $("connectionStatus").innerHTML = signedIn
      ? "<i></i> Signed in"
      : "<i></i> Not signed in";

    if (signedIn) {
      renderTracker();
      setSearchMessage("Ready. Choose your filters and search.");
    }
  }

  // API REQUEST
  async function api(path, options = {}) {
    const session = getSession();

    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {})
    };

    if (session?.token) {
      headers.Authorization = `Bearer ${session.token}`;
    }

    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers
    });

    let data = {};

    try {
      data = await response.json();
    } catch {}

    if (response.status === 401) {
      clearSession();
      showWorkspace(false);

      throw new Error(
        data.error || "Your session expired. Please sign in again."
      );
    }

    if (!response.ok) {
      throw new Error(
        data.error || `Request failed (${response.status})`
      );
    }

    return data;
  }

  // GOOGLE SIGN-IN CALLBACK
  async function handleGoogleCredential(response) {
    try {
      setAuthMessage("Verifying your Google account…");

      const data = await api("/login", {
        method: "POST",
        body: JSON.stringify({
          credential: response.credential
        })
      });

      if (!data.token) {
        throw new Error("The server did not return a session token.");
      }

      setSession({
        token: data.token,
        user: data.user || null,
        expiresInHours: data.expiresInHours || 8
      });

      showWorkspace(true);
      setAuthMessage("Signed in successfully.");

    } catch (error) {
      setAuthMessage(
        error.message || "Sign-in failed. Please try again.",
        true
      );
    }
  }

  // GOOGLE SIGN-IN INITIALIZATION
  function initGoogle() {
    if (
      !GOOGLE_CLIENT_ID ||
      GOOGLE_CLIENT_ID.startsWith("PASTE_")
    ) {
      setAuthMessage(
        "Setup needed: add your Google OAuth Client ID in app.js."
      );

      $("googleButton").innerHTML =
        '<span class="muted">Google Client ID not configured</span>';

      return;
    }

    const waitForGoogle = () => {
      if (!window.google?.accounts?.id) {
        setTimeout(waitForGoogle, 250);
        return;
      }

      try {
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: handleGoogleCredential,
          auto_select: false
        });

        $("googleButton").innerHTML = "";

        google.accounts.id.renderButton(
          $("googleButton"),
          {
            theme: "filled_black",
            size: "large",
            shape: "pill",
            text: "signin_with",
            width: 230
          }
        );

        setAuthMessage(
          "Continue with Google to access job search."
        );

      } catch (error) {
        console.error("Google Sign-In initialization error:", error);

        setAuthMessage(
          "Google Sign-In could not initialize. Please check your OAuth configuration.",
          true
        );
      }
    };

    waitForGoogle();
  }

  // EXCLUDED COMPANY FILTER
  function companyExcluded(company) {
    const name = String(company || "").toLowerCase();

    return EXCLUDED_COMPANIES.some(companyName =>
      name.includes(companyName.toLowerCase())
    );
  }

  // EXPERIENCE FILTER
  function parseExperience(value) {
    const s = String(value || "").toLowerCase();

    if (
      !s ||
      s.includes("not specified") ||
      s.includes("not disclosed") ||
      s === "n/a"
    ) {
      return null;
    }

    const ranges = [
      ...s.matchAll(
        /(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)/g
      )
    ];

    if (ranges.length) {
      return Number(ranges[0][2]);
    }

    const plus = s.match(
      /(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)/
    );

    if (plus) {
      return Number(plus[1]);
    }

    if (/fresher|entry.level|graduate/.test(s)) {
      return 0;
    }

    return null;
  }

  // SALARY FILTER
  function parseSalaryNumber(value) {
    const s = String(value || "")
      .toLowerCase()
      .replace(/,/g, "");

    if (
      !s ||
      /not disclosed|not specified|competitive|undisclosed/.test(s)
    ) {
      return null;
    }

    const match = s.match(
      /(?:₹|rs\.?\s*)?(\d+(?:\.\d+)?)\s*(lpa|lakhs?|lac|per annum|annum|pa)\b/
    );

    if (match) {
      return Number(match[1]) * 100000;
    }

    const range = s.match(
      /(?:₹|rs\.?\s*)?(\d{5,8})(?:\s*[-–to]+\s*(?:₹|rs\.?\s*)?(\d{5,8}))?/
    );

    if (range) {
      return Number(range[1]);
    }

    return null;
  }

  // KEYWORD MATCH ESTIMATE
  function estimateMatch(job) {
    const text = `
      ${job.title || ""}
      ${job.description || ""}
      ${job.experience || ""}
    `.toLowerCase();

    const terms = [
      "accounts payable",
      "invoice",
      "p2p",
      "procure to pay",
      "vendor",
      "payment",
      "sap",
      "finance operations",
      "reconciliation",
      "b.com"
    ];

    let score = 35;

    for (const term of terms) {
      if (text.includes(term)) {
        score += 7;
      }
    }

    return Math.min(96, score);
  }

  // NORMALISE JOB DATA
  function normaliseJob(job) {
    return {
      jobid: String(
        job.job_id ??
        job.jobid ??
        job.id ??
        job.job_url ??
        job.url ??
        `${job.company}-${job.title}`
      ),

      company: job.company || "Company not listed",
      title: job.title || "Role title not supplied",
      location: job.location || "Location not supplied",
      salary: job.salary || "Not disclosed",
      url: job.job_url || job.url || "",
      experience: job.experience || "Not specified",
      created: job.created || job.date_found || "",
      description: job.description || "",
      source: job.source || "Adzuna",
      match: estimateMatch(job)
    };
  }

  // ADD JOB TO TRACKER
  function addToTracker(job) {
    const jobs = loadJobs();

    if (
      jobs.some(x => String(x.jobid) === String(job.jobid))
    ) {
      setSearchMessage("This vacancy is already in your tracker.");
      return;
    }

    jobs.unshift({
      ...job,
      status: "To review",
      notes: "",
      savedAt: new Date().toISOString()
    });

    saveJobs(jobs);
    setSearchMessage("Added to your application tracker.");
  }

  // DISPLAY SEARCH RESULTS
  function renderSearchResults(jobs) {
    const root = $("jobs");

    $("resultCount").textContent = jobs.length;

    if (!jobs.length) {
      root.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">⌕</div>
          <h3>No matching vacancies in this search</h3>
          <p>
            Try another location or role. Some job-board results
            may not disclose salary or experience.
          </p>
        </div>
      `;

      return;
    }

    root.innerHTML = jobs.map(job => {
      const exp = job.experience || "Not specified";
      const salary = job.salary || "Not disclosed";

      const date = job.created
        ? new Date(job.created).toLocaleDateString()
        : "Posting date not supplied";

      return `
        <article class="job-card">
          <div>
            <h3 class="job-title">
              ${escapeHtml(job.title)}
            </h3>

            <div class="job-company">
              ${escapeHtml(job.company)} ·
              ${escapeHtml(job.location)}
            </div>

            <div class="job-meta">
              <span>${escapeHtml(salary)}</span>
              <span>${escapeHtml(exp)}</span>
              <span>${escapeHtml(date)}</span>
              <span>${escapeHtml(job.source)}</span>
            </div>
          </div>

          <div class="job-side">
            <span class="match-chip">
              Keyword fit ${job.match}% · estimate
            </span>

            <div class="job-actions">
              ${
                job.url
                  ? `<a class="text-link"
                       href="${escapeHtml(job.url)}"
                       target="_blank"
                       rel="noopener">View vacancy ↗</a>`
                  : ""
              }

              <button
                class="button button-secondary"
                data-add="${escapeHtml(job.jobid)}"
                type="button">
                ＋ Track
              </button>
            </div>
          </div>
        </article>
      `;
    }).join("");

    root.querySelectorAll("[data-add]").forEach(button => {
      button.addEventListener("click", () => {
        const job = jobs.find(
          x => x.jobid === button.dataset.add
        );

        if (job) {
          addToTracker(job);
        }
      });
    });
  }

  // APPLY EXPERIENCE AND SALARY FILTERS
  function applyClientFilters(jobs) {
    const expMode = $("experienceFilter").value;
    const salaryFloor = $("salaryFilter").value;

    return jobs.filter(job => {
      const expMax = parseExperience(job.experience);

      if (
        expMode === "known" &&
        (expMax === null || expMax > 2)
      ) {
        return false;
      }

      const salary = parseSalaryNumber(job.salary);

      if (
        salaryFloor !== "all" &&
        salary !== null &&
        salary < Number(salaryFloor)
      ) {
        return false;
      }

      return true;
    });
  }

  // SEARCH JOBS
  async function searchJobs() {
    $("searchBtn").disabled = true;
    $("searchBtn").textContent = "Searching…";

    setSearchMessage(
      "Searching the connected job source. This may take a little time."
    );

    try {
      const query = $("roleFilter").value;
      const location = $("locationFilter").value;

      const payload = {};

      if (query) payload.query = query;
      if (location) payload.location = location;

      const data = await api("/search", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      const raw = Array.isArray(data.jobs)
        ? data.jobs
        : [];

      const mapped = raw
        .map(normaliseJob)
        .filter(job => !companyExcluded(job.company));

      const seen = new Set();

      searchResults = mapped.filter(job => {
        if (seen.has(job.jobid)) {
          return false;
        }

        seen.add(job.jobid);
        return true;
      });

      const filtered = applyClientFilters(searchResults);

      renderSearchResults(filtered);

      setSearchMessage(
        `${filtered.length} result(s) shown. ` +
        `${searchResults.length - filtered.length} filtered by your selected preferences or duplicates.`
      );

    } catch (error) {
      setSearchMessage(error.message || "Search failed.");
      renderSearchResults([]);

    } finally {
      $("searchBtn").disabled = false;

      $("searchBtn").innerHTML =
        'Search matching jobs <span>↗</span>';
    }
  }

  // APPLICATION TRACKER
  function renderTracker() {
    const jobs = loadJobs();

    $("statTotal").textContent = jobs.length;

    $("statReview").textContent = jobs.filter(
      j => j.status === "To review"
    ).length;

    $("statApplied").textContent = jobs.filter(
      j =>
        j.status === "Applied" ||
        j.status === "Under review"
    ).length;

    $("statInterview").textContent = jobs.filter(
      j => j.status === "Interview"
    ).length;

    const root = $("trackerList");

    if (!jobs.length) {
      root.innerHTML = `
        <p class="muted">
          No jobs saved yet. Use “Track” on a search result
          or add a vacancy manually.
        </p>
      `;

      return;
    }

    root.innerHTML = jobs.map(j => `
      <div class="tracker-row">
        <div>
          <strong>
            ${escapeHtml(j.title)} · ${escapeHtml(j.company)}
          </strong>

          <small>
            ${escapeHtml(j.location || "")}
            ${j.salary ? `· ${escapeHtml(j.salary)}` : ""}
          </small>

          ${
            j.url
              ? `<small>
                   <a class="text-link"
                      href="${escapeHtml(j.url)}"
                      target="_blank"
                      rel="noopener">Open vacancy ↗</a>
                 </small>`
              : ""
          }
        </div>

        <div class="tracker-controls">
          <select data-status="${escapeHtml(j.jobid)}">
            ${STATUSES.map(s => `
              <option ${s === j.status ? "selected" : ""}>
                ${s}
              </option>
            `).join("")}
          </select>

          <button
            type="button"
            data-delete="${escapeHtml(j.jobid)}"
            aria-label="Delete job">
            Delete
          </button>
        </div>
      </div>
    `).join("");

    root.querySelectorAll("[data-status]").forEach(sel => {
      sel.addEventListener("change", () => {
        const list = loadJobs();

        const item = list.find(
          x => String(x.jobid) === sel.dataset.status
        );

        if (item) {
          item.status = sel.value;
          saveJobs(list);
        }
      });
    });

    root.querySelectorAll("[data-delete]").forEach(btn => {
      btn.addEventListener("click", () => {
        saveJobs(
          loadJobs().filter(
            x => String(x.jobid) !== btn.dataset.delete
          )
        );
      });
    });
  }

  // EXPORT CSV
  function exportCsv() {
    const rows = loadJobs();

    if (!rows.length) {
      alert("Your tracker is empty.");
      return;
    }

    const cols = [
      "company",
      "title",
      "location",
      "salary",
      "experience",
      "status",
      "url",
      "notes"
    ];

    const csv = [
      cols.join(","),

      ...rows.map(r =>
        cols.map(k =>
          `"${String(r[k] ?? "").replace(/"/g, '""')}"`
        ).join(",")
      )
    ].join("\r\n");

    const blob = new Blob(
      ["\ufeff" + csv],
      { type: "text/csv;charset=utf-8" }
    );

    const a = document.createElement("a");

    a.href = URL.createObjectURL(blob);
    a.download = "ramanan-ai-job-tracker.csv";
    a.click();

    URL.revokeObjectURL(a.href);
  }

  // MANUAL JOB ENTRY
  function openManualDialog() {
    $("jobForm").reset();
    $("jobDialog").showModal();
  }

  function saveManual(event) {
    event.preventDefault();

    const job = {
      jobid: `manual-${Date.now()}`,
      company: $("manualCompany").value.trim(),
      title: $("manualTitle").value.trim(),
      location: $("manualLocation").value.trim(),
      salary: $("manualSalary").value.trim() || "Not disclosed",
      url: $("manualUrl").value.trim(),
      experience: "Not specified",
      status: $("manualStatus").value,
      notes: $("manualNotes").value.trim(),
      source: "Manual"
    };

    const jobs = loadJobs();

    jobs.unshift(job);

    saveJobs(jobs);
    $("jobDialog").close();
  }

  // EVENT LISTENERS
  $("searchBtn").addEventListener("click", searchJobs);

  $("signOutBtn").addEventListener("click", () => {
    clearSession();
    showWorkspace(false);
    setAuthMessage("You have signed out.");
  });

  $("exportBtn").addEventListener("click", exportCsv);
  $("addJobBtn").addEventListener("click", openManualDialog);
  $("jobForm").addEventListener("submit", saveManual);

  // INITIALIZE APPLICATION
  if (getSession()?.token) {
    showWorkspace(true);
  } else {
    showWorkspace(false);
  }

  initGoogle();

})();
    

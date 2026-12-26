(() => {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const search = byId("search");
  const filter = byId("filter");
  const rows = byId("job-rows");
  const countLabel = byId("result-count");
  const metrics = [...document.querySelectorAll("[data-filter]")];
  const empty = byId("empty-state");
  const emptyTitle = byId("empty-title");
  const emptyDescription = byId("empty-description");
  const clearFilters = byId("clear-filters");
  const localSource = byId("local-source");
  const localJson = byId("local-json");
  const dataError = byId("data-error");
  const defaultStatuses = [...filter.options].slice(1).map((option) => option.value);

  let jobs = null;

  function element(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function normalizeJobLink(value) {
    if (!value) return "";
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  }

  function parseJobs(value) {
    if (!Array.isArray(value)) throw new Error("jobs.json must contain an array of jobs.");

    return value.map((row, index) => {
      const label = "Job " + (index + 1);
      if (!row || typeof row.company !== "string" || typeof row.title !== "string"
        || !row.company.trim() || !row.title.trim()) {
        throw new Error(label + " needs a company name and job title.");
      }

      for (const key of ["location", "link", "status", "appliedOn", "notes"]) {
        if (row[key] != null && typeof row[key] !== "string") {
          throw new Error(label + " needs text for " + key + ".");
        }
      }

      const link = normalizeJobLink(row.link?.trim());
      if (link === null) throw new Error(label + " needs an absolute HTTP or HTTPS job link.");

      return {
        company: row.company.trim(),
        title: row.title.trim(),
        location: row.location?.trim() ?? "",
        link,
        status: row.status?.trim() || "Saved",
        appliedOn: row.appliedOn?.trim() ?? "",
        appliedOnEstimated: row.appliedOnEstimated === true,
        notes: row.notes?.trim() ?? "",
      };
    });
  }

  function renderJob(job) {
    const row = element("tr");
    const company = element("td", "company", job.company);
    const title = element("td", "job-title", job.title);
    const location = element("td", "job-location", job.location || "—");
    const jobLink = element("td", "job-link", job.link ? undefined : "—");

    if (job.link) {
      const open = element("a", null, "View job ↗");
      open.href = job.link;
      open.target = "_blank";
      open.rel = "noopener noreferrer";
      open.setAttribute("aria-label", "View " + job.title + " posting (opens in a new tab)");
      jobLink.append(open);
    }

    const status = element("td");
    status.append(element("span", "status-badge status-" + job.status.toLowerCase().replace(/[^a-z]+/g, "-"), job.status));

    const appliedOn = element("td", "job-applied-on", job.appliedOn ? undefined : "—");
    if (job.appliedOn) {
      const date = element("time", null, job.appliedOn);
      date.dateTime = job.appliedOn;
      appliedOn.append(date);
      if (job.appliedOnEstimated) {
        const estimate = element("span", "date-estimate", "Estimated");
        estimate.title = "Based on when the job was marked Applied in the tracker";
        appliedOn.append(estimate);
      }
    }

    const notes = element("td", "job-notes", job.notes || "—");
    row.append(company, title, location, jobLink, status, appliedOn, notes);
    return row;
  }

  function render() {
    const counts = new Map();
    for (const job of jobs ?? []) counts.set(job.status, (counts.get(job.status) ?? 0) + 1);

    for (const metric of metrics) {
      const status = metric.dataset.filter;
      metric.setAttribute("aria-pressed", String(filter.value === status));
      metric.querySelector("strong").textContent = status === "all" ? jobs?.length ?? 0 : counts.get(status) ?? 0;
    }

    if (!jobs) return;

    const words = search.value.toLowerCase().trim().split(/\s+/);
    const narrowed = filter.value !== "all" || Boolean(search.value.trim());
    const shown = jobs.filter((job) => {
      if (filter.value !== "all" && job.status !== filter.value) return false;
      const { appliedOnEstimated, ...fields } = job;
      const text = Object.values(fields).join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    });

    rows.replaceChildren(...shown.map(renderJob));
    countLabel.textContent = narrowed
      ? shown.length + " of " + jobs.length + " jobs"
      : jobs.length + (jobs.length === 1 ? " job" : " jobs");

    empty.hidden = shown.length > 0;
    emptyTitle.textContent = narrowed ? "No matching jobs" : "No jobs in jobs.json";
    emptyDescription.textContent = narrowed ? "Try a different search or status." : "";
    clearFilters.hidden = !narrowed;
  }

  function showJobs(data) {
    jobs = parseJobs(data);
    const activeStatus = filter.value;
    const statuses = new Set([...defaultStatuses, ...jobs.map((job) => job.status)]);
    filter.replaceChildren(new Option("All statuses", "all"));
    for (const status of statuses) filter.add(new Option(status, status));
    filter.value = statuses.has(activeStatus) ? activeStatus : "all";
    dataError.hidden = true;
    render();
  }

  async function loadJobs() {
    if (window.location.protocol === "file:") {
      countLabel.textContent = "Choose a JSON file";
      localSource.hidden = false;
      return;
    }

    try {
      const response = await fetch("./jobs.json", { cache: "no-store" });
      if (!response.ok) throw new Error("Couldn’t load jobs.json (HTTP " + response.status + ").");
      showJobs(await response.json());
    } catch (error) {
      countLabel.textContent = "Jobs unavailable";
      dataError.textContent = error instanceof SyntaxError
        ? "Check that jobs.json contains valid JSON."
        : error.message;
      dataError.hidden = false;
    }
  }

  byId("choose-json").addEventListener("click", () => localJson.click());
  localJson.addEventListener("change", async () => {
    const [file] = localJson.files;
    if (!file) return;
    try {
      showJobs(JSON.parse(await file.text()));
    } catch (error) {
      dataError.textContent = error instanceof SyntaxError ? "Choose a file containing valid JSON." : error.message;
      dataError.hidden = false;
    } finally {
      localJson.value = "";
    }
  });

  for (const metric of metrics) {
    metric.addEventListener("click", () => {
      filter.value = metric.dataset.filter;
      render();
    });
  }

  search.addEventListener("input", render);
  filter.addEventListener("change", render);
  clearFilters.addEventListener("click", () => {
    search.value = "";
    filter.value = "all";
    render();
    search.focus();
  });

  loadJobs();
})();

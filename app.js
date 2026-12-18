import * as db from "./db.js";
import {
  EXPENSE_CATEGORIES,
  INTERVAL_UNITS,
  MATERIAL_KINDS,
  PROJECT_STATUSES,
  categoryLabel,
  completeTask,
  dueInfo,
  formatDisplayDate,
  formatInterval,
  formatLongDate,
  formatMoney,
  fundLabel,
  matchesQuery,
  monthLabel,
  navKey,
  newStarterTasks,
  normalizeProject,
  normalizeRoom,
  normalizeSettings,
  normalizeTask,
  parseImport,
  parseRoute,
  progressLabel,
  projectHaystack,
  projectRollup,
  remainingLabel,
  roomHaystack,
  sortProjects,
  sortTasks,
  spendingCsv,
  statusLabel,
  sumMoney,
  summarizeSpend,
  sumMaintenanceSpend,
  sumProjectSpend,
  taskHaystack,
  toBackup,
  todayISO,
} from "./logic.js";

const ROOM_SUGGESTIONS = ["Kitchen", "Living room", "Primary bedroom", "Bedroom", "Bathroom", "Main bath", "Half bath", "Dining room", "Office", "Basement", "Attic", "Garage", "Laundry", "Exterior", "Whole house"];
const AREA_SUGGESTIONS = ["HVAC", "Plumbing", "Electrical", "Exterior", "Safety", "Appliance", "Interior", "Yard", "General"];
const SHEEN_SUGGESTIONS = ["Flat", "Matte", "Eggshell", "Eg-Shel", "Satin", "Semi-gloss", "Gloss"];

const state = {
  settings: { monthlyTarget: 225, theme: "system" },
  projects: [],
  maintenance: [],
  rooms: [],
};

const ui = {
  projectStatus: "all",
  projectQuery: "",
  taskFilter: "all",
  taskQuery: "",
  houseQuery: "",
  budgetYear: new Date().getFullYear(),
};

let dialogResolver = null;
let dialogSubmit = null;
let lastSavedId = null;
let toastTimer = 0;

const ICONS = {
  home: '<path d="M4 11.5 12 4l8 7.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 10.8V20h10v-9.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M11 20v-4.5h2V20" fill="currentColor"/>',
  projects: '<path d="M4 7h16M4 12h10M4 17h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M14 16.5 16.2 19 20 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  maintenance: '<path d="M14.5 6.5a4 4 0 0 0-5.6 5.6L4 17l3 3 4.9-4.9a4 4 0 0 0 5.6-5.6l-2.2 2.2-2-2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  house: '<path d="M4 11 12 4l8 7v9H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 20v-6h4v6" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  budget: '<rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 10h18M7 14.5h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
};

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[name] || "";
  return svg;
}

function houseMark() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 32 32");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<rect width="32" height="32" rx="8" fill="#234f43"/><path d="M6.5 14.5 16 6.5l9.5 8" fill="none" stroke="#f3efe6" stroke-width="2" stroke-linejoin="round"/><path d="M9 13.8V25h14V13.8" fill="none" stroke="#f3efe6" stroke-width="2"/><path d="M14.2 25v-6.2h3.6V25" fill="#e7b089"/>';
  return svg;
}

function h(tag, attrs, children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "dataset") Object.assign(node.dataset, value);
      else if (key === "value" && "value" in node) node.value = value;
      else if (typeof value === "boolean") node.setAttribute(key, "");
      else node.setAttribute(key, String(value));
    }
  }
  append(node, children);
  return node;
}

function append(node, children) {
  if (children == null || children === false) return;
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
}

function route() {
  return parseRoute(location.hash);
}

function findProject(id) {
  return state.projects.find((item) => item.id === id);
}
function findTask(id) {
  return state.maintenance.find((item) => item.id === id);
}
function findRoom(id) {
  return state.rooms.find((item) => item.id === id);
}

function upsert(list, item) {
  const index = list.findIndex((entry) => entry.id === item.id);
  if (index === -1) return [item, ...list];
  const next = list.slice();
  next[index] = item;
  return next;
}

function nowStamp() {
  return new Date().toISOString();
}

function toast(message) {
  const node = document.getElementById("toast");
  if (!node) return;
  node.textContent = message;
  node.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node.classList.remove("show"), 2800);
}

function applyTheme(choice) {
  const theme = ["system", "light", "dark"].includes(choice) ? choice : "system";
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.themeSetting = theme;
  try {
    localStorage.setItem("homelog-theme", theme);
  } catch {
    /* Storage can be blocked; the choice still applies for this visit. */
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? "#141311" : "#234f43");
  syncChrome();
}

function syncOffline() {
  const flag = document.getElementById("offline-flag");
  if (flag) flag.hidden = navigator.onLine;
}

function syncChrome() {
  const current = route();
  const key = navKey(current.name);
  const titles = {
    home: "Home Log",
    projects: "Projects · Home Log",
    maintenance: "Maintenance · Home Log",
    house: "House · Home Log",
    budget: "Budget · Home Log",
    data: "Data · Home Log",
  };
  document.title = titles[key] || "Home Log";
  for (const link of document.querySelectorAll("[data-nav]")) {
    if (link.dataset.nav === key) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const today = todayISO();
  const due = state.maintenance.filter((task) => {
    const status = dueInfo(task, today).status;
    return status === "overdue" || status === "due";
  }).length;
  for (const badge of document.querySelectorAll("[data-due-count]")) {
    badge.hidden = due === 0;
    badge.textContent = String(due);
  }
  const labels = { system: "Auto", light: "Light", dark: "Dark" };
  const choice = state.settings?.theme || "system";
  const cycle = document.getElementById("theme-cycle");
  if (cycle) {
    cycle.textContent = labels[choice] || "Auto";
    cycle.setAttribute("aria-label", `Theme ${labels[choice] || "Auto"}. Change theme.`);
  }
  for (const button of document.querySelectorAll("[data-theme-choice]")) {
    button.setAttribute("aria-pressed", String(button.dataset.themeChoice === choice));
  }
}

async function persistSettings(settings) {
  const result = normalizeSettings(settings);
  if (!result.ok) return result.errors[0];
  await db.saveSettings(result.value);
  state.settings = result.value;
  return null;
}

async function setTheme(theme) {
  try {
    const error = await persistSettings({ ...state.settings, theme });
    if (error) {
      toast(error);
      return;
    }
    applyTheme(state.settings.theme);
    if (route().name === "data") render();
  } catch (error) {
    console.error(error);
    toast("Couldn't save the theme.");
  }
}

async function persistProject(project) {
  const result = normalizeProject({ ...project, updatedAt: nowStamp() });
  if (!result.ok) return result.errors[0];
  await db.put("projects", result.value);
  state.projects = upsert(state.projects, result.value);
  lastSavedId = result.value.id;
  return null;
}

async function persistTask(task) {
  const result = normalizeTask({ ...task, updatedAt: nowStamp() });
  if (!result.ok) return result.errors[0];
  await db.put("maintenance", result.value);
  state.maintenance = upsert(state.maintenance, result.value);
  lastSavedId = result.value.id;
  return null;
}

async function persistRoom(room) {
  const result = normalizeRoom({ ...room, updatedAt: nowStamp() });
  if (!result.ok) return result.errors[0];
  await db.put("rooms", result.value);
  state.rooms = upsert(state.rooms, result.value);
  lastSavedId = result.value.id;
  return null;
}

function render() {
  const view = document.getElementById("view");
  try {
    view.replaceChildren(renderView());
  } catch (error) {
    console.error(error);
    view.replaceChildren(h("p", { class: "form-error" }, "This page couldn't be drawn."));
  }
  syncChrome();
}

function renderKeepingScroll() {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
}

function renderView() {
  const current = route();
  const today = todayISO();
  switch (current.name) {
    case "projects": return viewProjects();
    case "project": return viewProject(current.id);
    case "maintenance": return viewMaintenance(today);
    case "task": return viewTask(current.id, today);
    case "house": return viewHouse();
    case "room": return viewRoom(current.id);
    case "budget": return viewBudget(today);
    case "data": return viewData();
    default: return viewHome(today);
  }
}

function pageHead(kicker, title, lede, actions) {
  return h("header", { class: "page-head" }, [
    kicker ? h("p", { class: "kicker" }, kicker) : null,
    h("div", { class: "page-title-row" }, [h("h1", {}, title), actions || null]),
    lede ? h("p", { class: "lede" }, lede) : null,
  ]);
}

function emptyState(title, copy, actions) {
  return h("div", { class: "empty" }, [
    h("h2", {}, title),
    copy ? h("p", { class: "meta" }, copy) : null,
    actions || null,
  ]);
}

function stat(value, label, extra) {
  return h("article", { class: `stat${extra ? ` ${extra}` : ""}` }, [
    h("b", { class: "stat-value" }, value),
    h("span", { class: "stat-label" }, label),
  ]);
}

function pill(kind, text) {
  return h("span", { class: `pill pill-${kind}` }, text);
}

function progressBar(ratio) {
  const fill = h("span");
  fill.style.width = `${Math.max(0, Math.min(100, Math.round((ratio || 0) * 100)))}%`;
  return h("span", { class: "progress" }, fill);
}

function budgetLine(rollup) {
  if (rollup.budget == null) return `Spent ${formatMoney(rollup.actual)}`;
  return `${formatMoney(rollup.actual)} of ${formatMoney(rollup.budget)} · ${remainingLabel(rollup.remaining)}`;
}

function projectCard(project) {
  const rollup = projectRollup(project);
  return h("article", { class: "card" }, [
    h("a", { class: "card-main", href: `#/projects/${encodeURIComponent(project.id)}` }, [
      h("div", { class: "card-top" }, [
        h("h2", {}, project.name),
        pill(project.status, statusLabel(project.status)),
      ]),
      h("p", { class: "meta" }, `${project.room || "No room"} · ${progressLabel(rollup)}`),
      rollup.stepsTotal ? progressBar(rollup.progress) : null,
      h("p", { class: rollup.over ? "money money-over" : "money" }, budgetLine(rollup)),
    ]),
  ]);
}

function taskCard(task, today) {
  const due = dueInfo(task, today);
  return h("article", { class: `card has-action${due.status === "overdue" ? " is-overdue" : ""}` }, [
    h("a", { class: "card-main", href: `#/maintenance/${encodeURIComponent(task.id)}` }, [
      h("div", { class: "card-top" }, [
        h("h2", {}, task.name),
        pill(due.status, due.label),
      ]),
      h("p", { class: "meta" }, `${task.area} · ${formatInterval(task.intervalCount, task.intervalUnit)}`),
    ]),
    h("div", { class: "card-actions" }, [
      h("button", {
        type: "button",
        class: "btn btn-small",
        dataset: { action: "complete-task", id: task.id },
      }, "Log done"),
    ]),
  ]);
}

function roomCard(room) {
  const paint = room.paints[0];
  const summary = [paint?.color, paint?.brand, paint?.sheen].filter(Boolean).join(" · ");
  return h("a", { class: "card", href: `#/house/${encodeURIComponent(room.id)}` }, [
    h("h2", {}, room.name),
    h("p", { class: "meta" }, `${room.paints.length} paint${room.paints.length === 1 ? "" : "s"} · ${room.appliances.length} appliance${room.appliances.length === 1 ? "" : "s"}`),
    summary ? h("p", {}, summary) : null,
  ]);
}

function filteredProjects() {
  return sortProjects(state.projects).filter((project) => {
    if (ui.projectStatus !== "all" && project.status !== ui.projectStatus) return false;
    return matchesQuery(projectHaystack(project), ui.projectQuery);
  });
}

function filteredTasks(today) {
  return sortTasks(state.maintenance, today).filter((task) => {
    const status = dueInfo(task, today).status;
    if (ui.taskFilter === "attention" && !["overdue", "due", "soon", "unset"].includes(status)) return false;
    if (ui.taskFilter === "later" && status !== "ok") return false;
    return matchesQuery(taskHaystack(task), ui.taskQuery);
  });
}

function filteredRooms() {
  return [...state.rooms].sort((a, b) => a.name.localeCompare(b.name)).filter((room) => matchesQuery(roomHaystack(room), ui.houseQuery));
}

function projectResultNodes() {
  const items = filteredProjects();
  if (items.length) return items.map(projectCard);
  if (ui.projectQuery || ui.projectStatus !== "all") return [emptyState("Nothing matches", "Try a different status or search.")];
  return [emptyState(
    "No projects yet",
    "A backsplash, a shelf, a patch of drywall — start with the room and a budget.",
    h("button", { type: "button", class: "btn btn-primary", dataset: { action: "add-project" } }, "Add project"),
  )];
}

function taskResultNodes(today) {
  const items = filteredTasks(today);
  if (items.length) return items.map((task) => taskCard(task, today));
  if (ui.taskQuery || ui.taskFilter !== "all") return [emptyState("Nothing matches", "Try another filter or search.")];
  return [emptyState(
    "No maintenance yet",
    "Filters, gutters, the water heater, detectors, and caulk are a solid starting set.",
    h("button", { type: "button", class: "btn btn-primary", dataset: { action: "add-starters" } }, "Add starter tasks"),
  )];
}

function roomResultNodes() {
  const items = filteredRooms();
  if (items.length) return items.map(roomCard);
  if (ui.houseQuery) return [emptyState("Nothing matches", "Try a paint name, model, or filter size.")];
  return [emptyState(
    "No rooms yet",
    "Keep paint codes, filter sizes, shutoffs, and who you called with the room they belong to.",
    h("button", { type: "button", class: "btn btn-primary", dataset: { action: "add-room" } }, "Add room"),
  )];
}

function fillResults() {
  const list = document.getElementById("result-list");
  if (!list) return;
  const current = route();
  const today = todayISO();
  let nodes = [];
  if (current.name === "projects") nodes = projectResultNodes();
  else if (current.name === "maintenance") nodes = taskResultNodes(today);
  else if (current.name === "house") nodes = roomResultNodes();
  list.replaceChildren(...nodes);
}

function searchInput(action, value, label) {
  return h("input", {
    type: "search",
    value,
    placeholder: label,
    "aria-label": label,
    autocomplete: "off",
    dataset: { action },
  });
}

function selectBox(action, label, value, options) {
  const select = h("select", { "aria-label": label, dataset: { action } });
  for (const option of options) {
    const node = h("option", { value: option.value }, option.label);
    if (option.value === value) node.selected = true;
    select.append(node);
  }
  return select;
}

function viewHome(today) {
  const attention = sortTasks(state.maintenance, today).filter((task) => {
    const status = dueInfo(task, today).status;
    return status === "overdue" || status === "due" || status === "soon";
  });
  const dueNow = state.maintenance.filter((task) => ["overdue", "due"].includes(dueInfo(task, today).status)).length;
  const underway = sortProjects(state.projects).filter((project) => project.status === "in_progress");
  const month = today.slice(0, 7);
  const monthMaint = sumMaintenanceSpend(state.maintenance, { month });
  const monthProject = sumProjectSpend(state.projects, { month });
  return h("section", { class: "page" }, [
    pageHead(formatLongDate(today), "Home Log", "Projects, upkeep, and the notes that belong with the house."),
    h("div", { class: "stats cols-3" }, [
      stat(String(dueNow), dueNow === 1 ? "task due now" : "tasks due now"),
      stat(String(underway.length), underway.length === 1 ? "project underway" : "projects underway"),
      stat(formatMoney(monthMaint), `of ${formatMoney(state.settings.monthlyTarget)} this month`),
    ]),
    h("p", { class: "meta" }, `This month · ${formatMoney(monthMaint)} maintenance · ${formatMoney(monthProject)} projects`),
    h("section", { class: "stack" }, [
      h("div", { class: "block-head" }, [
        h("h2", {}, "Needs attention"),
        attention.length > 6 ? h("a", { href: "#/maintenance" }, "See all") : null,
      ]),
      attention.length
        ? h("div", { class: "stack" }, attention.slice(0, 6).map((task) => taskCard(task, today)))
        : emptyState("Nothing due soon", "Recurring jobs show up here when the next date is close.", h("a", { class: "btn", href: "#/maintenance" }, "Open maintenance")),
    ]),
    h("section", { class: "stack" }, [
      h("div", { class: "block-head" }, [h("h2", {}, "Underway")]),
      underway.length
        ? h("div", { class: "stack" }, underway.slice(0, 4).map(projectCard))
        : emptyState("No project in progress", "Track a renovation from the first idea through the last receipt.", h("button", { type: "button", class: "btn btn-primary", dataset: { action: "add-project" } }, "Add project")),
    ]),
  ]);
}

function viewProjects() {
  return h("section", { class: "page" }, [
    pageHead(null, "Projects", "Plan the work, check off steps, and keep the budget next to what you actually spent.",
      h("button", { type: "button", class: "btn btn-primary", dataset: { action: "add-project" } }, "Add project")),
    h("div", { class: "toolbar" }, [
      searchInput("filter-projects", ui.projectQuery, "Search projects"),
      selectBox("filter-project-status", "Filter by status", ui.projectStatus, [
        { value: "all", label: "All statuses" },
        ...PROJECT_STATUSES,
      ]),
    ]),
    h("div", { id: "result-list", class: "stack" }, projectResultNodes()),
  ]);
}

function viewProject(id) {
  const project = findProject(id);
  if (!project) return missing("That project isn't on this device.", "#/projects", "Back to projects");
  const rollup = projectRollup(project);
  const materials = project.materials.filter((item) => item.kind !== "tool");
  const tools = project.materials.filter((item) => item.kind === "tool");
  return h("section", { class: "page" }, [
    h("a", { class: "back", href: "#/projects" }, "Projects"),
    pageHead(project.room || "No room", project.name, null, h("div", { class: "button-row" }, [
      h("button", { type: "button", class: "btn", dataset: { action: "edit-project", id } }, "Edit"),
      h("button", { type: "button", class: "btn btn-danger", dataset: { action: "delete-project", id } }, "Delete"),
    ])),
    h("div", { class: "status-row", role: "group", "aria-label": "Project status" }, PROJECT_STATUSES.map((status) => h("button", {
      type: "button",
      class: `pill-btn${project.status === status.value ? " is-on" : ""}`,
      "aria-pressed": project.status === status.value ? "true" : "false",
      dataset: { action: "set-status", id, status: status.value },
    }, status.label))),
    h("div", { class: "stats cols-3" }, [
      stat(formatMoney(rollup.actual), "spent", rollup.over ? "is-over" : ""),
      stat(rollup.budget == null ? "—" : formatMoney(rollup.budget), "budget"),
      stat(
        rollup.budget == null ? formatMoney(rollup.estimate) : formatMoney(Math.abs(rollup.remaining || 0)),
        rollup.budget == null ? "materials estimate" : (rollup.over ? "over budget" : "remaining"),
        rollup.over ? "is-over" : "",
      ),
    ]),
    project.notes ? h("p", { class: "notes" }, project.notes) : null,
    block("Steps", progressLabel(rollup), [
      project.steps.length
        ? h("ul", { class: "checklist" }, project.steps.map((step) => stepRow(project, step)))
        : h("p", { class: "meta" }, "Break the job into steps you can check off."),
      h("form", { class: "inline-form step", dataset: { action: "add-step", id }, autocomplete: "off" }, [
        h("input", { name: "text", type: "text", placeholder: "Add a step", "aria-label": "New step", required: true, maxlength: "300" }),
        h("button", { class: "btn", type: "submit" }, "Add"),
      ]),
    ]),
    block("Materials", materials.length ? formatMoney(sumMoney(materials.map((item) => item.estimated))) : null, [
      lineItems(project, materials, "No materials yet."),
      materialForm(id, "material"),
    ]),
    block("Tools", tools.length ? formatMoney(sumMoney(tools.map((item) => item.estimated))) : null, [
      lineItems(project, tools, "No tools yet."),
      materialForm(id, "tool"),
    ]),
    block("Expenses", formatMoney(rollup.actual), [
      expenseTable(project),
      h("form", { class: "inline-form expense", dataset: { action: "add-expense", id }, autocomplete: "off" }, [
        h("input", { name: "date", type: "date", value: todayISO(), required: true, "aria-label": "Expense date" }),
        h("input", { name: "description", type: "text", placeholder: "What was it?", "aria-label": "Description", maxlength: "500" }),
        categorySelect("material"),
        h("input", { name: "amount", type: "number", min: "0", step: "0.01", inputmode: "decimal", placeholder: "0.00", "aria-label": "Amount", required: true }),
        h("button", { class: "btn", type: "submit" }, "Add expense"),
      ]),
    ]),
  ]);
}

function stepRow(project, step) {
  return h("li", { class: step.done ? "is-done" : "" }, [
    h("input", {
      type: "checkbox",
      checked: step.done,
      "aria-label": `Done: ${step.text}`,
      dataset: { action: "toggle-step", project: project.id, step: step.id },
    }),
    h("input", {
      type: "text",
      value: step.text,
      "aria-label": "Step",
      maxlength: "300",
      dataset: { action: "edit-step", project: project.id, step: step.id },
    }),
    h("button", {
      type: "button",
      class: "icon-x",
      "aria-label": `Remove step ${step.text}`,
      dataset: { action: "delete-step", id: project.id, item: step.id },
    }, "Remove"),
  ]);
}

function materialForm(projectId, kind) {
  return h("form", { class: "inline-form material", dataset: { action: "add-material", id: projectId }, autocomplete: "off" }, [
    h("input", { type: "hidden", name: "kind", value: kind }),
    h("input", { name: "name", type: "text", required: true, maxlength: "200", placeholder: kind === "tool" ? "Tool" : "Material", "aria-label": kind === "tool" ? "Tool" : "Material" }),
    h("input", { name: "qty", type: "text", maxlength: "40", placeholder: "Qty", "aria-label": "Quantity" }),
    h("input", { name: "unit", type: "text", maxlength: "40", placeholder: "Unit", "aria-label": "Unit" }),
    h("input", { name: "estimated", type: "number", min: "0", step: "0.01", inputmode: "decimal", placeholder: "Est. $", "aria-label": "Estimated cost" }),
    h("button", { class: "btn", type: "submit" }, "Add"),
  ]);
}

function lineItems(project, items, emptyCopy) {
  if (!items.length) return h("p", { class: "meta" }, emptyCopy);
  return h("ul", { class: "lines" }, items.map((item) => h("li", {}, [
    h("div", {}, [
      h("strong", {}, item.name),
      h("p", { class: "meta" }, [item.qty, item.unit].filter(Boolean).join(" ")),
    ]),
    h("div", { class: "line-end" }, [
      item.estimated == null ? null : h("span", { class: "money" }, formatMoney(item.estimated)),
      h("button", { type: "button", class: "btn btn-small", dataset: { action: "edit-material", id: project.id, item: item.id } }, "Edit"),
      h("button", { type: "button", class: "icon-x", "aria-label": `Remove ${item.name}`, dataset: { action: "delete-material", id: project.id, item: item.id } }, "Remove"),
    ]),
  ])));
}

function categorySelect(selected) {
  const select = h("select", { name: "category", "aria-label": "Category" });
  for (const category of EXPENSE_CATEGORIES) {
    const option = h("option", { value: category.value }, category.label);
    if (category.value === selected) option.selected = true;
    select.append(option);
  }
  return select;
}

function expenseTable(project) {
  if (!project.expenses.length) return h("p", { class: "meta" }, "No expenses yet. Budget versus actual uses this log.");
  const rows = [...project.expenses].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return h("div", { class: "table-wrap" }, [
    h("table", {}, [
      h("thead", {}, h("tr", {}, ["Date", "Description", "Category", "Amount", ""].map((label) => h("th", {}, label)))),
      h("tbody", {}, rows.map((expense) => h("tr", {}, [
        h("td", {}, formatDisplayDate(expense.date)),
        h("td", {}, expense.description || "—"),
        h("td", {}, categoryLabel(expense.category)),
        h("td", { class: "num" }, formatMoney(expense.amount)),
        h("td", {}, h("div", { class: "line-end" }, [
          h("button", { type: "button", class: "btn btn-small", dataset: { action: "edit-expense", id: project.id, item: expense.id } }, "Edit"),
          h("button", { type: "button", class: "icon-x", "aria-label": "Remove expense", dataset: { action: "delete-expense", id: project.id, item: expense.id } }, "Remove"),
        ])),
      ]))),
    ]),
  ]);
}

function viewMaintenance(today) {
  return h("section", { class: "page" }, [
    pageHead(null, "Maintenance", "Recurring upkeep with a repeat interval, a cost, and the full history of when it was done.",
      h("div", { class: "button-row" }, [
        h("button", { type: "button", class: "btn", dataset: { action: "add-starters" } }, "Add starter tasks"),
        h("button", { type: "button", class: "btn btn-primary", dataset: { action: "add-task" } }, "Add task"),
      ])),
    h("div", { class: "toolbar" }, [
      searchInput("filter-tasks", ui.taskQuery, "Search maintenance"),
      selectBox("filter-task", "Filter maintenance", ui.taskFilter, [
        { value: "all", label: "All tasks" },
        { value: "attention", label: "Needs attention" },
        { value: "later", label: "On schedule" },
      ]),
    ]),
    h("div", { id: "result-list", class: "stack" }, taskResultNodes(today)),
  ]);
}

function viewTask(id, today) {
  const task = findTask(id);
  if (!task) return missing("That task isn't on this device.", "#/maintenance", "Back to maintenance");
  const due = dueInfo(task, today);
  const history = [...task.history].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return h("section", { class: "page" }, [
    h("a", { class: "back", href: "#/maintenance" }, "Maintenance"),
    pageHead(task.area, task.name, null, h("div", { class: "button-row" }, [
      h("button", { type: "button", class: "btn btn-primary", dataset: { action: "complete-task", id } }, "Log done"),
      h("button", { type: "button", class: "btn", dataset: { action: "edit-task", id } }, "Edit"),
      h("button", { type: "button", class: "btn btn-danger", dataset: { action: "delete-task", id } }, "Delete"),
    ])),
    h("div", { class: "card-top" }, [
      pill(due.status, due.label),
      h("span", { class: "meta" }, formatInterval(task.intervalCount, task.intervalUnit)),
    ]),
    h("div", { class: "stats cols-3" }, [
      stat(task.lastCompleted ? formatDisplayDate(task.lastCompleted) : "—", "last done"),
      stat(due.nextDue ? formatDisplayDate(due.nextDue) : "—", "next due"),
      stat(task.typicalCost == null ? "—" : formatMoney(task.typicalCost), "typical cost"),
    ]),
    task.notes ? h("p", { class: "notes" }, task.notes) : null,
    block("History", history.length ? `${history.length} logged` : null, [
      history.length
        ? h("ol", { class: "timeline" }, history.map((entry) => h("li", {}, [
          h("div", {}, [
            h("strong", {}, formatDisplayDate(entry.date)),
            h("span", { class: "money" }, formatMoney(entry.cost)),
          ]),
          entry.notes ? h("p", {}, entry.notes) : null,
          h("button", {
            type: "button",
            class: "icon-x",
            "aria-label": `Remove completion on ${formatDisplayDate(entry.date)}`,
            dataset: { action: "delete-history", id, item: entry.id },
          }, "Remove"),
        ])))
        : h("p", { class: "meta" }, "No completions yet. Logging one sets the next due date."),
    ]),
  ]);
}

function viewHouse() {
  return h("section", { class: "page" }, [
    pageHead(null, "House", "Room-by-room reference for paint, appliances, shutoffs, breakers, and contractors.",
      h("button", { type: "button", class: "btn btn-primary", dataset: { action: "add-room" } }, "Add room")),
    h("div", { class: "toolbar" }, [
      searchInput("filter-rooms", ui.houseQuery, "Search paint, models, filters"),
    ]),
    h("div", { id: "result-list", class: "cards grid-2" }, roomResultNodes()),
  ]);
}

function viewRoom(id) {
  const room = findRoom(id);
  if (!room) return missing("That room isn't on this device.", "#/house", "Back to the house");
  return h("section", { class: "page" }, [
    h("a", { class: "back", href: "#/house" }, "House"),
    pageHead(null, room.name, null, h("div", { class: "button-row" }, [
      h("button", { type: "button", class: "btn", dataset: { action: "edit-room", id } }, "Rename"),
      h("button", { type: "button", class: "btn btn-danger", dataset: { action: "delete-room", id } }, "Delete"),
    ])),
    block("Paint", null, [
      room.paints.length ? h("ul", { class: "lines" }, room.paints.map((paint) => paintRow(room, paint))) : h("p", { class: "meta" }, "No paint recorded."),
      h("button", { type: "button", class: "btn", dataset: { action: "add-paint", id } }, "Add paint"),
    ]),
    block("Appliances", null, [
      room.appliances.length ? h("ul", { class: "lines" }, room.appliances.map((item) => applianceRow(room, item))) : h("p", { class: "meta" }, "No appliances recorded."),
      h("button", { type: "button", class: "btn", dataset: { action: "add-appliance", id } }, "Add appliance"),
    ]),
    h("form", { class: "block form-grid", dataset: { action: "save-room-notes", id }, autocomplete: "off" }, [
      h("div", { class: "block-head" }, [
        h("h2", {}, "Notes for this room"),
        h("button", { class: "btn", type: "submit" }, "Save notes"),
      ]),
      field("Shutoffs", areaInput("shutoffNotes", room.shutoffNotes, "Where the water, gas, or local valves are.")),
      field("Breakers", areaInput("breakerNotes", room.breakerNotes, "Panel, circuit numbers, what they feed.")),
      field("Contractors", areaInput("contractorNotes", room.contractorNotes, "Who you called, and how to reach them.")),
    ]),
  ]);
}

function paintRow(room, paint) {
  const title = [paint.color, paint.brand, paint.sheen].filter(Boolean).join(" · ") || "Paint";
  const detail = [paint.datePainted ? formatDisplayDate(paint.datePainted) : "", paint.notes].filter(Boolean).join(" · ");
  return h("li", {}, [
    h("div", {}, [h("strong", {}, title), detail ? h("p", { class: "meta" }, detail) : null]),
    h("div", { class: "line-end" }, [
      h("button", { type: "button", class: "btn btn-small", dataset: { action: "edit-paint", id: room.id, item: paint.id } }, "Edit"),
      h("button", { type: "button", class: "icon-x", "aria-label": `Remove ${title}`, dataset: { action: "delete-paint", id: room.id, item: paint.id } }, "Remove"),
    ]),
  ]);
}

function applianceRow(room, item) {
  const title = item.name || item.model || "Appliance";
  const detail = [item.brand, item.model, item.filterSize ? `Filter ${item.filterSize}` : "", item.notes].filter(Boolean).join(" · ");
  return h("li", {}, [
    h("div", {}, [h("strong", {}, title), detail ? h("p", { class: "meta" }, detail) : null]),
    h("div", { class: "line-end" }, [
      h("button", { type: "button", class: "btn btn-small", dataset: { action: "edit-appliance", id: room.id, item: item.id } }, "Edit"),
      h("button", { type: "button", class: "icon-x", "aria-label": `Remove ${title}`, dataset: { action: "delete-appliance", id: room.id, item: item.id } }, "Remove"),
    ]),
  ]);
}

function viewBudget(today) {
  const year = ui.budgetYear;
  const summary = summarizeSpend(state.projects, state.maintenance, year, today, state.settings.monthlyTarget);
  const remaining = summary.fundRemaining;
  const max = Math.max(summary.monthlyTarget, ...summary.months.map((row) => row.total), 1);
  return h("section", { class: "page" }, [
    pageHead(null, "Budget", `Setting aside ${formatMoney(summary.monthlyTarget)} each month for maintenance. Project spend is tracked beside it, not taken out of that set-aside.`),
    h("div", { class: "year-switch" }, [
      h("button", { type: "button", class: "btn", "aria-label": "Previous year", dataset: { action: "budget-year", delta: "-1" } }, "Previous"),
      h("strong", {}, String(year)),
      h("button", { type: "button", class: "btn", "aria-label": "Next year", dataset: { action: "budget-year", delta: "1" } }, "Next"),
    ]),
    summary.monthsInTarget === 0 ? h("p", { class: "meta" }, "This year hasn't started, so nothing is set aside yet.") : null,
    h("div", { class: "stats cols-4" }, [
      stat(formatMoney(summary.setAside), summary.monthsInTarget ? `set aside · ${summary.monthsInTarget} mo` : "set aside"),
      stat(formatMoney(summary.totals.maintenance), "maintenance spent"),
      stat(formatMoney(Math.abs(remaining)), remaining < -0.004 ? "over set-aside" : "left of set-aside", remaining < -0.004 ? "is-over" : "is-ok"),
      stat(formatMoney(summary.totals.project), "project spent"),
    ]),
    h("form", { class: "target-form", dataset: { action: "save-target" }, autocomplete: "off" }, [
      field("Monthly maintenance set-aside", h("input", {
        name: "monthlyTarget",
        type: "number",
        min: "0",
        max: "1000000",
        step: "0.01",
        inputmode: "decimal",
        required: true,
        value: String(state.settings.monthlyTarget),
      })),
      h("button", { class: "btn", type: "submit" }, "Save target"),
    ]),
    block("By month", null, [
      h("div", { class: "legend" }, [
        h("span", { class: "swatch" }, "Maintenance"),
        h("span", { class: "swatch proj" }, "Projects"),
      ]),
      h("div", { class: "chart", role: "img", "aria-label": `Monthly maintenance and project spend in ${year}` }, summary.months.map((row) => {
        const track = h("div", { class: "bar-track" });
        const maint = h("span", { class: "bar-maint" });
        const proj = h("span", { class: "bar-proj" });
        maint.style.height = `${(row.maintenance / max) * 100}%`;
        proj.style.height = `${(row.project / max) * 100}%`;
        track.append(maint, proj);
        return h("div", { class: "bar-col" }, [track, h("span", { class: "bar-label" }, monthLabel(row.month))]);
      })),
      spendTable(summary),
      h("p", { class: "meta" }, "Each month is compared with the monthly set-aside. The year total compares maintenance dated in the year with the set-aside accrued through the current month."),
    ]),
  ]);
}

function spendTable(summary) {
  return h("div", { class: "table-wrap" }, [
    h("table", {}, [
      h("caption", { class: "meta" }, `${summary.year} spending`),
      h("thead", {}, h("tr", {}, ["Month", "Maintenance", "Projects", "Total", "Vs set-aside"].map((label) => h("th", {}, label)))),
      h("tbody", {}, summary.months.map((row) => h("tr", {}, [
        h("th", { scope: "row" }, monthLabel(row.month, { long: true })),
        h("td", { class: "num" }, formatMoney(row.maintenance)),
        h("td", { class: "num" }, formatMoney(row.project)),
        h("td", { class: "num" }, formatMoney(row.total)),
        h("td", { class: "num" }, monthBalanceText(row.monthBalance)),
      ]))),
      h("tfoot", {}, h("tr", {}, [
        h("th", { scope: "row" }, "Year"),
        h("td", { class: "num" }, formatMoney(summary.totals.maintenance)),
        h("td", { class: "num" }, formatMoney(summary.totals.project)),
        h("td", { class: "num" }, formatMoney(summary.totals.total)),
        h("td", { class: "num" }, fundLabel(summary.fundRemaining)),
      ])),
    ]),
  ]);
}

function monthBalanceText(balance) {
  if (balance > 0.004) return `${formatMoney(balance)} left`;
  if (balance < -0.004) return `${formatMoney(Math.abs(balance))} over`;
  return "Even";
}

function viewData() {
  return h("section", { class: "page" }, [
    pageHead(null, "Data", "The log lives in this browser. Export a backup before you clear the device or move to another one."),
    h("p", { class: "meta" }, `${state.projects.length} projects · ${state.maintenance.length} maintenance tasks · ${state.rooms.length} rooms`),
    block("Theme", null, [
      h("div", { class: "theme-switch", role: "group", "aria-label": "Theme" }, [
        themeButton("system", "System"),
        themeButton("light", "Light"),
        themeButton("dark", "Dark"),
      ]),
      h("p", { class: "meta" }, "System follows this device. The header control cycles the same three choices."),
    ]),
    block("Backup", null, [
      h("div", { class: "button-row" }, [
        h("button", { type: "button", class: "btn btn-primary", dataset: { action: "export-json" } }, "Export JSON"),
        h("button", { type: "button", class: "btn", dataset: { action: "import-json" } }, "Import JSON"),
        h("button", { type: "button", class: "btn", dataset: { action: "export-csv" } }, "Export spending CSV"),
      ]),
      h("p", { class: "meta" }, "JSON is the full backup. CSV lists project expenses and maintenance completions. Nothing is sent to a server."),
    ]),
    h("div", { class: "danger-zone" }, [
      h("div", {}, [
        h("strong", {}, "Erase this device"),
        h("p", { class: "meta" }, "Removes projects, maintenance, and house specs. The set-aside and theme stay."),
      ]),
      h("button", { type: "button", class: "btn btn-danger", dataset: { action: "erase-all" } }, "Erase everything"),
    ]),
    h("p", { class: "meta" }, "Add Home Log to your home screen from the browser menu. After the first open it works offline, with no tracking."),
  ]);
}

function themeButton(choice, label) {
  return h("button", {
    type: "button",
    class: "theme-btn",
    "aria-pressed": state.settings.theme === choice ? "true" : "false",
    dataset: { themeChoice: choice },
  }, label);
}

function missing(message, href, label) {
  return h("section", { class: "page" }, [
    emptyState("Not in the log", message, h("a", { class: "btn", href }, label)),
  ]);
}

function block(title, aside, children) {
  return h("section", { class: "block" }, [
    h("div", { class: "block-head" }, [
      h("h2", {}, title),
      aside ? h("span", { class: "meta" }, aside) : null,
    ]),
    ...children,
  ]);
}

function field(label, control) {
  return h("label", { class: "field" }, [h("span", {}, label), control]);
}

function textInput(name, value, opts = {}) {
  return h("input", {
    name,
    type: opts.type || "text",
    value: value ?? "",
    required: Boolean(opts.required),
    maxlength: opts.maxlength,
    min: opts.min,
    max: opts.max,
    step: opts.step,
    placeholder: opts.placeholder,
    inputmode: opts.inputmode,
    list: opts.list,
    autocomplete: "off",
  });
}

function areaInput(name, value, placeholder) {
  const area = h("textarea", { name, rows: "4", maxlength: "20000", placeholder });
  area.value = value || "";
  return area;
}

function selectInput(name, value, options) {
  const select = h("select", { name });
  for (const option of options) {
    const node = h("option", { value: option.value }, option.label);
    if (option.value === value) node.selected = true;
    select.append(node);
  }
  return select;
}

function dataList(id, values) {
  const list = h("datalist", { id });
  for (const value of values) {
    if (value) list.append(h("option", { value }));
  }
  return list;
}

function roomNames() {
  return [...new Set([...ROOM_SUGGESTIONS, ...state.projects.map((project) => project.room), ...state.rooms.map((room) => room.name)].filter(Boolean))];
}

function bindDialog() {
  const dialog = document.getElementById("dialog");
  const form = document.getElementById("dialog-form");
  document.getElementById("dialog-close").addEventListener("click", () => dialog.close());
  document.getElementById("dialog-cancel").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (!dialogResolver) return;
    const resolve = dialogResolver;
    dialogResolver = null;
    dialogSubmit = null;
    resolve(false);
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!dialogSubmit) return;
    const error = document.getElementById("dialog-error");
    const submit = document.getElementById("dialog-submit");
    error.textContent = "";
    submit.disabled = true;
    try {
      const problem = await dialogSubmit(new FormData(form));
      if (problem) {
        error.textContent = problem;
        return;
      }
      const resolve = dialogResolver;
      dialogResolver = null;
      dialogSubmit = null;
      dialog.close();
      resolve?.(true);
    } catch (err) {
      console.error(err);
      error.textContent = "Couldn't save that.";
    } finally {
      submit.disabled = false;
    }
  });
}

function openDialog({ title, body, submitLabel, danger, onSubmit }) {
  const dialog = document.getElementById("dialog");
  if (dialog.open) dialog.close();
  document.getElementById("dialog-title").textContent = title;
  document.getElementById("dialog-error").textContent = "";
  document.getElementById("dialog-body").replaceChildren(body);
  const submit = document.getElementById("dialog-submit");
  submit.textContent = submitLabel || "Save";
  submit.className = danger ? "btn btn-danger" : "btn btn-primary";
  dialogSubmit = onSubmit;
  return new Promise((resolve) => {
    dialogResolver = resolve;
    dialog.showModal();
    const fieldNode = dialog.querySelector("#dialog-body input:not([type=hidden]), #dialog-body select, #dialog-body textarea");
    (fieldNode || submit).focus();
  });
}

function confirmBox({ title, message, confirmLabel, danger }) {
  return openDialog({
    title,
    body: h("p", { class: "confirm-copy" }, message),
    submitLabel: confirmLabel || "Confirm",
    danger,
    onSubmit: async () => null,
  });
}

async function editProject(existing) {
  const saved = await openDialog({
    title: existing ? "Edit project" : "Add project",
    submitLabel: existing ? "Save" : "Add project",
    body: h("div", { class: "form-grid" }, [
      field("Name", textInput("name", existing?.name || "", { required: true, maxlength: "200" })),
      field("Room", textInput("room", existing?.room || "", { maxlength: "80", list: "room-options", placeholder: "Kitchen" })),
      dataList("room-options", roomNames()),
      field("Status", selectInput("status", existing?.status || "idea", PROJECT_STATUSES)),
      field("Budget", textInput("budget", existing?.budget ?? "", { type: "number", min: "0", step: "0.01", inputmode: "decimal", placeholder: "Optional" })),
      field("Notes", areaInput("notes", existing?.notes || "", "Anything the future you will wish was written down.")),
    ]),
    onSubmit: (fd) => persistProject({
      ...(existing || {}),
      name: fd.get("name"),
      room: fd.get("room"),
      status: fd.get("status"),
      budget: fd.get("budget"),
      notes: fd.get("notes"),
      createdAt: existing?.createdAt,
    }),
  });
  if (!saved) return;
  toast(existing ? "Project saved." : "Project added.");
  if (!existing && lastSavedId) location.hash = `#/projects/${encodeURIComponent(lastSavedId)}`;
  else renderKeepingScroll();
}

async function editTask(existing) {
  const saved = await openDialog({
    title: existing ? "Edit task" : "Add maintenance",
    submitLabel: existing ? "Save" : "Add task",
    body: h("div", { class: "form-grid" }, [
      field("Name", textInput("name", existing?.name || "", { required: true, maxlength: "200", placeholder: "HVAC filter" })),
      field("Area", textInput("area", existing?.area || "", { maxlength: "40", list: "area-options", placeholder: "HVAC" })),
      dataList("area-options", AREA_SUGGESTIONS),
      field("Repeat every", textInput("intervalCount", existing?.intervalCount ?? 3, { type: "number", min: "1", max: "3650", step: "1", required: true })),
      field("Interval", selectInput("intervalUnit", existing?.intervalUnit || "months", INTERVAL_UNITS)),
      field("Typical cost", textInput("typicalCost", existing?.typicalCost ?? "", { type: "number", min: "0", step: "0.01", inputmode: "decimal", placeholder: "Optional" })),
      field("Notes", areaInput("notes", existing?.notes || "", "Filter size, shutoff quirk, or which ladder you need.")),
    ]),
    onSubmit: (fd) => persistTask({
      ...(existing || {}),
      name: fd.get("name"),
      area: fd.get("area"),
      intervalCount: fd.get("intervalCount"),
      intervalUnit: fd.get("intervalUnit"),
      typicalCost: fd.get("typicalCost"),
      notes: fd.get("notes"),
      createdAt: existing?.createdAt,
    }),
  });
  if (!saved) return;
  toast(existing ? "Task saved." : "Task added.");
  if (!existing && lastSavedId) location.hash = `#/maintenance/${encodeURIComponent(lastSavedId)}`;
  else renderKeepingScroll();
}

async function logCompletion(task) {
  const saved = await openDialog({
    title: `Log ${task.name}`,
    submitLabel: "Save completion",
    body: h("div", { class: "form-grid" }, [
      field("Date", textInput("date", todayISO(), { type: "date", required: true })),
      field("Cost", textInput("cost", task.typicalCost ?? "", { type: "number", min: "0", step: "0.01", inputmode: "decimal", required: true, placeholder: "0.00" })),
      field("Notes", areaInput("notes", "", "What you used, or anything that changed.")),
    ]),
    onSubmit: async (fd) => {
      const current = findTask(task.id);
      if (!current) return "That task is gone.";
      const result = completeTask(current, {
        date: fd.get("date"),
        cost: fd.get("cost"),
        notes: String(fd.get("notes") || ""),
      }, nowStamp());
      if (!result.ok) return result.errors[0];
      await db.put("maintenance", result.value);
      state.maintenance = upsert(state.maintenance, result.value);
      return null;
    },
  });
  if (saved) {
    toast("Completion logged.");
    renderKeepingScroll();
  }
}

async function editMaterial(project, item) {
  const saved = await openDialog({
    title: item.kind === "tool" ? "Edit tool" : "Edit material",
    body: h("div", { class: "form-grid" }, [
      field("Kind", selectInput("kind", item.kind, MATERIAL_KINDS)),
      field("Name", textInput("name", item.name, { required: true, maxlength: "200" })),
      field("Quantity", textInput("qty", item.qty, { maxlength: "40" })),
      field("Unit", textInput("unit", item.unit, { maxlength: "40" })),
      field("Estimated cost", textInput("estimated", item.estimated ?? "", { type: "number", min: "0", step: "0.01", inputmode: "decimal" })),
    ]),
    onSubmit: (fd) => persistProject({
      ...findProject(project.id),
      materials: findProject(project.id).materials.map((entry) => entry.id === item.id ? {
        ...entry,
        kind: fd.get("kind"),
        name: fd.get("name"),
        qty: fd.get("qty"),
        unit: fd.get("unit"),
        estimated: fd.get("estimated"),
      } : entry),
    }),
  });
  if (saved) renderKeepingScroll();
}

async function editExpense(project, expense) {
  const saved = await openDialog({
    title: "Edit expense",
    body: h("div", { class: "form-grid" }, [
      field("Date", textInput("date", expense.date, { type: "date", required: true })),
      field("Description", textInput("description", expense.description, { maxlength: "500" })),
      field("Category", selectInput("category", expense.category, EXPENSE_CATEGORIES)),
      field("Amount", textInput("amount", expense.amount, { type: "number", min: "0", step: "0.01", inputmode: "decimal", required: true })),
    ]),
    onSubmit: (fd) => persistProject({
      ...findProject(project.id),
      expenses: findProject(project.id).expenses.map((entry) => entry.id === expense.id ? {
        ...entry,
        date: fd.get("date"),
        description: fd.get("description"),
        category: fd.get("category"),
        amount: fd.get("amount"),
      } : entry),
    }),
  });
  if (saved) renderKeepingScroll();
}

async function editPaint(room, paint) {
  const saved = await openDialog({
    title: paint ? "Edit paint" : "Add paint",
    submitLabel: paint ? "Save" : "Add paint",
    body: h("div", { class: "form-grid" }, [
      field("Color", textInput("color", paint?.color || "", { maxlength: "120", placeholder: "Agreeable Gray" })),
      field("Brand", textInput("brand", paint?.brand || "", { maxlength: "120", placeholder: "Sherwin-Williams" })),
      field("Sheen", textInput("sheen", paint?.sheen || "", { maxlength: "80", list: "sheen-options", placeholder: "Eg-Shel" })),
      dataList("sheen-options", SHEEN_SUGGESTIONS),
      field("Date painted", textInput("datePainted", paint?.datePainted || "", { type: "date" })),
      field("Notes", areaInput("notes", paint?.notes || "", "Finish formula, or which wall is the accent.")),
    ]),
    onSubmit: (fd) => {
      const next = {
        ...(paint || {}),
        color: fd.get("color"),
        brand: fd.get("brand"),
        sheen: fd.get("sheen"),
        datePainted: fd.get("datePainted"),
        notes: fd.get("notes"),
      };
      const paints = paint
        ? findRoom(room.id).paints.map((entry) => entry.id === paint.id ? next : entry)
        : [...findRoom(room.id).paints, next];
      return persistRoom({ ...findRoom(room.id), paints });
    },
  });
  if (saved) renderKeepingScroll();
}

async function editAppliance(room, item) {
  const saved = await openDialog({
    title: item ? "Edit appliance" : "Add appliance",
    submitLabel: item ? "Save" : "Add appliance",
    body: h("div", { class: "form-grid" }, [
      field("Name", textInput("name", item?.name || "", { maxlength: "120", placeholder: "Furnace" })),
      field("Brand", textInput("brand", item?.brand || "", { maxlength: "120" })),
      field("Model", textInput("model", item?.model || "", { maxlength: "120" })),
      field("Filter size", textInput("filterSize", item?.filterSize || "", { maxlength: "80", placeholder: "16x25x1" })),
      field("Notes", areaInput("notes", item?.notes || "", "Serial, warranty, or where the manual is.")),
    ]),
    onSubmit: (fd) => {
      const next = {
        ...(item || {}),
        name: fd.get("name"),
        brand: fd.get("brand"),
        model: fd.get("model"),
        filterSize: fd.get("filterSize"),
        notes: fd.get("notes"),
      };
      const appliances = item
        ? findRoom(room.id).appliances.map((entry) => entry.id === item.id ? next : entry)
        : [...findRoom(room.id).appliances, next];
      return persistRoom({ ...findRoom(room.id), appliances });
    },
  });
  if (saved) renderKeepingScroll();
}

async function editRoom(existing) {
  const saved = await openDialog({
    title: existing ? "Rename room" : "Add room",
    submitLabel: existing ? "Save" : "Add room",
    body: h("div", { class: "form-grid" }, [
      field("Room", textInput("name", existing?.name || "", { required: true, maxlength: "80", list: "room-options", placeholder: "Kitchen" })),
      dataList("room-options", roomNames()),
    ]),
    onSubmit: (fd) => persistRoom({ ...(existing || {}), name: fd.get("name"), createdAt: existing?.createdAt }),
  });
  if (!saved) return;
  toast(existing ? "Room saved." : "Room added.");
  if (!existing && lastSavedId) location.hash = `#/house/${encodeURIComponent(lastSavedId)}`;
  else renderKeepingScroll();
}

async function runAction(action, button) {
  const id = button.dataset.id;
  if (action === "add-project") return editProject(null);
  if (action === "edit-project") return editProject(findProject(id));
  if (action === "delete-project") return deleteRecord("projects", id, findProject(id), "project", "#/projects");
  if (action === "set-status") {
    const project = findProject(id);
    if (!project || project.status === button.dataset.status) return;
    const error = await persistProject({ ...project, status: button.dataset.status });
    if (error) toast(error);
    else renderKeepingScroll();
    return;
  }
  if (action === "delete-step") return removeChild(findProject(id), "steps", button.dataset.item, persistProject);
  if (action === "delete-material") return removeChild(findProject(id), "materials", button.dataset.item, persistProject);
  if (action === "delete-expense") return removeChild(findProject(id), "expenses", button.dataset.item, persistProject);
  if (action === "edit-material") {
    const project = findProject(id);
    return editMaterial(project, project?.materials.find((item) => item.id === button.dataset.item));
  }
  if (action === "edit-expense") {
    const project = findProject(id);
    return editExpense(project, project?.expenses.find((item) => item.id === button.dataset.item));
  }
  if (action === "add-task") return editTask(null);
  if (action === "edit-task") return editTask(findTask(id));
  if (action === "delete-task") return deleteRecord("maintenance", id, findTask(id), "task", "#/maintenance");
  if (action === "complete-task") {
    const task = findTask(id);
    if (task) return logCompletion(task);
    return;
  }
  if (action === "delete-history") {
    const task = findTask(id);
    if (!task) return;
    const ok = await confirmBox({
      title: "Remove this completion?",
      message: "The next due date is recalculated from the history that remains.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    const error = await persistTask({ ...task, history: task.history.filter((entry) => entry.id !== button.dataset.item) });
    if (error) toast(error);
    else renderKeepingScroll();
    return;
  }
  if (action === "add-starters") {
    const tasks = newStarterTasks(state.maintenance);
    if (!tasks.length) {
      toast("Those starter tasks are already in the log.");
      return;
    }
    for (const task of tasks) await db.put("maintenance", task);
    state.maintenance = [...tasks, ...state.maintenance];
    toast(`Added ${tasks.length} starter ${tasks.length === 1 ? "task" : "tasks"}.`);
    render();
    return;
  }
  if (action === "add-room") return editRoom(null);
  if (action === "edit-room") return editRoom(findRoom(id));
  if (action === "delete-room") return deleteRecord("rooms", id, findRoom(id), "room", "#/house");
  if (action === "add-paint") return editPaint(findRoom(id), null);
  if (action === "edit-paint") {
    const room = findRoom(id);
    return editPaint(room, room?.paints.find((item) => item.id === button.dataset.item));
  }
  if (action === "delete-paint") return removeChild(findRoom(id), "paints", button.dataset.item, persistRoom);
  if (action === "add-appliance") return editAppliance(findRoom(id), null);
  if (action === "edit-appliance") {
    const room = findRoom(id);
    return editAppliance(room, room?.appliances.find((item) => item.id === button.dataset.item));
  }
  if (action === "delete-appliance") return removeChild(findRoom(id), "appliances", button.dataset.item, persistRoom);
  if (action === "budget-year") {
    ui.budgetYear = Math.min(2100, Math.max(1990, ui.budgetYear + Number(button.dataset.delta || 0)));
    renderKeepingScroll();
    return;
  }
  if (action === "export-json") return exportJson();
  if (action === "export-csv") return exportCsv();
  if (action === "import-json") {
    document.getElementById("import-file").click();
    return;
  }
  if (action === "erase-all") return eraseAll();
}

async function removeChild(record, key, itemId, persist) {
  if (!record) return;
  const error = await persist({ ...record, [key]: record[key].filter((item) => item.id !== itemId) });
  if (error) toast(error);
  else renderKeepingScroll();
}

async function deleteRecord(store, id, record, noun, hash) {
  if (!record) return;
  const ok = await confirmBox({
    title: `Delete this ${noun}?`,
    message: `${record.name} will be removed from this device.`,
    confirmLabel: "Delete",
    danger: true,
  });
  if (!ok) return;
  await db.remove(store, id);
  if (store === "projects") state.projects = state.projects.filter((item) => item.id !== id);
  if (store === "maintenance") state.maintenance = state.maintenance.filter((item) => item.id !== id);
  if (store === "rooms") state.rooms = state.rooms.filter((item) => item.id !== id);
  toast("Deleted.");
  const current = route();
  const onDetail = (noun === "project" && current.name === "project") || (noun === "task" && current.name === "task") || (noun === "room" && current.name === "room");
  if (onDetail) location.hash = hash;
  else renderKeepingScroll();
}

async function handleSubmit(form) {
  const action = form.dataset.action;
  const id = form.dataset.id;
  const fd = new FormData(form);
  if (action === "add-step") {
    const project = findProject(id);
    if (!project) return "That project is gone.";
    return persistProject({ ...project, steps: [...project.steps, { text: fd.get("text"), done: false }] });
  }
  if (action === "add-material") {
    const project = findProject(id);
    if (!project) return "That project is gone.";
    return persistProject({
      ...project,
      materials: [...project.materials, {
        kind: fd.get("kind"),
        name: fd.get("name"),
        qty: fd.get("qty"),
        unit: fd.get("unit"),
        estimated: fd.get("estimated"),
      }],
    });
  }
  if (action === "add-expense") {
    const project = findProject(id);
    if (!project) return "That project is gone.";
    return persistProject({
      ...project,
      expenses: [...project.expenses, {
        date: fd.get("date"),
        description: fd.get("description"),
        category: fd.get("category"),
        amount: fd.get("amount"),
      }],
    });
  }
  if (action === "save-room-notes") {
    const room = findRoom(id);
    if (!room) return "That room is gone.";
    const error = await persistRoom({
      ...room,
      shutoffNotes: fd.get("shutoffNotes"),
      breakerNotes: fd.get("breakerNotes"),
      contractorNotes: fd.get("contractorNotes"),
    });
    if (!error) toast("Notes saved.");
    return error;
  }
  if (action === "save-target") {
    const error = await persistSettings({ ...state.settings, monthlyTarget: fd.get("monthlyTarget") });
    if (!error) toast("Monthly set-aside saved.");
    return error;
  }
  return "Couldn't save that.";
}

function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = h("a", { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function exportJson() {
  const backup = toBackup({
    settings: state.settings,
    projects: state.projects,
    maintenance: state.maintenance,
    rooms: state.rooms,
  });
  download(`homelog-backup-${todayISO()}.json`, JSON.stringify(backup, null, 2), "application/json");
  toast("Backup downloaded.");
}

function exportCsv() {
  const csv = spendingCsv(state.projects, state.maintenance);
  download(`homelog-spending-${todayISO()}.csv`, `\uFEFF${csv}\n`, "text/csv");
  toast("Spending CSV downloaded.");
}

async function onImportFile(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;
  let parsed;
  try {
    parsed = parseImport(JSON.parse(await file.text()));
  } catch {
    toast("That file isn't valid JSON.");
    return;
  }
  if (!parsed.ok) {
    await openDialog({
      title: "Can't import that backup",
      submitLabel: "Close",
      body: h("div", {}, [
        h("p", {}, "Nothing was changed. Fix these and try again:"),
        h("ul", { class: "error-list" }, parsed.errors.slice(0, 8).map((item) => h("li", {}, item))),
      ]),
      onSubmit: async () => null,
    });
    return;
  }
  const ok = await confirmBox({
    title: "Replace everything on this device?",
    message: `This backup has ${parsed.data.projects.length} projects, ${parsed.data.maintenance.length} maintenance tasks, and ${parsed.data.rooms.length} rooms. The log on this device will be replaced.`,
    confirmLabel: "Replace data",
    danger: true,
  });
  if (!ok) return;
  await db.replaceAll(parsed.data);
  state.settings = parsed.data.settings;
  state.projects = parsed.data.projects;
  state.maintenance = parsed.data.maintenance;
  state.rooms = parsed.data.rooms;
  applyTheme(state.settings.theme);
  toast("Backup restored.");
  location.hash = "#/";
  render();
}

async function eraseAll() {
  const ok = await confirmBox({
    title: "Erase all data?",
    message: "Projects, maintenance history, and house specs on this device will be deleted. The monthly set-aside and theme stay.",
    confirmLabel: "Erase everything",
    danger: true,
  });
  if (!ok) return;
  await db.replaceAll({
    settings: state.settings,
    projects: [],
    maintenance: [],
    rooms: [],
  });
  state.projects = [];
  state.maintenance = [];
  state.rooms = [];
  toast("Data erased.");
  render();
}

function buildShell() {
  const nav = () => [
    ["home", "#/", "Home", "home"],
    ["projects", "#/projects", "Projects", "projects"],
    ["maintenance", "#/maintenance", "Upkeep", "maintenance"],
    ["house", "#/house", "House", "house"],
    ["budget", "#/budget", "Budget", "budget"],
  ].map(([key, href, label, iconName]) => h("a", { href, dataset: { nav: key } }, [
    icon(iconName),
    h("span", {}, label),
    key === "maintenance" ? h("span", { class: "count", hidden: true, dataset: { dueCount: "yes" } }, "") : null,
  ]));

  document.getElementById("app").replaceChildren(h("div", { class: "app" }, [
    h("a", { class: "skip", href: "#main" }, "Skip to content"),
    h("header", { class: "topbar" }, [
      h("a", { class: "brand", href: "#/" }, [houseMark(), h("span", { class: "brand-name" }, "Home Log")]),
      h("div", { class: "top-actions" }, [
        h("p", { id: "offline-flag", class: "offline-flag", hidden: true }, "Offline"),
        h("button", { type: "button", class: "btn btn-small", id: "theme-cycle" }, "Auto"),
        h("a", { class: "btn btn-small", href: "#/data" }, "Data"),
      ]),
    ]),
    h("div", { class: "frame" }, [
      h("nav", { class: "rail", "aria-label": "Primary" }, nav()),
      h("main", { id: "main", class: "main", tabindex: "-1" }, [h("div", { id: "view" })]),
    ]),
    h("nav", { class: "tabbar", "aria-label": "Primary" }, nav()),
    h("dialog", { id: "dialog", "aria-labelledby": "dialog-title" }, [
      h("form", { id: "dialog-form" }, [
        h("header", { class: "dialog-head" }, [
          h("h2", { id: "dialog-title" }, "Edit"),
          h("button", { type: "button", class: "btn btn-small", id: "dialog-close" }, "Close"),
        ]),
        h("p", { id: "dialog-error", class: "form-error", role: "alert" }),
        h("div", { id: "dialog-body" }),
        h("footer", { class: "dialog-foot" }, [
          h("button", { type: "button", class: "btn", id: "dialog-cancel" }, "Cancel"),
          h("button", { type: "submit", class: "btn btn-primary", id: "dialog-submit" }, "Save"),
        ]),
      ]),
    ]),
    h("div", { id: "toast", class: "toast", role: "status", "aria-live": "polite" }),
    h("input", { id: "import-file", type: "file", accept: "application/json,.json", hidden: true }),
  ]));

  const view = document.getElementById("view");
  view.addEventListener("click", onViewClick);
  view.addEventListener("submit", onViewSubmit);
  view.addEventListener("change", onViewChange);
  view.addEventListener("input", onViewInput);
  view.addEventListener("focusout", onViewFocusOut);
  document.getElementById("theme-cycle").addEventListener("click", () => {
    const order = ["system", "light", "dark"];
    const current = state.settings.theme || "system";
    const next = order[(order.indexOf(current) + 1) % order.length];
    setTheme(next);
  });
  document.getElementById("import-file").addEventListener("change", onImportFile);
  bindDialog();
}

async function onViewClick(event) {
  const theme = event.target.closest("[data-theme-choice]");
  if (theme) {
    await setTheme(theme.dataset.themeChoice);
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button || !document.getElementById("view").contains(button)) return;
  try {
    await runAction(button.dataset.action, button);
  } catch (error) {
    console.error(error);
    toast("Couldn't update the log.");
  }
}

async function onViewSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const submit = form.querySelector("[type=submit]");
  if (submit) submit.disabled = true;
  try {
    const error = await handleSubmit(form);
    if (error) toast(error);
    else renderKeepingScroll();
  } catch (error) {
    console.error(error);
    toast("Couldn't save that.");
  } finally {
    if (submit?.isConnected) submit.disabled = false;
  }
}

async function onViewChange(event) {
  const target = event.target;
  if (target.dataset.action === "toggle-step") {
    const project = findProject(target.dataset.project);
    if (!project) return;
    const steps = project.steps.map((step) => step.id === target.dataset.step ? { ...step, done: target.checked } : step);
    const error = await persistProject({ ...project, steps });
    if (error) toast(error);
    else renderKeepingScroll();
    return;
  }
  if (target.dataset.action === "filter-project-status") {
    ui.projectStatus = target.value;
    fillResults();
  } else if (target.dataset.action === "filter-task") {
    ui.taskFilter = target.value;
    fillResults();
  }
}

function onViewInput(event) {
  const target = event.target;
  if (target.dataset.action === "filter-projects") ui.projectQuery = target.value;
  else if (target.dataset.action === "filter-tasks") ui.taskQuery = target.value;
  else if (target.dataset.action === "filter-rooms") ui.houseQuery = target.value;
  else return;
  fillResults();
}

async function onViewFocusOut(event) {
  const input = event.target;
  if (input.dataset?.action !== "edit-step") return;
  const project = findProject(input.dataset.project);
  const step = project?.steps.find((item) => item.id === input.dataset.step);
  if (!project || !step) return;
  const text = input.value.trim();
  if (text === step.text) return;
  if (!text) {
    input.value = step.text;
    toast("Step text can't be empty.");
    return;
  }
  const error = await persistProject({
    ...project,
    steps: project.steps.map((item) => item.id === step.id ? { ...item, text } : item),
  });
  if (error) toast(error);
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js", { scope: "./" }).then((registration) => {
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          toast("A new version is ready. Reload to use it.");
        }
      });
    });
  }).catch((error) => {
    console.warn("Service worker not registered", error);
  });
}

async function boot() {
  buildShell();
  applyTheme(localStorage.getItem("homelog-theme") || "system");
  try {
    const loaded = await db.loadAll();
    state.settings = loaded.settings;
    state.projects = loaded.projects;
    state.maintenance = loaded.maintenance;
    state.rooms = loaded.rooms;
    applyTheme(state.settings.theme);
  } catch (error) {
    console.error(error);
    document.getElementById("view").replaceChildren(emptyState(
      "Storage unavailable",
      "Home Log keeps its data in this browser, and that storage couldn't be opened.",
    ));
    return;
  }
  render();
  window.addEventListener("hashchange", () => {
    const dialog = document.getElementById("dialog");
    if (dialog?.open) dialog.close();
    render();
    window.scrollTo(0, 0);
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if ((state.settings.theme || "system") === "system") applyTheme("system");
  });
  window.addEventListener("online", syncOffline);
  window.addEventListener("offline", syncOffline);
  syncOffline();
  document.addEventListener("wheel", () => {
    if (document.activeElement?.type === "number") document.activeElement.blur();
  }, { passive: true });
  registerServiceWorker();
}

boot();

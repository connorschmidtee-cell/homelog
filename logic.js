/**
 * Home Log domain logic. No DOM, no IndexedDB, no clock reads
 * except through arguments so the rules can be tested directly.
 */

export const APP_ID = "homelog";
export const SCHEMA_VERSION = 1;
export const DEFAULT_MONTHLY_TARGET = 225;
export const DUE_SOON_DAYS = 14;

export const PROJECT_STATUSES = [
  { value: "idea", label: "Idea" },
  { value: "planned", label: "Planned" },
  { value: "in_progress", label: "In Progress" },
  { value: "done", label: "Done" },
];

export const INTERVAL_UNITS = [
  { value: "days", label: "days" },
  { value: "weeks", label: "weeks" },
  { value: "months", label: "months" },
  { value: "years", label: "years" },
];

export const EXPENSE_CATEGORIES = [
  { value: "material", label: "Material" },
  { value: "tool", label: "Tool" },
  { value: "labor", label: "Labor" },
  { value: "other", label: "Other" },
];

export const MATERIAL_KINDS = [
  { value: "material", label: "Material" },
  { value: "tool", label: "Tool" },
];

export const STARTER_TASKS = [
  {
    name: "HVAC filter",
    area: "HVAC",
    intervalCount: 3,
    intervalUnit: "months",
    typicalCost: 20,
    notes: "Write the filter size on the furnace or air-handler door.",
  },
  {
    name: "Gutters",
    area: "Exterior",
    intervalCount: 6,
    intervalUnit: "months",
    typicalCost: 0,
    notes: "Clear debris and confirm downspouts drain away from the foundation.",
  },
  {
    name: "Water heater flush",
    area: "Plumbing",
    intervalCount: 1,
    intervalUnit: "years",
    typicalCost: 0,
    notes: "Shut off power or gas, let it cool, and relieve pressure before draining.",
  },
  {
    name: "Smoke and CO detectors",
    area: "Safety",
    intervalCount: 1,
    intervalUnit: "months",
    typicalCost: 0,
    notes: "Test each unit. Replace batteries yearly and the alarms about every 10 years.",
  },
  {
    name: "Exterior caulking",
    area: "Exterior",
    intervalCount: 1,
    intervalUnit: "years",
    typicalCost: 15,
    notes: "Check windows, trim, and other joints that keep water out.",
  },
];

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DUE_RANK = { overdue: 0, due: 1, soon: 2, unset: 3, ok: 4 };
const STATUS_RANK = { in_progress: 0, planned: 1, idea: 2, done: 3 };

export function createId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function defaultSettings() {
  return { monthlyTarget: DEFAULT_MONTHLY_TARGET, theme: "system" };
}

export function isValidDate(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function formatISODate(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function todayISO(now = new Date()) {
  return formatISODate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function formatDisplayDate(iso) {
  if (!isValidDate(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS_SHORT[m - 1]} ${d}, ${y}`;
}

export function formatLongDate(iso) {
  if (!isValidDate(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}, ${MONTHS_LONG[m - 1]} ${d}, ${y}`;
}

export function monthLabel(monthKey, { long = false } = {}) {
  if (typeof monthKey !== "string" || !/^\d{4}-\d{2}$/.test(monthKey)) return "";
  const month = Number(monthKey.slice(5, 7));
  const names = long ? MONTHS_LONG : MONTHS_SHORT;
  return names[month - 1] || "";
}

function utcDay(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function daysBetween(fromISO, toISO) {
  if (!isValidDate(fromISO) || !isValidDate(toISO)) {
    throw new Error("Invalid date");
  }
  return Math.round((utcDay(toISO) - utcDay(fromISO)) / 86400000);
}

export function addInterval(iso, count, unit) {
  if (!isValidDate(iso)) throw new Error("Invalid date");
  if (!Number.isInteger(count)) throw new Error("Invalid count");
  const [year, month, day] = iso.split("-").map(Number);
  if (unit === "days" || unit === "weeks") {
    const step = unit === "weeks" ? count * 7 : count;
    const dt = new Date(utcDay(iso) + step * 86400000);
    return formatISODate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  if (unit === "months") {
    const index = month - 1 + count;
    const nextYear = year + Math.floor(index / 12);
    const nextMonth = ((index % 12) + 12) % 12;
    const clamped = Math.min(day, daysInMonth(nextYear, nextMonth + 1));
    return formatISODate(nextYear, nextMonth + 1, clamped);
  }
  if (unit === "years") {
    const nextYear = year + count;
    const clamped = Math.min(day, daysInMonth(nextYear, month));
    return formatISODate(nextYear, month, clamped);
  }
  throw new Error("Invalid unit");
}

export function formatInterval(count, unit) {
  const singular = { days: "day", weeks: "week", months: "month", years: "year" }[unit] || unit;
  if (count === 1) return `Every ${singular}`;
  return `Every ${count} ${singular}s`;
}

export function roundMoney(value) {
  if (!Number.isFinite(value)) return null;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function parseMoney(value) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return roundMoney(value);
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || !/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  return roundMoney(Number(trimmed));
}

export function sumMoney(values) {
  const cents = values.reduce((total, value) => {
    const money = typeof value === "number" ? roundMoney(value) : parseMoney(value);
    if (money == null) return total;
    return total + Math.round(money * 100);
  }, 0);
  return cents / 100;
}

export function formatMoney(amount) {
  const money = roundMoney(Number(amount)) ?? 0;
  const sign = money < 0 ? "-" : "";
  const [whole, frac] = Math.abs(money).toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}$${grouped}.${frac}`;
}

export function remainingLabel(remaining) {
  if (remaining == null) return null;
  if (Math.abs(remaining) < 0.005) return "On budget";
  if (remaining > 0) return `${formatMoney(remaining)} left`;
  return `${formatMoney(Math.abs(remaining))} over`;
}

export function fundLabel(remaining) {
  if (remaining < -0.004) return `${formatMoney(Math.abs(remaining))} over set-aside`;
  if (remaining > 0.004) return `${formatMoney(remaining)} still set aside`;
  return "Even with the set-aside";
}

function fail(errors) {
  return { ok: false, errors };
}

function validId(id) {
  return typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id);
}

function takeText(value, max, errors, label, { required = false } = {}) {
  if (value == null) value = "";
  if (typeof value !== "string") {
    errors.push(`${label} must be text.`);
    return "";
  }
  const text = value.trim();
  if (required && !text) errors.push(`${label} is required.`);
  if (text.length > max) errors.push(`${label} is too long.`);
  return text;
}

function isStamp(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value);
}

function stamp(value, now) {
  return isStamp(value) ? value : now;
}

function ensureId(value, errors, label) {
  if (value == null || value === "") return createId();
  if (!validId(value)) {
    errors.push(`${label} id is invalid.`);
    return "";
  }
  return value;
}

function childList(value, errors, label) {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    errors.push(`${label} must be a list.`);
    return null;
  }
  if (value.length > 5000) {
    errors.push(`${label} is too large.`);
    return null;
  }
  return value;
}

export function normalizeSettings(input) {
  if (input == null) input = {};
  if (typeof input !== "object" || Array.isArray(input)) {
    return fail(["Settings must be an object."]);
  }
  const source = input;
  const errors = [];
  let monthlyTarget = DEFAULT_MONTHLY_TARGET;
  if (source.monthlyTarget != null && source.monthlyTarget !== "") {
    const parsed = parseMoney(source.monthlyTarget);
    if (parsed == null || parsed < 0 || parsed > 1000000) {
      errors.push("Monthly target must be between 0 and 1,000,000.");
    } else {
      monthlyTarget = parsed;
    }
  }
  const theme = source.theme == null || source.theme === "" ? "system" : source.theme;
  if (!["system", "light", "dark"].includes(theme)) {
    errors.push("Theme must be system, light, or dark.");
  }
  if (errors.length) return fail(errors);
  return { ok: true, value: { monthlyTarget, theme } };
}

function normalizeSteps(input, errors) {
  const list = childList(input, errors, "Steps");
  if (!list) return [];
  const steps = [];
  list.forEach((step, index) => {
    if (!step || typeof step !== "object" || Array.isArray(step)) {
      errors.push(`Step ${index + 1} is invalid.`);
      return;
    }
    const text = takeText(step.text, 300, errors, `Step ${index + 1}`);
    if (!text) {
      errors.push(`Step ${index + 1} needs text.`);
      return;
    }
    steps.push({
      id: ensureId(step.id, errors, `Step ${index + 1}`),
      text,
      done: Boolean(step.done),
    });
  });
  return steps;
}

function normalizeMaterials(input, errors) {
  const list = childList(input, errors, "Materials");
  if (!list) return [];
  const materials = [];
  list.forEach((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`Material ${index + 1} is invalid.`);
      return;
    }
    const name = takeText(item.name, 200, errors, `Material ${index + 1}`, { required: true });
    const kind = item.kind || "material";
    if (!MATERIAL_KINDS.some((entry) => entry.value === kind)) {
      errors.push(`Material ${index + 1} kind must be material or tool.`);
    }
    const qty = takeText(item.qty, 40, errors, `Material ${index + 1} quantity`);
    const unit = takeText(item.unit, 40, errors, `Material ${index + 1} unit`);
    let estimated = null;
    if (item.estimated != null && item.estimated !== "") {
      estimated = parseMoney(item.estimated);
      if (estimated == null || estimated < 0) {
        errors.push(`Material ${index + 1} estimate must be zero or more.`);
      }
    }
    materials.push({
      id: ensureId(item.id, errors, `Material ${index + 1}`),
      kind,
      name,
      qty,
      unit,
      estimated,
    });
  });
  return materials;
}

function normalizeExpenses(input, errors) {
  const list = childList(input, errors, "Expenses");
  if (!list) return [];
  const expenses = [];
  list.forEach((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`Expense ${index + 1} is invalid.`);
      return;
    }
    const date = item.date;
    if (!isValidDate(date)) errors.push(`Expense ${index + 1} needs a valid date.`);
    const amount = parseMoney(item.amount);
    if (amount == null || amount < 0) errors.push(`Expense ${index + 1} amount must be zero or more.`);
    const category = item.category || "other";
    if (!EXPENSE_CATEGORIES.some((entry) => entry.value === category)) {
      errors.push(`Expense ${index + 1} category is invalid.`);
    }
    expenses.push({
      id: ensureId(item.id, errors, `Expense ${index + 1}`),
      date: isValidDate(date) ? date : "",
      amount: amount == null ? 0 : amount,
      description: takeText(item.description, 500, errors, `Expense ${index + 1} description`),
      category,
    });
  });
  return expenses;
}

export function normalizeProject(input, now = new Date().toISOString()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return fail(["Project must be an object."]);
  }
  const errors = [];
  const name = takeText(input.name, 200, errors, "Project name", { required: true });
  const status = input.status || "idea";
  if (!PROJECT_STATUSES.some((entry) => entry.value === status)) {
    errors.push("Project status must be Idea, Planned, In Progress, or Done.");
  }
  const room = takeText(input.room, 80, errors, "Room");
  const notes = takeText(input.notes, 20000, errors, "Notes");
  let budget = null;
  if (input.budget != null && input.budget !== "") {
    budget = parseMoney(input.budget);
    if (budget == null || budget < 0) errors.push("Project budget must be zero or more.");
  }
  const steps = normalizeSteps(input.steps, errors);
  const materials = normalizeMaterials(input.materials, errors);
  const expenses = normalizeExpenses(input.expenses, errors);
  const id = ensureId(input.id, errors, "Project");
  if (errors.length) return fail(errors);
  return {
    ok: true,
    value: {
      id,
      name,
      room,
      status,
      notes,
      budget,
      steps,
      materials,
      expenses,
      createdAt: stamp(input.createdAt, now),
      updatedAt: stamp(input.updatedAt, now),
    },
  };
}

function normalizeHistory(input, errors) {
  const list = childList(input, errors, "History");
  if (!list) return [];
  const history = [];
  list.forEach((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`History ${index + 1} is invalid.`);
      return;
    }
    if (!isValidDate(item.date)) errors.push(`History ${index + 1} needs a valid date.`);
    const cost = item.cost == null || item.cost === "" ? 0 : parseMoney(item.cost);
    if (cost == null || cost < 0) errors.push(`History ${index + 1} cost must be zero or more.`);
    history.push({
      id: ensureId(item.id, errors, `History ${index + 1}`),
      date: isValidDate(item.date) ? item.date : "",
      cost: cost == null ? 0 : cost,
      notes: takeText(item.notes, 20000, errors, `History ${index + 1} notes`),
    });
  });
  history.sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
  return history;
}

export function normalizeTask(input, now = new Date().toISOString()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return fail(["Maintenance task must be an object."]);
  }
  const errors = [];
  const name = takeText(input.name, 200, errors, "Task name", { required: true });
  const area = takeText(input.area, 40, errors, "Area") || "General";
  const interval = parseInterval(input.intervalCount, input.intervalUnit);
  if (!interval) errors.push("Repeat interval must be a whole number from 1 to 3650 days, weeks, months, or years.");
  let typicalCost = null;
  if (input.typicalCost != null && input.typicalCost !== "") {
    typicalCost = parseMoney(input.typicalCost);
    if (typicalCost == null || typicalCost < 0) errors.push("Typical cost must be zero or more.");
  }
  const notes = takeText(input.notes, 20000, errors, "Notes");
  let historyInput = input.history;
  if (historyInput == null && isValidDate(input.lastCompleted)) {
    historyInput = [{
      date: input.lastCompleted,
      cost: typicalCost ?? 0,
      notes: "",
    }];
  }
  const history = normalizeHistory(historyInput, errors);
  const id = ensureId(input.id, errors, "Task");
  if (errors.length) return fail(errors);
  const last = history[history.length - 1];
  return {
    ok: true,
    value: {
      id,
      name,
      area,
      intervalCount: interval ? interval.intervalCount : 1,
      intervalUnit: interval ? interval.intervalUnit : "months",
      typicalCost,
      notes,
      history,
      lastCompleted: last ? last.date : null,
      createdAt: stamp(input.createdAt, now),
      updatedAt: stamp(input.updatedAt, now),
    },
  };
}

export function parseInterval(count, unit) {
  const number = typeof count === "number" ? count : Number(String(count ?? "").trim());
  if (!Number.isInteger(number) || number < 1 || number > 3650) return null;
  if (!INTERVAL_UNITS.some((entry) => entry.value === unit)) return null;
  return { intervalCount: number, intervalUnit: unit };
}

function normalizePaints(input, errors) {
  const list = childList(input, errors, "Paints");
  if (!list) return [];
  const paints = [];
  list.forEach((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`Paint ${index + 1} is invalid.`);
      return;
    }
    const color = takeText(item.color, 120, errors, `Paint ${index + 1} color`);
    const brand = takeText(item.brand, 120, errors, `Paint ${index + 1} brand`);
    const sheen = takeText(item.sheen, 80, errors, `Paint ${index + 1} sheen`);
    const notes = takeText(item.notes, 2000, errors, `Paint ${index + 1} notes`);
    let datePainted = "";
    if (item.datePainted != null && item.datePainted !== "") {
      if (!isValidDate(item.datePainted)) errors.push(`Paint ${index + 1} date painted is invalid.`);
      else datePainted = item.datePainted;
    }
    if (!color && !brand && !sheen && !notes && !datePainted) {
      errors.push(`Paint ${index + 1} needs a color, brand, sheen, date, or note.`);
      return;
    }
    paints.push({
      id: ensureId(item.id, errors, `Paint ${index + 1}`),
      color,
      brand,
      sheen,
      datePainted,
      notes,
    });
  });
  return paints;
}

function normalizeAppliances(input, errors) {
  const list = childList(input, errors, "Appliances");
  if (!list) return [];
  const appliances = [];
  list.forEach((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`Appliance ${index + 1} is invalid.`);
      return;
    }
    const name = takeText(item.name, 120, errors, `Appliance ${index + 1} name`);
    const brand = takeText(item.brand, 120, errors, `Appliance ${index + 1} brand`);
    const model = takeText(item.model, 120, errors, `Appliance ${index + 1} model`);
    const filterSize = takeText(item.filterSize, 80, errors, `Appliance ${index + 1} filter size`);
    const notes = takeText(item.notes, 2000, errors, `Appliance ${index + 1} notes`);
    if (!name && !brand && !model && !filterSize && !notes) {
      errors.push(`Appliance ${index + 1} needs a name, brand, model, filter size, or note.`);
      return;
    }
    appliances.push({
      id: ensureId(item.id, errors, `Appliance ${index + 1}`),
      name,
      brand,
      model,
      filterSize,
      notes,
    });
  });
  return appliances;
}

export function normalizeRoom(input, now = new Date().toISOString()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return fail(["Room must be an object."]);
  }
  const errors = [];
  const name = takeText(input.name, 80, errors, "Room name", { required: true });
  const paints = normalizePaints(input.paints, errors);
  const appliances = normalizeAppliances(input.appliances, errors);
  const shutoffNotes = takeText(input.shutoffNotes, 20000, errors, "Shutoff notes");
  const breakerNotes = takeText(input.breakerNotes, 20000, errors, "Breaker notes");
  const contractorNotes = takeText(input.contractorNotes, 20000, errors, "Contractor notes");
  const id = ensureId(input.id, errors, "Room");
  if (errors.length) return fail(errors);
  return {
    ok: true,
    value: {
      id,
      name,
      paints,
      appliances,
      shutoffNotes,
      breakerNotes,
      contractorNotes,
      createdAt: stamp(input.createdAt, now),
      updatedAt: stamp(input.updatedAt, now),
    },
  };
}

function readCollection(list, label, normalize, errors, now) {
  if (!Array.isArray(list)) {
    errors.push(`${label} must be a list.`);
    return [];
  }
  if (list.length > 5000) {
    errors.push(`${label} is too large.`);
    return [];
  }
  const values = [];
  const ids = new Set();
  list.forEach((item, index) => {
    const result = normalize(item, now);
    if (!result.ok) {
      for (const error of result.errors) errors.push(`${label} ${index + 1}: ${error}`);
      return;
    }
    if (ids.has(result.value.id)) errors.push(`${label} ${index + 1}: duplicate id.`);
    ids.add(result.value.id);
    values.push(result.value);
  });
  return values;
}

export function parseImport(value, now = new Date().toISOString()) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return fail(["Backup must be a JSON object."]);
  }
  const errors = [];
  if (value.app !== APP_ID) errors.push("This file is not a Home Log backup.");
  if (value.version !== SCHEMA_VERSION) errors.push("Unsupported backup version.");
  const settings = normalizeSettings(value.settings);
  if (!settings.ok) errors.push(...settings.errors);
  const projects = readCollection(value.projects, "Projects", normalizeProject, errors, now);
  const maintenance = readCollection(value.maintenance, "Maintenance", normalizeTask, errors, now);
  const rooms = readCollection(value.rooms, "Rooms", normalizeRoom, errors, now);
  if (errors.length) return fail(errors);
  return {
    ok: true,
    data: {
      settings: settings.value,
      projects,
      maintenance,
      rooms,
    },
  };
}

export function toBackup(data, now = new Date()) {
  return {
    app: APP_ID,
    version: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    settings: {
      monthlyTarget: data.settings.monthlyTarget,
      theme: data.settings.theme,
    },
    projects: structuredClone(data.projects),
    maintenance: structuredClone(data.maintenance),
    rooms: structuredClone(data.rooms),
  };
}

export function newStarterTasks(existing, now = new Date().toISOString()) {
  const names = new Set(existing.map((task) => task.name.trim().toLowerCase()));
  const created = [];
  for (const starter of STARTER_TASKS) {
    if (names.has(starter.name.toLowerCase())) continue;
    const result = normalizeTask({ ...starter }, now);
    if (result.ok) created.push(result.value);
  }
  return created;
}

export function dueInfo(task, today) {
  if (!isValidDate(today)) throw new Error("Invalid date");
  if (!task.lastCompleted) {
    return { status: "unset", nextDue: null, daysUntil: null, label: "No date yet" };
  }
  const nextDue = addInterval(task.lastCompleted, task.intervalCount, task.intervalUnit);
  const daysUntil = daysBetween(today, nextDue);
  let status = "ok";
  if (daysUntil < 0) status = "overdue";
  else if (daysUntil === 0) status = "due";
  else if (daysUntil <= DUE_SOON_DAYS) status = "soon";
  const label = dueLabel(status, daysUntil, nextDue);
  return { status, nextDue, daysUntil, label };
}

export function dueLabel(status, daysUntil, nextDue) {
  if (status === "unset") return "No date yet";
  if (status === "due") return "Due today";
  if (status === "overdue") {
    const days = Math.abs(daysUntil);
    return days === 1 ? "Overdue · 1 day" : `Overdue · ${days} days`;
  }
  if (status === "soon") {
    if (daysUntil === 1) return "Due tomorrow";
    return `Due in ${daysUntil} days`;
  }
  return `Due ${formatDisplayDate(nextDue)}`;
}

export function sortTasks(tasks, today) {
  return [...tasks].sort((a, b) => {
    const left = dueInfo(a, today);
    const right = dueInfo(b, today);
    const byStatus = DUE_RANK[left.status] - DUE_RANK[right.status];
    if (byStatus) return byStatus;
    if (left.daysUntil != null && right.daysUntil != null && left.daysUntil !== right.daysUntil) {
      return left.daysUntil - right.daysUntil;
    }
    return a.name.localeCompare(b.name);
  });
}

export function sortProjects(projects) {
  return [...projects].sort((a, b) => {
    const byStatus = (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9);
    if (byStatus) return byStatus;
    return (b.updatedAt || "").localeCompare(a.updatedAt || "") || a.name.localeCompare(b.name);
  });
}

export function projectRollup(project) {
  const actual = sumMoney((project.expenses || []).map((expense) => expense.amount));
  const estimate = sumMoney((project.materials || []).map((item) => item.estimated));
  const steps = project.steps || [];
  const stepsDone = steps.filter((step) => step.done).length;
  const budget = project.budget == null ? null : project.budget;
  const remaining = budget == null ? null : roundMoney(budget - actual);
  return {
    actual,
    estimate,
    budget,
    remaining,
    over: remaining != null && remaining < -0.004,
    stepsTotal: steps.length,
    stepsDone,
    progress: steps.length ? stepsDone / steps.length : null,
  };
}

export function statusLabel(status) {
  return PROJECT_STATUSES.find((entry) => entry.value === status)?.label || status;
}

export function categoryLabel(category) {
  return EXPENSE_CATEGORIES.find((entry) => entry.value === category)?.label || category;
}

export function sumProjectSpend(projects, filter = {}) {
  const amounts = [];
  for (const project of projects) {
    for (const expense of project.expenses || []) {
      if (!isValidDate(expense.date)) continue;
      if (filter.month && !expense.date.startsWith(filter.month)) continue;
      if (filter.year && !expense.date.startsWith(String(filter.year))) continue;
      const amount = roundMoney(expense.amount);
      if (amount == null || amount < 0) continue;
      amounts.push(amount);
    }
  }
  return sumMoney(amounts);
}

export function sumMaintenanceSpend(tasks, filter = {}) {
  const amounts = [];
  for (const task of tasks) {
    for (const entry of task.history || []) {
      if (!isValidDate(entry.date)) continue;
      if (filter.month && !entry.date.startsWith(filter.month)) continue;
      if (filter.year && !entry.date.startsWith(String(filter.year))) continue;
      const cost = entry.cost == null ? 0 : roundMoney(entry.cost);
      if (cost == null || cost < 0) continue;
      amounts.push(cost);
    }
  }
  return sumMoney(amounts);
}

export function targetMonths(year, today) {
  if (!isValidDate(today)) throw new Error("Invalid date");
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));
  if (year < currentYear) return 12;
  if (year > currentYear) return 0;
  return currentMonth;
}

export function summarizeSpend(projects, tasks, year, today, monthlyTarget) {
  const parsedTarget = typeof monthlyTarget === "number" ? roundMoney(monthlyTarget) : parseMoney(String(monthlyTarget ?? ""));
  const target = parsedTarget == null || parsedTarget < 0 ? 0 : parsedTarget;
  const months = [];
  for (let month = 1; month <= 12; month += 1) {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const project = sumProjectSpend(projects, { month: key });
    const maintenance = sumMaintenanceSpend(tasks, { month: key });
    months.push({
      month: key,
      project,
      maintenance,
      total: roundMoney(project + maintenance),
      monthBalance: roundMoney(target - maintenance),
    });
  }
  const totals = {
    project: sumMoney(months.map((row) => row.project)),
    maintenance: sumMoney(months.map((row) => row.maintenance)),
    total: sumMoney(months.map((row) => row.total)),
  };
  const monthsInTarget = targetMonths(year, today);
  const setAside = roundMoney(target * monthsInTarget);
  return {
    year,
    monthlyTarget: target,
    months,
    totals,
    monthsInTarget,
    setAside,
    fundRemaining: roundMoney(setAside - totals.maintenance),
  };
}

export function completeTask(task, entry, now = new Date().toISOString()) {
  if (!isValidDate(entry.date)) return fail(["Enter a valid date."]);
  const cost = parseMoney(entry.cost);
  if (cost == null || cost < 0) return fail(["Enter a cost of zero or more."]);
  const notes = typeof entry.notes === "string" ? entry.notes.trim() : "";
  if (notes.length > 20000) return fail(["Notes are too long."]);
  const history = [
    ...(task.history || []),
    { id: entry.id || createId(), date: entry.date, cost, notes },
  ];
  return normalizeTask({ ...task, history, updatedAt: now }, now);
}

export function projectHaystack(project) {
  return [
    project.name,
    project.room,
    project.notes,
    ...(project.steps || []).map((step) => step.text),
    ...(project.materials || []).map((item) => [item.name, item.qty, item.unit].join(" ")),
    ...(project.expenses || []).map((expense) => expense.description),
  ].join(" ");
}

export function taskHaystack(task) {
  return [
    task.name,
    task.area,
    task.notes,
    ...(task.history || []).map((entry) => entry.notes),
  ].join(" ");
}

export function roomHaystack(room) {
  return [
    room.name,
    room.shutoffNotes,
    room.breakerNotes,
    room.contractorNotes,
    ...(room.paints || []).flatMap((paint) => [paint.color, paint.brand, paint.sheen, paint.notes]),
    ...(room.appliances || []).flatMap((item) => [item.name, item.brand, item.model, item.filterSize, item.notes]),
  ].join(" ");
}

export function matchesQuery(haystack, query) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return true;
  return String(haystack).toLowerCase().includes(needle);
}

export function parseRoute(hash) {
  let decoded = String(hash || "").replace(/^#/, "");
  if (decoded.startsWith("/")) decoded = decoded.slice(1);
  const parts = decoded.split("/").filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  const [section, id] = parts;
  if (!section) return { name: "home" };
  if (section === "projects") return id ? { name: "project", id } : { name: "projects" };
  if (section === "maintenance") return id ? { name: "task", id } : { name: "maintenance" };
  if (section === "house") return id ? { name: "room", id } : { name: "house" };
  if (section === "budget") return { name: "budget" };
  if (section === "data") return { name: "data" };
  return { name: "home" };
}

export function navKey(routeName) {
  if (routeName === "project") return "projects";
  if (routeName === "task") return "maintenance";
  if (routeName === "room") return "house";
  return routeName;
}

function csvCell(value) {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function spendingCsv(projects, tasks) {
  const rows = [["type", "date", "name", "room", "category", "description", "amount", "notes"]];
  for (const project of projects) {
    for (const expense of project.expenses || []) {
      rows.push([
        "project",
        expense.date,
        project.name,
        project.room,
        expense.category,
        expense.description,
        expense.amount,
        "",
      ]);
    }
  }
  for (const task of tasks) {
    for (const entry of task.history || []) {
      rows.push([
        "maintenance",
        entry.date,
        task.name,
        task.area,
        "maintenance",
        "Completed",
        entry.cost,
        entry.notes,
      ]);
    }
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

export function progressLabel(rollup) {
  if (!rollup.stepsTotal) return "No steps yet";
  return `${rollup.stepsDone}/${rollup.stepsTotal} steps`;
}

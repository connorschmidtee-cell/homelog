import assert from "node:assert/strict";
import test from "node:test";
import {
  addInterval,
  completeTask,
  daysBetween,
  daysInMonth,
  DEFAULT_MONTHLY_TARGET,
  dueInfo,
  formatDisplayDate,
  formatInterval,
  formatLongDate,
  formatMoney,
  fundLabel,
  isValidDate,
  matchesQuery,
  monthLabel,
  navKey,
  newStarterTasks,
  normalizeProject,
  normalizeRoom,
  normalizeSettings,
  normalizeTask,
  parseImport,
  parseMoney,
  parseRoute,
  progressLabel,
  projectHaystack,
  projectRollup,
  remainingLabel,
  roomHaystack,
  sortProjects,
  sortTasks,
  spendingCsv,
  summarizeSpend,
  sumMaintenanceSpend,
  sumMoney,
  sumProjectSpend,
  targetMonths,
  toBackup,
  todayISO,
} from "../logic.js";

const NOW = "2026-04-18T15:00:00.000Z";

test("calendar math clamps month ends and leap days", () => {
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2025, 2), 28);
  assert.equal(daysInMonth(2026, 4), 30);
  assert.equal(addInterval("2026-01-31", 1, "months"), "2026-02-28");
  assert.equal(addInterval("2024-01-31", 1, "months"), "2024-02-29");
  assert.equal(addInterval("2024-02-29", 1, "years"), "2025-02-28");
  assert.equal(addInterval("2026-11-30", 3, "months"), "2027-02-28");
  assert.equal(addInterval("2026-05-31", 1, "months"), "2026-06-30");
  assert.equal(addInterval("2026-12-15", 2, "months"), "2027-02-15");
  assert.equal(addInterval("2026-03-01", 10, "days"), "2026-03-11");
  assert.equal(addInterval("2026-03-01", 2, "weeks"), "2026-03-15");
  assert.equal(addInterval("2026-01-15", 0, "months"), "2026-01-15");
  assert.equal(daysBetween("2026-03-08", "2026-03-09"), 1);
  assert.equal(daysBetween("2026-03-01", "2026-04-01"), 31);
  assert.equal(daysBetween("2026-04-18", "2026-04-02"), -16);
  assert.equal(isValidDate("2026-02-31"), false);
  assert.equal(isValidDate("2024-02-29"), true);
  assert.equal(isValidDate("2026-13-01"), false);
  assert.throws(() => addInterval("2026-02-31", 1, "days"), /Invalid date/);
  assert.throws(() => addInterval("2026-01-01", 1.5, "days"), /Invalid count/);
  assert.throws(() => addInterval("2026-01-01", 1, "fortnights"), /Invalid unit/);
});

test("today and display dates stay on the civil date", () => {
  assert.equal(todayISO(new Date(2026, 11, 18)), "2026-12-18");
  assert.equal(formatDisplayDate("2026-04-02"), "Apr 2, 2026");
  assert.equal(formatLongDate("2026-12-18"), "Friday, December 18, 2026");
  assert.equal(monthLabel("2026-01", { long: true }), "January");
  assert.equal(monthLabel("2026-04"), "Apr");
});

test("due status uses last completion plus the repeat interval", () => {
  const task = {
    name: "HVAC filter",
    lastCompleted: "2026-01-01",
    intervalCount: 3,
    intervalUnit: "months",
  };
  assert.deepEqual(dueInfo({ ...task, lastCompleted: null }, "2026-04-01"), {
    status: "unset",
    nextDue: null,
    daysUntil: null,
    label: "No date yet",
  });
  assert.equal(dueInfo(task, "2026-04-01").status, "due");
  assert.equal(dueInfo(task, "2026-04-01").label, "Due today");
  const overdue = dueInfo(task, "2026-04-02");
  assert.equal(overdue.status, "overdue");
  assert.equal(overdue.daysUntil, -1);
  assert.equal(overdue.label, "Overdue · 1 day");
  assert.equal(dueInfo(task, "2026-04-18").label, "Overdue · 17 days");
  assert.equal(dueInfo(task, "2026-03-18").status, "soon");
  assert.equal(dueInfo(task, "2026-03-18").label, "Due in 14 days");
  assert.equal(dueInfo(task, "2026-03-31").label, "Due tomorrow");
  assert.equal(dueInfo(task, "2026-03-17").status, "ok");
  assert.equal(dueInfo(task, "2026-03-17").label, "Due Apr 1, 2026");
  assert.equal(formatInterval(1, "months"), "Every month");
  assert.equal(formatInterval(3, "months"), "Every 3 months");
  assert.equal(formatInterval(1, "years"), "Every year");
});

test("completion history, not a stale last-completed field, sets the next due date", () => {
  const created = normalizeTask({
    id: "hvac",
    name: "HVAC filter",
    area: "HVAC",
    intervalCount: 3,
    intervalUnit: "months",
    lastCompleted: "2020-01-01",
    history: [
      { id: "a", date: "2026-01-02", cost: 20, notes: "20x25x1" },
      { id: "b", date: "2026-04-02", cost: 22, notes: "" },
    ],
  }, NOW);
  assert.equal(created.ok, true);
  assert.equal(created.value.lastCompleted, "2026-04-02");
  assert.deepEqual(created.value.history.map((entry) => entry.date), ["2026-01-02", "2026-04-02"]);
  const info = dueInfo(created.value, "2026-04-18");
  assert.equal(info.status, "ok");
  assert.equal(info.nextDue, "2026-07-02");

  const logged = completeTask(created.value, {
    id: "c",
    date: "2026-04-18",
    cost: "18.5",
    notes: "On sale",
  }, NOW);
  assert.equal(logged.ok, true);
  assert.equal(logged.value.lastCompleted, "2026-04-18");
  assert.equal(logged.value.history.at(-1).cost, 18.5);

  const backdated = completeTask(logged.value, {
    id: "d",
    date: "2025-12-01",
    cost: 0,
    notes: "Found an old receipt",
  }, NOW);
  assert.equal(backdated.value.lastCompleted, "2026-04-18");
  assert.equal(backdated.value.history[0].date, "2025-12-01");

  const cleared = normalizeTask({ ...backdated.value, history: [] }, NOW);
  assert.equal(cleared.value.lastCompleted, null);
  assert.equal(dueInfo(cleared.value, "2026-04-18").status, "unset");

  const fromDateOnly = normalizeTask({
    name: "Gutters",
    intervalCount: 6,
    intervalUnit: "months",
    lastCompleted: "2025-10-01",
  }, NOW);
  assert.equal(fromDateOnly.value.history.length, 1);
  assert.equal(fromDateOnly.value.lastCompleted, "2025-10-01");
  assert.equal(completeTask(cleared.value, { date: "nope", cost: 1 }).ok, false);
  assert.equal(completeTask(cleared.value, { date: "2026-04-18", cost: "-1" }).ok, false);
});

test("tasks sort by urgency and projects sort by status", () => {
  const tasks = sortTasks([
    { name: "Caulk", lastCompleted: null, intervalCount: 1, intervalUnit: "years" },
    { name: "Filter", lastCompleted: "2026-01-01", intervalCount: 3, intervalUnit: "months" },
    { name: "Detectors", lastCompleted: "2026-04-18", intervalCount: 1, intervalUnit: "months" },
    { name: "Gutters", lastCompleted: "2025-10-20", intervalCount: 6, intervalUnit: "months" },
  ], "2026-04-18");
  assert.deepEqual(tasks.map((task) => task.name), ["Filter", "Gutters", "Caulk", "Detectors"]);

  const olderOverdue = sortTasks([
    { name: "Recent", lastCompleted: "2026-04-10", intervalCount: 1, intervalUnit: "days" },
    { name: "Ancient", lastCompleted: "2026-01-01", intervalCount: 1, intervalUnit: "days" },
  ], "2026-04-18");
  assert.deepEqual(olderOverdue.map((task) => task.name), ["Ancient", "Recent"]);

  const projects = sortProjects([
    { name: "Someday", status: "idea", updatedAt: "2026-04-02T00:00:00.000Z" },
    { name: "Backsplash", status: "in_progress", updatedAt: "2026-04-01T00:00:00.000Z" },
    { name: "Paint", status: "done", updatedAt: "2026-04-18T00:00:00.000Z" },
    { name: "Shelves", status: "planned", updatedAt: "2026-03-01T00:00:00.000Z" },
    { name: "Newer idea", status: "idea", updatedAt: "2026-04-10T00:00:00.000Z" },
  ]);
  assert.deepEqual(projects.map((project) => project.name), [
    "Backsplash",
    "Shelves",
    "Newer idea",
    "Someday",
    "Paint",
  ]);
});

test("money helpers round in cents and reject junk", () => {
  assert.equal(sumMoney([0.1, 0.2]), 0.3);
  assert.equal(parseMoney("225.50"), 225.5);
  assert.equal(parseMoney("10.999"), 11);
  assert.equal(parseMoney(""), null);
  assert.equal(parseMoney("$10"), null);
  assert.equal(parseMoney("1e2"), null);
  assert.equal(formatMoney(225), "$225.00");
  assert.equal(formatMoney(1234.5), "$1,234.50");
  assert.equal(formatMoney(0), "$0.00");
  assert.equal(formatMoney(-2.5), "-$2.50");
  assert.equal(remainingLabel(160), "$160.00 left");
  assert.equal(remainingLabel(-120), "$120.00 over");
  assert.equal(remainingLabel(0), "On budget");
  assert.equal(remainingLabel(null), null);
  assert.equal(fundLabel(858), "$858.00 still set aside");
  assert.equal(fundLabel(-20), "$20.00 over set-aside");
  assert.equal(fundLabel(0), "Even with the set-aside");
});

test("project rollup compares budget with the expense log", () => {
  const project = normalizeProject({
    id: "kitchen",
    name: "Kitchen backsplash",
    room: "Kitchen",
    status: "in_progress",
    budget: "800",
    steps: [
      { id: "s1", text: "Remove old tile", done: true },
      { id: "s2", text: "Set new tile", done: false },
    ],
    materials: [
      { id: "m1", kind: "material", name: "Tile", qty: "10", unit: "sq ft", estimated: "180" },
      { id: "m2", kind: "tool", name: "Notched trowel", qty: "1", unit: "ea", estimated: "14.50" },
    ],
    expenses: [
      { id: "e1", date: "2026-01-15", amount: "100", description: "Tile", category: "material" },
      { id: "e2", date: "2026-02-02", amount: "50.50", description: "Help", category: "labor" },
    ],
  }, NOW).value;
  const rollup = projectRollup(project);
  assert.equal(rollup.actual, 150.5);
  assert.equal(rollup.estimate, 194.5);
  assert.equal(rollup.budget, 800);
  assert.equal(rollup.remaining, 649.5);
  assert.equal(rollup.over, false);
  assert.equal(rollup.stepsDone, 1);
  assert.equal(rollup.stepsTotal, 2);
  assert.equal(rollup.progress, 0.5);
  assert.equal(progressLabel(rollup), "1/2 steps");
  assert.equal(progressLabel(projectRollup({ expenses: [], materials: [], steps: [], budget: null })), "No steps yet");
  const over = projectRollup({ ...project, budget: 100 });
  assert.equal(over.over, true);
  assert.equal(remainingLabel(over.remaining), "$50.50 over");
  assert.ok(projectHaystack(project).includes("Notched trowel"));
});

test("monthly and yearly spend totals sit beside the maintenance set-aside", () => {
  const projects = [
    {
      name: "Kitchen",
      expenses: [
        { date: "2026-01-15", amount: 100 },
        { date: "2026-02-02", amount: 50.5 },
        { date: "2025-12-01", amount: 999 },
        { date: "2026-12-20", amount: 10 },
        { date: "bad", amount: 80 },
        { date: "2026-01-20", amount: "nope" },
      ],
    },
    {
      name: "Bath",
      expenses: [{ date: "2026-01-20", amount: 40 }],
    },
  ];
  const tasks = [
    {
      name: "HVAC",
      history: [
        { date: "2026-01-02", cost: 20 },
        { date: "2026-04-02", cost: 22 },
        { date: "2026-12-01", cost: 100 },
      ],
    },
    { name: "Gutters", history: [{ date: "2026-02-10", cost: 0 }] },
    { name: "Old", history: [{ date: "2025-06-01", cost: 15 }] },
  ];
  assert.equal(sumProjectSpend(projects, { month: "2026-01" }), 140);
  assert.equal(sumProjectSpend(projects, { year: 2026 }), 200.5);
  assert.equal(sumProjectSpend(projects, { year: 2025 }), 999);
  assert.equal(sumMaintenanceSpend(tasks, { month: "2026-02" }), 0);
  assert.equal(sumMaintenanceSpend(tasks, { year: 2026 }), 142);
  assert.equal(sumMaintenanceSpend(tasks, { year: 2025 }), 15);

  const summary = summarizeSpend(projects, tasks, 2026, "2026-04-18", 225);
  assert.equal(summary.monthlyTarget, DEFAULT_MONTHLY_TARGET);
  assert.equal(summary.monthsInTarget, 4);
  assert.equal(summary.setAside, 900);
  assert.equal(summary.totals.project, 200.5);
  assert.equal(summary.totals.maintenance, 142);
  assert.equal(summary.totals.total, 342.5);
  assert.equal(summary.fundRemaining, 758);
  assert.equal(summary.months[0].maintenance, 20);
  assert.equal(summary.months[0].project, 140);
  assert.equal(summary.months[0].total, 160);
  assert.equal(summary.months[0].monthBalance, 205);
  assert.equal(summary.months[1].project, 50.5);
  assert.equal(summary.months[3].maintenance, 22);
  assert.equal(summary.months[11].maintenance, 100);
  assert.equal(summary.months[11].project, 10);

  assert.equal(targetMonths(2025, "2026-04-18"), 12);
  assert.equal(targetMonths(2026, "2026-01-05"), 1);
  assert.equal(targetMonths(2026, "2026-12-31"), 12);
  assert.equal(targetMonths(2027, "2026-04-18"), 0);
  const previous = summarizeSpend(projects, tasks, 2025, "2026-04-18", "225.00");
  assert.equal(previous.setAside, 2700);
  assert.equal(previous.totals.maintenance, 15);
  assert.equal(previous.totals.project, 999);
  assert.equal(previous.fundRemaining, 2685);
  const future = summarizeSpend([], [], 2027, "2026-04-18", 225);
  assert.equal(future.setAside, 0);
  assert.equal(future.fundRemaining, 0);
  assert.equal(future.months.length, 12);
});

test("JSON backup round-trips and rejects corrupt files", () => {
  const raw = {
    app: "homelog",
    version: 1,
    exportedAt: "2026-04-18T12:00:00.000Z",
    extra: true,
    settings: { monthlyTarget: "225.00", theme: "dark", ignored: 1 },
    projects: [{
      id: "kitchen",
      name: "  Kitchen backsplash ",
      room: "Kitchen",
      status: "in_progress",
      budget: 800,
      notes: "Match the counter.",
      nope: "drop me",
      steps: [{ id: "s1", text: "Remove old tile", done: true }],
      materials: [{ id: "m1", kind: "material", name: "Tile", qty: "10", unit: "sq ft", estimated: 180 }],
      expenses: [
        { id: "e2", date: "2026-02-02", amount: 50.5, description: "Help", category: "labor" },
        { id: "e1", date: "2026-01-15", amount: 100, description: "Tile", category: "material" },
      ],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-04-01T00:00:00.000Z",
    }],
    maintenance: [{
      id: "hvac",
      name: "HVAC filter",
      area: "HVAC",
      intervalCount: 3,
      intervalUnit: "months",
      typicalCost: 20,
      notes: "20x25x1",
      lastCompleted: "2020-01-01",
      history: [
        { id: "b", date: "2026-04-02", cost: 22, notes: "" },
        { id: "a", date: "2026-01-02", cost: 20, notes: "First of the year" },
      ],
    }],
    rooms: [{
      id: "kit",
      name: "Kitchen",
      paints: [{ id: "p1", color: "Agreeable Gray", brand: "Sherwin-Williams", sheen: "Eg-Shel", datePainted: "2024-05-01", notes: "" }],
      appliances: [{ id: "a1", name: "Fridge", brand: "GE", model: "GTE18", filterSize: "", notes: "" }],
      shutoffNotes: "Under the sink, left valve.",
      breakerNotes: "Panel B, 14 and 16.",
      contractorNotes: "Ada at Northside Plumbing.",
    }],
  };
  const parsed = parseImport(raw, NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.settings.monthlyTarget, 225);
  assert.equal(parsed.data.settings.theme, "dark");
  assert.equal(parsed.data.projects[0].name, "Kitchen backsplash");
  assert.equal("nope" in parsed.data.projects[0], false);
  assert.deepEqual(parsed.data.projects[0].expenses.map((expense) => expense.id), ["e2", "e1"]);
  assert.equal(parsed.data.maintenance[0].lastCompleted, "2026-04-02");
  assert.deepEqual(parsed.data.maintenance[0].history.map((entry) => entry.id), ["a", "b"]);
  assert.equal(parsed.data.rooms[0].paints[0].brand, "Sherwin-Williams");

  const exported = toBackup(parsed.data, new Date("2026-04-18T18:00:00.000Z"));
  assert.equal(exported.app, "homelog");
  assert.equal(exported.version, 1);
  assert.equal(exported.exportedAt, "2026-04-18T18:00:00.000Z");
  const again = parseImport(exported, NOW);
  assert.equal(again.ok, true);
  assert.deepEqual(again.data, parsed.data);
  exported.projects[0].name = "Changed";
  assert.equal(parsed.data.projects[0].name, "Kitchen backsplash");

  const againNormalized = normalizeProject(parsed.data.projects[0], NOW);
  assert.deepEqual(againNormalized.value, parsed.data.projects[0]);
  assert.deepEqual(normalizeTask(parsed.data.maintenance[0], NOW).value, parsed.data.maintenance[0]);
  assert.deepEqual(normalizeRoom(parsed.data.rooms[0], NOW).value, parsed.data.rooms[0]);
  assert.deepEqual(normalizeSettings(parsed.data.settings).value, parsed.data.settings);

  assert.equal(parseImport(null).ok, false);
  assert.equal(parseImport(["nope"]).ok, false);
  assert.match(parseImport({ app: "other", version: 1, projects: [], maintenance: [], rooms: [] }).errors.join(" "), /not a Home Log/);
  assert.match(parseImport({ app: "homelog", version: 2, projects: [], maintenance: [], rooms: [] }).errors.join(" "), /version/);
  assert.match(parseImport({ app: "homelog", version: 1, maintenance: [], rooms: [] }).errors.join(" "), /Projects/);
  const badStatus = parseImport({
    app: "homelog",
    version: 1,
    projects: [{ name: "X", status: "someday" }],
    maintenance: [],
    rooms: [],
  });
  assert.equal(badStatus.ok, false);
  assert.match(badStatus.errors.join(" "), /Idea, Planned, In Progress, or Done/);
  const badTask = parseImport({
    app: "homelog",
    version: 1,
    projects: [],
    maintenance: [{ name: "Filter", intervalCount: 0, intervalUnit: "months" }],
    rooms: [],
  });
  assert.match(badTask.errors.join(" "), /interval/);
  const badDate = parseImport({
    app: "homelog",
    version: 1,
    projects: [{ name: "X", expenses: [{ date: "2026-02-31", amount: 5, description: "Tile", category: "material" }] }],
    maintenance: [],
    rooms: [],
  });
  assert.match(badDate.errors.join(" "), /date/);
  const negative = parseImport({
    app: "homelog",
    version: 1,
    projects: [{ name: "X", budget: -5 }],
    maintenance: [],
    rooms: [],
  });
  assert.match(negative.errors.join(" "), /budget/);
  const dupes = parseImport({
    app: "homelog",
    version: 1,
    projects: [{ id: "same", name: "A" }, { id: "same", name: "B" }],
    maintenance: [],
    rooms: [],
  });
  assert.match(dupes.errors.join(" "), /duplicate id/);
  assert.equal(parseImport({
    app: "homelog",
    version: 1,
    projects: [],
    maintenance: [],
    rooms: [],
  }).data.settings.monthlyTarget, DEFAULT_MONTHLY_TARGET);
  assert.match(parseImport({
    app: "homelog",
    version: 1,
    settings: { monthlyTarget: -1 },
    projects: [],
    maintenance: [],
    rooms: [],
  }).errors.join(" "), /Monthly target/);
  assert.equal(normalizeProject({ name: "   " }).ok, false);
  assert.equal(normalizeRoom({ name: "Kitchen", paints: [{}] }).ok, false);
});

test("starter tasks fill an empty log once", () => {
  const first = newStarterTasks([], NOW);
  assert.deepEqual(first.map((task) => task.name), [
    "HVAC filter",
    "Gutters",
    "Water heater flush",
    "Smoke and CO detectors",
    "Exterior caulking",
  ]);
  assert.equal(first[0].intervalCount, 3);
  assert.equal(first[0].typicalCost, 20);
  assert.equal(first[2].intervalUnit, "years");
  assert.equal(newStarterTasks(first, NOW).length, 0);
  assert.equal(newStarterTasks([{ name: "hvac filter" }], NOW).some((task) => task.name === "HVAC filter"), false);
});

test("search text and hash routes", () => {
  const room = normalizeRoom({
    name: "Kitchen",
    paints: [{ color: "Agreeable Gray", brand: "Sherwin-Williams", sheen: "Eg-Shel", datePainted: "2024-05-01" }],
    appliances: [{ name: "Fridge", model: "GTE18", filterSize: "MWF" }],
    shutoffNotes: "Under the sink",
  }, NOW).value;
  assert.equal(matchesQuery(roomHaystack(room), "agreeable gray"), true);
  assert.equal(matchesQuery(roomHaystack(room), "mwf"), true);
  assert.equal(matchesQuery(roomHaystack(room), "bedroom"), false);
  assert.equal(matchesQuery("Kitchen", "  "), true);
  assert.deepEqual(parseRoute(""), { name: "home" });
  assert.deepEqual(parseRoute("#/projects"), { name: "projects" });
  assert.deepEqual(parseRoute("#/projects/abc-123"), { name: "project", id: "abc-123" });
  assert.deepEqual(parseRoute("#/maintenance"), { name: "maintenance" });
  assert.deepEqual(parseRoute("#/house/kit"), { name: "room", id: "kit" });
  assert.deepEqual(parseRoute("#/budget"), { name: "budget" });
  assert.deepEqual(parseRoute("#/nope"), { name: "home" });
  assert.equal(navKey("project"), "projects");
  assert.equal(navKey("task"), "maintenance");
  assert.equal(navKey("room"), "house");
  assert.equal(navKey("budget"), "budget");
});

test("CSV export covers project expenses and maintenance history", () => {
  const csv = spendingCsv(
    [{
      name: "Kitchen, phase 1",
      room: "Kitchen",
      expenses: [{ date: "2026-01-15", category: "material", description: 'Tile "A"', amount: 100 }],
    }],
    [{
      name: "HVAC filter",
      area: "HVAC",
      history: [{ date: "2026-04-02", cost: 22, notes: "=cmd" }],
    }],
  );
  const lines = csv.split("\n");
  assert.equal(lines[0], "type,date,name,room,category,description,amount,notes");
  assert.equal(lines[1], 'project,2026-01-15,"Kitchen, phase 1",Kitchen,material,"Tile ""A""",100,');
  assert.equal(lines[2], "maintenance,2026-04-02,HVAC filter,HVAC,maintenance,Completed,22,'=cmd");
});

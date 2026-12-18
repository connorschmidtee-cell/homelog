# Home Log

Offline log for home projects, recurring maintenance, and the notes that belong with the house. It is a static PWA meant to be served by GitHub Pages from the `main` branch root:

`https://connorschmidtee-cell.github.io/homelog/`

Everything stays in this browser (IndexedDB database `homelog`). There is no account, no analytics, and no runtime dependency loaded from the network.

## What it tracks

- **Projects** — status (Idea, Planned, In Progress, Done), room, step checklist, materials and tools, and a budget compared with an expense log.
- **Maintenance** — repeat interval, last completed date, next-due badge, cost, and the full completion history. A starter set covers HVAC filters, gutters, the water heater, detectors, and caulking.
- **House** — room cards for paint color, brand, sheen, and date, plus appliance models, filter sizes, shutoffs, breakers, and contractor notes.
- **Budget** — a monthly maintenance set-aside (default $225) next to project and maintenance spend by month and year.

## Pages setup

In the repo settings, set GitHub Pages to deploy from the `main` branch, folder `/ (root)`. `.nojekyll` is included so Pages serves the files as-is. Paths are relative (`./`) so the app works under `/homelog/`.

## Data

Use **Data** in the header to export a JSON backup, import one (it replaces the log on this device), or download a CSV of project expenses and maintenance completions. The monthly set-aside and theme are part of the JSON backup.

## Local check

```bash
node --test
python3 scripts/serve.py
```

Open `http://127.0.0.1:8765/homelog/`.

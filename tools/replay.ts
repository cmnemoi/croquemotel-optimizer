import { readFileSync } from "node:fs";
import { searchPlan } from "../src/core/application/search-plan.ts";
import { Outcome } from "../src/core/domain/objective.ts";
import { Duration } from "../src/core/domain/values/duration.ts";
import { restoreHotel } from "../src/infrastructure/userscript/diagnostic.ts";
import { searchTimeWithin } from "../src/infrastructure/userscript/search-budget.ts";

const path = process.argv[2];
if (!path) throw new Error("Usage: node tools/replay.ts croquemotel-diagnostic.json");
const report = JSON.parse(readFileSync(path, "utf8"));
if (report.format !== 1) throw new Error("Format de diagnostic inconnu");
const hotel = restoreHotel(report.hotel);
const budget = searchTimeWithin(Duration.ofMilliseconds(report.settings.budgetMs));
const plan = searchPlan(hotel, budget, { moveCap: report.settings.moveCap }, () => performance.now());
console.log(JSON.stringify({
  original: { version: report.version, optimality: report.optimality, metrics: report.metrics },
  replay: {
    optimality: plan.optimality, metrics: plan.metrics, parcelSearchFinished: plan.parcelSearchFinished,
    net: Outcome.of(hotel, plan.actions).value.amount, actions: plan.actions.map(action => action.describe()),
  },
}, null, 2));

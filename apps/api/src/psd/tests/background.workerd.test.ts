import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import { PsdGateService } from "../gate";
import { workerdWorld } from "../../test-helpers/workerd-world.workerd";
import { backgroundRefreshScenarios } from "./background.scenario";

backgroundRefreshScenarios({
  world: workerdWorld,
  bindings: { PSD_GATE: env.PSD_GATE },
  gate: () => PsdGateService.layer,
  execution: () => {
    const ctx = createExecutionContext();
    return { ctx, settle: () => waitOnExecutionContext(ctx) };
  },
});

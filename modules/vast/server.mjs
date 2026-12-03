// What the app gets from this module: API routes under /api/vast and a watchdog while the app runs.
import * as V from "./lib/vast.mjs";

export default {
  // errors here are expected user-facing messages (limits, price, no key)
  routes: {
    "GET /api/vast": () => V.status(),
    "POST /api/vast/settings": (b) => V.saveSettings(b),
    "POST /api/vast/install": () => V.installCli(),
    "POST /api/vast/approve": (b) => V.approveRequest(b.id),
    "POST /api/vast/reject": (b) => V.rejectRequest(b.id),
    "POST /api/vast/destroy": (b) => V.destroyInstance(b.id),
    "POST /api/vast/destroy-all": () => V.destroyAll(),
  },
  // the instance also destroys itself, so a closed app is not the only guard
  watch: { everyMs: 60000, run: () => (V.hasLiveRequests() ? V.sweep() : null) },
};

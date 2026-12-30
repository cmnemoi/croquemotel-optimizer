import type { Http } from "../croquemotel/game-api.ts";

/** The page's own `fetch`: same origin, so the player's session cookie goes with every request. */
export const browserHttp: Http = (path, init) =>
  fetch(path, {
    method: init?.method ?? "GET",
    body: init?.body,
    credentials: "same-origin",
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });

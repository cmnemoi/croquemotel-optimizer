import { answer, type SearchRequest } from "./worker-search.ts";

/** The Web Worker's side: one search per message, its plan as the reply. */
const scope = globalThis as unknown as { onmessage: (event: MessageEvent<SearchRequest>) => void; postMessage(message: unknown): void };
scope.onmessage = event => void answer(event.data, reply => scope.postMessage(reply)).then(reply => scope.postMessage(reply));

/** Web Worker entry: generates sessions off the main thread. */
import { handleRequest, type WorkerRequest } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { response, transfer } = handleRequest(event.data, () => performance.now());
  self.postMessage(response, transfer);
};

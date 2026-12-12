// Preload for agent-api.test.js: replaces fetch with saved answers and freezes the clock.
// FAKE_ROUTES is a JSON file: { "<METHOD> <url>": { status?, headers?, body?, delay?, hang? } }.
// `delay` waits that many ms before the answer; `hang` never answers, until the request's signal
// aborts. A request with no route throws, so the script fails and the test shows the URL.
// Each request is added to FAKE_LOG, with "(no token)" when it has no auth header. At exit, the most requests with a `delay` that waited together
// go to FAKE_LOG.max; routes without a delay are left out, so a test can count one group of requests.
// FAKE_TIMEOUT_MS, when set, shortens every AbortSignal.timeout(), so a timeout test runs fast.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const routes = JSON.parse(readFileSync(process.env.FAKE_ROUTES, 'utf8'));
let active = 0;
let max = 0;
process.on('exit', () => writeFileSync(`${process.env.FAKE_LOG}.max`, String(max)));

globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  const method = init.method ?? 'GET';
  const token = init.headers?.Authorization || init.headers?.['PRIVATE-TOKEN'];
  appendFileSync(process.env.FAKE_LOG, `${method} ${url}${token ? '' : ' (no token)'}\n`);
  const route = routes[`${method} ${url}`];
  if (!route) throw new Error(`no fake answer for ${method} ${url}`);
  if (route.delay) max = Math.max(max, ++active);
  try {
    if (route.hang) {
      await new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal.reason)));
    }
    if (route.delay) await Bun.sleep(route.delay);
  } finally {
    if (route.delay) active--;
  }
  const { status = 200, headers = {}, body = '' } = route;
  const response = new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  // A real response has its URL; json() in agent-http.js puts it in the error message.
  Object.defineProperty(response, 'url', { value: url });
  return response;
};

if (process.env.FAKE_TIMEOUT_MS) {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  AbortSignal.timeout = () => timeout(Number(process.env.FAKE_TIMEOUT_MS));
}

// The scripts print "Read at: <now>"; a fixed time keeps the snapshots stable.
const FIXED = Date.parse('2026-01-01T00:00:00Z');
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [FIXED]));
  }
  static now() {
    return FIXED;
  }
};

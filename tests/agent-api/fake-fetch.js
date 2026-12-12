// Preload for agent-api.test.js: replaces fetch with saved answers and freezes the clock.
// FAKE_ROUTES is a JSON file: { "<METHOD> <url>": { status?, headers?, body? } }. A request with no
// route throws, so the script fails and the test shows the URL. Each request is added to FAKE_LOG.
import { appendFileSync, readFileSync } from 'node:fs';

const routes = JSON.parse(readFileSync(process.env.FAKE_ROUTES, 'utf8'));

globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  const method = init.method ?? 'GET';
  appendFileSync(process.env.FAKE_LOG, `${method} ${url}\n`);
  const route = routes[`${method} ${url}`];
  if (!route) throw new Error(`no fake answer for ${method} ${url}`);
  const { status = 200, headers = {}, body = '' } = route;
  const response = new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  // A real response has its URL; json() in agent-http.js puts it in the error message.
  Object.defineProperty(response, 'url', { value: url });
  return response;
};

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

// Tests of claude/bin/github-get.js, gitlab-get.js and clickup-get.js with saved API answers.
// Run: bun test tests/agent-api        Update the snapshots: bun test tests/agent-api --update-snapshots
//
// Each script runs as a subprocess, as the hooks run it, with fake-fetch.js preloaded: no network.
// The fixtures are the vendor sample responses, unchanged (GitLab: `//` comments and trailing commas
// removed so that they parse):
//   github/  components.examples of https://raw.githubusercontent.com/github/rest-api-description/main/descriptions/api.github.com/api.github.com.json
//   gitlab/  "Example response" blocks of https://gitlab.com/gitlab-org/gitlab/-/raw/master/doc/api/{merge_requests,discussions,issues,merge_request_approvals,issue_links}.md
//   clickup/ response examples of https://developer.clickup.com/openapi/clickup-api-v2-reference.json
// A change of a sample for one test is made in that test and has a comment.
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '../..');
const fixture = (name) => JSON.parse(readFileSync(join(import.meta.dir, 'fixtures', `${name}.json`), 'utf8'));

let tmp;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'agent-api-test-'));
  mkdirSync(join(tmp, 'project'));
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

/**
 * Runs a script with the fake fetch, as the hooks run it, with only the given token in the
 * environment (no GITLAB_URL or real token from the shell). HOME is the temp folder and the working folder is <tmp>/project, so a ticket folder
 * (~/projects/ticket-flow-tickets/<ticket>/) is made in the temp folder, with {@link ticketFolder}.
 * @param {string} script For example `github-get.js`.
 * @param {string[]} args
 * @param {Record<string, object>} routes `"<METHOD> <url>"` to `{ status?, headers?, body? }`.
 * @param {Record<string, string>} [env] The token, for example `{ GITHUB_TOKEN: 'test-token' }`.
 * @returns {{ code: number, stdout: string, stderr: string, requests: string[], saved: string | null, maxParallel: number }}
 *   The output with the temp folder as `<tmp>`, the requests sorted, the text of the saved full read,
 *   and the most requests that ran together.
 */
/**
 * Makes the ticket folder of a ticket in the temp folder, with a plan file, as /tf-analyze does.
 * @param {string} ticket
 * @returns {string} The ticket folder.
 */
function ticketFolder(ticket) {
  const dir = join(tmp, 'projects', 'ticket-flow-tickets', ticket);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'plan.html'), '');
  return dir;
}

function runScript(script, args, routes, env = {}) {
  writeFileSync(join(tmp, 'routes.json'), JSON.stringify(routes));
  writeFileSync(join(tmp, 'requests.log'), '');
  const p = Bun.spawnSync(
    ['bun', '--no-env-file', `--config=${join(ROOT, 'claude/bin/bunfig.toml')}`, `--preload=${join(import.meta.dir, 'fake-fetch.js')}`, join(ROOT, 'claude/bin', script), ...args],
    { cwd: join(tmp, 'project'), env: { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, FAKE_ROUTES: join(tmp, 'routes.json'), FAKE_LOG: join(tmp, 'requests.log'), ...env } },
  );
  const clean = (s) => s.replaceAll(tmp, '<tmp>');
  const stdout = p.stdout.toString();
  const savedPath = /: (\/\S+\.md) \(\d+ characters\)$/m.exec(stdout)?.[1];
  return {
    code: p.exitCode,
    stdout: clean(stdout),
    stderr: clean(p.stderr.toString()),
    // Sorted, so that sending the requests in parallel (TODO step 2) keeps the snapshots.
    requests: readFileSync(join(tmp, 'requests.log'), 'utf8').split('\n').filter(Boolean).sort(),
    saved: savedPath ? readFileSync(savedPath, 'utf8') : null,
    maxParallel: Number(readFileSync(join(tmp, 'requests.log.max'), 'utf8')),
  };
}

describe('github-get.js', () => {
  const GH = 'https://api.github.com/repos/octocat/Hello-World';
  const TOKEN = { GITHUB_TOKEN: 'test-token' };
  const pr = fixture('github/pull-request');
  const issueRoutes = (issue) => ({
    [`GET ${GH}/issues/1347`]: { body: issue },
    [`GET ${GH}/issues/1347/comments?per_page=100`]: { body: fixture('github/issue-comments') },
    [`GET ${GH}/issues/1347/timeline?per_page=100`]: { body: fixture('github/timeline') },
  });

  const prRoutes = (p = pr) => ({
    [`GET ${GH}/pulls/1347`]: { body: p },
    [`GET ${GH}/pulls/1347/reviews?per_page=100`]: { body: fixture('github/pull-request-reviews') },
    [`GET ${GH}/pulls/1347/comments?per_page=100`]: { body: fixture('github/pull-request-review-comments') },
    [`GET ${GH}/issues/1347/comments?per_page=100`]: { body: fixture('github/issue-comments') },
    [`GET ${GH}/issues/1347/timeline?per_page=100`]: { body: fixture('github/timeline') },
    [`GET ${GH}/commits/${pr.head.sha}/check-runs?per_page=100`]: { body: fixture('github/check-runs') },
    [`GET ${GH}/commits/${pr.head.sha}/status?per_page=100`]: { body: fixture('github/combined-status') },
    // Hand-written: the docs have no sample for this query. The sample review comment 10 replies to 8.
    'POST https://api.github.com/graphql': {
      body: { data: { repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{ isResolved: true, resolvedBy: { login: 'octocat' }, comments: { nodes: [{ databaseId: 8 }] } }] } } } } },
    },
  });

  test('pr prints the header and saves the full read', () => {
    const r = runScript('github-get.js', ['pr', 'octocat/Hello-World', '1347'], prRoutes(), TOKEN);
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(r.stdout).toMatchSnapshot();
    expect(r.saved).toMatchSnapshot();
    expect(r.requests).toMatchSnapshot();
  });

  test('pr reads the references at most 5 at a time and keeps their order', () => {
    // Eight references; a later one answers sooner, so an order by answer time would show.
    const refs = Array.from({ length: 8 }, (_, i) => i + 1);
    const routes = prRoutes({ ...pr, body: `Fixes ${refs.map((n) => `#${n}`).join(', ')}` });
    for (const n of refs) routes[`GET https://api.github.com/repos/octocat/hello-world/issues/${n}`] = { delay: (9 - n) * 20, body: { title: `Issue ${n}`, state: 'open' } };
    const r = runScript('github-get.js', ['pr', 'octocat/Hello-World', '1347'], routes, TOKEN);
    expect(r.code).toBe(0);
    expect(r.maxParallel).toBe(5);
    expect(r.stdout).toContain(refs.map((n) => `  - octocat/hello-world#${n}: Issue ${n} (open), in description${n === 1 ? ' (closes)' : ''}`).join('\n'));
  });

  test('a request that hangs times out with exit 112', () => {
    const r = runScript('github-get.js', ['pr', 'octocat/Hello-World', '1347'], { [`GET ${GH}/pulls/1347`]: { hang: true } }, { ...TOKEN, FAKE_TIMEOUT_MS: '50' });
    expect(r.code).toBe(112);
    expect(r.stderr).toStartWith('Request failed: ');
  });

  test('GITHUB_API_URL moves every request, GraphQL included, to that base', () => {
    const BASE = 'https://proxy.example.com/github';
    const routes = Object.fromEntries(Object.entries(prRoutes()).map(([k, v]) => [k.replace('https://api.github.com', BASE), v]));
    const r = runScript('github-get.js', ['pr', 'octocat/Hello-World', '1347'], routes, { ...TOKEN, GITHUB_API_URL: `${BASE}/` });
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(r.requests).toContain(`POST ${BASE}/graphql`);
    expect(r.requests.filter((q) => !q.includes(BASE))).toEqual([]);
  });

  test('pr goes on without the thread states when GraphQL times out', () => {
    const routes = { ...prRoutes(), 'POST https://api.github.com/graphql': { hang: true } };
    const r = runScript('github-get.js', ['pr', 'octocat/Hello-World', '1347'], routes, { ...TOKEN, FAKE_TIMEOUT_MS: '50' });
    expect(r.code).toBe(0);
    expect(r.stderr).toStartWith('Note: POST /graphql (review thread states): ');
    expect(r.stdout).toContain('- Review threads: 0, resolved state not known');
  });

  test('issue prints the header and saves the full read', () => {
    // The sample issue has `pull_request` (it is PR 1347); without it, it is a plain issue.
    const { pull_request, ...issue } = fixture('github/issue');
    const r = runScript('github-get.js', ['issue', 'octocat/Hello-World', '1347'], issueRoutes(issue), TOKEN);
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(r.stdout).toMatchSnapshot();
    expect(r.saved).toMatchSnapshot();
    expect(r.requests).toMatchSnapshot();
  });

  test('issue refuses a pull request with exit 110', () => {
    const r = runScript('github-get.js', ['issue', 'octocat/Hello-World', '1347'], issueRoutes(fixture('github/issue')), TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toBe('#1347 in octocat/Hello-World is a pull request; run pr octocat/Hello-World 1347.\n');
  });

  test('an error answer exits 112 with the status and the path', () => {
    const r = runScript('github-get.js', ['pr', 'octocat/Hello-World', '1347'], { [`GET ${GH}/pulls/1347`]: { status: 404, body: { message: 'Not Found' } } }, TOKEN);
    expect(r.code).toBe(112);
    expect(r.stderr).toBe('404 GET /repos/octocat/Hello-World/pulls/1347: {"message":"Not Found"}\n');
  });

  test('no GITHUB_TOKEN exits 111 before any request', () => {
    const r = runScript('github-get.js', ['pr', 'octocat/Hello-World', '1347'], {});
    expect(r.code).toBe(111);
    expect(r.stderr).toBe('GITHUB_TOKEN is not set.\n');
    expect(r.requests).toEqual([]);
  });

  test('pr reads at most 30 references; one it cannot read gives a line', () => {
    const routes = prRoutes({ ...pr, body: Array.from({ length: 31 }, (_, i) => `#${i + 1}`).join(' ') });
    for (let n = 1; n <= 30; n++) {
      routes[`GET https://api.github.com/repos/octocat/hello-world/issues/${n}`] = n === 2 ? { status: 404, body: { message: 'Not Found' } } : { body: { title: `Issue ${n}`, state: 'open' } };
    }
    const r = runScript('github-get.js', ['pr', 'octocat/Hello-World', '1347'], routes, TOKEN);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('- Referenced issues and PRs (in the description and comments): 31\n');
    expect(r.stdout).toContain('  - octocat/hello-world#2: (could not be read; run `get repos/octocat/hello-world/issues/2` for the error), in description\n');
    expect(r.stdout).toContain('  - octocat/hello-world#31: (not read; only the first 30 references are read), in description\n');
  });

  test.each(['repos/o/r/actions/variables', 'repos/o/r/environments/prod/variables', 'orgs/x/actions/%76ariables'])('get refuses %s, which can answer with Actions variables', (path) => {
    const r = runScript('github-get.js', ['get', path], {}, TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toBe(`Path ${path} can answer with Actions variables; it is refused.\n`);
    expect(r.requests).toEqual([]);
  });

  test('get allows a repo whose owner and name are actions and variables', () => {
    const r = runScript('github-get.js', ['get', 'repos/actions/variables/issues'], { 'GET https://api.github.com/repos/actions/variables/issues': { body: [] } }, TOKEN);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('[]\n');
  });

  test('get refuses a path with an invalid %-escape', () => {
    const r = runScript('github-get.js', ['get', 'repos/o/r/issues/%zz'], {}, TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toBe('Path repos/o/r/issues/%zz has an invalid %-escape.\n');
  });

  test('attachments downloads the linked files without the token', () => {
    const { pull_request, ...issue } = fixture('github/issue');
    const shot = 'https://private-user-images.githubusercontent.com/1/shot.png?jwt=a&b=1';
    const r = runScript('github-get.js', ['attachments', 'octocat/Hello-World', '1347'], {
      [`GET ${GH}/issues/1347`]: { body: { ...issue, body: '![screenshot](https://github.com/user-attachments/assets/abc-123)' } },
      [`GET ${GH}/issues/1347/comments?per_page=100`]: { body: [{ ...fixture('github/issue-comments')[0], body: '<img src="https://private-user-images.githubusercontent.com/1/shot.png?jwt=a&amp;b=1">' }] },
      // github.com redirects an attachment to a signed URL on another host.
      'GET https://github.com/user-attachments/assets/abc-123': { status: 302, headers: { location: 'https://objects.githubusercontent.com/signed/abc-123?sig=x' } },
      'GET https://objects.githubusercontent.com/signed/abc-123?sig=x': { body: 'PNG1', headers: { 'content-type': 'image/png' } },
      [`GET ${shot}`]: { body: 'PNG22', headers: { 'content-type': 'image/png' } },
    }, TOKEN);
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(r.stdout).toMatchSnapshot();
    expect(r.requests).toMatchSnapshot();
  });

  test('attachments --ticket saves the files of the PR in the ticket folder', () => {
    const dir = ticketFolder('86c1abcd');
    const r = runScript('github-get.js', ['attachments', 'octocat/Hello-World', '1347', '--ticket', '86c1abcd'], {
      [`GET ${GH}/issues/1347`]: { body: { ...fixture('github/issue'), body: '![screenshot](https://github.com/user-attachments/assets/abc-123)' } },
      [`GET ${GH}/issues/1347/comments?per_page=100`]: { body: [] },
      [`GET ${GH}/pulls/1347/reviews?per_page=100`]: { body: [] },
      [`GET ${GH}/pulls/1347/comments?per_page=100`]: { body: [] },
      'GET https://github.com/user-attachments/assets/abc-123': { body: 'PNG1', headers: { 'content-type': 'image/png' } },
    }, TOKEN);
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout).map((f) => f.path)).toEqual(['<tmp>/projects/ticket-flow-tickets/86c1abcd/attachments/github/4f047b9c-screenshot']);
    expect(readdirSync(join(dir, 'attachments'))).toEqual(['github']);
  });

  test('attachments --ticket refuses an issue: the ticket folder holds the PR files only', () => {
    ticketFolder('86c1abcd');
    const { pull_request, ...issue } = fixture('github/issue');
    const r = runScript('github-get.js', ['attachments', 'octocat/Hello-World', '1347', '--ticket', '86c1abcd'], {
      [`GET ${GH}/issues/1347`]: { body: issue },
      [`GET ${GH}/issues/1347/comments?per_page=100`]: { body: [] },
    }, TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toBe('#1347 in octocat/Hello-World is an issue; --ticket takes only the pull request of the ticket.\n');
    expect(existsSync(join(tmp, 'ticket-flow', '86c1abcd', 'attachments'))).toBe(false);
  });

  test('--ticket with another command prints the usage error', () => {
    const r = runScript('github-get.js', ['pr', 'octocat/Hello-World', '1347', '--ticket', '86c1abcd'], {}, TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toBe('usage: --ticket goes only with attachments.\n');
  });

  test('attachments refuses more than 50 files', () => {
    const { pull_request, ...issue } = fixture('github/issue');
    const body = Array.from({ length: 51 }, (_, i) => `![f](https://github.com/user-attachments/assets/${i})`).join('\n');
    const r = runScript('github-get.js', ['attachments', 'octocat/Hello-World', '1347'], {
      [`GET ${GH}/issues/1347`]: { body: { ...issue, body } },
      [`GET ${GH}/issues/1347/comments?per_page=100`]: { body: [] },
    }, TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toBe('51 attachments; the limit is 50.\n');
  });

  test.each([[['nope']], [['pr', 'octocat/Hello-World']], [['issue', 'octocat/Hello-World', '1', '2']], [['get']], [['release-asset', 'o/r']], [['constructor']]])('%j prints the usage with exit 110', (args) => {
    const r = runScript('github-get.js', args, {}, TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toStartWith('usage: github-get.js get <path>');
  });

  test.each([
    [['get', 'repos/o/r', '--nope'], "Unknown option '--nope'. Allowed: --all --fields --limit --tail --accept --part --ticket\n"],
    [['get', 'repos/o/r', '--limit'], "Option '--limit <value>' argument missing. Allowed: --all --fields --limit --tail --accept --part --ticket\n"],
    [['get', 'repos/o/r', '--a.b'], "Unknown option '--a.b'. Allowed: --all --fields --limit --tail --accept --part --ticket\n"],
    [['get', 'repos/o/r', '--limit', '-5'], "Option '--limit' argument is ambiguous. Allowed: --all --fields --limit --tail --accept --part --ticket\n"],
    [['get', 'repos/o/r', '--limit', '0'], 'Invalid --limit: 0\n'],
    [['get', 'repos/o/r', '--fields', 'a;b'], 'Invalid --fields: a;b\n'],
  ])('%j exits 110 before any request', (args, stderr) => {
    const r = runScript('github-get.js', args, {}, TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toBe(stderr);
    expect(r.requests).toEqual([]);
  });

  test('get takes --name=value and --name value, and options between the arguments', () => {
    const r = runScript('github-get.js', ['get', '--fields=number,title', 'repos/o/r/issues', '--limit', '1'], { 'GET https://api.github.com/repos/o/r/issues': { body: [{ number: 1, title: 'a', state: 'open' }, { number: 2, title: 'b', state: 'open' }] } }, TOKEN);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual([{ number: 1, title: 'a' }]);
  });

  test('pr counts the check runs by conclusion, or by status when there is none', () => {
    const sample = fixture('github/check-runs');
    const run = (id, conclusion, status = 'completed') => ({ ...sample.check_runs[0], id, name: `job ${id}`, conclusion, status });
    const routes = prRoutes();
    routes[`GET ${GH}/commits/${pr.head.sha}/check-runs?per_page=100`] = { body: { total_count: 4, check_runs: [run(1, 'success'), run(2, 'failure'), run(3, 'success'), run(4, null, 'in_progress')] } };
    const r = runScript('github-get.js', ['pr', 'octocat/Hello-World', '1347'], routes, TOKEN);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('- Checks: 2 success, 1 failure, 1 in_progress\n');
  });

  test('get refuses --all with --accept', () => {
    const r = runScript('github-get.js', ['get', 'repos/o/r/pulls/1', '--all', '--accept', 'diff'], {}, TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toBe('usage: --all and --accept do not go together.\n');
  });

  test('get prints one page and a note when there are more', () => {
    const link = '<https://api.github.com/repos/o/r/issues?page=2>; rel="next", <https://api.github.com/repos/o/r/issues?page=5>; rel="last"';
    const r = runScript('github-get.js', ['get', 'repos/o/r/issues', '--fields', 'number'], { 'GET https://api.github.com/repos/o/r/issues': { headers: { link }, body: [{ number: 1, title: 'a' }] } }, TOKEN);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('[\n  {\n    "number": 1\n  }\n]\n');
    expect(r.stderr).toBe('Note: this is one page; more exist (5 pages). Run with --all for every page, or add page=2 to the path.\n');
  });

  test('get --all stops after 20 pages; a wrapped list keeps its keys', () => {
    const base = 'https://api.github.com/search/issues?q=x&per_page=100';
    const routes = {};
    for (let n = 1; n <= 20; n++) {
      routes[`GET ${n === 1 ? base : `${base}&page=${n}`}`] = { headers: { link: `<${base}&page=${n + 1}>; rel="next"` }, body: { total_count: 2500, items: [{ n }] } };
    }
    const r = runScript('github-get.js', ['get', 'search/issues?q=x', '--all'], routes, TOKEN);
    expect(r.code).toBe(0);
    expect(r.stderr).toBe('Note: stopped after 20 pages of search/issues?q=x; there are more. Narrow the query.\n');
    const out = JSON.parse(r.stdout);
    expect(Object.keys(out)).toEqual(['total_count', 'items']);
    expect(out.items.map((i) => i.n)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });
});

describe('gitlab-get.js', () => {
  const GL = 'https://gitlab.com/api/v4/projects';
  const TOKEN = { GITLAB_TOKEN: 'test-token' };

  test('mr prints the header and saves the full read', () => {
    const MR = `${GL}/marcel.amirault%2Ftest-project/merge_requests/133`;
    const r = runScript('gitlab-get.js', ['mr', 'marcel.amirault/test-project', '133'], {
      [`GET ${MR}`]: { body: fixture('gitlab/merge-request') },
      [`GET ${MR}/discussions?per_page=100&page=1`]: { body: fixture('gitlab/mr-discussions') },
      [`GET ${MR}/approvals`]: { body: fixture('gitlab/approvals') },
      [`GET ${MR}/closes_issues`]: { body: fixture('gitlab/closes-issues') },
    }, TOKEN);
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(r.stdout).toMatchSnapshot();
    expect(r.saved).toMatchSnapshot();
    expect(r.requests).toMatchSnapshot();
  });

  test('issue prints the header and saves the full read', () => {
    const ISSUE = `${GL}/my-group%2Fmy-project/issues/1`;
    const r = runScript('gitlab-get.js', ['issue', 'my-group/my-project', '1'], {
      [`GET ${ISSUE}`]: { body: fixture('gitlab/issue') },
      [`GET ${ISSUE}/discussions?per_page=100&page=1`]: { body: fixture('gitlab/issue-discussions') },
      [`GET ${ISSUE}/related_merge_requests`]: { body: fixture('gitlab/related-merge-requests') },
      [`GET ${ISSUE}/links`]: { body: fixture('gitlab/issue-links') },
    }, TOKEN);
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(r.stdout).toMatchSnapshot();
    expect(r.saved).toMatchSnapshot();
    expect(r.requests).toMatchSnapshot();
  });

  const MR = `${GL}/marcel.amirault%2Ftest-project/merge_requests/133`;
  const mrRoutes = (m) => ({
    [`GET ${MR}`]: { body: m },
    [`GET ${MR}/discussions?per_page=100&page=1`]: { body: fixture('gitlab/mr-discussions') },
    [`GET ${MR}/approvals`]: { body: fixture('gitlab/approvals') },
    [`GET ${MR}/closes_issues`]: { body: fixture('gitlab/closes-issues') },
  });

  test('mr lists the references with their state; one it cannot read gives a line', () => {
    const m = { ...fixture('gitlab/merge-request'), description: 'Closes #6, needs !4 and other/proj#2. See https://app.clickup.com/t/86abc1 and `#99`. Self: !133' };
    const r = runScript('gitlab-get.js', ['mr', 'marcel.amirault/test-project', '133'], {
      ...mrRoutes(m),
      [`GET ${GL}/marcel.amirault%2Ftest-project/issues/6`]: { body: { title: 'Bug', state: 'opened' } },
      [`GET ${GL}/marcel.amirault%2Ftest-project/merge_requests/4`]: { status: 404, body: { message: '404 Not found' } },
      [`GET ${GL}/other%2Fproj/issues/2`]: { body: { title: 'Other', state: 'closed' } },
    }, TOKEN);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(
      [
        '- Referenced issues and MRs (in the description and notes): 3',
        '  - marcel.amirault/test-project#6: Bug (opened), in description',
        '  - marcel.amirault/test-project!4: (could not be read; run `get projects/marcel.amirault%2Ftest-project/merge_requests/4` for the error), in description',
        '  - other/proj#2: Other (closed), in description',
        '- Referenced ClickUp tasks (read them with the clickup agent): 86abc1 in description',
      ].join('\n'),
    );
  });

  test.each(['projects/1/variables', 'projects/1/pipeline_schedules', 'projects/1/%76ariables', 'admin/ci/settings'])('get refuses %s, which can answer with secrets', (path) => {
    const r = runScript('gitlab-get.js', ['get', path], {}, TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toBe(`Path ${path} can answer with secrets (CI/CD variables, tokens, runners, schedules or secure files); it is refused.\n`);
    expect(r.requests).toEqual([]);
  });

  test('get allows a project path that has "variables" in one encoded segment', () => {
    const r = runScript('gitlab-get.js', ['get', 'projects/a%2Fvariables/issues'], { [`GET ${GL}/a%2Fvariables/issues`]: { body: [] } }, TOKEN);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('[]\n');
  });

  test('attachments downloads the uploads with the token; the web route is the fallback', () => {
    const secret = '0123456789abcdef0123456789abcdef';
    const old = 'fedcba9876543210fedcba9876543210';
    const m = { ...fixture('gitlab/merge-request'), description: `![log](/uploads/${secret}/build%20log.txt) ![shot](https://gitlab.com/uploads/${old}/shot.png)` };
    const r = runScript('gitlab-get.js', ['attachments', 'marcel.amirault/test-project', '133'], {
      [`GET ${MR}`]: { body: m },
      [`GET ${MR}/discussions?per_page=100&page=1`]: { body: [] },
      [`GET ${GL}/marcel.amirault%2Ftest-project/uploads/${secret}/build%20log.txt`]: { body: 'LOG', headers: { 'content-type': 'text/plain' } },
      // An instance before GitLab 17.4 has no API upload route.
      [`GET ${GL}/marcel.amirault%2Ftest-project/uploads/${old}/shot.png`]: { status: 404, body: { message: '404 Not found' } },
      [`GET https://gitlab.com/marcel.amirault/test-project/uploads/${old}/shot.png`]: { body: 'PNG', headers: { 'content-type': 'image/png' } },
    }, TOKEN);
    expect(r.code).toBe(0);
    expect(r.stderr).toBe('Note: the API upload route failed for shot.png (it needs GitLab 17.4 or later); trying the web route.\n');
    expect(r.stdout).toMatchSnapshot();
    expect(r.requests).toMatchSnapshot();
  });

  test('attachments --ticket saves the files of the MR in the ticket folder', () => {
    ticketFolder('86c1abcd');
    const secret = '0123456789abcdef0123456789abcdef';
    const r = runScript('gitlab-get.js', ['attachments', 'marcel.amirault/test-project', '133', '--ticket', '86c1abcd'], {
      [`GET ${MR}`]: { body: { ...fixture('gitlab/merge-request'), description: `![log](/uploads/${secret}/build.txt)` } },
      [`GET ${MR}/discussions?per_page=100&page=1`]: { body: [] },
      [`GET ${GL}/marcel.amirault%2Ftest-project/uploads/${secret}/build.txt`]: { body: 'LOG', headers: { 'content-type': 'text/plain' } },
    }, TOKEN);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout).map((f) => f.path)).toEqual([expect.stringMatching(/^<tmp>\/projects\/ticket-flow-tickets\/86c1abcd\/attachments\/gitlab\/[0-9a-f]{8}-build\.txt$/)]);
  });

  test('issue-attachments refuses --ticket: the ticket folder holds the MR files only', () => {
    const r = runScript('gitlab-get.js', ['issue-attachments', 'group/proj', '1', '--ticket', '86c1abcd'], {}, TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toBe('usage: --ticket goes only with attachments (the MR of the ticket).\n');
  });

  test.each([[['nope']], [['mr', 'group/proj']], [['ticket-work', 'group/proj']], [['issue-attachments', 'group/proj', '1', '2']]])('%j prints the usage with exit 110', (args) => {
    const r = runScript('gitlab-get.js', args, {}, TOKEN);
    expect(r.code).toBe(110);
    expect(r.stderr).toStartWith('usage: gitlab-get.js get <path>');
  });

  test('get prints one page and a note when there are more', () => {
    const r = runScript('gitlab-get.js', ['get', 'projects'], { [`GET ${GL}`]: { headers: { 'x-next-page': '2', 'x-total': '250' }, body: [] } }, TOKEN);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('[]\n');
    expect(r.stderr).toBe('Note: this is one page; more exist (250 items in all). Run with --all for every page, or add page=2 to the path.\n');
  });

  test('ticket-work lists the branches and MRs of each ticket; a search in all projects reads one page', () => {
    const P = `${GL}/group%2Fproj`;
    const m = fixture('gitlab/merge-request');
    const r = runScript('gitlab-get.js', ['ticket-work', 'group/proj', 'ABC-1', 'XYZ-9'], {
      [`GET ${P}/repository/branches?search=ABC-1&per_page=100&page=1`]: { body: [{ name: 'feature/ABC-1-login' }] },
      [`GET ${P}/merge_requests?source_branch=feature%2FABC-1-login&state=all&per_page=100&page=1`]: { body: [m] },
      // The MR of the branch also mentions the ticket; it is listed once.
      [`GET ${P}/merge_requests?search=ABC-1&state=all&per_page=100&page=1`]: { body: [m, { ...m, id: 2, iid: 7, references: { full: 'group/proj!7' } }] },
      [`GET ${P}/repository/branches?search=XYZ-9&per_page=100&page=1`]: { body: [] },
      [`GET ${P}/merge_requests?search=XYZ-9&state=all&per_page=100&page=1`]: { body: [] },
      [`GET ${GL.replace('/projects', '')}/merge_requests?scope=all&state=all&search=XYZ-9&per_page=100&page=1`]: {
        headers: { 'x-next-page': '2' },
        body: Array.from({ length: 100 }, (_, i) => ({ id: 100 + i, iid: i, title: `MR ${i}` })),
      },
    }, TOKEN);
    expect(r.code).toBe(0);
    expect(r.stderr).toBe('Note: stopped after 1 page(s) (100 items) of merge_requests; there are more. Narrow the query.\n');
    const out = JSON.parse(r.stdout);
    expect(out['ABC-1']).toMatchSnapshot();
    expect(out['XYZ-9'].merge_requests_in_all_projects).toHaveLength(100);
    expect(out['XYZ-9'].note).toBe('only the first 100 MRs found in all projects are listed');
  });
});

describe('clickup-get.js', () => {
  const CU = 'https://api.clickup.com/api/v2';

  test('ticket prints the header and saves the full read', () => {
    const r = runScript('clickup-get.js', ['ticket', '9hx'], {
      [`GET ${CU}/task/9hx?include_markdown_description=true&include_subtasks=true`]: { body: fixture('clickup/task') },
      [`GET ${CU}/task/9hx/comment`]: { body: fixture('clickup/comments') },
      [`GET ${CU}/comment/458/reply`]: { body: fixture('clickup/replies') },
      // The sample task waits on 8gx; a task the token cannot read gives a line, not an exit.
      [`GET ${CU}/task/8gx`]: { status: 401, body: { err: 'Team not authorized', ECODE: 'OAUTH_027' } },
    }, { CLICKUP_TOKEN: 'test-token' });
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(r.stdout).toMatchSnapshot();
    expect(r.saved).toMatchSnapshot();
    expect(r.requests).toMatchSnapshot();
  });

  test('ticket reads a related task once when two places name it', () => {
    // The sample task waits on 8gx; here it is also a linked task, so two parallel briefs ask for it.
    const r = runScript('clickup-get.js', ['ticket', '9hx'], {
      [`GET ${CU}/task/9hx?include_markdown_description=true&include_subtasks=true`]: { body: { ...fixture('clickup/task'), linked_tasks: [{ task_id: '9hx', link_id: '8gx' }] } },
      [`GET ${CU}/task/9hx/comment`]: { body: fixture('clickup/comments') },
      [`GET ${CU}/comment/458/reply`]: { body: fixture('clickup/replies') },
      [`GET ${CU}/task/8gx`]: { delay: 20, body: { id: '8gx', name: 'Set up SSO', status: { status: 'open' }, list: { name: 'Sprint Backlog' } } },
    }, { CLICKUP_TOKEN: 'test-token' });
    expect(r.code).toBe(0);
    expect(r.requests.filter((q) => q.endsWith('/task/8gx'))).toHaveLength(1);
    expect(r.stdout).toContain('- Dependencies: waits on 8gx: Set up SSO (open, list Sprint Backlog)\n- Linked tasks: 8gx: Set up SSO (open, list Sprint Backlog)');
  });

  test('ticket lists the referenced tasks and people; a task it cannot read gives a line', () => {
    const comments = fixture('clickup/comments');
    comments.comments[0].comment = [
      { text: 'See ' },
      { type: 'task_mention', text: 'abc1', task_mention: { task_id: 'abc1' } },
      { text: ' and https://app.clickup.com/t/abc2 for ' },
      { type: 'tag', text: '@Jane', user: { id: 7, username: 'Jane' } },
      { text: '\n' },
    ];
    const r = runScript('clickup-get.js', ['ticket', '9hx'], {
      [`GET ${CU}/task/9hx?include_markdown_description=true&include_subtasks=true`]: { body: fixture('clickup/task') },
      [`GET ${CU}/task/9hx/comment`]: { body: comments },
      [`GET ${CU}/comment/458/reply`]: { body: fixture('clickup/replies') },
      [`GET ${CU}/task/8gx`]: { status: 401, body: { err: 'Team not authorized', ECODE: 'OAUTH_027' } },
      [`GET ${CU}/task/abc1`]: { body: { id: 'abc1', custom_id: 'DEV-12', name: 'Login page', status: { status: 'done' }, list: { name: 'Sprint 3' } } },
      [`GET ${CU}/task/abc2`]: { status: 404, body: { err: 'Task not found' } },
    }, { CLICKUP_TOKEN: 'test-token' });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(
      [
        '- Referenced tasks (in the description and comments): 2',
        '  - abc1 (DEV-12): Login page (done, list Sprint 3), in comment 458',
        '  - abc2: (could not be read; run `task abc2` for the error), in comment 458',
        '- Mentioned people: @Jane in comment 458',
      ].join('\n'),
    );
  });

  describe('attachments --ticket', () => {
    const task = fixture('clickup/task');
    const routes = (attachment) => ({
      [`GET ${CU}/task/9hx?include_markdown_description=true`]: { body: task },
      [`GET ${CU}/task/9hx/comment`]: { body: fixture('clickup/comments') },
      [`GET ${CU}/comment/458/reply`]: { body: fixture('clickup/replies') },
      [`GET ${task.attachments[0].url}`]: attachment,
    });
    const TOKEN = { CLICKUP_TOKEN: 'test-token' };

    test('replaces the ClickUp folder of the ticket with the current files', () => {
      const dir = join(ticketFolder('9hx'), 'attachments', 'clickup');
      // A file that the task no longer has, and a folder that a failed run left.
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'old.txt'), 'old');
      mkdirSync(`${dir}.new`);
      writeFileSync(join(`${dir}.new`, 'half.txt'), 'half');
      const r = runScript('clickup-get.js', ['attachments', '9hx', '--ticket', '9hx'], routes({ body: 'ERR', headers: { 'content-type': 'text/plain' } }), TOKEN);
      expect(r.stderr).toBe('');
      expect(r.code).toBe(0);
      expect(JSON.parse(r.stdout).map((f) => f.path)).toEqual(['<tmp>/projects/ticket-flow-tickets/9hx/attachments/clickup/b53b5465-error-logs.txt']);
      expect(readdirSync(dir)).toEqual(['b53b5465-error-logs.txt']);
      expect(readFileSync(join(dir, 'b53b5465-error-logs.txt'), 'utf8')).toBe('ERR');
      expect(existsSync(`${dir}.new`)).toBe(false);
    });

    test('a failed download keeps the files of the last download', () => {
      const dir = join(ticketFolder('9hx'), 'attachments', 'clickup');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'old.txt'), 'old');
      const r = runScript('clickup-get.js', ['attachments', '9hx', '--ticket', '9hx'], routes({ status: 500, body: 'error' }), TOKEN);
      expect(r.code).toBe(112);
      expect(readdirSync(dir)).toEqual(['old.txt']);
    });

    test.each([
      [['attachments', '9hx', '--ticket', 'abc1'], "--ticket abc1 takes only the ticket's own task: attachments abc1 --ticket abc1\n"],
      [['attachments', '9hx', '--ticket', '../9hx'], 'Invalid --ticket: ../9hx\n'],
      [['task', '9hx', '--ticket', '9hx'], 'usage: --ticket goes only with attachments.\n'],
    ])('%j exits 110 before any request', (args, stderr) => {
      ticketFolder('9hx');
      ticketFolder('abc1');
      const r = runScript('clickup-get.js', args, {}, TOKEN);
      expect(r.code).toBe(110);
      expect(r.stderr).toBe(stderr);
      expect(r.requests).toEqual([]);
    });

    test('exits 110 when the ticket folder has no plan file', () => {
      const r = runScript('clickup-get.js', ['attachments', '9hx', '--ticket', '9hx'], {}, TOKEN);
      expect(r.code).toBe(110);
      expect(r.stderr).toBe('<tmp>/projects/ticket-flow-tickets/9hx has no plan file; --ticket needs a ticket folder that /tf-analyze made.\n');
      expect(existsSync(join(tmp, 'ticket-flow'))).toBe(false);
    });
  });

  test('attachments downloads the task files without the token', () => {
    const task = fixture('clickup/task');
    const r = runScript('clickup-get.js', ['attachments', '9hx'], {
      [`GET ${CU}/task/9hx?include_markdown_description=true`]: { body: task },
      [`GET ${CU}/task/9hx/comment`]: { body: fixture('clickup/comments') },
      [`GET ${CU}/comment/458/reply`]: { body: fixture('clickup/replies') },
      [`GET ${task.attachments[0].url}`]: { body: 'ERR', headers: { 'content-type': 'text/plain' } },
    }, { CLICKUP_TOKEN: 'test-token' });
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(r.stdout).toMatchSnapshot();
    expect(r.requests).toMatchSnapshot();
  });

  test('attachments refuses more than 50 files and names the download command', () => {
    const task = fixture('clickup/task');
    const attachments = Array.from({ length: 51 }, (_, i) => ({ title: `f${i}.txt`, url: `https://t1.p.clickup-attachments.com/t1/${i}/f${i}.txt` }));
    const r = runScript('clickup-get.js', ['attachments', '9hx'], {
      [`GET ${CU}/task/9hx?include_markdown_description=true`]: { body: { ...task, attachments } },
      [`GET ${CU}/task/9hx/comment`]: { body: fixture('clickup/comments') },
      [`GET ${CU}/comment/458/reply`]: { body: fixture('clickup/replies') },
    }, { CLICKUP_TOKEN: 'test-token' });
    expect(r.code).toBe(110);
    expect(r.stderr).toBe('51 attachments; the limit is 50. Use download <url> for the ones you need.\n');
  });

  test('me prints the username of the token owner', () => {
    const r = runScript('clickup-get.js', ['me'], { [`GET ${CU}/user`]: { body: { user: { id: 123, username: 'John Doe', email: 'john@example.com' } } } }, { CLICKUP_TOKEN: 'test-token' });
    expect(r.code).toBe(0);
    expect(r.stdout.trim()).toBe('John Doe');
  });

  test.each([[['nope', '9hx']], [['task', '9hx', 'extra']], [['me', 'extra']]])('%j prints the usage with exit 110', (args) => {
    const r = runScript('clickup-get.js', args, {}, { CLICKUP_TOKEN: 'test-token' });
    expect(r.code).toBe(110);
    expect(r.stderr).toStartWith('usage: clickup-get.js task <id>');
  });

  test('task without an id exits 110', () => {
    const r = runScript('clickup-get.js', ['task'], {}, { CLICKUP_TOKEN: 'test-token' });
    expect(r.code).toBe(110);
    expect(r.requests).toEqual([]);
  });

  test('CLICKUP_API_URL moves every request to that base', () => {
    const r = runScript('clickup-get.js', ['task', '9hx', '--fields', 'id'], {
      'GET https://proxy.example.com/clickup/v2/task/9hx?include_markdown_description=true': { body: fixture('clickup/task') },
    }, { CLICKUP_TOKEN: 'test-token', CLICKUP_API_URL: 'https://proxy.example.com/clickup/v2/' });
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ id: '9hx' });
  });

  test('task prints the fields of the task', () => {
    const r = runScript('clickup-get.js', ['task', '9hx', '--fields', 'id,name,status.status'], { [`GET ${CU}/task/9hx?include_markdown_description=true`]: { body: fixture('clickup/task') } }, { CLICKUP_TOKEN: 'test-token' });
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ id: '9hx', name: 'Fix login bug', 'status.status': 'in progress' });
  });

  test('comments reads every page with the start cursor and prints them oldest first', () => {
    const sample = fixture('clickup/comments').comments[0];
    // ClickUp gives 25 comments a page, newest first; the next page starts at the last one.
    const page1 = Array.from({ length: 25 }, (_, i) => ({ ...sample, id: String(100 - i), date: String(2000 - i), reply_count: 0 }));
    const page2 = [{ ...sample, id: '75', date: '1975', reply_count: 0 }, { ...sample, id: '74', date: '1974', reply_count: 0 }];
    const r = runScript('clickup-get.js', ['comments', '9hx'], {
      [`GET ${CU}/task/9hx/comment`]: { body: { comments: page1 } },
      [`GET ${CU}/task/9hx/comment?start=1976&start_id=76`]: { body: { comments: page2 } },
    }, { CLICKUP_TOKEN: 'test-token' });
    expect(r.code).toBe(0);
    const ids = [...r.stdout.matchAll(/^### Comment (\d+)$/gm)].map((m) => m[1]);
    expect(ids).toEqual(Array.from({ length: 27 }, (_, i) => String(74 + i)));
  });

  test('download refuses a host that is not a ClickUp attachment host', () => {
    const r = runScript('clickup-get.js', ['download', 'https://example.com/x.txt'], {}, { CLICKUP_TOKEN: 'test-token' });
    expect(r.code).toBe(110);
    expect(r.stderr).toBe('attachment URL https://example.com is not an allowed attachment host.\n');
  });
});

describe('API base URLs', () => {
  test.each([
    ['github-get.js', { GITHUB_API_URL: 'http://api.example.com' }, 'GITHUB_API_URL must be a plain https URL: http://api.example.com\n'],
    ['gitlab-get.js', { GITLAB_URL: 'gitlab.example.com' }, 'GITLAB_URL is not a URL: gitlab.example.com\n'],
    ['clickup-get.js', { CLICKUP_API_URL: 'https://user:secret@api.example.com' }, 'CLICKUP_API_URL must be a plain https URL: https://user:secret@api.example.com\n'],
  ])('%s refuses an invalid base URL with exit 110 before any request', (script, env, stderr) => {
    const r = runScript(script, ['get', 'x'], {}, { GITHUB_TOKEN: 't', GITLAB_TOKEN: 't', CLICKUP_TOKEN: 't', ...env });
    expect(r.code).toBe(110);
    expect(r.stderr).toBe(stderr);
    expect(r.requests).toEqual([]);
  });
});

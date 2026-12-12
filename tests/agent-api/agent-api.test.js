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
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '../..');
const fixture = (name) => JSON.parse(readFileSync(join(import.meta.dir, 'fixtures', `${name}.json`), 'utf8'));

let tmp;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'agent-api-test-'));
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

/**
 * Runs a script with the fake fetch, as the hooks run it, with only the given token in the
 * environment (no GITLAB_URL or real token from the shell).
 * @param {string} script For example `github-get.js`.
 * @param {string[]} args
 * @param {Record<string, object>} routes `"<METHOD> <url>"` to `{ status?, headers?, body? }`.
 * @param {Record<string, string>} [env] The token, for example `{ GITHUB_TOKEN: 'test-token' }`.
 * @returns {{ code: number, stdout: string, stderr: string, requests: string[], saved: string | null }}
 *   The output with the temp folder as `<tmp>`, the requests sorted, and the text of the saved full read.
 */
function runScript(script, args, routes, env = {}) {
  writeFileSync(join(tmp, 'routes.json'), JSON.stringify(routes));
  writeFileSync(join(tmp, 'requests.log'), '');
  const p = Bun.spawnSync(
    ['bun', '--no-env-file', `--config=${join(ROOT, 'claude/bin/bunfig.toml')}`, `--preload=${join(import.meta.dir, 'fake-fetch.js')}`, join(ROOT, 'claude/bin', script), ...args],
    { env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: tmp, FAKE_ROUTES: join(tmp, 'routes.json'), FAKE_LOG: join(tmp, 'requests.log'), ...env } },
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

  test('pr prints the header and saves the full read', () => {
    const r = runScript('github-get.js', ['pr', 'octocat/Hello-World', '1347'], {
      [`GET ${GH}/pulls/1347`]: { body: pr },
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
    }, TOKEN);
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(r.stdout).toMatchSnapshot();
    expect(r.saved).toMatchSnapshot();
    expect(r.requests).toMatchSnapshot();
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
});

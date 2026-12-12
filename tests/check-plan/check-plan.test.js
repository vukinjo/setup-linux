// Tests of the sub-task checks of ticket-flow/check-plan.js (rules.md rule 16): data-depends and .subtask-text.
// Run: bun test tests/check-plan
// The fixture is the example plan file of the repository, which has the steps S1, S2 and S3.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { check } from '../../ticket-flow/check-plan.js';

const example = readFileSync(join(import.meta.dir, '../../ticket-flow/examples/plan-example.html'), 'utf8');

/**
 * The example plan with attributes added to the opening tags of steps, and optional HTML added at the end of a step.
 * @param {Record<string, string>} attrs Step ref to the attributes to add, for example `{ S2: 'data-depends="S1"' }`.
 * @param {Record<string, string>} [inner] Step ref to the HTML to add before `</section>` of that step.
 * @returns {string[]} The problem texts of check().
 */
const problems = (attrs, inner = {}) => {
  let html = example;
  for (const [ref, a] of Object.entries(attrs)) html = html.replace(`<section class="step" id="${ref}"`, `<section class="step" id="${ref}" ${a}`);
  for (const [ref, h] of Object.entries(inner)) {
    const start = html.indexOf(`<section class="step" id="${ref}"`);
    const end = html.indexOf('</section>', start);
    html = html.slice(0, end) + h + html.slice(end);
  }
  return check(html).map((p) => `${p.ref}: ${p.text}`);
};

describe('sub-task dependencies', () => {
  test('a dependency chain and a sub-task text in Markdown pass', () => {
    expect(problems({ S2: 'data-depends="S1"', S3: 'data-depends="S1, S2"' },
      { S3: '<script type="text/markdown" class="subtask-text">Adds the check.\n\n## Depends on\n\nnone</script>' })).toEqual([]);
  });

  test('a dependency on a step that does not exist is reported', () => {
    expect(problems({ S2: 'data-depends="S9"' })).toEqual([expect.stringMatching(/^S2: data-depends names S9, which is not a step/)]);
  });

  test('a step that depends on itself is a cycle', () => {
    expect(problems({ S2: 'data-depends="S2"' })).toEqual([expect.stringMatching(/^S2: the dependencies form a cycle: S2 -> S2/)]);
  });

  test('a cycle through several steps is reported once', () => {
    expect(problems({ S1: 'data-depends="S3"', S2: 'data-depends="S1"', S3: 'data-depends="S2"' }))
      .toEqual([expect.stringMatching(/^S1: the dependencies form a cycle: S1 -> S3 -> S2 -> S1/)]);
  });

  test('a sub-task text that is not in a Markdown script is reported', () => {
    expect(problems({}, { S1: '<div class="subtask-text">Adds the check.</div>' }))
      .toEqual([expect.stringMatching(/^S1: the sub-task text must be in <script type="text\/markdown" class="subtask-text">/)]);
  });
});

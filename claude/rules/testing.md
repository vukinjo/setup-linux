---
paths:
  - "**/*.test.*"
  - "**/*.spec.*"
  - "**/*_test.*"
  - "**/*Test.*"
  - "**/test/**"
  - "**/tests/**"
  - "**/__tests__/**"
---

# Writing and reviewing tests

- Test only observable behavior through the public interface (and the DOM for UI code). Do not test internal, private or protected properties or methods.
- A test has value if it can fail for a reason that a user or a consumer of the code cares about, and only for such a reason. A consumer is anything that uses the code from outside: another service, a client of the API, a job, a scheduled task or another module. A test must meet all four criteria:

| # | Criterion | Question |
| --- | --- | --- |
| 1 | It can fail | Does a realistic change of the code make it fail? Check with a quick mutation: change the code, run the test, then restore the code. |
| 2 | It protects a contract | Does it check behavior that the public interface, the docs or the task promise? Or behavior a consumer relies on (a response shape, a stored value, an event, a status, a side effect)? |
| 3 | It adds something | Does a bug that it catches go unnoticed without it? Or does another test, a test of a lower layer or a check in the build already catch the same bug? |
| 4 | It fails only for real breaks | Does it stay green when the code changes but the behavior does not (a refactor, a rename of internals, a change of a value that the contract does not fix)? |

- Do not delete a test only because it is small, simple or fast. A one-line check of a contract value has value if no other test checks it (criterion 3). The same applies to a list of contract values: each item is trivial, but together they are the contract.
- If a gap is in a path that an existing test already sets up, add an assertion to that test. Do not write a new test.

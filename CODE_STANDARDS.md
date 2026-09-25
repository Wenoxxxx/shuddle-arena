# General Code Standards

These are strict, language-agnostic rules for any code written in this project. They apply regardless of stack — frontend, backend, scripts, infra, ML code, etc. Language- or framework-specific rules (linters, formatters, style guides) layer on top of this, they don't replace it.

## Core Principles

Write code that is **correct, readable, safe, and maintainable**. Prefer clarity over cleverness. Optimize for the next person (or agent) who has to read and change this code, not for fewer keystrokes now.

---

## 1. Naming & Structure

- Use descriptive, unambiguous names for variables, functions, classes, and files. No single-letter names except loop indices or well-known math variables.
- Name things by what they *are* or *do*, not by their type or implementation detail (`userList` → `users`, not `data` or `arr`).
- Extract magic numbers and strings into named constants.
- Keep functions small and focused on one responsibility. If a function needs a "and" in its description, split it.
- Keep nesting shallow — prefer early returns/guard clauses over deeply nested conditionals.
- Group related code together; separate unrelated concerns into different modules/files.
- Avoid dead code, commented-out blocks, and unused variables/imports — delete, don't comment out.

## 2. Types & Explicitness

- In typed languages, use explicit types for public function signatures (parameters and return values) even when inference would work.
- Avoid "any"-like escape hatches (`any`, untyped `Object`, `interface{}` misuse) — use the narrowest type that's actually correct, or an explicit "unknown"-like type plus validation.
- Make illegal states unrepresentable where practical (enums/sum types over loose strings or booleans-as-flags).
- Don't silently coerce or truncate types — make conversions explicit.

## 3. Error Handling

- Never swallow errors silently. If you catch an error, either handle it meaningfully, log it with context, or re-throw — don't catch-and-ignore.
- Fail loudly and early for programmer errors (invalid arguments, broken invariants); fail gracefully for expected runtime conditions (network errors, missing files, bad user input).
- Error messages must be descriptive and actionable — include what failed and relevant context (not just "Error occurred").
- Don't use exceptions/errors for normal control flow.
- Validate inputs at system boundaries (API handlers, CLI args, file parsers) before trusting them internally.

## 4. Security

- Never hardcode secrets, API keys, passwords, or tokens in source code — use environment variables or a secrets manager.
- Sanitize and validate all external input (user input, query params, file contents, API responses) before using it in queries, commands, file paths, or rendered output.
- Use parameterized queries / prepared statements — never build SQL (or shell commands) via string concatenation with untrusted input.
- Avoid `eval`-like dynamic code execution on untrusted input.
- Default to least privilege: minimal file/network/DB permissions needed for the task.
- Don't log sensitive data (passwords, tokens, full credit card numbers, etc.).

## 5. Concurrency & Async

- Always handle the result (success and failure) of asynchronous operations — no unawaited promises/futures or ignored callback errors.
- Guard shared mutable state accessed from multiple threads/processes/async tasks.
- Avoid race conditions in file writes, DB updates, and caches — use locks, transactions, or atomic operations where correctness depends on ordering.
- Set timeouts on network calls and external processes; don't let a hung dependency hang the whole system.

## 6. Testing

- New logic that isn't trivial (branching, edge cases, calculations) should be covered by a test.
- Tests must contain real assertions — no test that only exercises code without checking the result.
- Cover edge cases explicitly: empty input, null/None, zero, negative numbers, very large input, duplicate entries, malformed data.
- Keep tests independent — no test should depend on another test's side effects or run order.
- Don't leave skipped/disabled tests or debug-only test flags in committed code.

## 7. Documentation & Comments

- Comments explain *why*, not *what* — the code itself should make the "what" obvious through naming and structure.
- Document non-obvious business logic, workarounds, and any deliberate deviation from the "normal" approach (with a reason).
- Public functions/APIs get a short doc comment describing purpose, parameters, return value, and error conditions.
- Keep READMEs and setup docs in sync with actual behavior — stale docs are worse than no docs.

## 8. Performance

- Don't optimize prematurely — write clear code first, profile before optimizing hot paths.
- Avoid obviously wasteful patterns: repeated work inside loops that could be hoisted out, N+1 queries, unbounded recursion, loading entire datasets into memory when streaming/pagination is available.
- Be mindful of algorithmic complexity on data that can grow — avoid O(n²) or worse on collections with unbounded size.

## 9. Dependencies

- Don't add a new dependency for something a few lines of code can do.
- Pin dependency versions where the ecosystem supports it; avoid unpinned "latest" in anything that ships.
- Remove unused dependencies.
- Check that a new dependency is actively maintained and has a compatible license before adding it.

## 10. Version Control Hygiene

- Commits should be small and scoped to one logical change, with a clear message describing *why*, not just *what*.
- Never commit secrets, `.env` files, build artifacts, or large binary blobs that belong in `.gitignore`.
- Don't commit commented-out code, leftover debug prints, or TODOs without an owner/ticket reference.
- Keep generated/build output out of version control unless there's a specific reason to track it.

## 11. Consistency

- Match the existing style, patterns, and file organization of the surrounding codebase, even if you'd personally do it differently — raise the inconsistency separately rather than mixing styles in one change.
- Run the project's formatter/linter (if one exists) before considering work done; don't hand-format around an automated tool.
- Reuse existing utilities/helpers instead of writing a parallel implementation.

---

## Priorities When Rules Conflict

1. **Correctness** — the code must do what it's supposed to do.
2. **Security** — never trade safety for convenience or speed.
3. **Readability/maintainability** — the next reader should understand it without archaeology.
4. **Performance** — optimize only where it's actually needed, backed by evidence.

When automated tooling (linters/formatters) exists for the language in use, defer to it for style-level rules; use this document for everything tooling can't check.

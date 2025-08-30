# GitHub CLI Workflow for Task Management - IssuePilot

## Introduction

1. This guide describes an approach to managing project work using only GitHub Issues and the `gh` CLI (or API if needed).

---

## 2. Label Taxonomy

| Purpose      | Labels (examples)                                                      |
| ------------ | ---------------------------------------------------------------------- |
| **Status**   | `status/todo` · `status/in-progress` · `status/review` · `status/done` |
| **Priority** | `prio/high` · `prio/medium` · `prio/low`                               |

Exactly **one** status label per issue; priority is optional.

---

## 3. Issue Body Structure

Every task issue body should contain these sections, in this order:

```markdown
## Description (Why)
Briefly explain the purpose and context of the task.

## Acceptance Criteria (What)
- [ ] Each criterion should be a clear, testable outcome
- [ ] Example: User can log in with valid credentials

## Implementation Plan (How)
1. High-level steps to deliver the task
1.1 Sub-level step to deliver.

```

You may enforce this with a template (`.github/ISSUE_TEMPLATE/task.md`) in your repo, or simply require the structure in each issue body.

## Guidelines for Defining a Task

## Title
- Use a clear, concise, imperative phrase that summarises the task (e.g., "Add GraphQL resolver").

## Description (the *why*)
- Explain the purpose and context—*why* the work is needed.
- Keep it short; **do not** include implementation details or code snippets.

## Acceptance Criteria (the *what*)
- Define specific, measurable outcomes that must be met for the task to be complete.
- Write each criterion as a checkbox (`- [ ]`) so progress is visible.
- Principles:
  - **Outcome-oriented**: focus on the result, not the method.
  - **Testable / verifiable**: objective pass/fail.
  - **Clear & concise**: avoid ambiguity.
  - **Complete**: collectively cover the scope.
  - **User-focused** where relevant.
- Examples
  - Good: `- [ ] User can successfully log in with valid credentials`
  - Good: `- [ ] System processes 1 000 requests per second without errors`
  - Bad: `- [ ] Add a new function handleLogin() in auth.ts`

## Implementation Plan (the *how*)
- Outline high-level steps to achieve the Acceptance Criteria.
- This plan may evolve; update it in comments if it changes.

## Implementation Comments
- Added as issue comments.
- Added **during** or **after** development.
- Summarise approach, key decisions, challenges, trade-offs, and affected files.

## Task Granularity
- Tasks must be **atomic** and **testable**. If work is too large, split it.
- Avoid forward references—do not link to tasks that do not yet exist.
- Example of *wrong* split:
  1. "Add API endpoint for user data"
  2. "Define the user model and DB schema"
  *(endpoint depends on a model that doesn't exist yet)*
- Example of *correct* split:
  1. "Add system for handling API requests"
  2. "Add user model and DB schema"
  3. "Add API endpoint for user data"

---

## 4. Task Lifecycle: Day-to-Day Management

### 4.1. Create a Task

**Option A: Interactive (recommended for humans)**

```bash
gh issue create \
  --template task \
  --title "Implement GraphQL resolver" \
  --label status/todo,prio/high
```

This opens your editor with pre-filled sections for Description, Acceptance Criteria, and Implementation Plan.

**Option B: One-shot CLI (for scripts/AI agents)**

```bash
gh issue create \
  --title "Implement GraphQL resolver" \
  --label status/todo,prio/high \
  --body $'# Description (Why)\nExpose product data via GraphQL for the mobile app.\n\n# Acceptance Criteria (What)\n- [ ] Resolver returns correct data for happy path\n- [ ] Error responses match REST API\n- [ ] P95 latency ≤ 50 ms at 100 RPS\n\n# Implementation Plan (How)\n1. Scaffold resolver\n2. Add unit & integration tests\n3. Benchmark performance'
```

*(Use `\n` for newlines; headings must match the template for downstream automation.)*

---

### 4.2. Identify Work

List all open tasks:

```bash
gh issue list --label status/todo --sort created
```

Or filter by priority:

```bash
gh issue list --label status/todo,prio/high
```

---

### 4.3. Start Work

Assign the issue to yourself and set status:

```bash
gh issue edit 42 --add-assignee @me --remove-label status/todo --add-label status/in-progress
```

---

## 4.4. Add Progress Updates

Post interim updates and notes as comments, is an LLM agent, preface with your nomdel name of system name (e.g. o3, Claude Code, Codex).

```bash
gh issue comment 42 --body "Claude Code Update: basic resolver implemented, integration tests next."
```

If the Implementation Plan changes, note the update:

```bash
gh issue comment 42 --body "Plan update: switching to dataloader pattern."
```

---

### 4.5. Move to Review

When you open a pull request (see section 5), set status to review:

```bash
gh issue edit 42 --remove-label status/in-progress --add-label status/review
```

---

### 4.6. Close the Task

After the PR is merged and all Acceptance Criteria are ticked:

```bash
gh issue comment 42 --body "# Implementation Notes\nImplemented X, refactored Y."
gh issue edit 42 --add-label status/done --remove-label status/review
gh issue close 42
```

---

## 5. Code Workflow (Branching, PRs, Reviews)

**(Optional but recommended for traceability)**

1. **Create a branch for the issue**

   ```bash
   git switch -c 42-graphql-resolver
   ```

2. **Commit with issue reference**

   ```bash
   git add .
   git commit -m "Add GraphQL resolver (#42)"
   ```

3. **Push and create a PR linked to the issue**

   ```bash
   git push -u origin 42-graphql-resolver
   gh pr create --fill --issue 42
   ```

4. **Review and merge**

   * Ensure CI passes and reviewers approve.
   * Merge via UI or:

     ```bash
     gh pr merge --auto
     ```
   * If your commit/PR uses a closing keyword (e.g., `Fixes #42`), GitHub will auto-close the issue.
     Otherwise, close the task as described above.

---

## 6. Definition of Done

A task is **Done** only when:

1. All Acceptance Criteria are ticked.
2. Code is merged to `main` with passing CI (if branching is used)
3. Implementation Notes are posted.
4. Issue has `status/done` and is closed.

---

## 7. CLI Quick Reference

| Action            | Example command                                                                |
| ----------------- | ------------------------------------------------------------------------------ |
| **Create task**   | `gh issue create --template task --title "Add OAuth" --label status/todo`      |
| **List tasks**    | `gh issue list --label status/todo`                                            |
| **View tasks**    | `gh issue view`                                                                |
| **View task**     | `gh issue view 42`                                                             |
| **Assign/start**  | `gh issue edit 42 --add-assignee @me --add-label status/in-progress`           |
| **Add update**    | `gh issue comment 42 --body "Update: …"`                                       |
| **Change status** | `gh issue edit 42 --remove-label status/in-progress --add-label status/review` |
| **Close task**    | `gh issue close 42 --comment "Resolved by #51"`                                |

| **Code Actions** |                                           |
| ---------------- | ----------------------------------------- |
| Create branch    | `git switch -c 42-new-feature`            |
| Commit & link    | `git commit -m "Implement feature (#42)"` |
| Push & PR        | `gh pr create --fill --issue 42`          |
| Merge PR         | `gh pr merge --auto`                      |

---

## 8. Tips for AI Agents

* Use `gh issue view <id> --json title,body,labels` for machine-readable output.
* Always post comments for real-time progress updates.
* Maintain exactly one status label per issue.

---

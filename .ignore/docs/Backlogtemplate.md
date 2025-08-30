# 🧠 LLM Task Creation Guide (Markdown-Only)

This document defines exactly how a large language model (LLM) should generate new **project tasks** in **Markdown format**, to be used as GitHub Issues or similar.

---

## ✅ Output Format

The LLM must return a single Markdown document beginning with a **YAML front matter block** followed by the issue body. This defines the **task metadata** and its structured content.

### YAML Front Matter

This block must appear at the very top of the Markdown file:

```yaml
---
title: Add user authentication endpoint
status: status/todo
prio: prio/medium
---
```

**Rules:**

* `title`: A concise, imperative summary of the task
* `status`: Always `status/todo` for new tasks
* `prio`: One of `prio/high`, `prio/medium`, or `prio/low` (default to `prio/medium` if unspecified)

Do **not** add other fields or comments inside the YAML block.

---

### Body Structure

The YAML front matter must be followed by the issue body, using **exactly these three sections**, in this order, with these heading formats:

```markdown
## Description (Why)
<Explain the purpose and context of the task>

## Acceptance Criteria (What)
- [ ] <Verifiable outcome 1>
- [ ] <Verifiable outcome 2>

## Implementation Plan (How)
1. <High-level step>
1.1 <Sub-step if needed>
```

Do not wrap the full output in code fences. This must be a valid Markdown document beginning with the YAML block and continuing with the body.

---

### Body

This must follow the structure below exactly. The three sections must use the following headings:

```markdown
## Description (Why)
<Explain the purpose and context. Keep it brief and non-technical.>

## Acceptance Criteria (What)
- [ ] <Each criterion must describe a verifiable outcome>
- [ ] <Avoid mentioning specific code or files>

## Implementation Plan (How)
1. <List high-level implementation steps>
1.1 <Use decimal sub-steps if needed>
````
---

## 📚 Section Guidance

### ## Description (Why)

* 1–3 concise sentences
* Explain the purpose, problem, or context
* No implementation details

✅ Example:

> This feature allows users to reset their password via email, improving account recovery.

---

### ## Acceptance Criteria (What)

* Use `- [ ]` checkboxes
* 2–6 items typically
* Each item must:

  * Be **testable** (pass/fail)
  * Focus on **outcomes**, not methods
  * Avoid file names or functions

✅ Example:

```markdown
- [ ] Users can request a password reset email
- [ ] Email contains a working reset link
- [ ] Error message shown for unknown email address
```

❌ Bad:

```markdown
- [ ] Add resetPassword() to userService.ts
```

---

### ## Implementation Plan (How)

* Ordered list of high-level steps
* Use sub-steps (`1.1`, `1.2`) if helpful
* Avoid file paths and specific functions

✅ Example:

```markdown
1. Design password reset flow
1.1 Define token schema
1.2 Add expiration rules
2. Implement email template and logic
3. Write tests for reset flow
```

---

## 🧩 Task Granularity

* Tasks must be **atomic**: complete, testable, and reviewable on their own
* Split large tasks into smaller ones
* Do not reference tasks that don’t yet exist

✅ Good:

```
1. Add user model
2. Add endpoint using model
```

❌ Bad:

```
1. Add user endpoint (depends on model that doesn't exist yet)
```

---

## ⚠️ Fallback Behaviour

If information is missing or ambiguous:

* Infer purpose from the title
* Use safe defaults (e.g., `prio/medium`)
* Never guess technical implementation details
* If uncertain, include a fallback comment *outside* the Markdown:

> ⚠️ Assumptions made due to limited input. Revise as needed.

---

## ✅ Final Checklist

Before outputting a task, ensure:

* [x] Clear imperative title
* [x] `status/todo` label included
* [x] One `prio/` label included or defaulted
* [x] Body contains all 3 sections with correct headings
* [x] Acceptance Criteria describe testable outcomes
* [x] No code, file names, or CLI commands present
* [x] Output is plain Markdown (no code blocks)

---

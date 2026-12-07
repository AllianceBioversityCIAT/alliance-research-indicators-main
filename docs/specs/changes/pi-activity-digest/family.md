# Spec Family — PI Activity Digest (AC-1825)

> Replace per-event delegate notifications with one periodic, PI-oriented email that summarizes what changed, a few figures, and what still needs action across all of a PI's projects.

---

## 0. Document Control

- **Family path:** `docs/specs/changes/pi-activity-digest/`
- **Parent spec / Feature:** `PI Delegates / PI Activity Digest`
- **Date created:** `2026-11-24`
- **Last updated:** `2026-11-24`
- **Spec-family status:** `open`
- **Owner / Squad:** David Casañas / ARI
- **Linked PRD section:** [`docs/prd.md`](../../../prd.md) — notifications; PI Delegates
- **Linked TRD section:** [`docs/trd/trd.md`](../../../trd/trd.md) — cron jobs, broker/email, app_config
- **Requirement source:** Jira epic [AC-1825](https://cgiarmel.atlassian.net/browse/AC-1825), idea [PARI-261](https://cgiarmel.atlassian.net/browse/PARI-261), stories AC-1826 / AC-1827 / AC-1828 (read 2026-11-24 via Jira MCP)
- **Branch:** `AC-1825-PI-Oriented-Periodic-Activity-Digest-Instead-of-Per-Event-Delegate-Notifications` — one branch for the whole epic (owner decision 2026-11-24: the three stories depend on each other)
- **Approval Mode:** gated

---

## 1. Context & Splitting Rationale

The epic ships already split into three Jira stories, and the split matches real technical cut points:

1. **Data** (AC-1826): a read-only aggregation that turns a PI and a period into a structured payload. No email or schedule. It can be tested in isolation.
2. **Content** (AC-1827): the email template that renders that payload. It needs the mockup image attached to the epic and the reporting team's copy.
3. **Delivery** (AC-1828): STAR Parameters, the cron, the recipients, the non-Prod redirect and the delivery log table.

**Cycle resolved by design:** AC-1826 says the period start comes from AC-1828's delivery log. To keep child 1 independent, child 1 takes the period as an **input**, and child 3 owns the log table and the period resolver.

MoSCoW: all three **Must**. The dependency forces the order. Children are worked one at a time on the same branch: propose → specify → execute → archive, then the next one.

---

## 2. Child Specs Manifest

| # | Spec Path | Title / Scope | Depends on | Parallel-safe | Status | Owner |
|---|---|---|---|---|---|---|
| 1 | `pi-activity-digest/pi-digest-aggregation` | **AC-1826**: per-PI, per-period payload: delegate changes, new projects, project statistics, pending tasks, `no_activity` flag; batch over all PIs | `none` | `yes` | `done` (archived 2026-11-27: `archive/2026-11-27-changes--pi-activity-digest--pi-digest-aggregation`) | David Casañas |
| 2 | `pi-activity-digest/pi-digest-email` | **AC-1827**: email content: subject and period, the reporting team draft's four sections (Portfolio Overview, Action Required, Activity Since Last Digest, Projects with No Results Reported; owner OQ-7 ruling 2026-11-30, Announcements out), hide empty sections, counts-only version, deep links, seeded `sec_template` template, SYSTEM_ADMIN HTML preview | `pi-digest-aggregation` | `no` | `done` (archived 2026-12-03: `archive/2026-12-03-changes--pi-activity-digest--pi-digest-email`) | David Casañas |
| 3 | `pi-activity-digest/pi-digest-schedule` | **AC-1828**: STAR Parameters (enabled, frequency, day, time), scheduled job, To PI / CC delegates, non-Prod redirect, failure isolation, delivery log table and period resolver | `pi-digest-aggregation`, `pi-digest-email` | `no` | `pending` | David Casañas |

### Status Vocabulary
- `pending`: proposed, drafted, or awaiting a prerequisite child.
- `active`: approved and in `/akili-execute`.
- `done`: implementation and `/akili-test` complete and verified.
- `blocked`: blocked by an external dependency or a prerequisite child.

`Parallel-safe: no` on 2–3: same server module and same branch (root `CLAUDE.md` §4.3).

Child folders are created when each child's turn comes. A row here is the prior registration the Closed-Set Rule requires.

---

## 3. Dependency Graph

```mermaid
graph TD
    C1["1. pi-digest-aggregation (AC-1826)"] --> C2["2. pi-digest-email (AC-1827)"]
    C1 --> C3["3. pi-digest-schedule (AC-1828)"]
    C2 --> C3
```

---

## 4. Closed-Set Rule (Non-Negotiable)

> [!IMPORTANT]
> The child table in Section 2 is the **exhaustive child set** of this family. Adding, removing or re-ordering a child requires a HITL-approved edit of this manifest first. The family is `complete` only when all three children are `done`.

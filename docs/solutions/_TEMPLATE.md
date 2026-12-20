---
title: "<lesson in glossary terms>"
date: YYYY-MM-DD
last_updated: YYYY-MM-DD
as_of: <commit SHA the code claims were checked against>   # base-branch SHA, not a mixed workspace
area: <module or surface>
problem_type: defect | wrong-assumption | process | tooling | best-practice
severity: low | medium | high
owner_caught: false
applies_when:
  - <situation a future agent will be in when this matters>
tags: [<failure-class>]
form: check | standard | learning
check: <path or command of the mechanical check, or "judgement — none possible">
promoted: no   # no | proposed | yes (harness CHANGELOG version)
---

# <title>

## Failure
What happened, with evidence (PR, commit, log line, screenshot).

## Fix
What changed.

## Constraint
The rule this creates for future work.

## Why it is durable
Without this record, would a future agent working from the current tree still repeat the mistake? Say why.

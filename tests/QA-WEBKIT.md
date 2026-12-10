# GRIDIRON QA – WebKit incident (2026-12-10)

## Evidence
- Production baseline: V6.21, commit 11f2666a59742e37f2ff4c7d4a21d7577d7b838e. No app or training data changes.
- PR run 48611422214, artifact 16434894197: first #session mouse click (call@242) leaves text "Training starten"; second click (call@250) changes it to "Training beenden". Missing report is downstream of missed start.
- PR run 48615404142 attempt 2, artifact 16439253014: first #session mouse click (call@165) leaves "Training starten". Rest timer decreases; session timer remains 0:00. Final page snapshot shows "Bereit". No evidence of incorrect elapsed-time arithmetic.
- Owner reported real-iPhone manual acceptance 8/8. This does not rule out intermittent app bugs.

## Hypothesis and experiment
Mobile Playwright profiles were using mouse clicks for a touch interface. A missed activation could be related to WebKit input delivery or smooth scrolling; exact mechanism remains unproven. Use native Playwright touch taps for session activation on touch profiles and retain real mouse clicks on desktop. No forced clicks, DOM dispatch, automatic retries, added sleeps or weakened assertions. Require the button and persisted running timestamp to change immediately after activation, verify set and timer persistence, and capture pointer/touch/click events and state before/after start and stop. Repeat all three earlier risks ten times each plus the timer scenario twenty times. Failures remain blocking.

## Acceptance
45 standard browser tests + 30 original iPhone repetitions + 20 timer repetitions = 95 per run. Require clean checks; repeat full run on unchanged head for confidence. A successful run demonstrates the tested input path, not proof that all physical iPhone or pointer paths are bug-free. No merge without owner approval. Artifacts contain only synthetic test data.

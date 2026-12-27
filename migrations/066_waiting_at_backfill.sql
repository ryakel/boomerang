-- Give every waiting task a start for its wait (2026-12-27, BOOM-80).
--
-- `waiting_at` was only stamped by the app's status menu, so tasks set to
-- waiting any other way had none and "waiting N days" fell back to
-- last_touched, which every edit resets. upsertTask() now stamps it on every
-- write (server/waitingClock.js). This fills in the rows that already exist,
-- once, from the best date known. Where an edit had already bumped
-- last_touched the true start is gone; the wait counts from there.
UPDATE tasks SET waiting_at = last_touched
WHERE status = 'waiting' AND (waiting_at IS NULL OR waiting_at = '');

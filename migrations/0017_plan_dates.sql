-- Stripe's own dates for a subscription, in unix ms, for Settings to show. `until` is when the plan stops here, days later.
-- The end of the period paid for; null while a renewal is unpaid.
ALTER TABLE plans ADD COLUMN paid_until INTEGER;
-- When a subscription its owner cancelled ends; null while it renews.
ALTER TABLE plans ADD COLUMN cancel_at INTEGER;
-- 1 while Stripe goes on with the same plan at the end of that period; null when it was cancelled, a smaller plan starts then
-- or a payment is due.
ALTER TABLE plans ADD COLUMN renews INTEGER;

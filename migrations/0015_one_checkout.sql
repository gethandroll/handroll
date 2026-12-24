-- One checkout page at a time (src/core/billing.ts), so nobody pays twice, and what a person is told if they did.
-- `checkout` is Stripe's id of the last checkout page opened for the account. The next one is opened only once that one is
-- closed and unpaid. A row made for it alone has `until` 0, which is Free.
ALTER TABLE plans ADD COLUMN checkout TEXT;
-- When a payment that was not needed was cancelled, in unix ms.
ALTER TABLE plans ADD COLUMN refund INTEGER;

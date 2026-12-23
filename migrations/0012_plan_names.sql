-- The paid plans' keys are the names people read: 'hobby' and 'pro' (PLANS in src/contract.ts).
UPDATE plans SET plan = CASE plan WHEN 'standard' THEN 'hobby' ELSE 'pro' END WHERE plan IN ('standard', 'plus');

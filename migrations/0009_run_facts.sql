-- Faptele rulării zilnice (scripts/lib/run-facts.mjs), ca JSON: pasul în lucru și bara zilei cât rulează (semnalul
-- „step”), apoi, la sfârșit, ce e de făcut de mână, ce n-a mers și restul. Din ele desenează worker/watch.ts e-mailul
-- către contact@destraja.ro (email/run-report.mjs); un rând fără fapte se scrie ca înainte, din summary și problems.
ALTER TABLE runs ADD COLUMN facts TEXT;

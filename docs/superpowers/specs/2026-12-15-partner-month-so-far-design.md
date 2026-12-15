# Partner "This month so far" list - design (short)

**Intent.** A venue sees nothing about what it will owe until a statement is sent after the 8th of
the next month. Show it, during the month, the visits already completed and the commission on each,
so January's bill holds no surprise. The user asked for the commission amount to be shown.

**Goals.** A read-only section at the top of the partner Statements tab: date, reference, guest
(first name + last initial), bill amount, commission, and a running total, marked as an estimate.

**Non-goals / anti-goals.** No bill, statement, status or database change. No second copy of the
commission rules. It must never read as a final bill.

**Constraints.** Same rules as the draw-up (`commissionFor`, `effectiveRate`, `countsAsCompleted`
from `@vardenia/core`); month = Beirut calendar month of the booking's END; the chosen place only
(`placeIds`); access enforced as the signed-in owner.

**Approaches.** (1) Reuse the core pure functions in a small read-only helper (chosen: numbers match
the later statement). (2) Run `drawUpStatements` in a dry-run mode (rejected: it writes bookings and
refuses an unfinished month). (3) A stored running total (rejected: new table, can drift).

**Decided.** Shown: completed visits with an amount whose commission is above zero. Not shown: waived,
reported-problem, no-amount, or venue with no rate (a one-line count of "waiting for an amount" is
shown). Hidden when the venue has no rate. Appears even when the venue has no statements yet.

**Left to the builder.** Exact copy, in all ten languages.

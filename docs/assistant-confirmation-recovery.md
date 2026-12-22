# Contacts confirmation recovery

The Contacts receipt proves that the exact stored command committed. If it is absent, the request could have ended before reaching PostgreSQL, rolled back, or still be waiting to commit. The current confirmation stays unverified in all three cases. Repeated Yes checks the receipt and leaves the original write alone. A negative lookup is insufficient to show “Not saved” or invite a replacement.

## Candidate for a later change

Run the Contacts write, its receipt, and the Assistant outcome in one PostgreSQL transaction. Add a privileged cancellation operation that takes the same proposal row lock. Both operations must use the stored proposal and check current ownership. The execution path must also require server proof for the claimed confirmation and call the existing Contacts permission checks as the signed-in member.

- If the execution transaction wins the lock and commits, cancellation returns the saved outcome with a matching receipt.
- If cancellation wins the lock, it closes the proposal without a write. An execution request that arrives later returns the closed outcome.
- If execution rolls back, cancellation can acquire the lock and close the proposal. The member can make a fresh proposal and give a new Yes after that result is confirmed.
- If the outcome cannot be read or closed, it remains unverified.

Tag proposals that use this path. Leave older, unresolved proposals on exact receipt lookup. The older write path never acquired this lock, so the new cancellation operation cannot establish that one of those writes will stay absent. Keep the pending-to-running claim behind the verified server route and prevent an old execution path from being used for a proposal on the new path.

## Runtime authorization boundary

A reviewed migration would add a Contacts-only executor and a server-only close operation. The executor would accept the proposal ID and proof of the server's recorded Yes. It would verify the signed-in member, claim proof, proposal kind, and stored command inside the transaction. The existing Contacts command must still check permissions as that member. The executor would accept no replacement action, record ID, or actor supplied by the browser.

The close operation would use the verified member and proposal from the Assistant route, with explicit intent to close an unresolved confirmation. It could only close a current member's unresolved Contacts proposal under the new execution path. It would use the same row lock and return the committed result if execution already won. Neither operation needs a new credential or broader Contacts access. The migration and its narrow grants need Assistant and Contacts database review before implementation is shipped.

The regression tests cover the current behavior on a missing receipt and a disposable PostgreSQL fixture for the proposed protocol. The fixture tests execution first, cancellation first, rollback, mismatched authority, and legacy proposals. It has no application or migration entry point.

A second check used two sessions against a disposable PostgreSQL 16 cluster. The second session waited on the proposal lock in all three schedules. Execution followed by commit left one receipt. Cancellation before execution and rollback before cancellation left zero. Neither cancelled proposal could run afterward.

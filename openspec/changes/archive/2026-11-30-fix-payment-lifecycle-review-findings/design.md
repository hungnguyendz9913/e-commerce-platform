## Context

The worker orders candidates by deadline and ID. Payment status already returns both an attempt status and its order's payment status. Customer order detail currently includes only a summary of the latest online attempt.

## Decisions

- Keep a per-worker cursor containing the deadline and ID of the last visited order. Process at most 50 orders at a time and limit each pass to orders created by its start time. Advance past failed orders, then restart at the beginning after reaching the end. Workers continue using the existing transactional order lock for all business effects.
- Use the order status for the result heading. Keep attempt status visible, and poll while the backend reports the order may still change through payment or reconciliation. Refresh when the page regains focus and use backend action permissions.
- Keep the existing latest online attempt summary in order detail. Add a first history page and use an ownership-scoped cursor for older attempts. Select customer-visible status transitions and successful charge references explicitly. Order attempts by descending attempt number with creation time and ID for older records.

## Risks and Trade-offs

Reconciliation positions are process-local. A restart starts a new pass, and multiple workers may select the same orders. PostgreSQL still serializes their business effects. Orders created during a pass can wait until the next pass. The customer history uses bounded pages and a bounded transition summary for each attempt.

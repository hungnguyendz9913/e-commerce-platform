## Context

Checkout deducts stock and reserves voucher usage inside a serializable transaction. Orders already expose a payment status, and the schema has transaction and webhook receipt tables.

## Goals / Non-Goals

Provide a configurable local provider with authentic webhook verification and recovery. Preserve COD and keep historical provider values readable. Financial settlement and refunds are future capabilities.

## Decisions

- A payment row represents one attempt. Mock sessions carry provider state independently of the attempt. Each valid verified event has one database receipt. Successful events record a unique charge reference.
- New mock checkout uses `MOCK`. Legacy online checkout method values can map to the simulator when enabled. Historical placeholder records remain visible and cancellable without inventing historical provider outcomes.
- The order row is locked first for payment callbacks, retry, reconciliation, and order management. A partial unique constraint backs the single active attempt. Successful online orders require a future refund workflow before cancellation or refund.
- Failure and gateway cancellation allow another attempt within the original checkout deadline. Checkout stock and voucher reservations remain held during that window. Expiration or order cancellation releases the reservation once. Late success for a terminal or superseded attempt is audited and does not reopen the order.
- Simulated outcomes are persisted before a signed IPN is processed. Reconciliation uses the provider's persisted result and the same event handler. Multiple instances can repeat this work safely.
- Opt-in demo mode requires a locally generated secret. Customer routes use ownership checks and existing auth. The result page resolves payment status through the API.

## Risks / Trade-offs

The simulator runs in the same process as the payment module, with an independent provider-state table. A real provider would need its own remote client and a compensation workflow for late captures. Failed orders reserve stock until canceled or until the checkout deadline.

## MODIFIED Requirements

### Requirement: Get payment status

The system SHALL allow an authenticated customer to read the status of their own payment attempt and the authoritative payment status of its order. Result pages SHALL present the order status prominently, preserve the selected attempt's status, and refresh backend-provided action eligibility as the order changes.

#### Scenario: Customer checks payment status

- GIVEN a payment belongs to the authenticated customer's order
- WHEN `GET /payments/{paymentId}/status` is called
- THEN the system returns attempt status, order payment status, and action eligibility without provider secrets.

#### Scenario: Customer revisits a failed attempt

- GIVEN a later attempt has started or paid the order
- WHEN the customer opens the failed attempt's result or leaves it open while the order changes
- THEN the result presents the current order payment status separately from the failed attempt
- AND the historical attempt does not offer actions that the backend disallows.

## ADDED Requirements

### Requirement: Fair payment reconciliation

Each reconciliation worker SHALL process eligible orders in bounded batches and SHALL allow later eligible orders to progress even when earlier orders fail repeatedly. Failed orders SHALL remain eligible for retry. Reconciliation SHALL keep using transactional order locking for payment and reservation effects.

#### Scenario: A batch repeatedly fails

- GIVEN the first full batch of eligible orders fails reconciliation
- WHEN the worker processes subsequent batches
- THEN it visits later eligible orders and retries failed orders on a subsequent pass.

#### Scenario: Workers reconcile the same order

- GIVEN multiple workers see the same expired order
- WHEN they reconcile concurrently
- THEN stock and voucher reservations are released once.

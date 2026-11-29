## ADDED Requirements

### Requirement: Online payment and fulfillment consistency

The system SHALL serialize cancellation, payment finalization, expiration, and fulfillment changes against the order. Cancellation or expiration of an unpaid simulated online order SHALL release its stock and voucher reservation once.

#### Scenario: Payment succeeds before order cancellation

- GIVEN a verified payment success wins the order transaction
- WHEN the order is subsequently canceled through normal order management
- THEN the operation is rejected pending a refund workflow.

#### Scenario: Expiration closes an unpaid order

- GIVEN the checkout deadline is reached without a successful eligible outcome
- WHEN reconciliation runs
- THEN it closes the order and releases the reservation in the same transaction.

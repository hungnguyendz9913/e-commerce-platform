## MODIFIED Requirements

### Requirement: Payment result handling

The web app SHALL show the current backend order payment status as the result and the selected payment attempt status separately. It SHALL refresh status and action eligibility while payment can still settle or close and when the customer returns to the page.

#### Scenario: Payment success state

- GIVEN the payment status API reports that the order was paid
- WHEN the customer opens an earlier failed attempt
- THEN the page shows the successful order result and identifies the selected attempt as failed
- AND offers navigation to the order and storefront without retry or continuation actions.

#### Scenario: Pending retry

- GIVEN a newer attempt is pending or processing
- WHEN the customer opens a previous attempt or leaves it open during the retry
- THEN the page reflects the aggregate order status as it changes
- AND displays actions only for the selected attempt if allowed by the API.

#### Scenario: Payment failed state

- GIVEN the payment status API reports an order payment failure
- WHEN the result page renders
- THEN the page shows the failed order payment status and links to the order
- AND offers a retry only if the API permits it.

#### Scenario: Payment canceled state

- GIVEN the payment status API reports that the order payment is canceled or expired
- WHEN the result page renders
- THEN the page shows the corresponding status and links to the order
- AND offers a retry only if the API permits it.

#### Scenario: Payment pending state

- GIVEN the payment status API reports an order payment is pending or processing
- WHEN the result page renders
- THEN it displays the current order status and updates it as verification progresses.

#### Scenario: Demo payment controls excluded

- WHEN the customer opens the production payment-result page
- THEN the page reads payment status from the backend and has no controls to set a simulated outcome.

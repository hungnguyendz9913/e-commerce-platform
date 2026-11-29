## MODIFIED Requirements

### Requirement: Get current cart

The system SHALL allow an authenticated customer to retrieve their active cart.

#### Scenario: Customer gets own cart

- GIVEN a customer is authenticated
- WHEN `GET /cart` is called
- THEN the system returns the customer's active cart with items, subtotal, discount, shipping fee, tax if applicable, and total
- AND each item includes product information needed to identify it in the storefront.

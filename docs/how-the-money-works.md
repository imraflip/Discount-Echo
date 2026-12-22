# How the money works

This page explains how Discount Echo works out what a new deal owes to older customers. The same deal and the same promises always give the same amount, to the cent.

## The rules

1. **The deal's real price.** A deal's price per seat per year is what it actually pays over its whole term. Free months pay nothing, a price that changes from year to year is averaged over the term, and other currencies are converted at the rate fixed on that deal or contract.
2. **Does the promise cover this deal?** Each promise says which deals it covers: segments, regions, products, number of seats and term length. It may also apply to active customers only, or for a limited time after signing. A promise ends with its contract, and it never fires on that customer's own deal.
3. **Does it fire?** A best-price promise fires when the new price is below the customer's own price by more than the promise's tolerance.
4. **What is owed?** The price difference per seat, times the customer's seats, times a number of months divided by 12. A forward price match uses the months left in the customer's term. A rebate uses the number of months written in the promise.
5. **Cap and rounding.** If the promise has a cap, the amount stops there. The amount is then rounded to a whole cent once, by the promise's own rule: half up, half even or down.
6. **Several promises for one customer.** Promises marked as stacking add up. Otherwise only the largest is owed.
7. **The total** is the sum of what each customer is owed.

A promise to match free months or payment days owes the better term, not money, so it never changes the total.

Amounts are kept as exact fractions until the single rounding step, so no part of a cent is lost along the way.

## A worked example

Halden Freight, a made-up company, is offered 400 seats at a list price of $600.00 with a 30% discount for 12 months. Brightwater Logistics, also made up, bought 500 seats at $480.00 for 36 months. Its contract was signed 14 months ago and promises that no Enterprise customer buying 250 seats or more will get a better price in the first 36 months.

| Step | Working | Result |
| --- | --- | --- |
| The deal's real price | $600.00 less 30%, no free months | $420.00 per seat per year |
| Brightwater's price | $480.00 for all 36 months | $480.00 per seat per year |
| Is the deal covered? | Enterprise, 400 seats, signed 14 months ago | Yes |
| Does it fire? | $420.00 is below $480.00, tolerance 0% | Yes |
| Price difference | $480.00 - $420.00 | $60.00 per seat per year |
| Months left | 36 - 14 | 22 months |
| Amount owed | $60.00 x 500 x 22 / 12 | $55,000.00 |
| Cap and rounding | No cap, already a whole cent | $55,000.00 |

Brightwater is owed $55,000.00.

## The lowest safe price

The lowest safe price is the lowest price per seat at which no best-price promise fires. In this example it is $480.00, a 20% discount. At $479.99, one cent lower, Brightwater's promise fires and $9.17 is owed: $0.01 x 500 x 22 / 12, rounded half up.

When the matching discount is not a round number, it is rounded down to the nearest 0.01%, so the price never drops below the safe one.

## What it does not do

Discount Echo is a decision aid. It works from the promises people enter or confirm, and it does not give legal advice on what a contract means.

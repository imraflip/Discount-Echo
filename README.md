# Discount Echo

A rep offers Halden Freight 30% off to close a renewal. Three older contracts promised those customers that nobody would get a better price. Discount Echo shows the bill on the Jira ticket before anyone approves the deal: **$104,000.00 owed back to three customers**, and exactly why.

![A deal ticket showing $104,000.00 owed to three customers](docs/images/canvas.png)

Other deal checks ask whether a discount is allowed. Discount Echo asks what it costs you with every other customer. It is a Forge app for Jira, made for deal desks, sales operations and finance teams.

Halden Freight and every other company in the demo are made up.

**Try it:** follow the [setup guide for judges](docs/setup-for-judges.md). It has the install link and a tour with the numbers you should see.

**[Install Discount Echo](https://developer.atlassian.com/console/install/16777873-19f3-47a9-8fac-377b4cf80f13?signature=AYABeP8qOo%2BWi2qLm1QsUv8gWTIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBBM5xx7OeiEDl4q0KBqGSAQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDMA8XlJbrUDFz5NF6wIBEIA7uEmc%2F8kR%2FBbkmboy%2BUT22gJDEB98p3NzmnQeVRVUjO9mUYAOMyTgZkpZDpdcZwT8Tp4%2B%2F9RUVXsHTOAAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGhkWQS7z2rLUUTVgcT%2B31jAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMlQrUg%2BPQ53SJ5OS5AgEQgDuLxzlGHXg5t%2BJGEn4k%2Bnl%2BIrnQwanxSm0KHcoBruvZhSKjuH1Sog3QykO%2BLW%2BGCsFJimeKP5Oz9JoStQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAb5rkczE3p1uR5tDggzFOIAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAx3tgWcF%2FDHNHLhv0MCARCAO1yfBf3eLQleN%2BuI3KJFTIXqLxgPakSDGuoRIsSp6fqIe6K9gU2YhntK2Spjh2hYP7njQvUdzkqu2vyrAgAAAAAMAAAQAAAAAAAAAAAAAAAAAE8OQUqR72dycmy8cI%2B%2FCkb%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ63aaeRC3W7UOrPdrhdJu7ZTKviYC0U%2BZ8bmxpDy6DXHRoWM2ZfrAiYYmDt96v404V9HTDekpi3iMDRtvSK40mFZ0%3D&product=jira)** on a Jira Cloud site, then follow the [setup guide](docs/setup-for-judges.md).

## What it does

**Shows who is owed.** Move the discount, seats, term or free months on the ticket. Lines to affected customers appear and disappear as you go, each with its amount.

**Shows the working.** Every amount opens into the steps behind it, down to the cent. Near misses say which rule stopped a promise from applying.

![The steps behind one customer's amount](docs/images/drawer.png)

**Finds the lowest safe price.** This is the lowest price per seat at which no best-price promise applies. One click puts it on the deal.

**Holds the approval.** Once a Jira admin adds the approval check to a workflow, Jira refuses to approve a deal that owes something until a finance approver acknowledges it. The acknowledgement leaves a decision note in the comments, with the amounts and the account owners to tell. If the deal or the register changes, it goes out of date.

![Jira refusing to approve the deal](docs/images/refusal.png)

**Records what you approved.** Once a deal is in Approved, a project admin can apply it to the register from the ticket. The promises it set off are matched to the new price or term, and the deal is added as a contract, so later deals are not billed for the same price drop again. The latest apply can be undone, as long as the register has not changed since.

**Keeps the promises in one place.** The Discount Echo page in the project holds customers, contracts and promises. While you write a promise, it shows which open deals it would hit.

![The register of customers and promises](docs/images/register.png)

**Helps you find old promises.** Paste contract text, and the app suggests promises, each beside the sentence it came from. Nothing counts until a person confirms it.

![A suggested promise beside its source sentence](docs/images/reading.png)

## How it works

- **One pricing engine.** The ticket, the server and the approval check run the same TypeScript code. AI has no part in the amounts: the same deal, promises and date always give the same result.
- **Exact money.** Amounts are whole cents and exact fractions, rounded once at the end. [How the money works](docs/how-the-money-works.md) explains the rules with a worked example.
- **The server decides.** Permissions are checked on the server for every request, and the approval check works the deal out again from saved data. If it cannot read that data, it blocks the approval.
- **Contract reading is separate.** It uses an Atlassian-hosted model through Forge LLM, only when someone asks for it. A suggestion is dropped if its sentence is not in the pasted text word for word. The app does not save the pasted text. A project admin can turn reading off.
- **Data stays on Atlassian.** Data is stored in Forge SQL, and the app has no external connections.

### Permissions the app asks for

| Scope | Why |
| --- | --- |
| `read:jira-work` | Check what the person may do, show open deal tickets in the promise preview, and read a ticket's status before applying its deal |
| `write:jira-work` | Create the demo ticket and add the decision note |
| `read:jira-user` | Search for finance approvers and show their names |
| `storage:app` | Keep the register, deals and acknowledgements |
| `report:personal-data` | Report the stored account IDs to Atlassian each week and erase closed accounts |

## Limits

- Discount Echo is a decision aid. It works from the promises people enter or confirm, and it does not give legal advice on what a contract means.
- The approval check needs a company-managed Jira project, and a Jira admin has to add it to the workflow.
- Applying a deal is done on the ticket panel or the Discount Echo tab, and only while the ticket's status is named Approved.
- Contract reading takes pasted text, up to 60,000 characters. It does not open PDF files.
- Exchange rates are typed in on each deal and contract. The app does not look them up.
- Products are fixed to Core and Insights in this version.

## Run it yourself

You need Node.js, the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/) and a Jira site you administer.

```sh
npm install
npm --prefix static/panel install
npm --prefix static/register install
forge register
npm run build
forge deploy
forge install
```

`forge register` gives your copy its own app ID. Run `npm run build` again before each deploy that changes a screen.

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the ticket panel and the project page |
| `npm test` | Runs the unit, golden and property tests |
| `npm run typecheck` | Checks types in the server code and both screens |
| `npm run lint` | Runs `forge lint` |
| `npm run test:e2e` | Runs the browser tests against a real Jira site |

The property tests compare the engine with a second, simpler implementation on thousands of random cases. The browser tests use a Chrome that is already signed in to Jira. They are written for our demo site and for Chrome on Windows reached from WSL, so change `e2e/helpers/` before running them elsewhere.

| Folder | What is in it |
| --- | --- |
| `src/engine` | The pricing engine |
| `src/services`, `src/resolvers`, `src/storage` | Server rules, request handlers and the database |
| `src/validator` | The approval check |
| `src/consumers` | Contract reading in the background |
| `static/panel`, `static/register` | The ticket panel and the project page |
| `test`, `e2e` | Tests |

## License

[MIT](LICENSE)

# Setup guide for judges

In this tour you will see a 30% discount that owes $104,000.00 to three older customers, watch Jira refuse to approve it, and then approve it as finance.

You can see the deal and the amounts after steps 1 to 3. Step 4 adds the approval check to Jira's workflow.

**You need** a Jira Cloud site where you are a Jira admin. Every company in the demo is made up.

## 1. Install the app

Open this link, choose your Jira site and accept the permissions:

**[Install Discount Echo](https://developer.atlassian.com/console/install/16777873-19f3-47a9-8fac-377b4cf80f13?signature=AYABeP8qOo%2BWi2qLm1QsUv8gWTIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBBM5xx7OeiEDl4q0KBqGSAQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDMA8XlJbrUDFz5NF6wIBEIA7uEmc%2F8kR%2FBbkmboy%2BUT22gJDEB98p3NzmnQeVRVUjO9mUYAOMyTgZkpZDpdcZwT8Tp4%2B%2F9RUVXsHTOAAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGhkWQS7z2rLUUTVgcT%2B31jAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMlQrUg%2BPQ53SJ5OS5AgEQgDuLxzlGHXg5t%2BJGEn4k%2Bnl%2BIrnQwanxSm0KHcoBruvZhSKjuH1Sog3QykO%2BLW%2BGCsFJimeKP5Oz9JoStQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAb5rkczE3p1uR5tDggzFOIAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAx3tgWcF%2FDHNHLhv0MCARCAO1yfBf3eLQleN%2BuI3KJFTIXqLxgPakSDGuoRIsSp6fqIe6K9gU2YhntK2Spjh2hYP7njQvUdzkqu2vyrAgAAAAAMAAAQAAAAAAAAAAAAAAAAAE8OQUqR72dycmy8cI%2B%2FCkb%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ63aaeRC3W7UOrPdrhdJu7ZTKviYC0U%2BZ8bmxpDy6DXHRoWM2ZfrAiYYmDt96v404V9HTDekpi3iMDRtvSK40mFZ0%3D&product=jira)**

## 2. Choose a project

Use a **company-managed** project, which newer Jira sites call a space. Jira does not offer this kind of approval check in team-managed ones. A new, empty project is best, because the approval check will apply to every ticket that uses its workflow.

You need permission to administer the project and create tickets in it. A new ticket must not need any required fields besides its summary.

## 3. Set up the demo book

1. Open the project and choose **Discount Echo** in its navigation. If it is not in view, look under **More** or **Apps**.
2. Choose **Set up the demo book**.
3. Leave **Add me as a finance approver** ticked. You need it in step 6.
4. Choose **Set up the demo book** again to confirm.

**You should see** "The demo book is ready" and twelve customers. Choose the **Open** button beside the message to go to the demo ticket, **Renewal: Halden Freight**.

If you see an error straight after installing, wait a minute and choose **Try again**. The app may still be preparing its database.

## 4. Add the approval check to the workflow

1. Open the project's settings and choose **Workflows**. You can also go straight to this address, with your own site and project key:
   `https://YOUR-SITE.atlassian.net/plugins/servlet/project-config/PROJECT-KEY/workflows`
2. Choose **Edit workflow** (the pencil).
3. If there is no status named **Approved**, add one, and let any status move to it. Use that exact name, because applying a deal looks for it.
4. If nothing leads out of Approved, choose **Add Transition**. Set it from **Approved** to **To Do**, name it `Back to To Do` and choose **Create**. You will use it in step 7.
5. Choose the transition that leads **into Approved**, then choose **Add Rule**.
6. Search for `Discount`, choose **Discount Echo approval check**, then choose **Select**.
7. Jira says the rule requires no configuration. Choose **Add**.
8. Choose **Update workflow**.

## 5. Explore the deal

Open the **Renewal: Halden Freight** ticket and find the **Discount Echo** panel. If it is not showing, choose **Discount Echo** in the apps menu under the ticket title.

| Do this | You should see |
| --- | --- |
| Look at the panel | **Owed back: $104,000.00 to 3 customers**: Brightwater Logistics $55,000.00, Orrin Media $40,000.00 and Kestrel Health $9,000.00 |
| Choose Brightwater Logistics | The steps that lead to $55,000.00. Choose **Close** when you are done |
| Move **Term** from 12 to 24 months | Kestrel Health disappears and the total drops to $95,000.00, because that promise only covers 12-month deals |
| Set **Term** back to 12 and **Free months** to 2 | $340,946.67 to 5 customers. Penrose Energy is also owed 2 free months |
| Set **Free months** back to 0, then choose **Use lowest safe price** | The discount becomes 20%, which is $480.00 per seat, and nothing is owed |
| Set **Discount** back to 30 | $104,000.00 again |

These changes are only a trial until you choose **Save terms**, so there is no need to save. If you did save, set the values back to 30%, 400 seats, 12 months and 0 free months, and save again.

## 6. Try to approve it

1. Reload the ticket and move it to **Approved**. Jira refuses:

   > Discount Echo: $104,000.00 is owed to 3 customers. A finance approver must acknowledge it on this ticket first.

2. In the panel, find **Approval check** and choose **Acknowledge cost**. Check the list, then choose **Acknowledge cost** again.
3. Look at the ticket's comments. The decision note names who acknowledged the cost, the amounts and the account owners to tell. Reload if it is not there yet.
4. Move the ticket to **Approved** again. This time it goes through.

## 7. Apply the deal, then undo it

Keep the ticket in **Approved** for this step.

1. Reload the ticket. In the panel, find **Ready to apply to the register**. It lists what will change, for example Brightwater Logistics' protected price going from $480.00 to $420.00, and Halden Freight joining the register.
2. Choose **Apply to register**, then choose **Apply to register** again to confirm.

**You should see** "Applied to the register", and nothing owed at these terms. The customers who were owed are now matched at $420.00.

3. Choose **Undo apply**, then choose **Undo apply** again. The panel shows $104,000.00 owed to 3 customers again.

The acknowledgement is now out of date, because the register changed. Move the ticket back to **To Do** and try to approve it: Jira refuses until a finance approver acknowledges the cost again.

## 8. Write your own promise

Try to break the math with your own numbers, or use the ones below.

1. If the ticket is in Approved, move it back to **To Do**. The preview only lists deals that are not done.
2. On the **Discount Echo** page, choose **Add customer**. Enter the name `Juniper Rail`, segment **Enterprise**, region **EMEA**, status **Active** and currency `USD`. Choose **Save**.
3. Choose **Add contract**. Enter product **Core**, 200 seats, a term of 24 months, a price of 500.00 per seat, and the date one year ago today as **Signed on**. Leave the rest as it is and choose **Save**.
4. Choose **Add promise**. Keep **Best price**, tick **Enterprise**, **EMEA** and **Core**, and leave the rest as it is.

**You should see** the Halden Freight ticket in the preview with $16,000.00. That is ($500.00 - $420.00) x 200 seats x 12 / 12 months.

Choose **Save promise** and reload the ticket. It now shows $120,000.00 to 4 customers. The earlier acknowledgement is out of date, because the register changed.

## 9. Read a contract

1. On the **Discount Echo** page, open **Penrose Energy** and choose **Read contract text**.
2. Choose **Try the demo contract**, then **Read contract**. Reading can take a minute.
3. Each suggestion appears beside the sentence it came from. Find the best-price one, check that it covers Enterprise, EMEA and Core with a forward price match, and choose **Confirm promise**. If something differs, choose **Edit** first.
4. Reload the Halden Freight ticket.

**You should see** Penrose Energy owed $6,375.00. The total is $126,375.00 to 5 customers if you added Juniper Rail, or $110,375.00 to 4 if you did not.

The contract also promises to match payment days. You can confirm that one too. It adds nothing to this deal, because Halden Freight gets the same 30 days as Penrose Energy.

A model suggests the promises, so the wording and number of suggestions can vary. Nothing counts until you confirm it, and the amounts are always worked out by ordinary code.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| The approval goes through although money is owed | Check that you chose **Update workflow**, and that the rule is on the transition you are using |
| **Acknowledge cost** is greyed out | Read the reason beside it. Either save your terms first, or add yourself under **Settings**, **Edit**, **Add a person** on the Discount Echo page |
| "The register already has customers, so the demo book was not added." | The demo book only goes into an empty register. Remove the customers first, or use another project |
| Jira would not create the demo ticket | New tickets in this project need more required fields. Use another project |
| There is no **Ready to apply to the register** card | Check that the ticket's status is named **Approved**, that you administer the project, and reload the ticket |
| **Apply to register** or **Undo apply** is greyed out | Read the reason under it. Applying needs a current acknowledgement. Only the latest apply can be undone, and only while the register has not changed since |
| Contract reading has reached its hourly limit | Try again after the hour, or write the promise by hand |
| An error with a reference code | Choose **Try again**. If it keeps happening, send us the code |

## Clean up

Open the workflow, remove **Discount Echo approval check** from the transition and choose **Update workflow**. Do this before you uninstall the app, or Jira may keep refusing the move. Then uninstall the app and delete the test project.

[How the money works](how-the-money-works.md) explains every rule behind the amounts.

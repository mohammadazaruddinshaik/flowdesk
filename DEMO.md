# FlowDesk walkthrough · 2 minutes 45 seconds

Before recording, use separate browser profiles for Creator A, Creator B and Reviewer. Keep Creator A at sign-in and the others signed in. Use synthetic data. Hide credentials, email addresses, password prompts, browser autofill and session details. Prepare a cropped test summary. Pause the recording during credential entry and any long waits.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:15 | Show sign-in, cut to Creator A’s workspace and point to the counts. | “FlowDesk separates request creation from review. Supabase verifies my identity and the server reads my assigned role.” |
| 0:15–0:40 | Create **Demo · Monitor** with “Compare two monthly reports side by side.” Save the draft. Show the status and actions. | “I can check a private draft before submitting it. The server assigns ownership, status and the initial version.” |
| 0:40–1:00 | Search for the unique title in Creator B’s workspace. Show the Reviewer queue without this draft or a creation button. Return to A and submit the monitor request. | “Another Creator cannot see my request. Reviewers cannot see drafts. Submission moves the item into the shared queue.” |
| 1:00–1:35 | As A, open New request → Draft with AI. Enter “I need a USB-C dock to connect a laptop to two displays.” Generate once. Apply the preview, edit the title to **Demo · Dock**, add “Needed for the shared desk” to the description, save and submit. | “The model suggests a title and description. Both are validated and editable. I decide what to save and when to submit. I can also type the request manually.” |
| 1:35–2:05 | As Reviewer, refresh and search for “Demo ·”. Open the monitor request, approve and confirm. Reject the dock request and confirm. Open Decision history. | “Only submitted requests can be decided. Each action includes the displayed version. If two people decide at once, one write succeeds and the other must refresh.” |
| 2:05–2:30 | Refresh A’s page. Show Approved and Rejected, filter by status and open a final record. Switch to a phone-width viewport and open navigation. | “I can track both outcomes. A final decision removes the cancellation option. The same controls work on a narrow screen.” |
| 2:30–2:45 | Show the actual Vitest summary and targeted Playwright result. Avoid account details and request payloads. | “The local suite covers workflow rules, API errors and database policies. Browser checks exercised real accounts, competing transitions and AI draft persistence.” |

For the longer walkthrough, have the transition validator, writer identity migration and concurrency test ready. Explain why tests use different accounts and why access checks also run in PostgreSQL.

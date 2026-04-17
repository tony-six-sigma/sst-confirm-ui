# sst-confirm-ui

A one-click confirmation endpoint for Notion records. Send a link, someone clicks **Confirm** or **Decline**, the Notion record's status updates, and they see a clean result page. No login, no dashboard, no app install.

Originally built as the interview-confirmation flow for **Six Sigma Talent K.K.** (bilingual executive recruiting in Tokyo). Extracted as a standalone component because the pattern is reusable — any time you want to send someone a confirmation link tied to a Notion record, this is the primitive.

## Example use cases

- **Interview confirmations** — candidate clicks the link in their email, interview status flips to Confirmed.
- **RSVP / event attendance** — pulled from a Notion events database.
- **Contract sign-off** — low-stakes "yes, I received this" acknowledgment without a DocuSign subscription.
- **Shipping/delivery confirmation** — driver clicks Confirmed when they arrive.

Anything where a single person needs to respond yes/no to a specific Notion record, and you want a serverless, no-login URL that updates the record when clicked.

## How it works

One Vercel serverless function. No build step, no client-side JS, no database of its own — your Notion is the source of truth.

```
GET /api/confirm?id=<notionPageId>&action=confirm
GET /api/confirm?id=<notionPageId>&action=decline
```

On request, the function:

1. Fetches the Notion page by ID.
2. Checks if the status has already been set (idempotent — showing an "already responded" page instead of re-mutating).
3. Otherwise, PATCHes the status select field to the new value.
4. Renders a color-coded HTML card with optional detail fields (Candidate, Client, Date, etc.) pulled from the same record.

## Color states

| State | Color | Triggered when |
| --- | --- | --- |
| Confirmed | green  | Fresh confirm |
| Declined  | red    | Fresh decline |
| Already responded | blue   | Status was already set |
| Invalid link      | red    | Missing or bad query params |
| Not found         | gray   | Notion returned 404 for the id |
| Error             | orange | Anything else (network, auth, schema) |

## Deploy

```bash
git clone https://github.com/tony-six-sigma/sst-confirm-ui.git
cd sst-confirm-ui
npm install

vercel env add NOTION_API_KEY     # Notion integration token (required)
vercel env add ORG_NAME           # Shown in the card footer (optional)
vercel env add BRAND_COLOR        # Hex for the logo color (optional)

vercel --prod
```

Your endpoint is live at `https://your-project.vercel.app/api/confirm`.

## Configure for your schema

All Notion property names live in the `CONFIG` object at the top of `api/confirm.ts`:

```ts
const CONFIG = {
  statusProperty: "Confirmation Status",
  confirmedValue: "Confirmed",
  declinedValue: "Declined",

  detailFields: [
    { label: "Candidate", type: "rollup",  property: "Candidate Name" },
    { label: "Client",    type: "rollup",  property: "Client Name" },
    { label: "Date",      type: "date",    property: "Interview Date" },
    { label: "Format",    type: "select",  property: "Interview Format" },
    { label: "Stage",     type: "select",  property: "Meeting Stage" },
  ],
  // ...
};
```

If a detail field doesn't exist on your record, it's silently skipped. Add/remove/reorder freely.

## Design notes

**Why Notion, not a database?** Most teams already have a Notion database for whatever they're confirming — sendouts, events, orders. Duplicating that state in Postgres just to track "did they click the link" is wasted work. Notion as the primary store means status changes are visible in whatever view the team already uses.

**Why a GET endpoint, not POST?** GET links work from anywhere — email, SMS, any messaging app. Calling out from a POST form would need JS. A GET link you can paste into any channel.

**Why idempotent on repeat clicks?** If someone forwards the email or clicks twice, we don't want to flip their response back and forth. First click wins; subsequent clicks show an "already responded" page with the current state.

**Why no auth?** The Notion page ID is effectively an unguessable token (a v4 UUID). Anyone with the link can respond. For high-stakes confirmations you'd want signed URLs or a second factor, but for "please confirm your interview" the link is sent directly to the recipient and that's enough.

## License

MIT.

---

Built by [Tony Nakada](https://github.com/tony-six-sigma) · [sixsigmatalent.com](https://sixsigmatalent.com) · Part of the [Six Sigma Talent internal platform](https://github.com/tony-six-sigma).

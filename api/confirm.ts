/**
 * One-click Confirmation Endpoint
 *
 * A single Vercel serverless function that renders a confirm/decline result
 * page for any Notion record. Designed for sending "please confirm" links
 * where the recipient should never have to log in or think twice.
 *
 * GET /api/confirm?id=<notionPageId>&action=confirm|decline
 *
 * On confirm: sets the record's status select field to the confirmed value.
 * On decline: sets it to the declined value.
 * If already responded: shows an "already responded" page instead of mutating.
 *
 * Returns a self-contained HTML card with color-coded states:
 *   green  — confirmed
 *   red    — declined / invalid
 *   blue   — already responded
 *   orange — server error
 *   gray   — not found
 *
 * Environment variables:
 *   NOTION_API_KEY  — Notion integration token (required)
 *   ORG_NAME        — displayed in the footer (default: "Your Team")
 *   BRAND_COLOR     — hex for the footer logo (default: #C0392B)
 */

import type { VercelRequest, VercelResponse } from "@vercel/node";

const NOTION_API_VERSION = "2022-06-28";

const CONFIG = {
  statusProperty: "Confirmation Status",
  confirmedValue: "Confirmed",
  declinedValue: "Declined",

  // Optional detail fields rendered on the result page. If a property doesn't
  // exist on the record, it's simply skipped. Customize to match your schema.
  detailFields: [
    { label: "Candidate", type: "rollup",  property: "Candidate Name" },
    { label: "Client",    type: "rollup",  property: "Client Name" },
    { label: "Date",      type: "date",    property: "Interview Date" },
    { label: "Format",    type: "select",  property: "Interview Format" },
    { label: "Stage",     type: "select",  property: "Meeting Stage" },
  ] as Array<{ label: string; type: "rollup" | "date" | "select" | "title"; property: string }>,

  orgName: process.env.ORG_NAME || "Your Team",
  brandColor: process.env.BRAND_COLOR || "#C0392B",
};

// --- Notion helpers ---

async function notionFetch(path: string, options: RequestInit = {}): Promise<any> {
  const res = await fetch(`https://api.notion.com/v1${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.NOTION_API_KEY}`,
      "Notion-Version": NOTION_API_VERSION,
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) throw new Error(`Notion ${res.status}: ${await res.text()}`);
  return res.json();
}

function getRollupText(page: any, prop: string): string {
  const p = page.properties?.[prop];
  if (!p || p.type !== "rollup") return "";
  const arr = p.rollup?.array || [];
  if (!arr.length) return "";
  const first = arr[0];
  if (first.type === "rich_text") return first.rich_text?.map((t: any) => t.plain_text).join("") || "";
  if (first.type === "title")     return first.title?.map((t: any) => t.plain_text).join("") || "";
  if (first.type === "people")    return first.people?.map((p: any) => p.name).join(", ") || "";
  if (first.type === "select")    return first.select?.name || "";
  return "";
}

function getTitle(page: any, prop: string): string {
  const p = page.properties?.[prop];
  return p?.title?.map((t: any) => t.plain_text).join("") || "";
}

function getSelect(page: any, prop: string): string {
  const p = page.properties?.[prop];
  return p?.select?.name || "";
}

function getDate(page: any, prop: string): string {
  const p = page.properties?.[prop];
  return p?.date?.start || "";
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// --- HTML renderer ---

function renderPage(opts: {
  title: string;
  icon: string;
  headerColor: string;
  message: string;
  details?: { label: string; value: string }[];
}): string {
  const detailsHTML = opts.details?.length
    ? `<div class="details">${opts.details
        .map(
          (d) =>
            `<div class="detail-row"><span class="detail-label">${esc(d.label)}</span><span class="detail-value">${esc(d.value)}</span></div>`
        )
        .join("")}</div>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(opts.title)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
      background: #f0f2f5;
      min-height: 100vh;
      display: flex; align-items: center; justify-content: center;
      padding: 24px;
    }
    .card {
      background: #fff; border-radius: 16px;
      box-shadow: 0 4px 32px rgba(0,0,0,0.12);
      max-width: 480px; width: 100%; overflow: hidden;
    }
    .header {
      background: ${opts.headerColor};
      padding: 40px 32px 32px; text-align: center;
    }
    .icon  { font-size: 60px; line-height: 1; margin-bottom: 16px; }
    .header h1 { color: #fff; font-size: 26px; font-weight: 700; letter-spacing: -0.3px; }
    .body  { padding: 32px; }
    .msg   { color: #444; font-size: 16px; line-height: 1.65; margin-bottom: 24px; }
    .details {
      background: #f8f9fa; border-radius: 10px; overflow: hidden;
      margin-bottom: 28px; border: 1px solid #eee;
    }
    .detail-row {
      display: flex; justify-content: space-between; align-items: center;
      padding: 11px 16px; border-bottom: 1px solid #eee; font-size: 14px;
    }
    .detail-row:last-child { border-bottom: none; }
    .detail-label { color: #888; }
    .detail-value { color: #1a1a2e; font-weight: 600; text-align: right; max-width: 65%; }
    .footer { color: #ccc; font-size: 12px; text-align: center; padding-top: 16px; border-top: 1px solid #f0f0f0; }
    .logo  { font-weight: 700; color: ${CONFIG.brandColor}; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="icon">${opts.icon}</div>
      <h1>${esc(opts.title)}</h1>
    </div>
    <div class="body">
      <p class="msg">${opts.message}</p>
      ${detailsHTML}
      <div class="footer">Powered by <span class="logo">${esc(CONFIG.orgName)}</span></div>
    </div>
  </div>
</body>
</html>`;
}

// --- Build detail rows from a Notion record ---

function buildDetails(page: any): { label: string; value: string }[] {
  const details: { label: string; value: string }[] = [];

  for (const f of CONFIG.detailFields) {
    let value = "";
    if (f.type === "rollup") value = getRollupText(page, f.property);
    else if (f.type === "title") value = getTitle(page, f.property);
    else if (f.type === "select") value = getSelect(page, f.property);
    else if (f.type === "date") {
      const d = getDate(page, f.property);
      if (d) {
        value = new Date(d).toLocaleDateString("en-US", {
          weekday: "long", year: "numeric", month: "long", day: "numeric",
        });
      }
    }
    if (value) details.push({ label: f.label, value });
  }

  return details;
}

// --- Handler ---

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");

  const id = req.query.id as string;
  const action = req.query.action as string;

  if (!id || !action || !["confirm", "decline"].includes(action)) {
    return res.status(400).send(
      renderPage({
        title: "Invalid Link",
        icon: "❌",
        headerColor: "#E74C3C",
        message: "This confirmation link appears to be invalid. Please contact the sender directly.",
      })
    );
  }

  try {
    let page: any;
    try {
      page = await notionFetch(`/pages/${id}`);
    } catch {
      return res.status(404).send(
        renderPage({
          title: "Not Found",
          icon: "🔍",
          headerColor: "#95A5A6",
          message: "We could not find this record. The link may have expired. Please contact the sender.",
        })
      );
    }

    const currentStatus = getSelect(page, CONFIG.statusProperty);
    if (currentStatus === CONFIG.confirmedValue || currentStatus === CONFIG.declinedValue) {
      return res.status(200).send(
        renderPage({
          title: "Already Responded",
          icon: "📋",
          headerColor: "#3498DB",
          message: `This has already been marked as <strong>${esc(currentStatus.toLowerCase())}</strong>. No further action is needed.`,
          details: buildDetails(page),
        })
      );
    }

    const newStatus = action === "confirm" ? CONFIG.confirmedValue : CONFIG.declinedValue;
    await notionFetch(`/pages/${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        properties: {
          [CONFIG.statusProperty]: { select: { name: newStatus } },
        },
      }),
    });

    if (action === "confirm") {
      return res.status(200).send(
        renderPage({
          title: "Confirmed",
          icon: "✅",
          headerColor: "#27AE60",
          message: "Thank you for confirming. The sender has been notified.",
          details: buildDetails(page),
        })
      );
    } else {
      return res.status(200).send(
        renderPage({
          title: "Declined",
          icon: "🚫",
          headerColor: "#E74C3C",
          message: "Thank you for letting us know. The sender has been notified and may reach out to reschedule.",
          details: buildDetails(page),
        })
      );
    }
  } catch (err: any) {
    console.error("Confirm error:", err);
    return res.status(500).send(
      renderPage({
        title: "Something Went Wrong",
        icon: "⚠️",
        headerColor: "#E67E22",
        message: "We encountered an error processing your response. Please try again or contact the sender.",
      })
    );
  }
}

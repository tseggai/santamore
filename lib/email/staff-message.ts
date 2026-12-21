/**
 * The body of an email staff wrote by hand in the console (a reminder, the
 * photos, an ask): their plain text under the Santamore name, paragraph by
 * paragraph, with any web address in it made a link.
 */
function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Escaped text, with each http(s) address in it turned into a link (a full stop or comma after it stays outside). */
function withLinks(text: string): string {
  return escapeHtml(text).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (url) => `<a href="${url}" style="color:#0e3a46;">${url}</a>`);
}

export function staffMessageHtml(text: string): string {
  return `<div style="margin:0 auto;max-width:560px;padding:28px 20px;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#36434b;">
  <p style="color:#f35353;font-weight:bold;letter-spacing:0.08em;">SANTAMORE</p>
  ${text
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${withLinks(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("\n  ")}
</div>`;
}

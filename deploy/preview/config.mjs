// /api/config: what this Studio is set up with, for the browser. Today only the AI analytics
// partner: its id (hub tool prefix, account paths, order source) and display name, from the
// Worker settings PARTNER_ID and PARTNER_NAME. Without them the Studio hides partner features.
const ID = /^[a-z][a-z0-9]{1,31}$/;

export function config(env) {
  const id = typeof env.PARTNER_ID === "string" ? env.PARTNER_ID.trim() : "";
  const name = typeof env.PARTNER_NAME === "string" ? env.PARTNER_NAME.trim().slice(0, 60) : "";
  const partner = ID.test(id) && name ? { id, name } : null;
  return Response.json({ partner }, { headers: { "cache-control": "public, max-age=300" } });
}

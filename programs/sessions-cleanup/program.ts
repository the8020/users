import Sessions from "../../tables/sessions.ts";

export default async function cleanupAuthenticationSessions() {
  const result = await Sessions.delete().where(
    Sessions.expiresAt,
    "<=",
    new Date(),
  ).executeTakeFirst();
  return { removed_count: Number(result.numDeletedRows) };
}

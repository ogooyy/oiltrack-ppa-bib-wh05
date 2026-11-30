/**
 * Environment configuration. Public values are inlined at build time;
 * secrets are read only on the server and never reach the browser bundle.
 */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "",
  get supabaseSecretKey() { return process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""; },
  get resendApiKey() { return process.env.RESEND_API_KEY ?? ""; },
  get emailFrom() { return process.env.EMAIL_FROM ?? ""; },
};

export function integrationStatus() {
  return {
    database: Boolean(env.supabaseUrl && env.supabaseKey),
    adminKey: Boolean(env.supabaseSecretKey),
    email: Boolean(env.resendApiKey && env.emailFrom),
  };
}

/** Central, typed access to env vars. Import from here – do not read process.env elsewhere. */
function optional(name: string, fallback = ""): string {
  return process.env[name]?.trim() || fallback;
}

export const env = {
  get databaseUrl() {
    return optional("DATABASE_URL");
  },
  smtp: {
    get host() {
      return optional("SMTP_HOST");
    },
    get port() {
      return Number(optional("SMTP_PORT", "587"));
    },
    get secure() {
      return optional("SMTP_SECURE", "false") === "true";
    },
    get user() {
      return optional("SMTP_USER");
    },
    get pass() {
      return optional("SMTP_PASS");
    },
  },
  email: {
    get fromAddress() {
      return optional("EMAIL_FROM_ADDRESS", "no-reply@localhost");
    },
    get fromName() {
      return optional("EMAIL_FROM_NAME", "RFQ App");
    },
    /** When set, all outgoing mail is redirected here (dev/staging only). */
    get devOverrideTo() {
      return optional("EMAIL_DEV_OVERRIDE_TO");
    },
  },
};

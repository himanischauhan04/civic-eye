# Sending the 6-digit codes (email setup)

CivicEye emails a 6-digit code when someone signs up and when someone forgets their password. The code is sent with
normal SMTP, so Django needs only six settings. **Never put the real values in git**: they go in the Render dashboard
(Environment) and, for local tests, in your own `backend/.env` file (which git ignores).

| Setting | Meaning |
|---|---|
| `EMAIL_HOST` | The mail server's address. When this is missing, codes are only printed in the server log (fine for development, useless for real people). |
| `EMAIL_PORT` | `587` |
| `EMAIL_HOST_USER` | The SMTP login |
| `EMAIL_HOST_PASSWORD` | The SMTP password or key |
| `EMAIL_USE_TLS` | `True` |
| `DEFAULT_FROM_EMAIL` | `CivicEye <the address you own or verified>` |

Pick ONE provider.

## Option A: Gmail with an app password (simplest, no domain)

Free, and a Gmail account may send to up to about 500 recipients per day. Good enough for a portfolio project.

1. Use a Gmail account for this project (a separate one is better than your personal one).
2. In the Google account settings, turn on **2-Step Verification** (an app password needs it).
3. Open the Google account's **App passwords** page, create one named "CivicEye" and copy the 16 characters.
4. Settings: `EMAIL_HOST=smtp.gmail.com`, `EMAIL_PORT=587`, `EMAIL_HOST_USER=<that gmail address>`,
   `EMAIL_HOST_PASSWORD=<the app password>`, `EMAIL_USE_TLS=True`, `DEFAULT_FROM_EMAIL=CivicEye <that gmail address>`.

Downside: the mail comes from a personal-looking Gmail address and may sometimes land in spam.

## Option B: Brevo (free plan, about 300 emails per day)

1. Create a free Brevo account. Brevo may ask you to confirm the account before it allows sending.
2. In **Senders, domains and dedicated IPs** add and verify the sender address you will use.
3. Open **SMTP & API → SMTP**. Copy the server name and port shown THERE (it is the one authority for the host), the
   SMTP login, and create an **SMTP key** (use the key as the password, not an API key).
4. Fill the six settings from those values. `DEFAULT_FROM_EMAIL` must use the sender you verified in step 2.

If Brevo asks for a domain you do not have, use Option A.

## Try it

- Locally, without any provider: leave `EMAIL_HOST` unset, run the backend, sign up, and read the code in the terminal.
- On the live site: after setting the six variables in Render and redeploying, sign up with an email address you
  can read. If no email arrives within a minute, check spam, then the Render logs (a send failure is logged as
  "Could not send SIGNUP email code ... <error type>"; the code itself is never logged).

## If a password leaks

Delete the app password or SMTP key at the provider, create a new one and update Render. Nothing else changes.

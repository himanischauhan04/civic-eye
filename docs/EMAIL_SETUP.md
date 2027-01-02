# Sending the 6-digit codes (email setup)

CivicEye emails a 6-digit code when someone signs up and when someone forgets their password. **Never put real keys in
git**: they go in the Render dashboard (Environment) and, for local tests, in your own `backend/.env` (git ignores it).

## Which way to send (the code picks the first that is configured)

1. `BREVO_API_KEY` set: send through **Brevo's HTTPS API**. This is the one to use on Render's free tier.
2. `EMAIL_HOST` set: normal SMTP (Gmail, Brevo SMTP...). It works on your own computer or a paid host.
3. Neither: the email is printed in the server log (development only).

### Why not SMTP on Render free?

Since 26 September 2025 free Render web services cannot connect to the SMTP ports 25, 465 and 587. The first sign was
`Could not send SIGNUP email code ... OSError` (Network is unreachable) in the log and a 503 for the person.
An HTTPS request on port 443 is allowed, so we send through the provider's web API instead. The Django code that makes
and checks codes did not change: only the "backend" that delivers the mail did (`config/brevo_backend.py`).

## Brevo setup (free plan, about 300 emails a day)

1. Create a free Brevo account (it may ask you to confirm the account before sending).
2. **Senders, domains and dedicated IPs → Senders**: add the address you will send from (your Gmail works) and click
   the link Brevo emails you to verify it. Brevo refuses to send from an unverified sender.
3. **SMTP & API → API keys**: create a key named "civiceye-render" and copy it once.
4. In Render, Environment:
   - `BREVO_API_KEY` = the key
   - `DEFAULT_FROM_EMAIL` = `CivicEye <the address verified in step 2>` (it must be exactly that verified address)
   - You can delete the old `EMAIL_*` variables; they are ignored when `BREVO_API_KEY` is set.
5. Save; Render redeploys. Sign up with an address you can read.

If a send fails, the Render log shows `Brevo email failed: Brevo answered HTTP <code>: <reason>`: for example 401 means
the key is wrong, 400 "sender" means the From address is not verified. The code itself is never logged.

Deliverability: mail sent "from" a Gmail address through Brevo can land in spam or be refused by strict receivers,
because Gmail did not send it itself. For a portfolio project this is usually fine. A custom domain with Brevo's
DNS records (SPF/DKIM) fixes it properly; that is part of the later hardening step.

## Try it

- Locally without any provider: leave all email variables unset, run the backend, sign up, read the code in the terminal.
- On the live site: after step 5, sign up with an email you can read. Check spam if nothing arrives within a minute.

## If a key leaks

In Brevo delete the API key, create a new one and update Render. Nothing else changes.

## Contact & Support form (Step U3)

The public form on `/contact` emails each message to you through the same Brevo setup as the sign-up codes.

1. On Render, add one environment variable: `SUPPORT_EMAIL` = the inbox where you want to read messages (your own address).
2. Redeploy. Until it is set, the form answers "not set up yet" (HTTP 503), so nothing is silently lost.
3. Messages arrive from your `DEFAULT_FROM_EMAIL` sender, with **Reply-To** set to the person who wrote, so pressing Reply answers them.
4. Limits: 5 messages an hour per visitor address; a hidden spam-trap field silently drops bots.

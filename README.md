# YK Associates

Phase 1 is a local, single-user HVAC cost estimate for customer review. Open [the standalone preview](review/YK-Estimate.html) in a browser. Use [the review exercise](review/Customer-review.md) to compare the estimate with an existing costing sheet before drafting the PRD.

## Development

See [setup.md](setup.md) for step-by-step local setup, including an offline preview and staff login instructions for macOS, Linux, and Windows.

Run `node serve-local.cjs` and open `http://127.0.0.1:4173/` for the main app. It starts at sign-in and needs the Supabase connection settings below. Signed-in users can log out from the header, including while their account is awaiting approval. For offline review, open `review/YK-Estimate.html`. The offline preview starts with a fictional project and starter materials. Use New project for a blank estimate.

- Run `node --test tests/*.cjs` for pricing and export tests.
- Run `node build-review.cjs` after source edits to refresh the one-file customer preview. The bundle includes code and fictional data only.
- Open tests/viewport.html for phone and tablet layout checks. On mobile the item list becomes a selector above the editor.

## Hosted account setup

The hosted build uses usernames and passwords, account approval and shared storage. The Super Admin approves accounts, changes roles, and resets other users' passwords from Settings. An authenticated Supabase Edge Function performs password resets. Database policies and the live flow require verification in the target project before company data is entered.

1. Apply `supabase/migrations/202612270001_super_admin_workspace.sql` to an empty Supabase project. Enable email/password sign-ups and disable email confirmation. The app maps usernames to reserved internal identifiers and does not send email. Keep anonymous sign-ins disabled.
2. Deploy the `reset-password` Supabase Edge Function using `supabase functions deploy reset-password`. The function validates the signed-in user and their Super Admin role before resetting another user's password.
3. Set `YK_SUPABASE_URL` and `YK_SUPABASE_PUBLISHABLE_KEY` to the project URL and **publishable** key. Run `node build-staff.cjs` and deploy the `deploy/staff` folder. Keep service keys and database credentials out of the build.
4. The intended owner creates a username and password, then the project administrator promotes that account in the SQL Editor with `update public.yk_staff set approved = true, role = 'super_admin', is_owner = true where username = 'OWNER_USERNAME';` after replacing `OWNER_USERNAME`. Before entering company data, check account approval, role changes, login, logout, password reset, access restrictions, and shared storage.

The hosted workspace starts empty. Records saved in the local preview do not transfer automatically. The Supabase Free plan can pause after low activity. See [Supabase project pausing](https://supabase.com/docs/guides/platform/free-project-pausing).

## Calculation rules for review

Amounts use INR and percentages allow two decimals. Material and installation each have their own unit, quantity and unit rate. Quantity × unit rate gives the base cost for each section. Purchase and installation rates are in ₹ per unit. Charges support ₹ or a percentage of their section’s base cost. Rupee charges apply once per line. Enter measuring units as plain text in the estimate. Add material details to cost several gauges or sizes under one item and see their subtotal. Existing estimates start at one lot per section. Each section has its own percentage or fixed rupee margin per row. Percentage mode defaults to markup on the section subtotal. The alternative divides by one minus the gross margin rate. Each section rounds once to paise before summing. Blank rates and charges count as zero. Quantity must be positive and supports three decimals.

The prototype accepts nonnegative input amounts below ₹10 crore, rates up to 1,000% and gross margins below 100%. These are prototype validation limits. The Excel export starts with item details, then groups the material and installation breakdowns into separate blocks. Each block includes its quantities, units, rates, charges, margins and total. The last column adds the material and installation totals. You can hide the percentage and unit columns in Excel, and the formulas will still use their values.

## Next phases

1. Use the customer review to write the PRD and confirm calculation rules, roles, project records and Excel layouts.
2. Assess a hosted pilot with authentication, access controls, backups and shared storage. Check [Supabase Free project pausing](https://supabase.com/docs/guides/platform/free-project-pausing) against actual availability requirements before choosing a plan.
3. Scope receipts, payments and balances separately from estimates. Confirm the customer's treatment of advances, partial payments and revisions.

The local preview does not connect to the backend. It has browser storage only. The hosted build requires login and approved access, and saves estimates to Supabase.

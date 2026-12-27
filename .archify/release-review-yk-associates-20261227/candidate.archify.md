# YK Associates release review {#yk-release-review}

The local HVAC estimator scores **7.5/10** after fixes. Production remains blocked until Supabase authentication, access policies, and shared persistence are implemented and tested.

- A reviewer can create an estimate, choose catalog materials with the keyboard, verify prices, and download the workbook.
- Browser-only storage limits recovery and shared editing.
- The current workbook includes internal purchase rates and margins.
- Vercel and Supabase showed sign-in screens in the browser session used for this review.

@answer scope="Local prototype QA · Vercel and Supabase readiness"
@meta locale=en
@source vercel title="Vercel static build configuration" url=https://vercel.com/docs/builds/configure-a-build
@source rls title="Supabase Row Level Security and policy testing" url=https://supabase.com/docs/guides/database/postgres/row-level-security
@source security title="Supabase production security checks" url=https://supabase.com/docs/guides/security/production-checklist
@source keys title="Supabase API keys" url=https://supabase.com/docs/guides/api/api-keys

## First-time user rating {#rating}

| Criterion | Score | What drove the score |
| --- | --- | --- |
| Finding the main workflow | 1.5 / 2 | A new estimate has one Add item action. The app opens a filled demo first. |
| Pricing and validation | 1.9 / 2 | The customer example matched. Both margin methods and comma-formatted inputs passed. |
| Excel export | 1.7 / 2 | Download and workbook parsing passed. Desktop Excel recalculation remains unverified. |
| Responsive and keyboard use | 1.4 / 2 | Tested four widths and the material picker keyboard flow. Full accessibility coverage remains open. |
| Save and recovery | 1.0 / 2 | The app preserves damaged storage and warns on save failures. Backup and shared storage remain open. |

## What changed and passed {#regression}

| Area | Verified result |
| --- | --- |
| Number entry | Indian and Western grouping now works in calculations and workbook cells. Invalid grouping still fails. |
| First estimate and deletion | The empty state has one Add item action. Keyboard focus lands there and defaults to Cancel for deletion. |
| Local recovery | Quota failure stays visible. Valid cross-tab updates still sync. Malformed data is preserved. The affected tab pauses writes and stays usable. |
| Pricing and export | 10 Node tests passed. Chrome calculated ₹14,970 for the customer example. The workbook opened in a parser with formulas and cached totals. |
| Browser checks | Chrome downloaded the file, reopened the offline preview, and showed no horizontal overflow at 320, 390, 820, or 1440 px. |

The source review checked how labels become HTML and workbook cells. The browser displayed angle brackets and quotes literally. Tests verified that formula-like user labels remain text in Excel files.

Common credential patterns had no matches in the application files. Hosted authorization, restore behavior, and real-world concurrent edits require the implemented backend.

## What must happen before production {#release-gates}

@architecture id=planned-hosting title="Proposed production flow"
| staff | Staff browser | frontend |
| vercel | Vercel frontend | cloud | source:vercel |
| auth | Supabase Auth | security |
| data | Supabase project data | database | source:rls |
| vercel > staff | Serves estimator |
| staff > auth | Signs in |
| staff > data | Policy-checked reads and writes | security |

- [ ] Confirm who can view, change, and export project costs.
- [ ] Add Supabase Auth and migration files for the project records. Apply row-level policies to every exposed table.[](source:rls)
- [ ] Verify signed-out access is denied. Use two staff accounts to test which records each role can read and change.[](source:rls)
- [ ] Test backups, restoration, and concurrent edits with fictional data before moving real estimates.[](source:security)
- [ ] Validate a private Vercel preview and use a publishable key only in browser code. Keep elevated credentials server-side.[](source:keys)

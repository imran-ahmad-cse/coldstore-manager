# Responsive test checklist

Automated tests cannot judge layout, so this manual pass is part of acceptance. In Chrome DevTools use the device toolbar
(or Responsively App). Test every width: **320, 375, 390, 430, 768, 1024, 1366, 1920 px**, in English and in Hindi.

For EVERY page below confirm: no horizontal page scroll - tables turn into cards under 768px - all buttons/inputs are at least 44px tall -
text is readable - the Hindi text does not overflow - no console errors.

| Area | Pages |
|---|---|
| Auth | /login, /account/password |
| Dashboard | / (cards 1 col <768, 2 col tablet, 3-4 col desktop; 4 charts resize) |
| Farmers | /farmers, /farmers/new (3-step wizard on mobile), /farmers/:id (tabs scroll), edit |
| Seasons | /seasons, /seasons/new, /seasons/:id |
| Arrivals | /arrivals, /arrivals/new (wizard, net weight live), /arrivals/:id, edit |
| Deposits | /deposits, /deposits/new (chamber filters stack), /deposits/:id |
| Withdrawals | /withdrawals, /withdrawals/new (stock line, dues panel), /withdrawals/:id, /gate |
| Stock | /stock chamber layout in **2D and 3D** (tiles wrap, 3D sliders work, side panel opens), /stock?tab=farmer, /stock/movements, add-stacks form, chamber/stack forms, /stock/stacks/:id |
| Accounts | /payments, /payments/new, /payments/:id, /accounts, /accounts/ledger/:id, /accounts/adjust |
| Expenses | /expenses, /expenses/new |
| Monitoring | /temperature, /temperature/new, /maintenance, maintenance form |
| Reports | /reports and each of the 18 reports (filters wrap, print preview is clean) |
| Admin | /staff, staff form (permission grid), /staff/activity, /audit, /settings (4 tabs), /backup |
| Public | /verify/:token |

Mobile-only behaviour: hamburger opens the slide-in menu and closes after choosing an item - bottom quick-action bar is visible
(Home / Arrival / Deposit / Withdraw / Pay) - number fields open the numeric keyboard - the camera opens from the photo field - PDFs open in the
browser viewer and can be downloaded.

Repeat the whole checklist in **dark mode** (sun/moon button): text contrast, tables, forms, badges, charts, PDF viewer link, the 3D chamber view.

# Cove — local personal finance
Open this extracted folder in Cursor. In Terminal → New Terminal run:

    npm install
    npm run build
    python3 run.py

Windows users can run py run.py. Python 3.9+, Node, and the `psycopg2` package are required. The app reads `DATABASE_URL` from `.env.local`. If the browser doesn't open, visit http://127.0.0.1:8765/ while the command runs. Stop with Ctrl+C. Reload after midnight. After frontend edits, run `npm run build` again.

Railway deploys this as a Python app with `python3 run.py`. Set `DATABASE_URL` in the Railway service variables to the Neon connection string.

## Your first session
1. Explore the fictional demo, then select **Open my finances**. Cove loads and saves both workspaces from Neon only.
2. **Data & rates** → Cove loads live AED rates for SGD, EGP and USD. Use **Refresh live rates** to update them. The top selector changes display currency. All reports use the current live rates, including past activity. Saved forecast baselines stay in AED. If the live update fails, Cove keeps the last saved rates.
3. **Accounts** → add each bank balance, cash or card separately. Record debt as negative. Keep receivables separate from cash if you include them. Overview is a combined net balance, not a spendable cash guarantee. To load a full starting book at once, use the setup templates below.
4. To start mid-month, use balances just before this month's activity, import the month, then confirm today's closing amounts. Alternatively start with current balances and only plan the remaining items this month. Start full recurring items next month. Don't add past activity against today's opening without a same-day closing confirmation.
5. **Monthly plan** → create positive Salary, negative Family, negative Everyday and separate one-time expenses like Flights or a home deposit. The daily allowance uses Everyday only. Give unrelated items distinct names. Use the same category on actuals (case insensitive). Do not mix income and spending under one name. Plans continue until edited or deleted. During the month the full planned amount stays pending. Use **Confirm payment** to enter the actual amount paid; you can edit that until you click **Finalize**. If the paid amount differs from the plan, choose an account for the surplus or shortfall. Finalized surplus and shortfall appear in that account’s history with the plan name and month. Save a baseline in Forecast before changing assumptions.
6. **Goals** → add a purchase such as a car. Enter the target amount, currency, amount already saved, monthly contribution, target month, optional linked account and details. Monthly contributions reduce planned leftover until the month before purchase. The forecast spends the target in the due month. Mark the goal done after you record the purchase so it is not counted twice.
7. **Activity** → enter purchases or import a UTF-8 comma-separated file per account. Example format (use dates through today):

       date,description,amount,category
       2026-01-01,Payroll,32000.00,Salary
       2026-01-02,"Coffee, lunch",-45.00,Everyday

   Review matching date, description, amount and account before import. Possible duplicates default to skipped. For card payments and transfers, enter both sides with category Transfer and their own signed native amounts. Record fees separately. Card purchases are expenses when charged. Bank-specific CSV headers need manual conversion.
8. **Analytics** → choose a period, then narrow spending by category or account. Compare any two months to see the change in totals, categories and accounts. Analytics counts recorded expenses only. Income and Transfer entries are excluded.
9. **Reconcile** whenever you fall behind. Confirm each account through the end of a day. That figure supersedes earlier entries for balance calculations. A later import through that date changes category totals and the gap only. Remove and replace an incorrect checkpoint. Don't add a second expense to clear an unexplained gap. Check all paid commitments and salary are recorded before trusting the forecast.
10. Export private JSON after each review. Neon stores the active books, and JSON backups remain unencrypted. Keep financial exports outside the project and out of Cursor prompts. Restore only trusted Cove backups. No live bank connections. Exchange rates come from a public live feed.

## Setup templates
Download the CSV files from **Data & rates → Download templates**, or copy the files in `templates/`. Fill copies in a spreadsheet and keep the header row:

- `rates.csv`: optional fallback `currency,aed_per_unit` with AED, SGD, EGP and USD. AED stays `1`. Live rates replace these after import.
- `accounts.csv`: `name,currency,opening`. Debt is negative.
- `plans.csv`: `category,amount,currency,start,repeat`. Income positive, spending negative. `start` is `YYYY-MM`. `repeat` is `monthly` or `once`.
- `activity.csv`: optional `account,date,description,amount,category`. Account names must match `accounts.csv`. Dates are `YYYY-MM-DD` through today; format those cells as text.
- `checkpoints.csv`: optional `account,date,amount` for confirmed end-of-day balances.

Then **Data & rates → Import setup** and select the filled copies. Accounts are required. Import replaces the active workspace. Use openings from just before any activity you include, or start from current balances and list only remaining plans.

## Forecast rules
Current close = current net balance + remaining income − remaining spending. Each category uses the plan until actual spending or receipts exceed it. Missing actuals can double-count payments already reflected in confirmed balances. The forecast assumes all pending amounts occur by month end. A finalized planned payment clears that category’s pending amount for this month. Future months roll forward for the selected forecast range: 3 months, 6 months, 1 year, 2 years, 3 years or 5 years, including this month. Active goals add their target as spending in the due month. Negative closing values are shown without borrowing assumptions. A deposit reduces tracked funds and does not implicitly add property value. Previous-month estimates assume all accounts existed throughout. Amounts use JavaScript numbers and display to two decimals. Use statements for authoritative figures.

## Development
model.js holds calculation and CSV logic. src/ holds the React views. db.py loads and saves Neon tables. rates.py fetches live AED conversion rates. run.py builds or serves the React app and exposes `/api/book` and `/api/rates`. The browser reads books only through `/api/book`. Run node test.cjs for model checks. Seed synthetic records with python3 seed.py.

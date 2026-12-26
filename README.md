# Cove — local personal finance
Open this extracted folder in Cursor. In Terminal → New Terminal run:

    python3 run.py

Windows users can run py run.py. Python 3.9+ and the `psycopg2` package are required. The app reads `DATABASE_URL` from `.env.local`. If the browser doesn't open, visit http://127.0.0.1:8765/ while the command runs. Stop with Ctrl+C. Reload after midnight.

Railway deploys this as a Python app with `python3 run.py`. Set `DATABASE_URL` in the Railway service variables to the Neon connection string.

## Your first session
1. Explore the fictional demo, then select **Open my finances**. Each workspace is stored in Neon. The personal workspace currently holds synthetic TEST records for checking the database connection.
2. **Data & rates** → update the illustrative rates in AED per one foreign unit. The top selector changes display currency. All reports use current manual rates, including past activity. Saved forecast baselines stay in AED.
3. **Accounts** → add each bank balance, cash or card separately. Record debt as negative. Keep receivables separate from cash if you include them. Overview is a combined net balance, not a spendable cash guarantee. To load a full starting book at once, use the setup templates below.
4. To start mid-month, use balances just before this month's activity, import the month, then confirm today's closing amounts. Alternatively start with current balances and only plan the remaining items this month. Start full recurring items next month. Don't add past activity against today's opening without a same-day closing confirmation.
5. **Monthly plan** → create positive Salary, negative Family, negative Everyday and separate one-time expenses like Flights or a home deposit. The daily allowance uses Everyday only. Give unrelated items distinct names. Use the same category on actuals (case insensitive). Do not mix income and spending under one name. Plans continue until edited or deleted. Save a baseline in Forecast before changing assumptions.
6. **Activity** → enter purchases or import a UTF-8 comma-separated file per account. Example format (use dates through today):

       date,description,amount,category
       2026-01-01,Payroll,32000.00,Salary
       2026-01-02,"Coffee, lunch",-45.00,Everyday

   Review matching date, description, amount and account before import. Possible duplicates default to skipped. For card payments and transfers, enter both sides with category Transfer and their own signed native amounts. Record fees separately. Card purchases are expenses when charged. Bank-specific CSV headers need manual conversion.
7. **Reconcile** whenever you fall behind. Confirm each account through the end of a day. That figure supersedes earlier entries for balance calculations. A later import through that date changes category totals and the gap only. Remove and replace an incorrect checkpoint. Don't add a second expense to clear an unexplained gap. Check all paid commitments and salary are recorded before trusting the forecast.
8. Export private JSON after each review. Neon stores the active books, and JSON backups remain unencrypted. Keep financial exports outside the project and out of Cursor prompts. Restore only trusted Cove backups. No live bank connections or live rates.

## Setup templates
Download the CSV files from **Data & rates → Download templates**, or copy the files in `templates/`. Fill copies in a spreadsheet and keep the header row:

- `rates.csv`: `currency,aed_per_unit` with AED, SGD, EGP and USD. AED stays `1`.
- `accounts.csv`: `name,currency,opening`. Debt is negative.
- `plans.csv`: `category,amount,currency,start,repeat`. Income positive, spending negative. `start` is `YYYY-MM`. `repeat` is `monthly` or `once`.
- `activity.csv`: optional `account,date,description,amount,category`. Account names must match `accounts.csv`. Dates are `YYYY-MM-DD` through today; format those cells as text.
- `checkpoints.csv`: optional `account,date,amount` for confirmed end-of-day balances.

Then **Data & rates → Import setup** and select the filled copies. Accounts are required. Import replaces the active workspace. Use openings from just before any activity you include, or start from current balances and list only remaining plans.

## Forecast rules
Current close = current net balance + remaining income − remaining spending. Each category uses the plan until actual spending or receipts exceed it. Missing actuals can double-count payments already reflected in confirmed balances. The forecast assumes all pending amounts occur by month end. Future months roll forward for 12 months including this month. Negative closing values are shown without borrowing assumptions. A deposit reduces tracked funds and does not implicitly add property value. Previous-month estimates assume all accounts existed throughout. Amounts use JavaScript numbers and display to two decimals. Use statements for authoritative figures.

## Development
model.js holds calculation and CSV logic. app.js handles views and forms. db.py loads and saves Neon tables. style.css handles responsive layout. run.py serves an allowlist on loopback only and exposes `/api/book`. Run node test.cjs for model and mock-render checks. Seed synthetic records with python3 seed.py. Optional browser test in a separate terminal with Playwright installed and its Chromium available: python3 smoke.py. It uses a fresh browser context and synthetic data.

# Cove setup templates

Copy these files to a private folder outside this project, then replace the example rows with your own figures. Keep the header row unchanged.

1. `rates.csv` — optional fallback AED per one foreign unit. AED must stay `1`. Cove replaces these with live rates after import.
2. `accounts.csv` — one row per bank account, cash pot or card. Debt is negative. Currency must be `AED`, `SGD`, `EGP` or `USD`.
3. `plans.csv` — recurring or one-time items. Income is positive, spending is negative. `start` is `YYYY-MM`. `repeat` is `monthly` or `once`.
4. `activity.csv` — optional. `account` must match an accounts name. Dates are `YYYY-MM-DD` through today. Format date cells as text so the spreadsheet does not rewrite them.
5. `checkpoints.csv` — optional end-of-day confirmed balances.

Save each file as CSV UTF-8. In Cove, open **My finances**, then **Data & rates → Import setup**, and select the filled copies. You can also download the same templates from that page. Import replaces the active workspace.

Use balances from just before the activity you include, or start with current balances and only list remaining plans. Do not add past activity on top of today’s opening without a same-day checkpoint.

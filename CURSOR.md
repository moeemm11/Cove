# Cursor brief
Paste the following into Cursor Agent with this folder open.

Read README.md, model.js, app.js and test.cjs. Maintain Cove as a personal, offline-first finance app. Preserve v1 JSON backups, the demo/personal separation and the checkpoint rule. Use synthetic fixtures only. Never add analytics, sync, external APIs or bank login flows without asking. Run node test.cjs before and after changes. Implement one milestone at a time and report checks and remaining limitations.

First milestone: build a statement column mapper with preview, signed amount or separate debit/credit fields, explicit date format, a saved per-account template, local merchant category rules and duplicate review. Keep the current CSV format working. Reject ambiguous dates and invalid rows before writing. Test quoted fields, overlap, identical legitimate purchases and card repayments.

Later milestones, in order:
1. Add dated account openings and monthly snapshots with locked FX, original plan, revised forecast, actual savings and FX movement separately. Migrate existing records with a preview and backup.
2. Add cash, receivable and debt account types, emergency reserves and earmarked goals. Show free cash excluding receivables and protected amounts. Avoid subtracting a goal twice when it becomes a payment.
3. Add a sandbox for changed income, exchange rates and payment dates. Keep what-if changes separate until explicitly applied.
4. Evaluate an encrypted local store with recovery and migration tests before considering any device sync.

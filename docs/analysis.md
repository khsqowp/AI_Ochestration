# Public behavior and calculation analysis

## Target identification

- URL: <https://sweet-lolly-bad53d.netlify.app/>
- Observed page title: `지니 월급 루틴 계산기 - 나만의 돈 습관`
- Site identity shown in the page: `지니노트 | zini.note`
- HTTP result: `200`, static HTML served by Netlify.
- Retrieved: 2026-11-10 (HTTP `Date`: `Tue, 10 Nov 2026 12:59:53 GMT`).
- HTML response: 211,847 bytes; SHA-256 `84d28c3a4ce103e3bd53a134dd099e124b2280eeded4b75d0ea515cf5754aace`.
- Inline module bundle: 161,895 bytes; SHA-256 `7d60e845f5119e58d18b860b9c236e63811af3a937085102f1b580672f91cb68`.
- No `sourceMappingURL` marker was present in the retrieved module. The captured target response and its bundle are not copied into this project.

## Directly observed behavior

The response contains a client-side React module. The calculator component begins at character offset 142,849 of the extracted inline module. Its state initialization sets salary to 2,500,000 won. The bucket definitions are embedded directly in the component in this order:

| Key | Display name | Share |
|---|---|---:|
| `save` | 저축투자 | 40% |
| `emergency` | 비상금 | 5% |
| `culture` | 문화 | 5% |
| `living` | 생활 | 50% |

The allocation expression in the module is equivalent to `Math.floor(salary * percent / 100)`. Each bucket is rounded down independently. The shares add to 100%, but independent rounding can leave a small won amount unassigned.

The displayed one-year saving is monthly saving multiplied by 12. The two-year and three-year projections multiply that one-year amount by 2 and 3. No yield, compounding, fees, taxes, inflation, salary growth, or emergency-fund balance is used in the projection.

Manual salary input removes every non-digit character. Empty input becomes 1,500,000 won. Non-empty values are clamped to the 1,500,000–5,000,000 won range. The range input has the same bounds and a 100,000 won step. Quick-select values are 2,000,000, 2,500,000, 3,000,000, and 3,500,000 won.

The header action scrolls the calculator into view and briefly highlights it. The result-copy action serializes the salary, four monthly allocations, and three-year saving total; the page displays copied feedback for two seconds. The visible `오늘부터 시작` panel is a `div` with no click handler in the inspected component, so it is decorative rather than an active control.

## Independent implementation

`calculator.mjs` reproduces the observed number handling, allocation, projection, won formatting, and copy payload. `app.mjs` provides the input, slider, presets, navigation, live results, and clipboard action. The page markup and styles were written independently; no target HTML, source bundle, logos, or font files were copied into this directory.

## Verification and limits

- Automated tests check the observed 2,500,000 won example, per-bucket floor behavior, input stripping and bounds, quick-select values, simple projection arithmetic, and clipboard text.
- The local implementation passes `node --test salary-routine-calculator/calculator.test.mjs` (7 tests).
- The target's bundle gives direct evidence of calculation and handler logic, but no live browser interaction was performed in this run. The calculation implementation was independently tested against the values rendered in the retrieved default page.
- The implementation reproduces the observed current response. If the deployed target changes its allocation rates or constraints later, this snapshot-based analysis may no longer match it.

## User-requested local extensions — 2026-11-10

These are new local features, not observed behavior from the target:

- Salary range now starts at 0 won and remains capped at 5,000,000 won. A range slider uses 100,000 won increments. Typed salary values are clamped and rounded to the nearest 100,000 won as they are entered; ties round upward. The formatted field is refreshed when it loses focus.
- Monthly and annual expense entries are individually named and editable. Their amount fields preserve exact whole-won values because telecom and subscription charges are often below 100,000 won.
- The local budget treats monthly fixed charges and one-twelfth of annual charges as part of the existing 50% living budget. Annual monthly reserve rounds upward to the next whole won. A negative remainder is shown as overspending; it does not alter the four original category percentages or the saving projection.
- The original complete state (`salary`, `monthlyExpenses`, `annualExpenses`) was stored under `salary-routine-calculator:v2`. The app migrated that state into `v3` for ledger entries and categories. The current `salary-routine-calculator:v4` state also includes editable savings plans and migrates both `v2` and `v3`. No cookie or server persistence is used. This keeps the private amounts out of routine HTTP request headers and ties saved data to the browser origin/profile.
- These budgeting interpretations were not specified by the source site; they are explicit implementation choices for the requested extension.

### Ledger extension — 2026-11-10

- The single-page app has two accessible tabs: `월급 계획` and `가계부`. The split avoids putting the salary planner, recurring-charge editor, transaction form, ledger, and category manager into one long simultaneous view.
- Ledger entries are separate actual income or expense transactions with a date, whole-won amount, category, and optional memo. The selected month shows income, expenses, net, and per-category amounts.
- Custom income and expense categories can be added and renamed. Renames update historical display because ledger entries reference category IDs. Deleting a custom category reassigns its transactions to the matching `기타 수입` or `기타 지출` fallback; required fallback categories cannot be deleted.
- Fixed monthly and annual charges stay in the salary budget calculation and do not create ledger entries. Users must enter actual transactions explicitly, preventing planned amounts from being mistaken for actual spending.
- The ledger, categories, and selected month are stored with the salary plan in browser `localStorage`; there is no cross-device sync or server backup.
- Five editable savings examples are preloaded: 청년도약계좌 700,000원, 저축 연금 180,000원, IRP 계좌 100,000원, 주택청약 100,000원, ISA 계좌 180,000원. The app sums them monthly and compares the result with the 40% savings-investment allocation, showing a warning when planned amounts exceed that allocation. This is an informational check and does not alter the original allocation or ledger.
- New state is stored under `salary-routine-calculator:v4`. Existing v2/v3 salary, recurring expenses, and v3 ledger data are preserved during migration. An absent savings-plan field receives the five editable examples; an explicitly empty list remains empty.

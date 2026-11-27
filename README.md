# NEET-PG Counselling Explorer

A filterable static dashboard for state and MCC allotments, round changes,
joining evidence and seat matrices. Research snapshot: **26 November 2026**,
2026–27 counselling cycle.

**[Open the dashboard](https://pramod-zillella.github.io/neet-state-allotment-tracker/)**
· [Download the filterable Excel workbook](https://pramod-zillella.github.io/neet-state-allotment-tracker/data/Counselling-Explorer-2026.xlsx)

All branches are included. ENT, Radiation Oncology and Radiodiagnosis are selected
by default; use **All branches** to remove that preset. Original MD/MS, DNB and
diploma course labels remain available in the course filters.

## Views

**[Telangana MQ update — documents dated 27 November 2026](https://pramod-zillella.github.io/neet-state-allotment-tracker/#v=telangana)**
adds 88 first-phase non-reporters and a second-phase vacancy matrix: 743 explicit
vacancies (MQ1 224, MQ2 277, MQ3 242) across 24 colleges. The original 2,755 cells
preserve blank versus zero; VRKW's absent MQ2 column is not invented. The new tab
also includes the third official web-options notice, conversion/eligibility rules,
MCC/state data-sharing dates and a dedicated Excel download. This later update
is separate from the original 26-November cross-state comparison snapshot.

The notice closes MQ Phase 2 web options at **11:00 AM IST on 28 November 2026**
(9:30 PM Pacific on 27 November). No automatic MQ2/MQ3-to-MQ1 conversion is
announced; MQ3 allotment follows receipt of institutional letters. Read the source
notice and category eligibility before treating a displayed vacancy as accessible.

| View | What it answers |
| --- | --- |
| State records | Latest located record per candidate/route, or all dated events |
| MCC comparisons | State–MCC evidence, matching confidence, and across-state records |
| Round changes | What changed between the located R1 and R2 snapshots |
| Joining & exits | Explicit admitted/nonreported/resignation lists and labelled historical status |
| Telangana MQ | Phase 2 vacancies, Phase 1 non-reporters, conversion/weeding rules and dates |
| Workbook reference | All nine sheets of the supplied `Neet 2027.xlsx` |
| Coverage & sources | What was found for 36 states/UTs, source links, dates, limitations and hashes |

Searchable multiselect filters, numeric AIR ranges, sortable tables, pagination,
filtered CSV downloads and shareable view URLs work entirely in the browser.
Open **Details** or a rank for original fields, dated state history and related
MCC evidence. No sign-in or backend is required.

### Workbook reference sheets

| Sheet | Rows |
| --- | ---: |
| MCC Round 1 | 28,723 |
| MCC Round 2 | 28,074 |
| TS CQ Round 1 | 1,350 |
| TS MQ Round 1 | 461 |
| TS CQ Round 2 | 1,518 |
| MCC Round 2 Seats Added | 2,443 |
| MCC DNB Seats | 4,488 |
| MCC AIQ Seats | 11,529 |
| Courses | 29 |

Workbook source rows are preserved. The DNB source total row is labelled and
excluded from calculated sums: detail rows total **9,201**, not 18,402. Matrix
sheets have different scopes and must not be added together. Their original
publication dates and vacancy/intake scope are not independently established
by the supplied workbook. Sheet names are retained as supplied; for example,
the “MCC AIQ Seats” sheet also includes other quota labels.

## Coverage and interpretation

- 36,836 state events across 16 states/UTs; 22,151 latest candidate/route records.
- 1,853 latest records in the three default branch groups.
- 3,010 potential state–MCC overlap records, including 536 where either course
  belongs to the three default branch groups.
- 99 exact-roll candidates with seat context across multiple states.
- 67 downloaded PDFs hash-checked; 39 candidate-list identifier audits passed.

**Allotment is not joining.** Overlaps do not establish simultaneous admissions,
seat blocking, wrongdoing, or future vacancies. Counts describe source records,
not distinct currently held seats.

Historical Round 1 “Reported” remains historical. A missing later entry does not
prove exit. MCC no-new-seat plus R1 “Reported” is labelled inferred retention,
not confirmed current joining. Seven ambiguous MCC rows are excluded from
potential overlaps. Exact-roll matches and AIR-only matches are distinguished.
Some AIRs are sourced from the MCC workbook itself, not independent corroboration.
No names-only or fuzzy matching is used.

Tamil Nadu GRANK is a state-list rank, **not NEET AIR**; unmapped AIR stays blank.
Candidate category, allotted seat category and PwBD remain separate. Telangana
source phase and allotment phase are different: carried-forward seats are not
new allotments. Odisha coverage includes R1 and R1-upgrade lists, not an R2 result.
Haryana R2 contains fresh/upgraded records, not a complete retained-seat inventory.
Jharkhand coverage is only four private All India R1 allotments.

Coverage gaps and exact source scope are visible per jurisdiction. “Not located”
does not assert that there are no seats or no counselling in that jurisdiction.
The site is a dated research snapshot, not a continuously synchronized register.

## Publication and data

The public export omits names, roll numbers, application IDs and workstation
paths. AIR and published seat facts remain visible, so this is not anonymous
data. A locally generated HMAC key supplies pseudonymous cross-record IDs.
The key, source archives, original workbook and raw research exports stay local.
Public source documents may contain the original identifiers.

MCC and reference-sheet provenance is the supplied workbook. Its SHA-256, source
sheet and row are retained for review; an unverified official PDF link is not
invented. State evidence links to the authority documents and relevant pages.

`docs/data/*.json` uses per-column dictionaries to reduce repeated strings.
`app.js` expands these into records. Reference sheets load when selected.
The downloadable Excel file contains public tracker tables plus all nine
reference sheets, with filters and frozen headers.

## Run and update

Serve `docs/` with any static HTTP server:

```powershell
python -m http.server 8000 --directory docs
```

To rebuild from the locally audited CSV/JSON exports in `output/`:

```powershell
python -m pip install openpyxl requests
python scripts/build_public.py --workbook "PATH\TO\Neet 2027.xlsx"
node scripts/check_browser.cjs
```

The separately sourced Telangana update can be reproduced after collecting the
official notices and reviewing `scripts/telangana_mq_rules.json`:

```powershell
python scripts/build_telangana_mq_update.py --input-dir "PATH\TO\Telangana"
```

This builder checks downloaded/source PDF hashes, all 88 previous allotment
identity/seat tuples, and every page's numeric cells against independent PDF
word geometry. Local CSV/XLSX exports retain source identifiers; public exports
omit them. All outputs retain direct official source links.

The raw extraction pipeline and source caches are part of the local research
workspace, not the published data package. The publication builder requires
its existing `output/validation.json` to pass, checks public record counts,
checks for excluded identifiers and verifies the input workbook is unchanged.
The local HMAC key in `output/.publication-key` should be retained for stable IDs.

Browser tests use headless Microsoft Edge and Node's built-in CDP client. They
cover default branches, multiselect/typeahead, URL restoration, AIR lookup,
sorting, pagination, evidence details, all nine reference sheets, aggregate
handling, CSV downloads, coverage and mobile/keyboard interaction.

GitHub Pages serves `main:/docs`. After a reviewed commit/push, the existing
Git Credential Manager login can configure Pages using:

```powershell
python scripts/github_pages.py pages
python scripts/github_pages.py status
```

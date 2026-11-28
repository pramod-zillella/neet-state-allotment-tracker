# NEET-PG Counselling Explorer

A filterable static dashboard for state and MCC allotments, round changes,
joining evidence and seat matrices. Research snapshot: **28 November 2026**,
2026–27 counselling cycle.

**[Open the dashboard](https://pramod-zillella.github.io/neet-state-allotment-tracker/)**
· [Download the filterable Excel workbook](https://pramod-zillella.github.io/neet-state-allotment-tracker/data/Counselling-Explorer-2026.xlsx)

All branches are included. ENT, Radiation Oncology and Radiodiagnosis are selected
by default; use **All branches** to remove that preset. Original MD/MS, DNB and
diploma course labels remain available in the course filters.

The 28 November refresh adds a **Merit lists & addenda** view with 62,204
source observations from **47 documents across 13 states/UTs**, including
**11 addenda and 5 corrigenda**. There are 45,193 latest observations per
candidate and list/route; these are not allotted seats or unique people.

All 3,929 Tamil Nadu allotment records now have an exact application-to-NEET-roll
bridge. AIR is available for 1,869 records: 270 from official merit evidence and
1,599 from exact-roll matches in the supplied MCC workbook. The other 2,060 AIRs
remain blank. State-rank suffixes, original AIR notation and separate AIR sources
are preserved.

New allotment coverage includes Madhya Pradesh R1 (3,972 records), Himachal
Pradesh final R2 (164), Chandigarh R2 (61; AIR-only comparisons), and Telangana's
official **revised MQ2** list of 28 November (513). The older local 512-row MQ2
export is excluded. Of the revised list's entries, 295 carry P1 labels and 218
carry P2 labels; these are source phases, not confirmations of joining.

The tracker now covers **18 states/UTs**, with R2 allotments in **15**. Gujarat's
PDF host and several other portals remain inaccessible. Chandigarh's scanned R2
merit list, its damaged R1 selection list and Manipur's scanned R1 allotment are
archived but excluded pending verified transcription. See Coverage & sources
for the exact limits. Reporting completion is separate from allotment coverage.

## Views

**[Telangana MQ update — documents dated 27 November 2026](https://pramod-zillella.github.io/neet-state-allotment-tracker/#v=telangana)**
adds 88 first-phase non-reporters and a second-phase vacancy matrix: 743 explicit
vacancies (MQ1 224, MQ2 277, MQ3 242) across 24 colleges. The original 2,755 cells
preserve blank versus zero; VRKW's absent MQ2 column is not invented. The new tab
also includes the third official web-options notice, conversion/eligibility rules,
MCC/state data-sharing dates and a dedicated Excel download. This later update
keeps its dedicated vacancy and rules view; the non-reporters also update the
main cross-state comparison snapshot.

The notice closes MQ Phase 2 web options at **11:00 AM IST on 28 November 2026**
(9:30 PM Pacific on 27 November). No automatic MQ2/MQ3-to-MQ1 conversion is
announced; MQ3 allotment follows receipt of institutional letters. Read the source
notice and category eligibility before treating a displayed vacancy as accessible.

| View | What it answers |
| --- | --- |
| State records | Latest located record per candidate/route, or all dated events |
| MCC comparisons | State–MCC evidence, matching confidence, and across-state records |
| Round changes | What changed between the located R1 and R2 snapshots |
| Merit lists & addenda | Latest observations, full version history, additions/corrections, source and AIR provenance |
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

- 45,338 state events; 27,513 latest candidate/route records.
- 2,153 latest records in the three default branch groups.
- 5,065 potential state/MCC overlap records; 826 involve a default branch.
- 509 exact-roll candidates with dated seat context across multiple states.
- 118 downloaded PDFs hash-checked; 53 allotment/status identifier audits.
- 47 merit-source identifier audits, with no conflicting automatic identity links.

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
new allotments. Odisha R2 includes historical R1 admission columns, kept separate
from its 361 new allotment records. Uttarakhand preference rows are not allotments.
Haryana R2 contains fresh/upgraded records, not a complete retained-seat inventory.
Jharkhand's 110 state-quota R1 and 57 state-quota R2 records are separate from
its four private All India R1 allotments. Punjab's Allotted College/Branch columns
give the new result; Shifted columns describe earlier-seat context. Wrapped course
words are normalized for consistent branch filters and round comparisons.
Abbreviated ENT labels, including `MD/MS_ENT`, `Post_MBBS_DNB_ENT` and
`Post MBBS Diploma (ENT)`, are included in the ENT branch group.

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
Merit data and reference sheets load only when selected. The downloadable Excel
file contains the merit history, version summaries, public tracker tables and all nine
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
The local refresh runs `scripts/build_merit_registry.py`, `build_tracker.py`,
`assemble_workbook.py` and `validate_outputs.py` before the public build.
The registry overlays additive notices, tracks full-list replacement separately,
quarantines conflicting identifiers and never links names fuzzily. Rounded
scientific-notation application IDs in some Odisha sections are excluded from
application linkage; intact NEET rolls remain usable. Category supplements with
no roll are linked only when their application ID has an unambiguous merit bridge.
The local HMAC key in `output/.publication-key` should be retained for stable IDs.

Browser tests use headless Microsoft Edge and Node's built-in CDP client. They
cover default branches, multiselect/typeahead, URL restoration, AIR lookup,
sorting, pagination, evidence details, all nine reference sheets, aggregate
handling, CSV downloads, coverage and mobile/keyboard interaction. The merit
checks cover branch-preset isolation, suffix ranks, history, source links,
addendum filtering and CSV export. Local regression checks cover replacement
lists, correction overlays and conflicting identifiers.

GitHub Pages serves `main:/docs`. After a reviewed commit/push, the existing
Git Credential Manager login can configure Pages using:

```powershell
python scripts/github_pages.py pages
python scripts/github_pages.py status
```

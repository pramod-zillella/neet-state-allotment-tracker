"""Build a minimal, static publication from the audited local research exports.

Usage: python scripts/build_public.py --workbook PATH
Names, NEET rolls, application IDs and local paths are never exported. Public
candidate keys use a local HMAC secret; AIR and published seat facts remain visible.
"""
from pathlib import Path
import argparse, csv, hashlib, hmac, json, re, secrets
from datetime import datetime, date
from collections import Counter
import openpyxl
from openpyxl.cell import WriteOnlyCell
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.styles import Font, PatternFill

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output'
DATA = ROOT / 'docs/data'
DATA.mkdir(parents=True, exist_ok=True)
SECRET = OUT / '.publication-key'
if not SECRET.exists():
    SECRET.write_bytes(secrets.token_bytes(32))
KEY = SECRET.read_bytes()

def read_csv(name):
    with (OUT / name).open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))

def clean(v):
    if v is None: return ''
    if isinstance(v, (date, datetime)): return v.strftime('%Y-%m-%d')
    if isinstance(v, float) and v.is_integer(): return int(v)
    return v.strip() if isinstance(v, str) else v

def number(v):
    try: return int(float(str(v).replace(',', '')))
    except (ValueError, TypeError): return None

def candidate(r):
    roll = r.get('roll_number') or r.get('Roll Number')
    if roll: raw = 'ROLL:' + str(number(roll))
    elif r.get('application_id'): raw = r['state'] + ':APP:' + str(r['application_id'])
    elif r.get('air'): raw = r.get('state', '') + ':AIR:' + str(r['air'])
    else: raw = str(r.get('event_id', ''))
    return 'C-' + hmac.new(KEY, raw.encode(), hashlib.sha256).hexdigest()[:16] if raw else ''

def specialty(v):
    t = re.sub('[^A-Z0-9]', '', str(v).upper())
    if any(x in t for x in ['RADIOTHERAPY','RADIATIONONCO','RADIOTHER']) or t == 'RT': return 'Radiation Oncology'
    if any(x in t for x in ['RADIODIAG','RADIOLOGY']) or t == 'RD': return 'Radiodiagnosis'
    if any(x in t for x in ['OTORHINO','OTOLARYNG','EARNOS']) or t in ['ENT','MSENT','MDENT','DLO','MSENTOTO','MDMSENT','DNBENT','NBEMSENT','POSTMBBSDNBENT','POSTMBBSDIPLOMAENT','DIPLOMAENT']: return 'ENT'
    return 'Other'

def write_json(name, value):
    (DATA / name).write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

def pack(name, records):
    columns = list(dict.fromkeys(k for r in records for k in r))
    values, lookups = [[] for _ in columns], [{} for _ in columns]
    rows = []
    for r in records:
        row = []
        for i, k in enumerate(columns):
            val = clean(r.get(k))
            token = json.dumps(val, ensure_ascii=False)
            if token not in lookups[i]:
                lookups[i][token] = len(values[i]); values[i].append(val)
            row.append(lookups[i][token])
        rows.append(row)
    write_json(name, dict(columns=columns, values=values, rows=rows))
    print(f'{name}: {len(records):,} records; {(DATA / name).stat().st_size:,} bytes', flush=True)

EVENT_FIELDS = ('cycle state stream source_round event_round publication_date event_type status_raw status_scope '
                'air state_rank college course quota allotted_category candidate_category pwbd service_status '
                'source_phase previous_college previous_course previous_status air_basis source_id source_page '
                'source_url mapping_source air_source specialty event_id').split()

def event(r):
    result = {k: r.get(k, '') for k in EVENT_FIELDS}
    for k in ['air', 'source_page']: result[k] = number(result[k])
    # Inserted ranks (898A) and source qualification symbols must survive.
    result['state_rank'] = number(result['state_rank']) if re.fullmatch(r'\d+', str(result['state_rank'])) else result['state_rank']
    result['candidate_key'] = candidate(r)
    if re.search(r'[A-Za-z]:[\\/]', result['mapping_source']):
        result['mapping_source'] = 'Supplied Neet 2027.xlsx' + (' | ' + result['mapping_source'].split(' | ', 1)[1] if ' | ' in result['mapping_source'] else '')
    # Only preserve known interpretative notes; raw extraction notes can contain identifiers.
    notes = r.get('notes', '')
    result['notes'] = notes if ('provisional' in notes.lower() or 'screening' in notes.lower()) and not re.search(r'\d{11}', notes) else ''
    return result

def merit(r):
    fields=('cycle state stream source_round publication_date version_kind source_id source_page source_url source_title '
            'air source_air air_raw air_basis air_source state_rank candidate_category service_status community_rank total_marks '
            'scope change changed_fields previous_source previous_state_rank previous_air_raw latest_observation presence mapping_status record_id '
            'local_status nri_status eligibility_note identity_source identifier_note').split()
    x={k:r.get(k,'') for k in fields}
    x['candidate_key']=candidate(r)
    x['changed_fields']=x['changed_fields'].replace('roll_number','NEET identity').replace('air_raw','source AIR').replace('_',' ')
    return x

def safe_text(v):
    s = str(v)
    return "'" + s if s.lstrip().startswith(('=', '+', '-', '@')) else v

def excel_sheet(wb, title, records, seq):
    sheet = wb.create_sheet(title[:31]); sheet.freeze_panes = 'A2'
    if not records: return
    cols = list(dict.fromkeys(k for r in records for k in r))
    sheet.append(cols)
    for r in records: sheet.append([safe_text(r.get(k, '')) for k in cols])
    from openpyxl.utils import get_column_letter
    table = Table(displayName=f'Data{seq}', ref=f'A1:{get_column_letter(len(cols))}{len(records)+1}')
    table._initialise_columns()
    for col, name in zip(table.tableColumns, cols): col.name = name
    table.tableStyleInfo = TableStyleInfo(name='TableStyleMedium2', showRowStripes=True)
    sheet.add_table(table)

def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--workbook', type=Path, required=True)
    args = parser.parse_args()
    original_hash = hashlib.sha256(args.workbook.read_bytes()).hexdigest()
    validation = json.loads((OUT / 'validation.json').read_text())
    assert validation['result'] == 'PASS', 'Local validation must pass before publishing'
    latest_ids = {r['event_id'] for r in read_csv('Latest_Located_State_Records.csv')}
    events = [dict(event(r), latest=r['event_id'] in latest_ids) for r in read_csv('State_Counselling_Events_2026.csv')]
    match_fields = ('match_method comparison mcc_college mcc_course mcc_specialty mcc_quota mcc_allotted_category '
                    'mcc_r1_status mcc_r2_result mcc_evidence mcc_source_row mcc_source_sheet state_status_is_current potential_overlap').split()
    matches = []
    for r in read_csv('MCC_State_Matched_Candidates.csv'):
        matches.append(dict(event_id=r['event_id'], **{k: r.get(k, '') for k in match_fields}))
    movements = []
    for r in read_csv('Round1_to_Round2_Comparison.csv'):
        x = {k: v for k, v in r.items() if k not in ['roll_number', 'application_id']}
        x.update(candidate_key=candidate(r), air=number(r['air']), r1_specialty=specialty(r['r1_course']), r2_specialty=specialty(r['r2_course']))
        movements.append(x)
    across = [dict(candidate_key=candidate(r), air=number(r['air']), states=r['states'].split('; '), state_count=number(r['state_count']))
              for r in read_csv('Across_State_Overlap_Evidence.csv')]
    coverage = []
    for r in read_csv('State_UT_Coverage.csv'):
        x = {k: v for k, v in r.items() if k != 'access_issue'}
        x['access_issue'] = 'Portal access or route could not be verified in this collection.' if r['access_issue'] else ''
        coverage.append(x)
    sources = [{k: v for k, v in r.items() if k not in ['local_pdf', 'error']} for r in read_csv('Source_Register.csv')]
    summary = json.loads((OUT / 'summary.json').read_text())
    summary = {k: v for k, v in summary.items() if k not in ['mcc_source', 'workbook', 'issues']}
    merit_rows=[merit(r) for r in json.loads((OUT/'merit_enriched.json').read_text('utf-8'))]
    merit_versions=json.loads((OUT/'merit_versions.json').read_text('utf-8'))
    catalog = dict(summary=summary, validation=validation, coverage=coverage, sources=sources, across=across,
                   merit_versions=merit_versions,
                   workbook=dict(name=args.workbook.name, sha256=original_hash, provenance='User-supplied research workbook; original source dates are not established for all sheets. Matrix sheets are separate snapshots and must not be added together.'), sheets=[])
    pack('events.json', events); pack('matches.json', matches); pack('movements.json', movements)
    pack('merit.json',merit_rows)
    public_wb = openpyxl.Workbook(write_only=True)
    info = public_wb.create_sheet('Read me')
    for row in [
        ['NEET-PG counselling evidence explorer', 'Snapshot: ' + summary['as_of']],
        ['Allotment is not joining', 'Overlaps do not establish current simultaneous admissions or future vacancies.'],
        ['Latest means latest located', 'Missing later records do not imply exit. Historical joining remains historical.'],
        ['Identity', 'Names, rolls and application IDs omitted. Pseudonymous keys link exact-identifier state records. AIR-only links are labelled.'],
        ['State rank is not AIR', 'Tamil Nadu merit/addenda link application IDs to rolls; AIR comes separately from exact-roll official merit or supplied MCC evidence. Source AIR and provenance remain separate.'],
        ['Merit versions', 'Addenda overlay prior entries; revised full lists reset list membership. Absence is not resignation. Merit entries are not seat holdings.'],
        ['Workbook reference', catalog['workbook']['provenance']],
        ['Source workbook SHA256', original_hash],
    ]: info.append(row)
    by_id = {e['event_id']: e for e in events}
    combined_matches = [dict(by_id[m['event_id']], **m) for m in matches]
    tabs = [('Latest state records', [e for e in events if e['latest']]), ('All state events', events), ('MCC comparisons', combined_matches), ('R1 to R2 changes', movements), ('State UT coverage', coverage), ('Sources', sources), ('Latest merit observations',[r for r in merit_rows if r['latest_observation']]),('Merit source history',merit_rows),('Merit versions and addenda',merit_versions)]
    for seq, (title, rows) in enumerate(tabs, 1): excel_sheet(public_wb, title, rows, seq)
    wb = openpyxl.load_workbook(args.workbook, read_only=True, data_only=True)
    forbidden = {'Roll Number', 'Candidate Name', 'Source File', 'SNo'}
    for index, sheet in enumerate(wb):
        it = iter(sheet.iter_rows(values_only=True)); headers = [str(clean(v)) for v in next(it)]
        records = []
        for rownum, row in enumerate(it, 2):
            if not any(v is not None for v in row): continue
            raw = dict(zip(headers, row))
            r = {k: clean(v) for k, v in raw.items() if k not in forbidden}
            if 'Rank' in raw: r['Rank'] = number(raw['Rank'])
            r['workbook_row'] = rownum
            if 'Seats' in sheet.title:
                aggregate = any(re.match(r'^(GRAND\s+)?TOTAL\b', str(raw.get(k, '')).upper()) for k in ['Institute Type','InstituteType','Institute','Program','Branch'])
                r['row_kind'] = 'Source total (excluded from calculated sums)' if aggregate else 'Seat detail'
            if 'Roll Number' in raw: r['candidate_key'] = candidate(raw)
            course = raw.get('Course') or raw.get('Couse_2')
            if course in ['', '-', '--', None]: course = raw.get('Course_1') or raw.get('Branch') or raw.get('Program') or ''
            r['specialty'] = specialty(course)
            if 'Course_1' in raw: r['r1_specialty'] = specialty(raw.get('Course_1', ''))
            records.append(r)
        name = f'workbook-{index}.json'; pack(name, records)
        is_matrix = 'Seats' in sheet.title
        total_field = 'TotalSeats' if records and 'TotalSeats' in records[0] else 'Total Seats' if records and 'Total Seats' in records[0] else None
        seat_total = sum(number(r.get(total_field)) or 0 for r in records if r.get('row_kind') == 'Seat detail') if total_field else None
        catalog['sheets'].append(dict(id=str(index), title=sheet.title, file=name, rows=len(records), columns=list(records[0]) if records else [], matrix=is_matrix, seat_total=seat_total, total_field=total_field))
        excel_sheet(public_wb, sheet.title, records, index+20)
    wb.close()
    public_wb.save(DATA / 'Counselling-Explorer-2026.xlsx')
    assert hashlib.sha256(args.workbook.read_bytes()).hexdigest() == original_hash
    assert len(events) == summary['state_event_rows']
    assert sum(e['latest'] for e in events) == summary['latest_candidate_route_rows']
    assert sum(m['potential_overlap'].lower() == 'true' for m in matches) == summary['potential_overlap_rows']
    write_json('catalog.json', catalog)
    # Guard against accidental publication of workstation paths or direct identifiers.
    for file in DATA.glob('*.json'):
        text = file.read_text(encoding='utf-8')
        assert not re.search(r'C:[\\/]|candidate_name|roll_number|application_id|Roll Number|Candidate Name', text), file
        assert not re.search(r'(?<!\d)2666\d{7}(?!\d)', text), file
    print('Public build passed. Original workbook unchanged.', flush=True)

if __name__ == '__main__': main()

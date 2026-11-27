"""Extract the supplied KNRUHS MQ PDFs with geometry and identifier audits.

Keep blank matrix cells distinct from explicit zero. Local exports preserve
candidate identities; published exports omit names and rolls.
"""
from pathlib import Path
from collections import Counter, defaultdict
import argparse, csv, hashlib, json, re
import fitz, openpyxl
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.utils import get_column_letter

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'output/telangana-mq-update'
PUBLIC=ROOT/'docs/data'
THREE={'ENT','Radiation Oncology','Radiodiagnosis'}

def records(path):
    with path.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def specialty(code):return {'ENT':'ENT','RT':'Radiation Oncology','RD':'Radiodiagnosis'}.get(code,'Other')
def export_csv(path,rows):
    with path.open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
def public_row(r):return {k:v for k,v in r.items() if k not in {'candidate_name','roll_number'}}
def write_workbook(path,sheets,public=False):
    w=openpyxl.Workbook();w.remove(w.active)
    info=w.create_sheet('Read me')
    for row in [
        ['Telangana MQ update','KNRUHS documents dated 27 November 2026'],
        ['Phase distinction','Not-reported list describes FIRST PHASE; vacancy matrix is for SECOND PHASE.'],
        ['Blank cells','Blank means blank in source, not an asserted zero or proof the course is absent. Explicit zero is retained separately.'],
        ['No double counting','Do not add the not-reported count to the vacancy matrix. These describe overlapping aspects of the same process.'],
        ['MQ categories','MQ1 local/open, MQ2 and MQ3 are separate categories. No automatic conversion is assumed.'],
        ['Dynamic vacancies','The options notice permits choices beyond displayed vacancies because sliding can create seats.'],
        ['Public vs local','Public exports omit names/rolls. The local not-reported sheet retains source identifiers.'],
        ['Source rank','RANK values independently matched to the previous Phase 1 rank + NEET roll + college/course/quota/locality.'],
        ['DPM code','DPM is retained as a source code; its expansion is not independently verified in the earlier allotment export.'],
        ['Snapshot scope','This 27-Nov update is separate from the dashboard cross-state 26-Nov snapshot.'],
    ]:info.append(row)
    info.column_dimensions['A'].width=25;info.column_dimensions['B'].width=110
    for row in info:
        for cell in row:cell.alignment=Alignment(wrap_text=True,vertical='top')
    for index,(title,rows) in enumerate(sheets,1):
        if public:rows=[public_row(r) for r in rows]
        s=w.create_sheet(title);s.freeze_panes='A2'
        if not rows:continue
        fields=list(rows[0]);s.append(fields)
        for r in rows:
            s.append([r.get(k) for k in fields])
        tab=Table(displayName='MQData'+str(index),ref=f'A1:{get_column_letter(len(fields))}{len(rows)+1}')
        tab.tableStyleInfo=TableStyleInfo(name='TableStyleMedium2',showRowStripes=True);s.add_table(tab)
        for cell in s[1]:cell.font=Font(bold=True,color='FFFFFF');cell.fill=PatternFill('solid',fgColor='145E51')
        for i,key in enumerate(fields,1):
            s.column_dimensions[get_column_letter(i)].width=55 if key in {'college','course','rule','meaning','source_url','quote','scope'} else 21
        for row in s.iter_rows(min_row=2):
            for cell in row:
                cell.alignment=Alignment(vertical='top',wrap_text=True)
                if isinstance(cell.value,str) and cell.value.startswith('https://'):cell.hyperlink=cell.value;cell.style='Hyperlink'
                if fields[cell.column-1]=='roll_number':cell.number_format='@'
    w.save(path)

def main():
    p=argparse.ArgumentParser();p.add_argument('--input-dir',type=Path,required=True);args=p.parse_args();folder=args.input_dir
    OUT.mkdir(exist_ok=True)
    previous=records(folder/'Telangana_2026_All_Allotments.csv')
    colleges={r['College Code']:r['Allotted Institute'] for r in previous}
    courses={r['Course Code']:r['Course'] for r in previous};courses['DPM']='DPM (source course code; expansion unverified)'
    original_mq={r['Roll Number']:r for r in records(folder/'Telangana_2026_Management_Round_1.csv')}
    sources={r['id']:r for r in json.loads((OUT/'research/sources.json').read_text())}
    sources.update({r['id']:r for r in json.loads((OUT/'research/go-sources.json').read_text()) if r['id'] in {'go-0','go-1'}})
    files={'ts-mq-not-reported':folder/'KNRUHS_MANAGEMENT_Phase_2_List_of_Not_Joined.pdf','ts-mq-vacancies':folder/'KNRUHS_MANAGEMENT_Phase_2_Vacancies.pdf'}
    for key,file in files.items():assert sha(file)==sources[key]['sha256'],f'Official download differs: {key}'
    nonreported=[];matrix=[];audits=[]
    d=fitz.open(files['ts-mq-not-reported'])
    assert 'FIRST PHASE' in d[0].get_text() and '27.11.2026' in d[-1].get_text()
    roll_tokens=[]
    for page,pg in enumerate(d,1):
        roll_tokens+=re.findall(r'\b\d{11}\b',pg.get_text())
        for table in pg.find_tables().tables:
            for row in table.extract():
                if not row[0] or not re.fullmatch(r'\d+',row[0]):continue
                assert len(row)==15
                seq,rank,roll,name,gender,cat,loc,minority,co,cr,region,seatcat,sex,mq,phase=row
                assert phase=='P1' and co in colleges and cr in courses
                old=original_mq[roll]
                assert (rank,co,cr,mq,region)==(old['Rank'],old['College Code'],old['Course Code'],old['Management Category'],old['Seat Locality Code']),roll
                nonreported.append(dict(serial=int(seq),air=int(rank),roll_number=roll,candidate_name=name,college_code=co,college=colleges[co],course_code=cr,course=courses[cr],specialty=specialty(cr),management_category=mq,seat_locality=region,candidate_local_area=loc,candidate_category=cat,candidate_gender=gender,candidate_minority=minority,allotted_category=seatcat,seat_gender=sex,event_type='Nonreported',event_round=1,publication_date='2026-11-27',status_scope='Official first-phase non-reporting list; not a Phase 2 allotment or a resignation classification',air_basis='Source RANK agrees with exact-roll Phase 1 allotment',source_page=page,source_url=sources['ts-mq-not-reported']['url']+f'#page={page}'))
    assert [r['serial'] for r in nonreported]==list(range(1,89))
    assert Counter(roll_tokens)==Counter(r['roll_number'] for r in nonreported)
    audits.append(dict(check='Not-reported identifier audit',result='PASS',details='88 serials and 88 distinct NEET rolls; all 88 rank/college/course/category/locality tuples agree with Phase 1'))
    d=fitz.open(files['ts-mq-vacancies'])
    assert 'SECOND PHASE' in d[0].get_text() and '27.11.2026' in d[-1].get_text()
    for page,pg in enumerate(d,1):
        ts=pg.find_tables().tables;assert len(ts)==1
        table=ts[0];rows=table.extract();start=next(i for i,r in enumerate(rows) if r[0]=='College')
        college_row,fee_row,local_row=rows[start:start+3]
        headers=[];co=mq=''
        for col in range(1,len(college_row)):
            if college_row[col]:co=college_row[col];mq=''
            if fee_row[col]:mq=fee_row[col]
            assert co in colleges and mq in {'MQ1','MQ2','MQ3'} and local_row[col] in {'LOC','UNR'}
            headers.append((co,mq,local_row[col]))
        assert len(headers)==(23 if page==4 else 24)
        data_rows=rows[start+3:];assert len(data_rows)==29
        numeric=[]
        for offset,row in enumerate(data_rows,start+3):
            cr=row[0];assert cr in courses and len(row)==len(headers)+1
            for col,((co,mq,loc),raw) in enumerate(zip(headers,row[1:]),1):
                raw=raw or '';assert raw=='' or raw.isdigit()
                value=int(raw) if raw else None
                if raw:numeric.append(value)
                matrix.append(dict(college_code=co,college=colleges[co],course_code=cr,course=courses[cr],specialty=specialty(cr),management_category=mq,seat_locality=loc,seats=value,cell_status='Positive vacancy' if value and value>0 else 'Explicit zero' if value==0 else 'Blank in source',source_cell=raw,publication_date='2026-11-27',source_round=2,source_page=page,source_url=sources['ts-mq-vacancies']['url']+f'#page={page}'))
        # Independent text-geometry audit, not a second sum of the parsed table.
        first=table.rows[start+3].cells;last=table.rows[-1].cells
        xmin=first[1][0];ymin=first[1][1];ymax=last[-1][3]
        independent=[int(w[4]) for w in pg.get_text('words') if w[4].isdigit() and (w[0]+w[2])/2>xmin and ymin<=(w[1]+w[3])/2<=ymax]
        assert Counter(independent)==Counter(numeric),(page,Counter(independent),Counter(numeric))
        audits.append(dict(check=f'Vacancy page {page} numeric geometry',result='PASS',details=f'{len(numeric)} numeric cells; {sum(numeric)} seats; {len(headers)} category/locality columns; 29 course rows'))
    assert len(matrix)==2755
    assert len({(r['college_code'],r['course_code'],r['management_category'],r['seat_locality']) for r in matrix})==len(matrix)
    # VRKW has MQ1 LOC/UNR and MQ3 UNR only; no MQ2 column exists in the source.
    assert not any(r['college_code']=='VRKW' and r['management_category']=='MQ2' for r in matrix)
    positive=[r for r in matrix if r['seats'] and r['seats']>0]
    grouped=defaultdict(list)
    for r in matrix:grouped[(r['college_code'],r['course_code'])].append(r)
    summary=[]
    for (co,cr),rs in grouped.items():
        x=dict(college_code=co,college=colleges[co],course_code=cr,course=courses[cr],specialty=specialty(cr))
        for key,mq,loc in [('MQ1_LOC','MQ1','LOC'),('MQ1_UNR','MQ1','UNR'),('MQ2_UNR','MQ2','UNR'),('MQ3_UNR','MQ3','UNR')]:
            found=[r for r in rs if r['management_category']==mq and r['seat_locality']==loc]
            x[key]=found[0]['seats'] if found else None
            x[key+'_status']=found[0]['cell_status'] if found else 'Column absent from source'
        x['total_explicit_vacancies']=sum(r['seats'] or 0 for r in rs);x['source_url']=rs[0]['source_url'];summary.append(x)
    rules=json.loads((ROOT/'scripts/telangana_mq_rules.json').read_text(encoding='utf-8'))
    for r in rules['rules']+rules['schedule']:
        r['source_url']=sources[r.pop('source_id')]['url']+'#page='+str(r.pop('page'))
    source_rows=[dict(id=k,url=v['url'],pages=v['pages'],sha256=v['sha256']) for k,v in sources.items() if 'sha256' in v]
    sheets=[('Positive vacancies',positive),('My 3 branches',[r for r in positive if r['specialty'] in THREE]),('All matrix cells',matrix),('College course summary',summary),('P1 not reported',nonreported),('Rules and weeding',rules['rules']),('Important dates',rules['schedule']),('Sources',source_rows),('Validation',audits)]
    name='Telangana_2026_MQ_Phase_2_Update.xlsx'
    write_workbook(folder/name,sheets)
    write_workbook(PUBLIC/name,sheets,public=True)
    export_csv(folder/'Telangana_2026_MQ_Phase_2_Vacancies.csv',positive)
    export_csv(folder/'Telangana_2026_MQ_Phase_2_All_Matrix_Cells.csv',matrix)
    export_csv(folder/'Telangana_2026_MQ_Phase_1_Not_Reported.csv',nonreported)
    counts=dict(not_reported=len(nonreported),colleges=len({r['college_code'] for r in matrix}),matrix_cells=len(matrix),positive_cells=len(positive),vacancies=sum(r['seats'] for r in positive),by_category={mq:sum(r['seats'] for r in positive if r['management_category']==mq) for mq in ['MQ1','MQ2','MQ3']},by_interest={s:sum(r['seats'] for r in positive if r['specialty']==s) for s in sorted(THREE)})
    public=dict(document_date='2026-11-27',counts=counts,vacancies=matrix,not_reported=[public_row(r) for r in nonreported],rules=rules['rules'],schedule=rules['schedule'],sources=source_rows,audits=audits,download=name)
    text=json.dumps(public,ensure_ascii=False,separators=(',',':'))
    assert not re.search(r'candidate_name|roll_number|C:[\\/]|(?<!\d)2666\d{7}(?!\d)',text)
    (PUBLIC/'telangana-mq-update.json').write_text(text,encoding='utf-8')
    (OUT/'validation.json').write_text(json.dumps(dict(counts=counts,audits=audits),indent=2),encoding='utf-8')
    for key,file in files.items():assert sha(file)==sources[key]['sha256']
    print(json.dumps(counts,indent=2));print('All source, identifier, matrix geometry and privacy audits passed. Input PDFs unchanged.')

if __name__=='__main__':main()

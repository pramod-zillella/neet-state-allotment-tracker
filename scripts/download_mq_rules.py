from pathlib import Path
import json, hashlib, concurrent.futures
from datetime import datetime, timezone
import requests, fitz
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'output/telangana-mq-update/research'
indexes=json.loads((OUT/'indexes.json').read_text())
urls={x['url'] for i in indexes for x in i.get('links',[]) if x['url'].endswith('.pdf')}
jobs=[]
for url in sorted(urls):
    if 'MANAGEMENT-QUOTA' in url:
        if 'VACANCIES-FOR-SECOND' in url: jobs.append(('ts-mq-vacancies',url))
        elif 'NOT-REPORTED' in url: jobs.append(('ts-mq-not-reported',url))
        elif 'WEB-OPTIONS-FOR-SECOND' in url: jobs.append(('ts-mq-r2-weboptions',url))
        elif 'WEBOPTIONS-FOR-FIRST' in url: jobs.append(('ts-mq-r1-weboptions',url))
    if '202611161679361332' in url: jobs.append(('mcc-state-schedule',url))
    if '20261120750611410' in url: jobs.append(('mcc-r2-reporting',url))
prior=ROOT.parent/'neet-specialty-knowledge-base/private/counselling-hub-2026-10-25'
for name in ['ts-mq-prospectus','mcc-bulletin']:
    jobs.append((name,json.loads((prior/(name+'.json')).read_text())['url']))
def get(job):
    name,url=job
    try:
        r=requests.get(url,timeout=45);r.raise_for_status();assert r.content.startswith(b'%PDF')
        (OUT/(name+'.pdf')).write_bytes(r.content)
        d=fitz.open(stream=r.content,filetype='pdf');pages=[p.get_text() for p in d]
        (OUT/(name+'.txt')).write_text('\n'.join(f'PDF PAGE {i+1}\n'+p for i,p in enumerate(pages)),encoding='utf-8')
        row=dict(id=name,url=url,pages=len(d),sha256=hashlib.sha256(r.content).hexdigest(),retrieved_utc=datetime.now(timezone.utc).isoformat())
        print(name,'OK',len(d),flush=True);return row
    except Exception as e:print(name,type(e).__name__,flush=True);return dict(id=name,url=url,error=type(e).__name__)
if __name__=='__main__':
    records=list(concurrent.futures.ThreadPoolExecutor(max_workers=4).map(get,jobs))
    (OUT/'sources.json').write_text(json.dumps(records,indent=2),encoding='utf-8')

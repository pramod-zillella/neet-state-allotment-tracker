"""Collect official notices for the Telangana MQ update; retain dated evidence."""
from pathlib import Path
from urllib.parse import urljoin
import concurrent.futures, hashlib, json, re
import requests
from bs4 import BeautifulSoup
import fitz

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'output/telangana-mq-update/research';OUT.mkdir(parents=True,exist_ok=True)
URLS=[
('knruhs','https://www.knruhs.telangana.gov.in/admission-notification/?search=MEDICAL%20PG'),
('knruhs-2','https://www.knruhs.telangana.gov.in/admission-notification/?results_page=2&search=MEDICAL%20PG'),
('knruhs-3','https://www.knruhs.telangana.gov.in/admission-notification/?results_page=3&search=MEDICAL%20PG'),
('mcc','https://mcc.nic.in/pg-medical-counselling/'),
('mcc-news','https://mcc.nic.in/current-events-pg/'),
('mcc-schedule','https://mcc.nic.in/pg-counselling-schedule/'),
]
def fetch(item):
    name,url=item
    try:
        r=requests.get(url,timeout=35);r.raise_for_status();(OUT/(name+'.html')).write_text(r.text,encoding='utf-8')
        soup=BeautifulSoup(r.text,'html.parser');links=[]
        for a in soup.select('a[href]'):
            title=a.get_text(' ',strip=True);href=urljoin(url,a['href'])
            if re.search(r'pg|post.?graduate|weed|admitted|joined|sharing|schedule', title+' '+href,re.I):
                links.append(dict(title=title,url=href,index_url=url))
        return dict(id=name,url=url,status=r.status_code,links=links)
    except Exception as e:return dict(id=name,url=url,error=type(e).__name__)
if __name__=='__main__':
    results=list(concurrent.futures.ThreadPoolExecutor(max_workers=4).map(fetch,URLS))
    (OUT/'indexes.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
    for r in results:
        print(r['id'],r.get('status',r.get('error')))
        for l in r.get('links',[]):
            if 'wp-content/uploads/notifications/' in l['url'] or re.search(r'weed|shar|admitted|joined|schedule|bulletin',l['title'],re.I): print(l['title'][:220],l['url'])

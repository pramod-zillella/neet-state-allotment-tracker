"""Publish this reviewed static explorer using existing Git Credential Manager auth.

No credentials are printed or written to disk. Repo creation/Pages operations are
explicit subcommands; pushing the reviewed git commit remains a separate step.
"""
import argparse, os, subprocess, time
import requests

OWNER = 'pramod-zillella'
REPO = 'neet-state-allotment-tracker'

def main():
    p = argparse.ArgumentParser()
    p.add_argument('action', choices=['check','create','pages','status'])
    args = p.parse_args()
    env = dict(os.environ, GCM_INTERACTIVE='Never', GIT_TERMINAL_PROMPT='0')
    result = subprocess.run(['git','credential','fill'], input='protocol=https\nhost=github.com\n\n', text=True, capture_output=True, env=env, timeout=30)
    credentials = dict(line.split('=',1) for line in result.stdout.splitlines() if '=' in line)
    if not credentials.get('password'):
        raise SystemExit('Existing GitHub credentials are unavailable; no credential details printed.')
    session = requests.Session()
    session.headers.update({'Authorization':'Bearer '+credentials['password'],'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'})
    base = f'https://api.github.com/repos/{OWNER}/{REPO}'
    def call(method,url,**kw):
        r=session.request(method,url,timeout=45,**kw)
        if r.status_code not in [200,201,202,204,404,409,422]:
            raise SystemExit(f'GitHub API returned HTTP {r.status_code} for {method} {url}')
        return r
    user=call('GET','https://api.github.com/user')
    if user.status_code!=200 or user.json().get('login')!=OWNER:
        raise SystemExit('Authenticated GitHub account does not match requested owner.')
    if args.action=='check':
        repo=call('GET',base)
        print({'authenticated_account':OWNER,'repository_status':repo.status_code,'repository_exists':repo.status_code==200})
    elif args.action=='create':
        repo=call('GET',base)
        if repo.status_code==404:
            repo=call('POST','https://api.github.com/user/repos',json={'name':REPO,'description':'Filterable NEET-PG state and MCC allotments, round movements, joining evidence, seat matrices and source coverage.','private':False,'auto_init':False,'has_issues':True,'homepage':f'https://{OWNER}.github.io/{REPO}/'})
            if repo.status_code!=201: raise SystemExit(f'Repository creation failed: {repo.status_code}')
        print({'repository':repo.json().get('html_url'),'private':repo.json().get('private')})
    elif args.action=='pages':
        current=call('GET',base+'/pages')
        payload={'source':{'branch':'main','path':'/docs'}}
        r=call('POST' if current.status_code==404 else 'PUT',base+'/pages',json=payload)
        if r.status_code not in [201,204]:
            print({'pages_status':r.status_code,'message':r.json().get('message')});raise SystemExit(1)
        print({'pages_configured':True,'url':f'https://{OWNER}.github.io/{REPO}/'})
    else:
        page=call('GET',base+'/pages');build=call('GET',base+'/pages/builds/latest')
        print({'pages_status':page.status_code,'url':page.json().get('html_url'),'build_status':build.json().get('status'),'build_error':build.json().get('error'),'commit':build.json().get('commit')})

if __name__=='__main__': main()

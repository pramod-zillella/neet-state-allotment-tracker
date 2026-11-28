/* Functional and visual checks in headless Edge; no npm dependencies. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../docs');
const artifacts=path.resolve(__dirname,'../test-artifacts');fs.mkdirSync(artifacts,{recursive:true});
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'state-tracker-check-'));
const edge=process.env.EDGE_PATH||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const unpack=p=>p.rows.map(row=>Object.fromEntries(p.columns.map((key,i)=>[key,p.values[i][row[i]]])));
const data=name=>JSON.parse(fs.readFileSync(path.join(root,'data',name+'.json'),'utf8'));
const events=unpack(data('events')),matches=unpack(data('matches')),movements=unpack(data('movements')),catalog=data('catalog');
const merits=unpack(data('merit'));
for(const label of ['MD/MS_ENT','Post_MBBS_DNB_ENT','Post MBBS Diploma (ENT)']) {
  const rows=events.filter(r=>r.course===label);
  assert.ok(rows.length>0,`ENT label regression fixture: ${label}`);
  assert.ok(rows.every(r=>r.specialty==='ENT'),`${label} must be included in ENT filters`);
}
const three=['ENT','Radiation Oncology','Radiodiagnosis'];
const hasBranch=r=>[r.specialty,r.r1_specialty,r.r2_specialty,r.mcc_specialty].some(v=>three.includes(v));
let browser,socket,server;
const checks=[];
(async()=>{
  server=http.createServer((req,res)=>{
    const u=new URL(req.url,'http://localhost');
    const file=path.resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
    if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
    fs.readFile(file,(err,buf)=>{if(err){res.writeHead(404);return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream');res.end(buf);});
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=spawn(edge,['--headless=new','--disable-gpu','--window-size=1440,1100','--force-device-scale-factor=1','--no-first-run','--disable-extensions','--disable-background-networking','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
  const pf=path.join(profile,'DevToolsActivePort');
  let port='';
  for(let i=0;i<100;i++) {
    try {port=fs.readFileSync(pf,'utf8').split('\n')[0].trim();if(/^\d+$/.test(port))break;}
    catch(e) {if(!['ENOENT','EBUSY','EPERM'].includes(e.code))throw e;}
    await pause(200);
  }
  assert.ok(/^\d+$/.test(port),'Edge published its debugging port');
  const tabs=await(await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let id=0;const pending=new Map(),errors=[];
  socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const t=pending.get(m.id);pending.delete(m.id);m.error?t.reject(new Error(JSON.stringify(m.error))):t.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);};
  const send=(method,params={})=>new Promise((resolve,reject)=>{pending.set(++id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
  const wait=async expr=>{for(let i=0;i<300;i++){if(await ev(expr))return;await pause(100);}throw new Error('Timed out: '+expr);};
  const click=selector=>ev(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const change=(selector,value)=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const input=async(selector,value)=>{await ev(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await pause(260);};
  const count=()=>ev(`Number(document.getElementById('result-count').textContent.split(' of ')[0].replaceAll(',',''))`);
  const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
  await send('Runtime.enable');await send('Page.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1050,deviceScaleFactor:1,mobile:false});
  await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:artifacts});
  const url=process.argv[2]||`http://127.0.0.1:${server.address().port}/`;
  await send('Page.navigate',{url});await wait(`document.body.dataset.ready==='true'`);
  await send('Page.bringToFront');await pause(300);
  await check('Default three branches, paginated latest records',async()=>{
    assert.equal(await count(),catalog.summary.target_latest_rows);assert.equal(await ev(`document.querySelectorAll('#table-body tr').length`),50);
    assert.equal(await ev(`document.querySelectorAll('.chip[data-clear-key="specialty"]').length`),3);
  });
  await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false}).then(r=>fs.writeFileSync(path.join(artifacts,'desktop.png'),Buffer.from(r.data,'base64')));
  await check('Searchable multi-select state picker',async()=>{
    await ev(`document.querySelector('.picker[data-key="state"]').open=true`);await pause(80);
    await input('.picker[data-key="state"] .picker-search','telan');
    assert.equal(await ev(`document.querySelectorAll('.picker[data-key="state"] .option').length`),1);
    await click('.picker[data-key="state"] input[value="Telangana"]');
    assert.equal(await count(),events.filter(r=>r.latest&&r.state==='Telangana'&&hasBranch(r)).length);
    await input('.picker[data-key="state"] .picker-search','rajas');await click('.picker[data-key="state"] input[value="Rajasthan"]');
    assert.equal(await count(),events.filter(r=>r.latest&&['Telangana','Rajasthan'].includes(r.state)&&hasBranch(r)).length);
  });
  await check('Share URL restores filters after reload',async()=>{
    const before=await count();await send('Page.reload');await wait(`document.body.dataset.ready==='true'`);assert.equal(await count(),before);
    assert.equal(await ev(`document.querySelectorAll('.chip[data-clear-key="state"]').length`),2);
  });
  await click('#reset');
  await check('All branches and exact AIR search',async()=>{
    await click('#all-branches');assert.equal(await count(),catalog.summary.latest_candidate_route_rows);
    await input('#search','61,347');assert.equal(await count(),events.filter(r=>r.latest&&Number(r.air)===61347).length);
    await input('#search','');
  });
  await check('Numeric sort, pagination and AIR unavailable',async()=>{
    await click('[data-sort="air"]');
    const nums=await ev(`Array.from(document.querySelectorAll('#table-body .rank-btn')).map(e=>Number(e.textContent.replaceAll(',','')))`);
    assert.ok(nums.every((n,i)=>i===0||n<=nums[i-1]));
    await click('#next');assert.ok((await ev(`document.getElementById('page-info').textContent`)).includes('Page 2'));
    await click('#missing-air');assert.equal(await count(),events.filter(r=>r.latest&&!r.air).length);
  });
  await click('#reset');
  await check('Full event history, evidence drawer and source links',async()=>{
    await click('[data-sub="history"]');assert.equal(await count(),events.filter(hasBranch).length);
    await click('#table-body .rank-btn');assert.equal(await ev(`document.getElementById('detail').open`),true);
    assert.ok(await ev(`document.querySelectorAll('#detail-content .record-card').length>0`));
    assert.ok((await ev(`document.getElementById('detail-content').textContent`)).includes('not a current seat-holding certificate'));
    await click('#close-detail');
  });
  await check('MCC comparisons include either branch and labelled matching',async()=>{
    await click('[data-view="matches"]');assert.equal(await count(),catalog.summary.target_overlap_rows);
    await click('#all-branches');assert.equal(await count(),catalog.summary.potential_overlap_rows);
    await click('[data-sub="all"]');assert.equal(await count(),matches.length);
    await click('[data-sub="across"]');
    assert.ok((await ev(`document.getElementById('result-count').textContent`)).includes(`${catalog.summary.candidates_with_evidence_in_multiple_states} candidates`));
  });
  await click('#my-branches');
  await check('Round comparison branch filter includes either round',async()=>{
    await click('[data-view="movements"]');assert.equal(await count(),movements.filter(hasBranch).length);
  });
  await check('Joining evidence preserves historical status',async()=>{
    await click('[data-view="status"]');await click('#all-branches');
    const valid=['Nonreported','Nonreported or free-exit','Resigned','Cancelled','Admitted','Historical joining status','Earlier admission; no new allotment'];
    assert.equal(await count(),events.filter(r=>valid.includes(r.event_type)).length);
    assert.ok((await ev(`document.getElementById('view-notice').textContent`)).includes('not fresh confirmation'));
  });
  await check('Every workbook sheet loads with source rows preserved',async()=>{
    await click('[data-view="workbook"]');await wait(`document.querySelector('#workbook-sheet') && !document.getElementById('export').disabled`);
    for(const s of catalog.sheets){
      await change('#workbook-sheet',s.id);await wait(`document.getElementById('result-title').textContent===${JSON.stringify(s.title)} && !document.getElementById('export').disabled`);
      assert.equal(await count(),s.rows,s.title);
      if(s.id==='6'){
        assert.ok((await ev(`document.getElementById('result-count').textContent`)).includes('9,201 seats'));
        assert.ok((await ev(`document.getElementById('table-head').textContent`)).includes('Open PwD'));
      }
    }
  });
  await check('Filtered CSV export downloads readable data',async()=>{
    await change('#workbook-sheet','6');await wait(`document.getElementById('result-title').textContent==='MCC DNB Seats' && !document.getElementById('export').disabled`);
    await click('#my-branches');const n=await count();await click('#export');
    const file=path.join(artifacts,`MCC-DNB-Seats-${catalog.summary.as_of}.csv`);
    for(let i=0;i<100&&!fs.existsSync(file);i++)await pause(100);
    assert.ok(fs.existsSync(file));const csv=fs.readFileSync(file,'utf8');assert.ok(csv.includes('Open PwD'));assert.equal(csv.split('\r\n').length,n+1);
  });
  await check('Coverage and source views ignore branch filters',async()=>{
    await click('[data-view="coverage"]');assert.equal(await count(),36);
    assert.ok((await ev(`document.getElementById('snapshot-scope').textContent`)).includes(`${catalog.summary.states_with_round2_allotments} states`));
    await ev(`document.querySelector('.picker[data-key="round2"]').open=true`);await pause(80);
    await click('.picker[data-key="round2"] input[value="Parsed"]');
    assert.equal(await count(),catalog.coverage.filter(r=>r.round2==='Parsed').length);
    await click('.picker[data-key="round2"] .clear-picker');
    await click('[data-sub="sources"]');assert.equal(await count(),catalog.sources.length);
    await click('#table-body [data-detail]');assert.ok((await ev(`document.getElementById('detail-content').textContent`)).includes('Sha256'));await click('#close-detail');
  });
  await check('Merit history ignores branch presets, preserves suffix ranks and sources',async()=>{
    await click('[data-view="merit"]');await wait(`document.getElementById('result-title').textContent==='Latest observed merit entries' && !document.getElementById('export').disabled`);
    assert.equal(await count(),catalog.summary.merit_latest_entries);
    assert.equal(await ev(`document.getElementById('presets').hidden`),true);
    await click('[data-sub="history"]');assert.equal(await count(),merits.length);
    await input('#search','898A');assert.ok(await count()>0);
    assert.ok((await ev(`document.getElementById('table-body').textContent`)).includes('898A'));
    assert.ok(!(await ev(`document.getElementById('table-body').textContent`)).includes('NaN'));
    await click('#table-body [data-detail]');
    assert.ok((await ev(`document.getElementById('detail-content').textContent`)).includes('AIR provenance'));
    assert.ok(await ev(`document.querySelectorAll('#detail-content a.source-link').length>=2`));
    await click('#close-detail');await input('#search','');
    await click('[data-sub="versions"]');assert.equal(await count(),catalog.merit_versions.length);
    await ev(`document.querySelector('.picker[data-key="version_kind"]').open=true`);await pause(80);
    await click('.picker[data-key="version_kind"] input[value="Addendum"]');
    assert.equal(await count(),catalog.merit_versions.filter(r=>r.version_kind==='Addendum').length);
    await click('#export');
    const file=path.join(artifacts,`List-versions-addenda-${catalog.summary.as_of}.csv`);
    for(let i=0;i<100&&!fs.existsSync(file);i++)await pause(100);
    assert.ok(fs.existsSync(file));assert.ok(fs.readFileSync(file,'utf8').includes('absent_from_replacement'));
    await click('#reset');
  });
  await check('Telangana MQ vacancies, exact totals and missing cells',async()=>{
    await click('[data-view="telangana"]');await wait(`document.getElementById('result-title').textContent==='Phase 2 available vacancies' && !document.getElementById('export').disabled`);
    assert.ok((await ev(`document.getElementById('result-count').textContent`)).includes('79 explicit vacancies'));
    await click('#all-branches');assert.equal(await count(),664);
    assert.ok((await ev(`document.getElementById('result-count').textContent`)).includes('743 explicit vacancies'));
    await ev(`document.querySelector('.picker[data-key="management_category"]').open=true`);await pause(80);
    await click('.picker[data-key="management_category"] input[value="MQ1"]');
    assert.ok((await ev(`document.getElementById('result-count').textContent`)).includes('224 explicit vacancies'));
    await click('.picker[data-key="management_category"] .clear-picker');
    await click('[data-sub="cells"]');assert.equal(await count(),2755);
    await input('#search','VRKW');assert.equal(await count(),87);
    await ev(`document.querySelector('.picker[data-key="management_category"]').open=true`);await pause(80);await click('.picker[data-key="management_category"] input[value="MQ2"]');
    assert.equal(await count(),0,'Absent MQ2 column must not be fabricated');
  });
  await check('Telangana non-reporters, conversion rules and schedule sources',async()=>{
    await click('#empty-clear');await click('[data-sub="nonreported"]');assert.equal(await count(),88);
    await input('#search','11573');assert.equal(await count(),1);await click('#table-body .rank-btn');
    assert.ok((await ev(`document.getElementById('detail-content').textContent`)).includes('not a Phase 2 allotment'));
    await click('#close-detail');await input('#search','');
    await click('[data-sub="rules"]');assert.equal(await count(),18);
    await input('#search','automatic');assert.ok(await count()>0);await input('#search','');
    await click('[data-sub="dates"]');assert.equal(await count(),9);
    assert.ok((await ev(`document.getElementById('table-body').textContent`)).includes('2026-11-28 11:00'));
    const target=await ev(`document.querySelector('#subnav a[download]').getAttribute('href')`);
    assert.equal(target,'data/Telangana_2026_MQ_Phase_2_Update.xlsx');
  });
  await check('Mobile layout and keyboard-operable filter',async()=>{
    await click('[data-view="latest"]');await click('#reset');
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.ok(await ev(`document.documentElement.scrollWidth<=window.innerWidth+1`),'No page-level horizontal overflow');
    await ev(`document.querySelector('.picker[data-key="state"] summary').focus()`);
    assert.equal(await ev(`document.activeElement.tagName`),'SUMMARY');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await pause(150);
    assert.equal(await ev(`document.querySelector('.picker[data-key="state"]').open`),true);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    assert.equal(await ev(`document.querySelector('.picker[data-key="state"]').open`),false);
    await ev('window.scrollTo(0,0)');await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false}).then(r=>fs.writeFileSync(path.join(artifacts,'mobile.png'),Buffer.from(r.data,'base64')));
  });
  assert.equal(errors.length,0,JSON.stringify(errors));
  fs.writeFileSync(path.join(artifacts,'browser-results.json'),JSON.stringify({url,checks,errors,date:new Date().toISOString()},null,2));
  console.log(`All ${checks.length} browser checks passed.`);
  await send('Browser.close').catch(()=>{});
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{
  if(socket)socket.close();if(browser)browser.kill();if(server)server.close();await pause(300);
  // Delete only the mkdtemp directory whose resolved parent is the OS temp directory.
  const resolved=path.resolve(profile),temp=path.resolve(os.tmpdir());
  if(path.dirname(resolved)===temp&&path.basename(resolved).startsWith('state-tracker-check-'))try{fs.rmSync(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch{}
});

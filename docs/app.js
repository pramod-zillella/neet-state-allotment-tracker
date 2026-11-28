'use strict';
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = v => Number(v).toLocaleString('en-IN');
const THREE = ['ENT', 'Radiation Oncology', 'Radiodiagnosis'];
const NEGATIVE = ['Nonreported', 'Nonreported or free-exit', 'Resigned', 'Cancelled'];
const STATUS = [...NEGATIVE, 'Admitted', 'Historical joining status', 'Earlier admission; no new allotment'];
const safeURL = url => {try { const u = new URL(url); return ['https:', 'http:'].includes(u.protocol) ? u.href : ''; } catch {return '';}};
const link = (url, label = 'Source PDF ↗') => safeURL(url) ? `<a class="source-link" href="${esc(safeURL(url))}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : '<span class="dash">Source unavailable</span>';
const notEmpty = v => v !== '' && v !== null && v !== undefined && !['-', '--'].includes(String(v));
const display = v => notEmpty(v) ? esc(v) : '<span class="dash">Not stated</span>';
const human = key => key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const pill = status => `<span class="pill ${NEGATIVE.includes(status) ? 'negative' : status === 'Admitted' ? 'good' : String(status).includes('Historical') || String(status).includes('AIR-only') ? 'warn' : ''}">${esc(status || 'Not stated')}</span>`;
const unpack = p => p.rows.map(row => Object.fromEntries(p.columns.map((key, i) => [key, p.values[i][row[i]]])));
const debounce = (fn, delay=180) => {let timer; return (...args) => {clearTimeout(timer); timer=setTimeout(()=>fn(...args),delay);};};
const truth = v => v === true || String(v).toLowerCase() === 'true';
let catalog, mqUpdate, meritRows, events=[], matches=[], movements=[], workbookCache=new Map(), byCandidate=new Map(), byEvent=new Map();
let base=[], filtered=[], shown=[], config, filterDefs=[], currentSortKeys=[], requestVersion=0, ready=false;
let state = {view:'latest', sub:'latest', workbook:'0', filters:{specialty:[...THREE]}, q:'', min:'', max:'', missing:false, sort:'air', order:1, page:1, size:50};

function readURL() {
  try {
    const p = new URLSearchParams(location.hash.slice(1));
    if (!p.has('v')) return;
    const views=['latest','matches','movements','status','workbook','coverage','telangana','merit'];
    if (views.includes(p.get('v'))) state.view=p.get('v');
    state.sub=p.get('s') || (state.view==='matches' ? 'overlaps' : state.view==='coverage' ? 'coverage' : state.view==='telangana' ? 'vacancies' : 'latest');
    state.workbook=/^[0-8]$/.test(p.get('w')||'') ? p.get('w') : '0';
    const f=JSON.parse(p.get('f') || JSON.stringify({specialty:THREE}));
    state.filters=Object.fromEntries(Object.entries(f).filter(([k,v])=>k!=='__proto__' && Array.isArray(v) && v.every(x=>typeof x==='string')).map(([k,v])=>[k,v.slice(0,1000)]));
    state.q=(p.get('q')||'').slice(0,250);state.min=p.get('lo')||'';state.max=p.get('hi')||'';state.missing=p.get('na')==='1';
    state.sort=p.get('sort')||'air';state.order=p.get('dir')==='-1'?-1:1;
    state.page=Math.max(1,Number(p.get('p'))||1);state.size=[25,50,100].includes(Number(p.get('n')))?Number(p.get('n')):50;
  } catch { /* Ignore malformed bookmarks and keep a usable default. */ }
}
function saveURL() {
  const p=new URLSearchParams({v:state.view,s:state.sub,w:state.workbook,f:JSON.stringify(state.filters)});
  if(state.q)p.set('q',state.q);if(state.min)p.set('lo',state.min);if(state.max)p.set('hi',state.max);if(state.missing)p.set('na','1');
  p.set('sort',state.sort);p.set('dir',state.order);p.set('p',state.page);p.set('n',state.size);
  history.replaceState(null,'','#'+p.toString());
}
function notify(text) { $('toast').textContent=text;$('toast').hidden=false;clearTimeout(notify.timer);notify.timer=setTimeout(()=>$('toast').hidden=true,3500); }
function cellPair(main, sub) { return `<span class="cell-main">${display(main)}</span>${sub?`<span class="cell-sub">${esc(sub)}</span>`:''}`; }
function sourceCell(r) { return `${link(r.source_url)}<span class="cell-sub">${esc(r.publication_date || 'Date not established')}</span>`; }
function rankText(v) {return /^\d+$/.test(String(v))?fmt(v):esc(v);}
function airCell(r) { return notEmpty(r.air) ? `<button class="rank-btn" data-detail="${esc(r._id)}" aria-label="Open evidence for AIR ${esc(r.air)}">${fmt(r.air)}</button>${r.state_rank?`<span class="cell-sub">State rank ${rankText(r.state_rank)}</span>`:''}` : `<span class="dash">AIR unavailable</span>${r.state_rank?`<span class="cell-sub">State rank ${rankText(r.state_rank)}</span>`:''}`; }
const stateCols = [
  {key:'air',label:'NEET AIR',render:airCell},
  {key:'state',label:'State / route',render:r=>cellPair(r.state,r.stream)},
  {key:'college',label:'College & course',render:r=>cellPair(r.college||'No college in this record',r.course)},
  {key:'source_round',label:'Round',render:r=>`R${esc(r.source_round)}<span class="cell-sub">${r.event_round && r.event_round!==r.source_round ? 'Event: R'+esc(r.event_round) : esc(r.source_phase)}</span>`},
  {key:'event_type',label:'Evidence',render:r=>`${pill(r.event_type)}<span class="cell-sub">${esc(r.status_scope)}</span>`},
  {key:'allotted_category',label:'Seat / candidate category',render:r=>`${display(r.allotted_category)}<span class="cell-sub">Candidate: ${esc(r.candidate_category||'not stated')}${r.pwbd?' · PwBD: '+esc(r.pwbd):''}</span>`},
  {key:'publication_date',label:'Source & date',render:sourceCell}
];
const D=(key,label)=>({key,label});
const baseFilters=[D('state','State / UT'),D('stream','Counselling route'),D('source_round','Source round'),D('specialty','Branch group'),D('course','Course / qualification'),D('college','College / hospital'),D('event_type','Evidence status'),D('quota','Quota'),D('allotted_category','Allotted seat category'),D('candidate_category','Candidate category'),D('service_status','Service status'),D('pwbd','PwBD as published')];
function telanganaConfig() {
  const common={eyebrow:'TELANGANA MQ · DOCUMENTS DATED 27 NOVEMBER 2026',air:false,branch:true};
  const vacancyFilters=[D('specialty','Branch group'),D('college','College / hospital'),D('course','Course / qualification'),D('management_category','MQ category'),D('seat_locality','Seat locality'),D('cell_status','Source cell status')];
  if(['rules','dates'].includes(state.sub)) {
    const dates=state.sub==='dates';
    return {...common,title:dates?'Dates & joined-data sharing':'MQ conversion & candidate weeding',description:dates?'Counselling deadlines use IST; Pacific equivalents are shown where an exact time is published. Planned data-sharing dates are not proof that an exchange has occurred.':'Source-backed rules for this update. MQ2/MQ3 vacancies are not assumed to convert to MQ1; current eligibility and historical admission evidence are kept distinct.',rows:(dates?mqUpdate.schedule:mqUpdate.rules).map((r,i)=>enrich(r,'mqrule','T-rule-'+i)),branch:false,filters:dates?[D('authority','Authority')]:[D('topic','Topic'),D('status','Evidence status')],cols:dates?[{key:'authority',label:'Authority'},{key:'event',label:'Event'},{key:'date_ist',label:'Date / time · IST'},{key:'date_pacific',label:'Pacific time'},{key:'scope',label:'Scope / revision'},{key:'source_url',label:'Source',render:r=>link(r.source_url)}]:[{key:'topic',label:'Topic'},{key:'rule',label:'Rule',render:r=>cellPair(r.rule,r.status)},{key:'meaning',label:'What it means'},{key:'source_url',label:'Authority source',render:r=>link(r.source_url)}],notice:'The 20-Nov MCC reporting notice supersedes the older combined schedule’s R2 joining deadline. No later Telangana R3/stray eligibility rule is inferred from a Phase 2 notice.'};
  }
  if(state.sub==='nonreported')return {...common,title:'Phase 1 not-reported candidates',description:'All 88 candidates listed by KNRUHS as not reported after the first phase. Rank, NEET roll, college, course, MQ category and locality matched the previous Phase 1 allotment. Names and rolls stay in the local workbook.',rows:mqUpdate.not_reported.map((r,i)=>enrich(r,'mqnotreported','T-N-'+i)),air:true,filters:[...vacancyFilters.filter(f=>f.key!=='cell_status'),D('candidate_local_area','Candidate local area'),D('candidate_category','Candidate category')],cols:[stateCols[0],{key:'college',label:'College & course',render:r=>cellPair(r.college,r.course)},{key:'management_category',label:'MQ / seat locality',render:r=>cellPair(r.management_category,r.seat_locality)},{key:'candidate_local_area',label:'Candidate local area'},{key:'event_type',label:'Evidence',render:r=>`${pill(r.event_type)}<span class="cell-sub">Phase 1 · published 27 Nov</span>`},{key:'source_url',label:'Source',render:r=>link(r.source_url)}],notice:'This is not a Phase 2 non-joining list or a complete MCC/state weeding list. The Phase 2 notice excludes first-phase non-reporters/discontinuers from web options.'};
  const all=state.sub==='cells';
  return {...common,title:all?'Vacancy matrix · every source cell':'Phase 2 available vacancies',description:all?'Every course/category/locality cell from all four pages. Blank cells are not converted to zero. VRKW has no MQ2 column in the source.':'Positive vacancies by college, course, MQ category and locality. All branches are available; the three selected branches are the default. Counts are the published Phase 2 vacancy snapshot.',rows:mqUpdate.vacancies.filter(r=>all||r.seats>0).map((r,i)=>enrich(r,'mqvacancy','T-V-'+i)),seatField:'seats',filters:vacancyFilters,cols:[{key:'college',label:'College',render:r=>cellPair(r.college,r.college_code)},{key:'course',label:'Course',render:r=>cellPair(r.course,r.course_code)},{key:'management_category',label:'MQ category'},{key:'seat_locality',label:'Seat locality'},{key:'seats',label:'Vacancies',render:r=>r.seats===null?'<span class="dash">Blank in PDF</span>':`<strong>${fmt(r.seats)}</strong>`},{key:'cell_status',label:'Source cell',render:r=>pill(r.cell_status)},{key:'source_url',label:'Source',render:r=>link(r.source_url)}],notice:'Do not add the 88 non-reporters to these vacancies. MQ3 is institutional and allotted after sponsorship letters; no automatic MQ1 conversion is announced. Options may include currently unlisted vacancies because sliding can create seats. This vacancy snapshot is dated 27 November. Main state records also include the revised MQ2 allotments of 28 November.'};
}
function enrich(r, type, id) {
  const x={...r,_type:type,_id:id};
  x._branches=[r.specialty,r.mcc_specialty,r.r1_specialty,r.r2_specialty].filter(Boolean);
  x._search=Object.entries(r).filter(([k])=>!['candidate_key','source_url','mapping_source','sha256'].includes(k)).map(([,v])=>String(v??'')).join(' ').toLowerCase();
  return x;
}
function prepareData(rawEvents, rawMatches, rawMovements) {
  events=rawEvents.map(r=>enrich(r,'event',r.event_id));
  byEvent=new Map(events.map(r=>[r.event_id,r]));
  events.forEach(r=>{if(!byCandidate.has(r.candidate_key))byCandidate.set(r.candidate_key,[]);byCandidate.get(r.candidate_key).push(r);});
  matches=rawMatches.map((r,i)=>enrich({...byEvent.get(r.event_id),...r},'match','M'+i));
  movements=rawMovements.map((r,i)=>enrich(r,'movement','R'+i));
}
async function loadWorkbook(id) {
  if(workbookCache.has(id))return workbookCache.get(id);
  const sheet=catalog.sheets.find(s=>s.id===id)||catalog.sheets[0];
  const rows=unpack(await fetchJSON('data/'+sheet.file)).map((raw,i)=>{
    let college=raw['Allotted Institute'] || raw.Allotted_Institute_2;
    if(!notEmpty(college))college=raw.Allotted_Institute_1 || raw.Institute || '';
    let course=raw.Course || raw.Couse_2;
    if(!notEmpty(course))course=raw.Course_1 || raw.Branch || raw.Program || '';
    return enrich({...raw,air:raw.Rank??'',college,course},'workbook','W'+id+'-'+i);
  });
  workbookCache.set(id,rows);return rows;
}
function meritConfig() {
  const filters=[D('state','State / UT'),D('stream','List / route'),D('version_kind','Version type')];
  if(state.sub==='versions')return {title:'List versions & addenda',eyebrow:'MERIT SOURCE AUDIT',description:'Compare each collected PDF with the earlier version of the same list. A changed entry is a correction or changed published field, not a joining event.',rows:catalog.merit_versions.map((r,i)=>enrich(r,'meritversion','MV'+i)),filters,air:false,branch:false,cols:[{key:'state',label:'State / list',render:r=>cellPair(r.state,r.stream)},{key:'publication_date',label:'Publication date'},{key:'version_kind',label:'Version type'},{key:'rows',label:'Source entries',render:r=>fmt(r.rows)},{key:'first_observed',label:'First observed',render:r=>fmt(r.first_observed)},{key:'changed',label:'Changed entries',render:r=>fmt(r.changed)},{key:'repeated',label:'Repeated entries',render:r=>fmt(r.repeated)},{key:'absent_from_replacement',label:'Absent from replacement',render:r=>fmt(r.absent_from_replacement)},{key:'source_url',label:'Source',render:r=>link(r.source_url)}],notice:'“First observed” means new to the collected list history, not necessarily a new registration. Addenda overlay earlier entries. Full revised lists replace list membership; an absent entry does not establish resignation or ineligibility.'};
  const history=state.sub==='history';
  return {title:history?'Merit-list source history':'Latest observed merit entries',eyebrow:'RANK LISTS · IDENTIFIER CROSSWALKS',description:history?'Every extracted observation from the original lists, revisions and addenda. Repeated candidates remain visible with their previous source.':'One latest observation per candidate and list/route. The presence column distinguishes current collected-list entries from entries absent from a later full list.',rows:(meritRows||[]).filter(r=>history||r.latest_observation),air:true,branch:false,filters:[...filters,D('source_round','Round'),D('change','Change at this observation'),D('presence','Latest list presence'),D('mapping_status','Identity evidence'),D('candidate_category','Candidate category'),D('service_status','Service status'),D('eligibility_note','Eligibility qualification')],cols:[{key:'air',label:'NEET AIR / state rank',render:airCell},{key:'state',label:'State / list',render:r=>cellPair(r.state,r.stream)},{key:'candidate_category',label:'Candidate category',render:r=>cellPair(r.candidate_category,r.service_status)},{key:'publication_date',label:'Source version',render:r=>cellPair(r.publication_date||'Date not established',r.version_kind)},{key:'change',label:'Published change',render:r=>cellPair(r.change,r.changed_fields)},{key:'presence',label:'List presence'},{key:'air_basis',label:'AIR provenance'},{key:'source_url',label:'Source',render:r=>link(r.source_url)}],notice:'Merit entries are not allotted seats or joined candidates. Tamil Nadu does not publish AIR in these lists: displayed AIR is separately linked by exact NEET roll, with its source in Details. State-rank suffixes such as 898A are preserved. Branch presets do not apply here.'};
}
function selectConfig() {
  if(state.view==='merit')return meritConfig();
  if(state.view==='telangana')return telanganaConfig();
  if(state.view==='latest')return {title:state.sub==='history'?'All state events':'Latest located records',eyebrow:'STATE COUNSELLING',description:state.sub==='history'?'Every located event, including earlier allotments and historical status. Multiple rows can describe the same candidate.':'One latest located record per candidate and counselling route. This is not a confirmed list of currently held seats.',rows:state.sub==='history'?events:events.filter(r=>r.latest),cols:stateCols,filters:baseFilters,air:true,branch:true};
  if(state.view==='status')return {title:'Joining & exit evidence',eyebrow:'SOURCE-REPORTED STATUS',description:'Explicit admitted, nonreported and resignation lists, alongside separately labelled historical joining records. These records may have later updates.',rows:events.filter(r=>STATUS.includes(r.event_type)),cols:stateCols,filters:baseFilters,air:true,branch:true,notice:'“Historical joining status” and “Earlier admission; no new allotment” describe an earlier event. They are not fresh confirmation of current joining.'};
  if(state.view==='matches') {
    if(state.sub==='across') {
      const keys=new Set(catalog.across.map(r=>r.candidate_key));
      return {title:'Across-state evidence',eyebrow:'EXACT-IDENTIFIER STATE MATCHES',description:'Latest located seat-context records for candidates appearing in more than one state. Open a rank to compare the full dated evidence.',rows:events.filter(r=>r.latest && keys.has(r.candidate_key) && r.college && !NEGATIVE.includes(r.event_type) && !r.event_type.startsWith('No allotment')),cols:stateCols,filters:baseFilters,air:true,branch:true,notice:`The unfiltered dataset contains ${fmt(catalog.across.length)} exact-roll candidates with seat context in multiple states. The counts below are records, not seats or confirmed simultaneous admissions.`};
    }
    return {title:state.sub==='all'?'All MCC matches':'State ↔ MCC comparisons',eyebrow:'CROSS-AUTHORITY EVIDENCE',description:'Match a state record to MCC Round 2 allotment or inferred retention. Branch filters match either the state or MCC course.',rows:state.sub==='all'?matches:matches.filter(r=>truth(r.potential_overlap)),filters:[...baseFilters,D('match_method','Match confidence'),D('mcc_college','MCC college'),D('mcc_course','MCC course'),D('mcc_quota','MCC quota')],air:true,branch:true,notice:'MCC evidence comes from the supplied workbook. R2 allotment does not establish R2 joining; no new R2 seat + R1 “Reported” is inferred retention only.',cols:[stateCols[0],stateCols[1],{key:'college',label:'State allotment / evidence',render:r=>`${cellPair(r.college,r.course)}<span class="cell-sub">${pill(r.event_type)} · R${esc(r.source_round)} · ${esc(r.publication_date||'date unknown')}</span>`},{key:'mcc_college',label:'MCC allotment / evidence',render:r=>`${cellPair(r.mcc_college,r.mcc_course)}<span class="cell-sub">${esc(r.mcc_evidence)}</span>`},{key:'match_method',label:'Match basis',render:r=>pill(r.match_method)},stateCols[6]]};
  }
  if(state.view==='movements')return {title:'Round 1 → Round 2',eyebrow:'LOCATED SNAPSHOT COMPARISON',description:'Compare college, course and source status between rounds. A missing later record is not evidence of exit. Branch filters include either round.',rows:movements,air:true,branch:true,filters:[D('state','State / UT'),D('stream','Counselling route'),D('specialty','Branch group'),D('comparison','Change between snapshots'),D('r1_college','Round 1 college'),D('r2_college','Round 2 college'),D('r1_course','Round 1 course'),D('r2_course','Round 2 course')],cols:[stateCols[0],stateCols[1],{key:'r1_college',label:'Round 1',render:r=>`${cellPair(r.r1_college,r.r1_course)}<span class="cell-sub">${esc(r.r1_latest_event)}</span>${r.r1_source?link(r.r1_source):''}`},{key:'r2_college',label:'Round 2',render:r=>`${cellPair(r.r2_college,r.r2_course)}<span class="cell-sub">${esc(r.r2_event)}</span>${r.r2_source?link(r.r2_source):''}`},{key:'comparison',label:'Observed change',render:r=>display(r.comparison)}]};
  if(state.view==='coverage') {
    if(state.sub==='sources')return {title:'Source register',eyebrow:'OFFICIAL DOCUMENT LINKS',description:'All curated sources, including superseded versions and documents not used for candidate events. Open Details for version notes, date basis and file hash.',rows:catalog.sources.map((r,i)=>enrich(r,'source','S'+i)),air:false,branch:false,filters:[D('state','State / UT'),D('kind','Document type'),D('round','Round'),D('download_status','Download status'),D('use_for_events','Used for events')],cols:[{key:'state',label:'State',render:r=>display(r.state)},{key:'title',label:'Document',render:r=>cellPair(r.title,r.kind)},{key:'round',label:'Round',render:r=>display(r.round)},{key:'publication_date',label:'Publication date',render:r=>cellPair(r.publication_date,r.publication_date_basis)},{key:'download_status',label:'Status',render:r=>`${pill(r.download_status)}<span class="cell-sub">Used for events: ${esc(r.use_for_events||'not stated')}</span>`},{key:'url',label:'Document link',render:r=>link(r.url)}]};
    return {title:'Coverage across 36 states & UTs',eyebrow:'WHAT IS AVAILABLE — AND WHAT IS MISSING',description:`Candidate records cover ${catalog.summary.states_with_events} states/UTs; Round 2 allotments cover ${catalog.summary.states_with_round2_allotments} states. “Not located” means a gap in this collection, not that counselling is incomplete.`,rows:catalog.coverage.map((r,i)=>enrich(r,'coverage','C'+i)),air:false,branch:false,filters:[D('state','State / UT'),D('coverage_status','Coverage status'),D('round2','Round 2 coverage')],cols:[{key:'state',label:'State / authority',render:r=>cellPair(r.state,r.authority)},{key:'coverage_status',label:'Coverage',render:r=>pill(r.coverage_status)},{key:'round1',label:'Round 1',render:r=>display(r.round1)},{key:'round2',label:'Round 2',render:r=>display(r.round2)},{key:'event_rows',label:'Event records',render:r=>fmt(r.event_rows)},{key:'limitations',label:'Scope / limitations',render:r=>display(r.limitations)},{key:'portal_url',label:'Official portal',render:r=>link(r.portal_url,'Visit portal ↗')}]};
  }
  const sheet=catalog.sheets.find(s=>s.id===state.workbook)||catalog.sheets[0];
  const rows=workbookCache.get(sheet.id)||[];
  let cols=sheet.columns.filter(k=>!['specialty','r1_specialty','candidate_key','workbook_row'].includes(k));
  if(sheet.title==='MCC Round 2') cols=['Rank','Allotted_Institute_1','Course_1','Remarks_1','Allotted_Institute_2','Couse_2','Allotted_Quota_2','Alloted_Category','Candidate_Category','Remarks_2'];
  else if(sheet.title.startsWith('TS '))cols=['Rank','Allotted Institute','Course','Alloted Category','Candidate Category','Counselling Quota','Source Phase','Allotment Phase','Phase Status','Service Status','Management Category','Seat Locality Code','Seat PwBD','Source Date'];
  const defs=[];
  const mappings=[['StateName','State'],['specialty','Branch group'],['Allotted Quota','Allotted quota'],['Counselling Quota','Counselling route'],['Quota','Quota'],['Allotted_Quota_2','R2 quota'],['Allotted_Quota_1','R1 quota'],['college','College / hospital'],['course','Course / qualification'],['Category','Seat category'],['Alloted Category','Allotted seat category'],['Alloted_Category','R2 seat category'],['Candidate Category','Candidate category'],['Candidate_Category','Candidate category'],['Remarks_2','R2 result'],['Remarks_1','Historical R1 status'],['Remarks','Result'],['Service Status','Service status'],['Management Category','Management category'],['Seat Locality Code','Seat locality'],['Seat PwBD','Seat PwBD'],['Phase Status','Phase status'],['InstituteType','Institute type'],['Institute Type','Institute type']];
  const courses=sheet.title==='Courses';
  if(!courses)for(const [key,label] of [...mappings,['row_kind','Detail / source total']])if(rows.some(r=>notEmpty(r[key])))defs.push(D(key,label));
  return {title:sheet.title,eyebrow:'NEET 2027.XLSX · WORKBOOK REFERENCE',description:sheet.matrix?'Filter the original seat categories and counts. This sheet is an independent reference snapshot, not the current vacancy position.':courses?'Original MS, MD and DNB course lists. Rows align spreadsheet cells; they do not imply equivalence between qualifications.':'All rows from the supplied sheet, with the original course, quota, category and result fields. Names and roll numbers are omitted.',rows,air:sheet.columns.includes('Rank'),branch:!courses,filters:defs,cols:cols.map(key=>({key,label:human(key),render:r=>key==='Rank'?airCell(r):display(r[key])})),notice:sheet.matrix?'Do not add AIQ, DNB and R2-added totals together. Original publication date and whether each matrix is a vacancy or full intake snapshot have not been independently established. PwBD columns remain separate.':sheet.title==='MCC Round 2'?'R1 “Reported” is historical. Blank R2 seat fields do not independently establish current joining. All original fields are available in Details and CSV export.':sheet.title.startsWith('TS ')?'Source Phase is the publication list. Allotment Phase is the phase recorded against that seat; carried-forward entries are not new allotments.':catalog.workbook.provenance,sheet};
}
function renderSubnav() {
  let opts=[];
  if(state.view==='latest')opts=[['latest','Latest located'],['history','All event history']];
  if(state.view==='merit')opts=[['latest','Latest observed entries'],['history','All list history'],['versions','Versions & addenda']];
  if(state.view==='matches')opts=[['overlaps','Potential overlaps'],['all','All matched records'],['across','Across states']];
  if(state.view==='coverage')opts=[['coverage','State / UT coverage'],['sources','Source register']];
  if(state.view==='telangana')opts=[['vacancies','Available vacancies'],['cells','All matrix cells'],['nonreported','Phase 1 not reported'],['rules','Conversion & weeding'],['dates','Dates & data sharing']];
  if(state.view==='workbook') {
    $('subnav').innerHTML=`<label for="workbook-sheet">Reference sheet <select id="workbook-sheet">${catalog.sheets.map(s=>`<option value="${esc(s.id)}" ${s.id===state.workbook?'selected':''}>${esc(s.title)} · ${fmt(s.rows)} rows</option>`).join('')}</select></label>`;
    $('workbook-sheet').addEventListener('change',async e=>{state.workbook=e.target.value;state.filters={specialty:state.filters.specialty||[]};state.q='';state.min='';state.max='';state.missing=false;state.sort='Rank';state.page=1;await renderView();});
  } else $('subnav').innerHTML=opts.map(([key,label])=>`<button data-sub="${key}" class="${state.sub===key?'selected':''}" aria-pressed="${state.sub===key}">${label}</button>`).join('');
  if(state.view==='telangana')$('subnav').insertAdjacentHTML('beforeend',`<a class="download-link" href="data/${esc(mqUpdate.download)}" download>Download MQ Excel ↓</a>`);
}
async function renderView() {
  const version=++requestVersion;
  $('export').disabled=true;
  try {
    if(state.view==='merit'&&!meritRows){$('result-count').textContent='Loading merit lists and addenda…';meritRows=unpack(await fetchJSON('data/merit.json')).map(r=>enrich(r,'merit',r.record_id));}
    if(state.view==='telangana'&&!mqUpdate){$('result-count').textContent='Loading Telangana MQ update…';mqUpdate=await fetchJSON('data/telangana-mq-update.json');}
    if(state.view==='workbook' && !workbookCache.has(state.workbook)) {
      $('result-count').textContent='Loading reference sheet…';
      $('table-body').innerHTML='';await loadWorkbook(state.workbook);
    }
    if(version!==requestVersion)return;
    config=selectConfig();base=config.rows;filterDefs=config.filters;
    const allowed=new Set(filterDefs.map(f=>f.key));
    state.filters=Object.fromEntries(Object.entries(state.filters).filter(([key])=>allowed.has(key)||key==='specialty'));
    if(!config.air){state.min='';state.max='';state.missing=false;}
    if(!config.cols.some(c=>c.key===state.sort))state.sort=config.cols[0].key;
    document.querySelectorAll('[data-view]').forEach(b=>{if(b.dataset.view===state.view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    renderSubnav();renderStats();renderFilters();
    $('result-title').textContent=config.title;$('result-description').textContent=config.description;$('result-eyebrow').textContent=config.eyebrow;
    $('view-notice').hidden=!config.notice;$('view-notice').textContent=config.notice||'';
    $('rank-filter').hidden=!config.air;$('presets').hidden=!config.branch;
    const download=document.querySelector('.download-link');download.href=state.view==='telangana'?'data/'+mqUpdate.download:'data/Counselling-Explorer-2026.xlsx';
    download.textContent=state.view==='telangana'?'Download MQ update ↙':'Download workbook ↙';
    document.querySelector('.download-card p').textContent=state.view==='telangana'?'Vacancies, non-reporters, rules, dates and validation in one filterable file.':'All branches, all reference sheets. Filterable Excel tables included.';
    $('search').value=state.q;$('air-min').value=state.min;$('air-max').value=state.max;$('missing-air').checked=state.missing;$('page-size').value=state.size;
    updateResults();$('export').disabled=false;
  } catch(e) {console.error(e);notify('Could not load this view. Reload to try again.');$('result-count').textContent='Load failed';}
}
function renderStats() {
  const s=catalog.summary;
  let cards=[['State event records',s.state_event_rows,'Dated events, not seats'],['States with candidate data',s.states_with_events,`Round 2 in ${s.states_with_round2_allotments} states · 36 in register`],['State ↔ MCC overlaps',s.potential_overlap_rows,'Joining not established'],['Source PDFs archived',s.downloaded_pdfs,`${s.source_identifier_audits_passed} candidate-list identifier audits`]];
  if(state.view==='workbook')cards=[['Rows in this sheet',config.sheet.rows,'All branches · before filters'],['Workbook sheets',catalog.sheets.length,'Allotments, matrices and courses'],['Source dates', 'Not established','See the workbook provenance note'],['Source workbook','Neet 2027','Original workbook preserved']];
  if(state.view==='merit')cards=[['States with merit data',s.states_with_merit,'Distinct from allotment coverage'],['Latest merit entries',s.merit_latest_entries,'Per candidate and list/route'],['Source list versions',s.merit_sources,`${s.merit_addenda} addenda + ${s.merit_corrigenda} corrigenda`],['Source observations',s.merit_observations,'Repeated versions kept for audit']];
  if(state.view==='telangana')cards=[['MQ1 vacancies',mqUpdate.counts.by_category.MQ1,'Local + nationally open · all branches'],['MQ2 / NRI vacancies',mqUpdate.counts.by_category.MQ2,'Separate category eligibility'],['MQ3 institutional vacancies',mqUpdate.counts.by_category.MQ3,'Allotment after institutional letters'],['Phase 1 non-reporters',mqUpdate.counts.not_reported,'Document date: 27 November 2026']];
  $('stats').innerHTML=cards.map(([label,value,sub])=>`<div class="stat"><span class="stat-label">${esc(label)}</span><strong>${typeof value==='number'?fmt(value):esc(value)}</strong><small>${esc(sub)}</small></div>`).join('');
}
function valuesFor(r, key) {return key==='specialty'?r._branches:[String(r[key]??'')];}
function renderFilters() {
  $('filter-list').innerHTML='';
  for(const def of filterDefs) {
    const counts=new Map();
    for(const r of base)for(const v of new Set(valuesFor(r,def.key)))if(notEmpty(v))counts.set(String(v),(counts.get(String(v))||0)+1);
    def.options=[...counts.keys()].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));def.counts=counts;
    if(!def.options.length)continue;
    const details=document.createElement('details');details.className='picker';details.dataset.key=def.key;
    details.innerHTML=`<summary><span>${esc(def.label)}</span><span class="selected-count" hidden></span></summary><input class="picker-search" type="search" placeholder="Type to find…" aria-label="Search ${esc(def.label)}" autocomplete="off"><div class="picker-actions"><button class="text-btn select-visible" type="button">Select matches</button><button class="text-btn clear-picker" type="button">Clear</button></div><div class="options"></div>`;
    const input=details.querySelector('input');
    const draw=()=>{
      const query=input.value.trim().toLowerCase();const options=def.options.filter(v=>v.toLowerCase().includes(query));
      details.querySelector('.options').innerHTML=options.length?options.map(v=>`<label class="option"><input type="checkbox" value="${esc(v)}" ${(state.filters[def.key]||[]).includes(v)?'checked':''}><span>${esc(v==='Other'&&def.key==='specialty'?'Other branches (use Course)':v)}</span><small>${fmt(def.counts.get(v))}</small></label>`).join(''):'<div class="options-empty">No matching options</div>';
    };
    input.addEventListener('input',debounce(draw,90));
    details.querySelector('.options').addEventListener('change',e=>{
      const selected=new Set(state.filters[def.key]||[]);if(e.target.checked)selected.add(e.target.value);else selected.delete(e.target.value);
      state.filters[def.key]=[...selected];state.page=1;updateResults();updateFilterCounts();
    });
    details.querySelector('.select-visible').addEventListener('click',()=>{state.filters[def.key]=[...new Set([...(state.filters[def.key]||[]),...def.options.filter(v=>v.toLowerCase().includes(input.value.toLowerCase().trim()))])];state.page=1;draw();updateResults();updateFilterCounts();});
    details.querySelector('.clear-picker').addEventListener('click',()=>{state.filters[def.key]=[];state.page=1;draw();updateResults();updateFilterCounts();});
    details.addEventListener('toggle',()=>{if(details.open)draw();});
    $('filter-list').append(details);
  }
  updateFilterCounts();
}
function updateFilterCounts() {
  document.querySelectorAll('.picker').forEach(d=>{const n=(state.filters[d.dataset.key]||[]).length;const badge=d.querySelector('.selected-count');badge.hidden=!n;badge.textContent=n;d.querySelectorAll('.options input').forEach(i=>i.checked=(state.filters[d.dataset.key]||[]).includes(i.value));});
  const branches=state.filters.specialty||[];
  $('my-branches').classList.toggle('selected',branches.length===3&&THREE.every(b=>branches.includes(b)));$('all-branches').classList.toggle('selected',!branches.length);
}
function passes(r) {
  for(const {key} of filterDefs) {
    const choices=state.filters[key];if(choices?.length&&!valuesFor(r,key).some(v=>choices.includes(String(v))))return false;
  }
  if(config.air) {
    const air=Number(r.air)||null;
    if(state.missing&&air!==null)return false;
    if(state.min&&(!air||air<Number(state.min)))return false;
    if(state.max&&(!air||air>Number(state.max)))return false;
  }
  if(state.q.trim()) {
    const query=state.q.trim().toLowerCase();
    if(config.air&&/^\d[\d,]*$/.test(query)) {if(Number(r.air)!==Number(query.replaceAll(',','')))return false;}
    else if(!query.split(/\s+/).every(word=>r._search.includes(word)))return false;
  }
  return true;
}
function compareRows(a,b) {
  const key=state.sort;let x=a[key],y=b[key];
  if(!notEmpty(x))return notEmpty(y)?1:0;if(!notEmpty(y))return -1;
  const numeric=v=>typeof v==='number'||/^\d+(\.\d+)?$/.test(String(v));
  const cmp=numeric(x)&&numeric(y)?Number(x)-Number(y):String(x).localeCompare(String(y),undefined,{numeric:true});
  return cmp*state.order || (Number(a.air)||Infinity)-(Number(b.air)||Infinity);
}
function updateResults() {
  filtered=base.filter(passes).sort(compareRows);
  const pages=Math.max(1,Math.ceil(filtered.length/state.size));state.page=Math.min(Math.max(1,state.page),pages);
  shown=filtered.slice((state.page-1)*state.size,state.page*state.size);
  let count=`${fmt(filtered.length)} of ${fmt(base.length)} records`;
  if(config.sheet?.matrix)count+=` · ${fmt(filtered.reduce((n,r)=>n+(r.row_kind==='Seat detail'?(Number(r[config.sheet.total_field])||0):0),0))} seats in this snapshot (source totals excluded)`;
  if(config.seatField)count+=` · ${fmt(filtered.reduce((n,r)=>n+(Number(r[config.seatField])||0),0))} explicit vacancies`;
  if(state.view==='matches'&&state.sub==='across')count+=` · ${fmt(new Set(filtered.map(r=>r.candidate_key)).size)} candidates`;
  $('result-count').textContent=count;
  $('empty').hidden=filtered.length>0;
  $('table-head').innerHTML='<tr>'+config.cols.map(c=>`<th scope="col" aria-sort="${state.sort===c.key?(state.order===1?'ascending':'descending'):'none'}"><button data-sort="${esc(c.key)}">${esc(c.label)}${state.sort===c.key?(state.order===1?' ↑':' ↓'):''}</button></th>`).join('')+'<th scope="col"><span style="padding:13px">Details</span></th></tr>';
  $('table-body').innerHTML=shown.map(r=>'<tr>'+config.cols.map(c=>`<td>${c.render?c.render(r):display(r[c.key])}</td>`).join('')+`<td><button class="text-btn" data-detail="${esc(r._id)}" aria-label="Open details for ${esc(r.air?'AIR '+r.air:r.state||r.title||'record')}">Details →</button></td></tr>`).join('');
  $('page-info').textContent=filtered.length?`${fmt((state.page-1)*state.size+1)}–${fmt(Math.min(state.page*state.size,filtered.length))} · Page ${state.page} of ${pages}`:'0 records';
  $('prev').disabled=state.page<=1;$('next').disabled=state.page>=pages;
  renderChips();updateFilterCounts();saveURL();
}
function renderChips() {
  const chips=[];
  for(const def of filterDefs)for(const v of state.filters[def.key]||[])chips.push(`<button class="chip" data-clear-key="${esc(def.key)}" data-clear-value="${esc(v)}" aria-label="Remove ${esc(def.label+': '+v)}">${esc(def.key==='specialty'?v:def.label+': '+v)}<span>×</span></button>`);
  if(state.q)chips.push(`<button class="chip" data-clear-special="q">Search: ${esc(state.q)} <span>×</span></button>`);
  if(state.min||state.max)chips.push(`<button class="chip" data-clear-special="range">AIR ${esc(state.min||'1')}–${esc(state.max||'any')} <span>×</span></button>`);
  if(state.missing)chips.push('<button class="chip" data-clear-special="missing">AIR unavailable <span>×</span></button>');
  $('active-filters').innerHTML=chips.join('');
}
function grid(record, fields) {
  return '<dl class="detail-grid">'+fields.filter(([key])=>notEmpty(record[key])).map(([key,label])=>`<div class="${String(record[key]).length>150?'wide':''}"><dt>${esc(label)}</dt><dd>${display(record[key])}</dd></div>`).join('')+'</dl>';
}
function eventCard(r) {
  return `<article class="record-card"><div class="record-top"><strong>${esc(r.state)} · ${esc(r.stream)} · source R${esc(r.source_round)}</strong><span>${esc(r.publication_date||'Date not established')}</span></div><h3>${esc(r.college||'No college stated')}</h3><p>${esc(r.course)}</p>${pill(r.event_type)}<p>${esc(r.status_scope)}</p>${grid(r,[['air','NEET AIR'],['state_rank','State-list rank'],['event_round','Event round'],['status_raw','Original status'],['source_phase','Source phase'],['allotted_category','Allotted seat category'],['candidate_category','Candidate category'],['quota','Quota'],['pwbd','PwBD as published'],['service_status','Service status'],['air_basis','AIR provenance'],['previous_college','Earlier college'],['previous_course','Earlier course'],['previous_status','Earlier status'],['notes','Source qualification']])}${link(r.source_url)}${safeURL(r.mapping_source)?' · '+link(r.mapping_source,'Identity crosswalk source ↗'):''}${safeURL(r.air_source)?' | '+link(r.air_source,'AIR source'):r.air_source?`<p class="muted">${esc(r.air_source)}</p>`:''}</article>`;
}
function matchCard(r) {
  return `<article class="record-card"><div class="record-top"><strong>MCC comparison</strong><span>${esc(r.mcc_source_sheet)} · row ${esc(r.mcc_source_row)}</span></div><h3>${esc(r.mcc_college||'No usable MCC seat context')}</h3><p>${esc(r.mcc_course)}</p>${pill(r.match_method)}<p><strong>${esc(r.mcc_evidence)}</strong></p>${grid(r,[['mcc_r1_status','Historical R1 status'],['mcc_r2_result','R2 result'],['mcc_quota','MCC quota'],['mcc_allotted_category','MCC allotted category'],['comparison','Interpretation']])}<p class="muted">Source: Neet 2027.xlsx, supplied research workbook. Exact publication date is not established here. Joining beyond this source snapshot is unknown.</p></article>`;
}
function openDetail(id) {
  const r=base.find(x=>x._id===id);if(!r)return;
  $('detail-eyebrow').textContent=r._type==='coverage'?'COVERAGE DETAILS':r._type==='source'?'SOURCE PROVENANCE':r._type==='workbook'?'WORKBOOK RECORD':'DATED CANDIDATE EVIDENCE';
  $('detail-title').textContent=r.air?'NEET AIR '+fmt(r.air):r.state||'Record details';
  let html='';
  if(r._type==='merit') {
    html='<p class="detail-intro">This is a merit/register observation, not an allotted or joined seat. Identity and AIR are linked only by exact identifiers. Admission status cannot be inferred from presence or absence in a list.</p>';
    const history=(meritRows||[]).filter(x=>x.candidate_key===r.candidate_key).sort((a,b)=>(a.publication_date||'').localeCompare(b.publication_date||''));
    html+=history.map(x=>`<article class="record-card"><div class="record-top"><strong>${esc(x.state)} · ${esc(x.stream)}</strong><span>${esc(x.publication_date||'Date not established')}</span></div>${pill(x.version_kind)} ${pill(x.change)}${grid(x,[['air','Resolved NEET AIR'],['source_air','AIR printed in this source'],['air_raw','Original AIR notation'],['state_rank','State-list rank (verbatim)'],['candidate_category','Candidate category'],['service_status','Service status'],['community_rank','Community rank'],['total_marks','Published marks (may include incentive)'],['changed_fields','Changed fields'],['previous_state_rank','Previous state rank'],['previous_air_raw','Previous source AIR'],['presence','Latest list presence'],['mapping_status','Identity evidence'],['identifier_note','Identifier limitation'],['local_status','Local status as published'],['nri_status','NRI status as published'],['eligibility_note','Eligibility qualification'],['air_basis','AIR provenance']])}${link(x.source_url)}${safeURL(x.identity_source)?' | '+link(x.identity_source,'NEET identity source'):''}${safeURL(x.air_source)?' · '+link(x.air_source,'AIR source ↗'):`<p class="muted">${esc(x.air_source||'AIR unavailable')}</p>`}${x.previous_source?' · '+link(x.previous_source,'Previous list source ↗'):''}</article>`).join('');
    const timeline=byCandidate.get(r.candidate_key)||[];
    if(timeline.length)html+='<h3 class="timeline-heading">Linked state allotment/status history</h3>'+timeline.map(eventCard).join('');
    const linked=matches.filter(x=>x.candidate_key===r.candidate_key);
    if(linked.length)html+='<h3 class="timeline-heading">Linked MCC comparisons</h3>'+linked.map(matchCard).join('');
  } else if(r._type==='meritversion') {
    html='<p class="detail-intro">Counts compare this version with earlier collected observations in the same list. They do not count available seats or resignations.</p>'+grid(r,Object.keys(r).filter(k=>!k.startsWith('_')&&k!=='source_url').map(k=>[k,human(k)]))+link(r.source_url);
  } else if(r._type.startsWith('mq')) {
    $('detail-title').textContent=r.air?'NEET AIR '+fmt(r.air):r.rule||r.event||r.college||'Telangana MQ record';
    html='<p class="detail-intro">Telangana MQ update · documents dated 27 November 2026. First-phase non-reporting and second-phase vacancies are different records; do not add their counts.</p>';
    html+=grid(r,Object.keys(r).filter(k=>!k.startsWith('_')&&k!=='source_url').map(k=>[k,human(k)]))+link(r.source_url);
  } else if(['event','match','movement'].includes(r._type)) {
    html='<p class="detail-intro">This timeline follows the same source identifier. Each card is dated evidence; an earlier admission may have changed later. It is not a current seat-holding certificate.</p>';
    const timeline=(byCandidate.get(r.candidate_key)||[]).slice().sort((a,b)=>(a.publication_date||'').localeCompare(b.publication_date||'')||Number(a.source_round)-Number(b.source_round));
    html+=`<h3 class="timeline-heading">State history · ${timeline.length} events</h3>`+timeline.map(eventCard).join('');
    const seen=new Set();const related=matches.filter(m=>m.candidate_key===r.candidate_key).filter(m=>{const k=[m.mcc_source_sheet,m.mcc_source_row,m.match_method].join('|');if(seen.has(k))return false;seen.add(k);return true;});
    if(related.length)html+='<h3 class="timeline-heading">MCC evidence</h3>'+related.map(matchCard).join('');
    else html+='<p class="muted">No matched MCC evidence is available for this source identifier. This does not establish absence from MCC counselling.</p>';
  } else if(r._type==='workbook') {
    html=`<p class="detail-intro">Neet 2027.xlsx · ${esc(config.sheet.title)} · original Excel row ${esc(r.workbook_row)}. These are workbook source values, not a fresh joining check.</p>`;
    html+=grid(r,config.sheet.columns.filter(k=>!['candidate_key','specialty','r1_specialty'].includes(k)).map(k=>[k,human(k)]));
    if(r.candidate_key&&byCandidate.has(r.candidate_key))html+='<h3 class="timeline-heading">Exact-identifier state history</h3>'+byCandidate.get(r.candidate_key).map(eventCard).join('');
  } else if(r._type==='source') {
    html=grid(r,Object.keys(r).filter(k=>!k.startsWith('_')&&!['url','index_url'].includes(k)).map(k=>[k,human(k)]))+link(r.url)+' · '+link(r.index_url,'Official index ↗');
  } else {
    html=grid(r,Object.keys(r).filter(k=>!k.startsWith('_')&&k!=='portal_url').map(k=>[k,human(k)]))+link(r.portal_url,'Official portal ↗');
    const sources=catalog.sources.filter(s=>s.state===r.state);if(sources.length)html+='<h3 class="timeline-heading">Documents in this collection</h3>'+sources.map(s=>`<article class="record-card"><h3>${esc(s.title)}</h3><p>${esc(s.publication_date||'Date not established')} · ${esc(s.download_status)}</p>${link(s.url)}</article>`).join('');
  }
  $('detail-content').innerHTML=html;$('detail').showModal();$('detail').scrollTop=0;
}
function csvValue(v) {
  let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
function exportCSV() {
  let fields=config.sheet?config.sheet.columns:Object.keys(filtered[0]||base[0]||{}).filter(k=>!k.startsWith('_'));
  const text='\ufeff'+[fields,...filtered.map(r=>fields.map(k=>r[k]))].map(row=>row.map(csvValue).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;const exportDate=state.view==='telangana'?mqUpdate.document_date:catalog.summary.as_of;a.download=config.title.replace(/[^a-z0-9]+/gi,'-')+'-'+exportDate+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify(`Exported ${fmt(filtered.length)} filtered records.`);
}
function reset(defaults=true) {state.filters=defaults?{specialty:[...THREE]}:{};state.q='';state.min='';state.max='';state.missing=false;state.page=1;state.order=1;renderView();}
async function changeView(view) {
  const keep={specialty:state.filters.specialty||[]};if(state.filters.state)keep.state=state.filters.state;
  state={...state,view,sub:view==='matches'?'overlaps':view==='coverage'?'coverage':view==='telangana'?'vacancies':'latest',filters:keep,q:'',min:'',max:'',missing:false,page:1,sort:view==='workbook'?'Rank':'air',order:1};
  await renderView();
}
async function fetchJSON(url) {const r=await fetch(url);if(!r.ok)throw new Error(`${r.status}: ${url}`);return r.json();}
async function init() {
  $('guide-btn').onclick=()=>$('guide').showModal();$('close-guide').onclick=()=>$('guide').close();$('close-detail').onclick=()=>$('detail').close();
  for(const d of [$('guide'),$('detail')])d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
  try {
    const [c,e,m,t]=await Promise.all(['catalog','events','matches','movements'].map(f=>fetchJSON('data/'+f+'.json')));catalog=c;prepareData(unpack(e),unpack(m),unpack(t));readURL();
    const snapshotDate=new Date(c.summary.as_of+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
    $('snapshot-date').textContent=snapshotDate+' snapshot';
    $('snapshot-scope').textContent=`Round 2 allotments from ${c.summary.states_with_round2_allotments} states. Reporting completion is separate.`;
    $('coverage-summary').textContent=`The ${snapshotDate} snapshot includes ${fmt(c.summary.state_event_rows)} events from ${c.summary.states_with_events} states/UTs and a coverage inventory for ${c.summary.states_uts_in_inventory}. Round 2 allotments cover ${c.summary.states_with_round2_allotments} states. ${c.summary.source_identifier_audits_passed} candidate-list identifier audits and ${c.summary.downloaded_pdfs} source PDF hash checks passed.`;
    $('loading').hidden=true;$('dashboard').hidden=false;
    await renderView();ready=true;
    document.querySelector('.view-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(b)changeView(b.dataset.view);});
    $('coverage-shortcut').onclick=()=>changeView('coverage');
    $('subnav').addEventListener('click',e=>{const b=e.target.closest('[data-sub]');if(b){state.sub=b.dataset.sub;state.page=1;renderView();}});
    $('search').addEventListener('input',debounce(e=>{state.q=e.target.value;state.page=1;updateResults();}));
    for(const [id,key] of [['air-min','min'],['air-max','max']])$(id).addEventListener('input',debounce(e=>{state[key]=e.target.value;state.page=1;updateResults();}));
    $('missing-air').onchange=e=>{state.missing=e.target.checked;if(state.missing){state.min='';state.max='';$('air-min').value='';$('air-max').value='';}state.page=1;updateResults();};
    $('my-branches').onclick=()=>{state.filters.specialty=[...THREE];state.page=1;updateResults();};
    $('all-branches').onclick=()=>{state.filters.specialty=[];state.page=1;updateResults();};
    $('reset').onclick=()=>reset(true);$('empty-clear').onclick=()=>reset(false);
    $('table-head').addEventListener('click',e=>{const b=e.target.closest('[data-sort]');if(b){state.order=state.sort===b.dataset.sort?-state.order:1;state.sort=b.dataset.sort;state.page=1;updateResults();}});
    $('table-body').addEventListener('click',e=>{const b=e.target.closest('[data-detail]');if(b)openDetail(b.dataset.detail);});
    $('prev').onclick=()=>{state.page--;updateResults();};$('next').onclick=()=>{state.page++;updateResults();};
    $('page-size').onchange=e=>{state.size=Number(e.target.value);state.page=1;updateResults();};
    $('active-filters').addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.clearKey){const k=b.dataset.clearKey;state.filters[k]=(state.filters[k]||[]).filter(v=>v!==b.dataset.clearValue);}
      if(b.dataset.clearSpecial==='q'){state.q='';$('search').value='';}
      if(b.dataset.clearSpecial==='range'){state.min='';state.max='';$('air-min').value='';$('air-max').value='';}
      if(b.dataset.clearSpecial==='missing'){state.missing=false;$('missing-air').checked=false;}
      state.page=1;updateResults();
    });
    $('export').onclick=exportCSV;
    $('share').onclick=async()=>{saveURL();try{await navigator.clipboard.writeText(location.href);notify('View link copied, including filters and sorting.');}catch{notify('Copy the address bar URL to share this filtered view.');}};
    window.addEventListener('hashchange',()=>{readURL();renderView();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelectorAll('details[open]').forEach(d=>d.open=false);});
    document.body.dataset.ready='true';
  } catch(e) {
    console.error(e);$('loading').hidden=true;$('error').hidden=false;$('error').innerHTML='The data could not be loaded. Check your connection and <button id="retry">try again</button>.';$('retry').onclick=()=>location.reload();
  }
}
init();

(() => {
  const params=new URLSearchParams(location.search);
  const state={
    request:{range:params.get('range')||'today',start:params.get('start')||'',end:params.get('end')||'',category:params.get('category')||'',visitor:params.get('visitor')||'',activeMinutes:params.get('activeMinutes')||'20'},
    data:null,loading:false,callback:0,limits:{categories:10,titles:10,visitors:10}
  };
  const $=id=>document.getElementById(id);
  const format=value=>new Intl.NumberFormat().format(Number(value||0));
  const escapeCsv=value=>'"'+String(value==null?'':value).replace(/"/g,'""')+'"';
  const avatarSymbols=['✦','◆','●','▲','★','⬢','◈','◇','✧','⬟'];

  function avatarInfo(key){
    const text=String(key||'visitor');let hash=0;
    for(let i=0;i<text.length;i++)hash=((hash<<5)-hash+text.charCodeAt(i))|0;
    const positive=Math.abs(hash),hue=positive%360,second=(hue+48+(positive%72))%360;
    return{symbol:avatarSymbols[positive%avatarSymbols.length],background:`linear-gradient(145deg,hsl(${hue} 82% 60%),hsl(${second} 78% 43%))`,shadow:`0 8px 22px hsla(${hue},82%,55%,.28)`};
  }
  function makeAvatar(key,size=''){
    const info=avatarInfo(key),avatar=document.createElement('span');avatar.className='visitor-avatar '+size;
    avatar.textContent=info.symbol;avatar.style.background=info.background;avatar.style.boxShadow=info.shadow;
    avatar.setAttribute('aria-hidden','true');return avatar;
  }
  function paintAvatar(element,key){const info=avatarInfo(key);element.textContent=info.symbol;element.style.background=info.background;element.style.boxShadow=info.shadow}

  function api(request){
    return new Promise((resolve,reject)=>{
      const endpoint=String(window.SJ_STATS_API_URL||'');
      if(!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/.test(endpoint))return reject(new Error('Open config.js and paste your Apps Script /exec URL first.'));
      const callbackName='__sjStats'+(++state.callback),script=document.createElement('script');
      const timeout=setTimeout(()=>finish(new Error('The report took too long to load.')),20000);
      function finish(error,value){clearTimeout(timeout);delete window[callbackName];script.remove();error?reject(error):resolve(value)}
      window[callbackName]=value=>value&&value.ok===false?finish(new Error(value.error||'Unable to load report.')):finish(null,value);
      const query=new URLSearchParams({action:'dashboard',callback:callbackName,...request,_:Date.now()});
      script.src=endpoint+(endpoint.includes('?')?'&':'?')+query;
      script.onerror=()=>finish(new Error('Unable to connect to the statistics service.'));
      document.head.appendChild(script);
    });
  }

  async function load(showLoader=false){
    if(state.loading)return;
    state.loading=true;$('errorBox').hidden=true;
    if(showLoader)$('loading').classList.remove('hidden');
    $('connectionPill').className='connection checking';$('connectionPill').querySelector('b').textContent='Checking';
    try{
      state.data=await api(state.request);render(state.data);
      $('connectionPill').className='connection online';$('connectionPill').querySelector('b').textContent='Online';
    }catch(error){
      $('errorBox').textContent=error.message;$('errorBox').hidden=false;
      $('connectionPill').className='connection offline';$('connectionPill').querySelector('b').textContent='Connection error';$('apiHealth').textContent='Unable to connect';
    }finally{state.loading=false;$('loading').classList.add('hidden')}
  }

  function render(data){
    const category=data.view.category,profile=data.visitorProfile;
    $('backAllButton').hidden=!category&&!profile;
    $('rangeLabel').textContent=data.rangeLabel;
    $('updatedAt').textContent='Updated '+data.generatedAt+' · Philippine time';
    $('metricVisitors').textContent=format(data.metrics.visitors);
    $('metricSessions').textContent=format(data.metrics.sessions);
    $('metricCategoryClicks').textContent=format(data.metrics.categoryClicks);
    $('metricTitleOpens').textContent=format(data.metrics.titleOpens);
    $('metricActive').textContent=format(data.metrics.recentlyActive);
    $('activeCaption').innerHTML='Within '+formatActive(data.filters.activeMinutes)+' <b>View activity →</b>';

    populateCategories(data.filters.categories,category);
    if(profile){
      $('visitorProfile').hidden=false;
      $('visitorName').textContent='Visitor '+profile.label;
      paintAvatar($('profileAvatar'),profile.key);
      $('visitorLifetime').textContent='First seen '+profile.firstVisit+' · Last active '+profile.lastVisit+' · '+format(profile.lifetimeSessions)+' lifetime sessions';
      $('pageTitle').textContent='Visitor '+profile.label;
      $('pageSubtitle').textContent=category?'Anonymous visitor activity inside '+category+'.':'Complete anonymous visitor activity.';
      $('scopeTitle').textContent=category?category+' · Visitor profile':'All Categories · Visitor profile';
      $('scopeDescription').textContent='Showing only this anonymous visitor for '+data.rangeLabel+'.';
    }else{
      $('visitorProfile').hidden=true;
      $('pageTitle').textContent=category?category+' Insights':'SJ Insights';
      $('pageSubtitle').textContent=category?'Professional category performance and visitor analytics.':'Complete category, title, and anonymous visitor analytics.';
      $('scopeTitle').textContent=category||'All Categories';
      $('scopeDescription').textContent=category?'Every metric below is filtered to '+category+'.':'Showing the complete website.';
    }
    document.title=$('pageTitle').textContent+' — SJ Analytics';

    categoryPerformance(data.categoryPerformance);
    ranking('topTitles',data.topTitles,'titles');
    visitors(data.topVisitors);
    devices(data.devices);
    activity(data.recent);
    updateMoreButtons(data);
    $('apiHealth').textContent='Online and responding';
    $('lastEvent').textContent=(data.health&&data.health.lastEventAt)||'No events recorded';
    $('lastRefresh').textContent=data.generatedAt;
  }

  function populateCategories(categories,current){
    const select=$('categorySelect'),previous=select.value;
    select.replaceChildren(new Option('All Categories',''));
    categories.forEach(name=>select.add(new Option(name,name)));
    select.value=current||previous||'';
  }
  function empty(){const p=document.createElement('p');p.className='empty';p.textContent='No recorded activity for this period.';return p}
  function visible(items,key){return(items||[]).slice(0,state.limits[key])}

  function categoryPerformance(entries){
    const target=$('categoryPerformance');target.replaceChildren();
    const items=visible(entries,'categories');if(!items.length){target.append(empty());return}
    items.forEach((entry,index)=>{
      const row=document.createElement('button');row.className='performance-row reveal-row';row.type='button';row.style.setProperty('--row-delay',Math.min(index,12)*24+'ms');
      const name=document.createElement('strong');name.textContent=entry.name;
      const values=document.createElement('div');
      [['Visitors',entry.visitors],['Category clicks',entry.categoryClicks],['Titles opened',entry.titleOpens]].forEach(([label,value])=>{const stat=document.createElement('span');const b=document.createElement('b');b.textContent=format(value);const small=document.createElement('small');small.textContent=label;stat.append(b,small);values.append(stat)});
      const arrow=document.createElement('i');arrow.textContent='↗';row.append(name,values,arrow);
      row.addEventListener('click',()=>openReport({category:entry.name,visitor:''}));target.append(row);
    });
  }

  function ranking(id,entries,key){
    const target=$(id);target.replaceChildren();const items=visible(entries,key);if(!items.length){target.append(empty());return}
    const max=items[0].count||1;
    items.forEach((entry,index)=>{const row=document.createElement('div');row.className='rank-row reveal-row';row.style.setProperty('--row-delay',Math.min(index,12)*24+'ms');const no=document.createElement('span');no.className='rank-no';no.textContent=String(index+1).padStart(2,'0');const copy=document.createElement('div');copy.className='rank-copy';const name=document.createElement('span');name.className='rank-name';name.textContent=entry.name;const track=document.createElement('div');track.className='track';const bar=document.createElement('div');bar.className='bar';bar.style.width=Math.max(4,entry.count/max*100)+'%';track.append(bar);copy.append(name,track);const count=document.createElement('strong');count.className='rank-count';count.textContent=format(entry.count);row.append(no,copy,count);target.append(row)});
  }

  function visitors(entries){
    const target=$('topVisitors');target.replaceChildren();const items=visible(entries,'visitors');if(!items.length){target.append(empty());return}
    items.forEach((entry,index)=>{
      const row=document.createElement('button');row.className='visitor-row reveal-row';row.type='button';row.style.setProperty('--row-delay',Math.min(index,12)*24+'ms');
      const avatar=makeAvatar(entry.key);
      const copy=document.createElement('div');const name=document.createElement('strong');name.textContent=entry.label;const meta=document.createElement('small');meta.textContent='#'+(index+1)+' · '+format(entry.sessions)+' visits · '+entry.lastActive;copy.append(name,meta);
      const numbers=document.createElement('div');numbers.className='visitor-numbers';const total=document.createElement('b');total.textContent=format(entry.total);const detail=document.createElement('small');detail.textContent=format(entry.categoryClicks)+' category · '+format(entry.titleOpens)+' title';numbers.append(total,detail);
      row.append(avatar,copy,numbers);row.addEventListener('click',()=>openReport({visitor:entry.key}));target.append(row);
    });
  }

  function devices(entries){const target=$('deviceBreakdown');target.replaceChildren();if(!entries.length){target.append(empty());return}entries.forEach(entry=>{const card=document.createElement('div');card.className='device';const count=document.createElement('strong');count.textContent=format(entry.count);const name=document.createElement('span');name.textContent=entry.name;card.append(count,name);target.append(card)})}
  function activity(entries){
    const body=$('activityBody'),mobile=$('mobileActivity');body.replaceChildren();mobile.replaceChildren();if(!entries.length){mobile.append(empty());return}
    entries.forEach(entry=>{
      const tr=document.createElement('tr');
      [entry.time,entry.visitor,entry.action,entry.category,entry.detail||'-',entry.device].forEach((value,index)=>{const td=document.createElement('td');if(index===1){td.className='visitor-link';td.append(makeAvatar(entry.visitorKey,'tiny'),document.createTextNode(value));td.addEventListener('click',()=>openReport({visitor:entry.visitorKey}))}else td.textContent=value;tr.append(td)});body.append(tr);
      const card=document.createElement('article');card.className='activity-card';const header=document.createElement('header'),visitor=document.createElement('button'),time=document.createElement('span');visitor.className='text-button';visitor.append(makeAvatar(entry.visitorKey,'tiny'),document.createTextNode(' Visitor '+entry.visitor));visitor.addEventListener('click',()=>openReport({visitor:entry.visitorKey}));time.textContent=entry.time;header.append(visitor,time);const action=document.createElement('strong');action.textContent=entry.action;const detail=document.createElement('p');detail.textContent=entry.category+' · '+(entry.detail||'No details')+' · '+entry.device;card.append(header,action,detail);mobile.append(card);
    });
  }

  function updateMoreButtons(data){
    const lengths={categories:data.categoryPerformance.length,titles:data.topTitles.length,visitors:data.topVisitors.length};
    document.querySelectorAll('.see-more').forEach(button=>{const key=button.dataset.list,total=lengths[key]||0,limit=state.limits[key];button.hidden=total<=limit;button.textContent='See more · Show '+format(Math.min(nextLimit(limit),total))});
    document.querySelectorAll('.see-less').forEach(button=>{const key=button.dataset.list;button.hidden=state.limits[key]<=10});
  }
  function nextLimit(current){return current<50?50:current+50}
  function formatActive(minutes){return minutes%60===0?(minutes/60)+' '+(minutes===60?'hour':'hours'):minutes+' '+(minutes===1?'minute':'minutes')}
  function openReport(changes){const url=new URL(location.href);const category=changes.category!==undefined?changes.category:state.request.category;const visitor=changes.visitor!==undefined?changes.visitor:state.request.visitor;category?url.searchParams.set('category',category):url.searchParams.delete('category');visitor?url.searchParams.set('visitor',visitor):url.searchParams.delete('visitor');url.searchParams.set('range',state.request.range);url.searchParams.set('activeMinutes',state.request.activeMinutes);state.request.start?url.searchParams.set('start',state.request.start):url.searchParams.delete('start');state.request.end?url.searchParams.set('end',state.request.end):url.searchParams.delete('end');window.open(url.toString(),'_blank','noopener,noreferrer')}

  function downloadReport(){
    if(!state.data)return toast('Wait for the report to load.');
    const d=state.data,rows=[['SJ INSIGHTS REPORT'],['Period',d.rangeLabel],['Category',d.view.category||'All Categories'],['Visitor',d.view.visitorLabel||'All Visitors'],['Generated',d.generatedAt],[],['METRIC','VALUE'],['Anonymous visitors',d.metrics.visitors],['Website visits',d.metrics.sessions],['Category clicks',d.metrics.categoryClicks],['Titles opened',d.metrics.titleOpens],['Recently active',d.metrics.recentlyActive],[],['CATEGORY PERFORMANCE'],['CATEGORY','VISITORS','CATEGORY CLICKS','TITLES OPENED']];
    d.categoryPerformance.forEach(x=>rows.push([x.name,x.visitors,x.categoryClicks,x.titleOpens]));
    rows.push([],['TOP TITLES'],['TITLE','OPENS']);d.topTitles.forEach(x=>rows.push([x.name,x.count]));
    rows.push([],['TOP VISITORS'],['VISITOR','SESSIONS','CATEGORY CLICKS','TITLE OPENS','TOTAL']);d.topVisitors.forEach(x=>rows.push([x.label,x.sessions,x.categoryClicks,x.titleOpens,x.total]));
    const csv='\ufeff'+rows.map(row=>row.map(escapeCsv).join(',')).join('\r\n'),link=document.createElement('a');link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));link.download='sj-insights-'+new Date().toISOString().slice(0,10)+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);toast('Report downloaded. It opens in Excel.');
  }

  let toastTimer;function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3200)}
  document.querySelectorAll('.range').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('.range').forEach(x=>x.classList.toggle('active',x===button));state.request={...state.request,range:button.dataset.range,start:'',end:''};resetLimits();load(true)}));
  $('customButton').addEventListener('click',()=>{const start=$('startDate').value,end=$('endDate').value;if(!start||!end)return toast('Choose both dates.');if(start>end)return toast('Start date must be before end date.');document.querySelectorAll('.range').forEach(x=>x.classList.remove('active'));state.request={...state.request,range:'custom',start,end};resetLimits();load(true)});
  $('categorySelect').addEventListener('change',()=>openReport({category:$('categorySelect').value,visitor:''}));
  $('activeApply').addEventListener('click',()=>{const raw=Number($('activeValue').value),unit=Number($('activeUnit').value);if(!Number.isFinite(raw)||raw<1)return toast('Enter at least 1.');const minutes=Math.round(raw*unit);if(minutes>1440)return toast('Maximum active period is 24 hours.');state.request.activeMinutes=String(minutes);load(true)});
  document.querySelectorAll('.see-more').forEach(button=>button.addEventListener('click',()=>{const key=button.dataset.list;state.limits[key]=nextLimit(state.limits[key]);render(state.data)}));
  document.querySelectorAll('.see-less').forEach(button=>button.addEventListener('click',()=>{const key=button.dataset.list;state.limits[key]=10;render(state.data);requestAnimationFrame(()=>$(key).scrollIntoView({behavior:'smooth',block:'start'}))}));
  $('refreshButton').addEventListener('click',()=>load(true));$('downloadButton').addEventListener('click',downloadReport);
  function goToAll(){const url=new URL(location.href);url.searchParams.delete('category');url.searchParams.delete('visitor');location.href=url.toString()}
  $('allStatsButton').addEventListener('click',goToAll);
  $('backAllButton').addEventListener('click',goToAll);
  function resetLimits(){state.limits={categories:10,titles:10,visitors:10}}
  function jump(id){const target=id==='top'?document.body:$(id);if(target)target.scrollIntoView({behavior:'smooth',block:'start'})}
  document.querySelectorAll('[data-jump]').forEach(item=>item.addEventListener('click',()=>jump(item.dataset.jump)));
  $('executionsButton').addEventListener('click',()=>{const url=String(window.SJ_APPS_SCRIPT_PROJECT_URL||'');if(!/^https:\/\/script\.google\.com\//.test(url))return toast('Add your Apps Script project URL in config.js first.');window.open(url,'_blank','noopener,noreferrer')});
  document.querySelectorAll('.range').forEach(button=>button.classList.toggle('active',button.dataset.range===state.request.range));
  if(state.request.range==='custom'){$('startDate').value=state.request.start;$('endDate').value=state.request.end}
  const initialActive=Math.max(1,Math.min(1440,Number(state.request.activeMinutes)||20));
  if(initialActive%60===0){$('activeValue').value=String(initialActive/60);$('activeUnit').value='60'}else{$('activeValue').value=String(initialActive);$('activeUnit').value='1'}
  load(true);setInterval(()=>{if(!document.hidden)load(false)},60000);
})();

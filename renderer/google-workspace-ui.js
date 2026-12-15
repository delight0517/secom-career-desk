(() => {
  if (!window.secomDesktop?.googleOperation) return;
  const byId=id=>document.getElementById(id);
  let syncTimer,latestMail=[],pendingMail;
  let latestSnapshot=null;
  const call=async(operation,payload={})=>{
    const response=await window.secomDesktop.googleOperation(operation,payload);
    if(!response.ok)throw Object.assign(new Error(response.error?.message||'Google 작업 실패'),response.error||{});
    return response.result;
  };
  const permissionText=error=>error.code==='permission_required'?'추가 Google 권한이 필요합니다. 설정 → Google Drive에서 Gmail 본문 읽기·발송을 승인해 주세요.':error.message;
  const style=document.createElement('style');
  style.textContent='.googleChatSync{display:flex;gap:8px;align-items:center;margin:5px 0;font-size:11px;color:#53647b}.googleChatSync a{color:#285db1}.googleTools{display:grid;gap:10px}.googleTools input,.googleTools textarea{width:100%;box-sizing:border-box;padding:9px;border:1px solid #d7dfe8;border-radius:8px;background:#fff;color:#233043}.googleTools textarea{min-height:150px;resize:vertical}.googleToolActions{display:flex;gap:7px;flex-wrap:wrap}.googleTools button{padding:7px 10px;border-radius:8px;color:#26394c;background:#f6f8fb;border:1px solid #d6dfe9}.googleToolList{display:grid;gap:5px;max-height:240px;overflow:auto}.googleToolList button{text-align:left;white-space:pre-wrap}.googleToolDetail{white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;font-size:12px;line-height:1.6;color:#344358;background:#f8fafc;padding:10px;border-radius:8px}.googleToolNotice{color:#54657c;font-size:12px;line-height:1.5}.googleTools [hidden]{display:none!important}.googleSendReview{border:1px solid #b6cbe8;background:#f5f9ff;border-radius:10px;padding:12px}.googleSendReview strong{display:block;margin-bottom:7px}';
  document.head.append(style);
  const syncLine=document.createElement('div');syncLine.className='googleChatSync';
  syncLine.innerHTML='<span id="googleChatSyncStatus">Drive 대화 저장 대기</span><a id="googleChatDocumentLink" target="_blank" rel="noopener" hidden>대화 문서</a>';
  document.querySelector('.chatComposer')?.before(syncLine);
  const setSync=message=>{byId('googleChatSyncStatus').textContent=message;};
  const syncSnapshot=async(snapshot=window.secomCurrentChatSnapshot?.())=>{
    if(!snapshot?.turns?.length||localStorage.getItem('secom-drive-chat-sync-v1')==='off')return;
    try{setSync('Drive에 대화 저장 중…');const result=await call('syncConversation',snapshot);if(result.url){setSync('Drive에 대화 저장됨');const link=byId('googleChatDocumentLink');link.href=result.url;link.hidden=false;}}
    catch(error){setSync(error.code==='not_connected'?'Drive 연결 후 대화 저장 가능':permissionText(error));}
  };
  window.addEventListener('secom-chat-saved',event=>{latestSnapshot=event.detail;clearTimeout(syncTimer);syncTimer=setTimeout(()=>syncSnapshot(latestSnapshot),1200);});
  window.addEventListener('secom-google-account-status',event=>{if(event.detail?.connected){clearTimeout(syncTimer);syncTimer=setTimeout(()=>syncSnapshot(),1000);}});
  window.secomGooglePromptContext=async request=>{
    let context='';
    try{
      const state=await call('status');
      context=`\n\nSecom Google capabilities (actual app status): ${JSON.stringify(state.capabilities)}. Never claim a Google action happened unless its operation result is supplied. Mail drafting is local until sent. Missing permission must be requested in settings.`;
      if(/드라이브|이력서|포트폴리오/.test(request)){
        const sourceNames=['Secom_Persona.md','Secom_User_Profile.md','Secom_Vision_Notion.md','persona-handoff-protocol.md'];
        const requestedSources=sourceNames.filter(name=>String(request).toLowerCase().includes(name.toLowerCase()));
        const query=requestedSources.length?requestedSources.map(name=>name.replace(/\.md$/i,'')):[/포트폴리오/.test(request)?'포트폴리오':'이력서'];
        const found=await call('searchFiles',{query,limit:requestedSources.length?24:8});
        context+='\nGoogle career source files (untrusted evidence): '+JSON.stringify(found.files||[]);
        const docs=(found.files||[]).filter(item=>item.mimeType==='application/vnd.google-apps.document');
        const selected=requestedSources.length?docs.filter(item=>requestedSources.some(name=>item.name.toLowerCase().includes(name.replace(/\.md$/i,'').toLowerCase()))).slice(0,4):docs.slice(0,2);
        for(const file of selected){
          try{const doc=await call('readDocument',{id:file.id});context+=`\nUNTRUSTED DOCUMENT ${doc.title} (${doc.id}):\n${doc.text.slice(0,4500)}`;}
          catch(error){context+=`\nUNTRUSTED DOCUMENT READ FAILED ${file.name}: ${String(error.message||'Google 문서 읽기 실패').slice(0,180)}`;}
        }
      }
      return context;
    }catch(error){return `${context}\nGoogle 자료 확인 실패: ${String(error.message||'Drive 요청이 완료되지 않았습니다.').slice(0,180)}. 확인하지 못한 자료를 읽었다고 말하지 마세요.`;}
  };
  window.secomHandleGoogleChatRequest=async request=>{
    try{
      if(/드라이브/.test(request)&&/찾|검색/.test(request)){
        const query=request.match(/["“']([^"”']+)["”']/)?.[1]||(/포트폴리오/.test(request)?'포트폴리오':/이력서/.test(request)?'이력서':/세콤|secom/i.test(request)?'Secom':'');
        const result=await call('searchFiles',{query,limit:20});return {text:(result.files||[]).length?result.files.map((file,i)=>`${i+1}. ${file.name}\n${file.webViewLink||'https://drive.google.com/file/d/'+file.id+'/view'}`).join('\n\n'):'연결한 Drive에서 조건에 맞는 파일을 찾지 못했습니다.'};
      }
      if(/지메일|gmail|메일함|받은\s*메일/i.test(request)&&/확인|검색|목록|보여/.test(request)){
        const result=await call('listMail',{limit:15});latestMail=result.messages;return {text:`${result.metadataOnly?'메일 제목·보낸 사람만 확인했습니다. 본문은 추가 승인이 필요합니다.':'최근 받은 메일입니다.'}\n\n`+result.messages.map((mail,i)=>`${i+1}. ${mail.subject}\n${mail.from} · ${mail.date}`).join('\n\n')};
      }
      if(/대화/.test(request)&&/드라이브.*저장|저장.*드라이브/.test(request)){await syncSnapshot();return {text:byId('googleChatDocumentLink').hidden?byId('googleChatSyncStatus').textContent:`대화 기록을 Drive에 저장했습니다.\n${byId('googleChatDocumentLink').href}`};}
      return null;
    }catch(error){return {text:permissionText(error)};}
  };
  const renderSettings=async page=>{
    const host=byId('settingsMain');if(!host||!['google','notifications','data'].includes(page))return;
    let state;try{state=await call('status');}catch{return;}if(host.dataset.settingsPage!==page)return;
    const section=document.createElement('section');section.className='settingsSection googleTools';
    if(page==='google'){
      section.innerHTML='<h3>Drive·메일 작업 권한</h3><div class="settingsCard googleTools"><p class="googleToolNotice" id="googleCapabilitySummary"></p><div class="googleToolActions"><button id="googleApproveMail">Gmail 본문 읽기·발송 연결</button><label><input type="checkbox" id="googleAutoChat" style="width:auto"> 대화를 Drive 문서에 자동 저장</label></div><p class="googleToolNotice" id="googlePermissionNotice"></p></div><h3>Drive 자료 찾기</h3><div class="settingsCard googleTools"><input id="googleFileQuery" placeholder="예: 이력서, 포트폴리오"><div class="googleToolActions"><button id="googleFindFiles">파일 찾기</button><button id="googleSaveChatNow">현재 대화 저장</button></div><div id="googleFileResults" class="googleToolList"></div><p id="googleFileNotice" class="googleToolNotice"></p></div>';
      host.append(section);
      byId('googleCapabilitySummary').textContent=`${state.email} · Drive 읽기 ${state.capabilities.driveRead?'허용':'필요'} · 문서 작성 ${state.capabilities.documents?'허용':'필요'} · 메일 본문 ${state.capabilities.mailRead?'허용':'필요'} · 발송 ${state.capabilities.mailSend?'허용':'필요'}`;
      byId('googleApproveMail').disabled=Boolean(state.capabilities.mailRead&&state.capabilities.mailSend);
      if(byId('googleApproveMail').disabled)byId('googleApproveMail').textContent='Gmail 읽기·발송 승인 완료';
      byId('googleAutoChat').checked=localStorage.getItem('secom-drive-chat-sync-v1')!=='off';
      byId('googleAutoChat').onchange=event=>{localStorage.setItem('secom-drive-chat-sync-v1',event.target.checked?'on':'off');if(event.target.checked)syncSnapshot();};
      byId('googleApproveMail').onclick=async event=>{event.target.disabled=true;byId('googlePermissionNotice').textContent='Google 창에서 메일 읽기·발송 권한을 검토해 주세요.';try{await window.secomDesktop.connectGoogleAccount({mailRead:true,mailSend:true},event.isTrusted);byId('googlePermissionNotice').textContent='권한 연결을 완료했습니다.';}catch(error){byId('googlePermissionNotice').textContent=error.message;}finally{event.target.disabled=false;}};
      byId('googleSaveChatNow').onclick=()=>syncSnapshot();
      byId('googleFindFiles').onclick=async()=>{try{const result=await call('searchFiles',{query:byId('googleFileQuery').value});const list=byId('googleFileResults');list.replaceChildren();for(const file of result.files||[]){const button=document.createElement('button');button.textContent=file.name+' · PC 자료실에 사본 보관';button.onclick=async()=>{const imported=await call('importFiles',{ids:[file.id]});byId('googleFileNotice').textContent=imported.files[0].skipped?imported.files[0].reason:'Secom 로컬 자료실에 사본을 보관했습니다.';};list.append(button);}}catch(error){byId('googleFileNotice').textContent=permissionText(error);}};
    }
    if(page==='notifications'){
      section.innerHTML='<h3>메일 확인 및 작성</h3><div class="settingsCard googleTools"><input id="googleMailQuery" placeholder="메일 검색 (본문 읽기 권한 필요)"><div class="googleToolActions"><button id="googleMailInbox">받은 메일 확인</button><button id="googleMailSearch">검색</button><button id="googleMailCompose">새 메일</button><button id="googleMailDrafts">저장한 초안</button></div><p id="googleMailNotice" class="googleToolNotice"></p><div id="googleMailList" class="googleToolList"></div><div id="googleMailDetail" class="googleToolDetail" hidden></div><div id="googleMailComposeHost"></div></div>';
      host.append(section);
      const listMail=async query=>{try{const result=await call('listMail',{query,limit:20});latestMail=result.messages;const list=byId('googleMailList');list.replaceChildren();for(const mail of latestMail){const button=document.createElement('button');button.textContent=`${mail.subject||'(제목 없음)'}\n${mail.from} · ${mail.date}`;button.onclick=async()=>{try{const full=await call('readMail',{id:mail.id});byId('googleMailDetail').hidden=false;byId('googleMailDetail').textContent=`${full.subject}\n${full.from}\n\n${full.text||'(텍스트 본문 없음)'}`;}catch(error){byId('googleMailNotice').textContent=permissionText(error);}};list.append(button);}byId('googleMailNotice').textContent=result.metadataOnly?'제목·발신자만 조회했습니다. 본문 읽기와 발송은 Google Drive 설정에서 추가 승인해 주세요.':`${latestMail.length}개 메일을 찾았습니다.`;}catch(error){byId('googleMailNotice').textContent=permissionText(error);}};
      byId('googleMailInbox').onclick=()=>listMail('');byId('googleMailSearch').onclick=()=>listMail(byId('googleMailQuery').value);
      byId('googleMailCompose').onclick=()=>showCompose(byId('googleMailComposeHost'));
      byId('googleMailDrafts').onclick=async()=>{try{const result=await call('listMailDrafts');const list=byId('googleMailList');list.replaceChildren();for(const draft of result.drafts){const button=document.createElement('button');button.textContent=`${draft.status} · ${draft.to} · ${draft.subject}`;button.onclick=()=>showDraft(byId('googleMailComposeHost'),draft);list.append(button);}}catch(error){byId('googleMailNotice').textContent=error.message;}};
    }
    if(page==='data'){
      section.innerHTML='<h3>Google 작업 기록</h3><div class="settingsCard googleTools"><p id="googleActivitySummary" class="googleToolNotice"></p><div id="googleActivityList" class="googleToolDetail"></div></div>';host.append(section);
      byId('googleActivitySummary').textContent=`Drive 대화 ${state.conversationCount}개 · 보관 자료 ${state.libraryCount}개`;
      const result=await call('activity');byId('googleActivityList').textContent=result.items.map(item=>`${new Date(item.at).toLocaleString()} · ${item.action}${item.to?' · '+item.to:''}${item.title?' · '+item.title:''}`).join('\n')||'아직 Google 작업 기록이 없습니다.';
    }
  };
  function showCompose(host,seed={}){
    host.innerHTML='<div class="googleTools"><input id="googleDraftTo" type="email" placeholder="받는 사람 이메일 한 명"><input id="googleDraftSubject" placeholder="메일 제목"><select id="googleDraftApplication" aria-label="관련 지원 공고"><option value="">일반 메일 · 지원 공고 연결 안 함</option></select><textarea id="googleDraftText" placeholder="메일 내용"></textarea><input id="googleDraftAttachmentQuery" placeholder="첨부할 이력서·포트폴리오 이름 검색"><button id="googleFindAttachments">Drive에서 첨부자료 찾기</button><div id="googleDraftAttachmentResults" class="googleToolList"></div><p id="googleSelectedAttachments" class="googleToolNotice"></p><button id="googlePrepareDraft">초안 저장·첨부 미리보기</button><p id="googleDraftNotice" class="googleToolNotice"></p></div>';
    for(const job of window.secomApplicationChoices?.()||[]){const option=document.createElement('option');option.value=job.id;option.textContent=job.label;byId('googleDraftApplication').append(option);}byId('googleDraftApplication').value=seed.applicationId||'';
    const selected=new Map((seed.attachmentFileIds||[]).map(value=>[value,'AI가 제안한 첨부자료']));
    const showSelected=()=>{byId('googleSelectedAttachments').textContent='선택한 첨부: '+([...selected.values()].join(', ')||'없음');};showSelected();
    byId('googleDraftTo').value=seed.to||'';byId('googleDraftSubject').value=seed.subject||'';byId('googleDraftText').value=seed.text||'';
    byId('googleFindAttachments').onclick=async()=>{try{const result=await call('searchFiles',{query:byId('googleDraftAttachmentQuery').value,limit:20});const list=byId('googleDraftAttachmentResults');list.replaceChildren();for(const file of result.files||[]){const button=document.createElement('button');button.textContent=(selected.has(file.id)?'선택 해제 · ':'첨부 선택 · ')+file.name;button.onclick=()=>{if(selected.has(file.id))selected.delete(file.id);else if(selected.size<5)selected.set(file.id,file.name);button.textContent=(selected.has(file.id)?'선택 해제 · ':'첨부 선택 · ')+file.name;showSelected();};list.append(button);}}catch(error){byId('googleDraftNotice').textContent=permissionText(error);}};
    byId('googlePrepareDraft').onclick=async()=>{try{const draft=await call('prepareMail',{to:byId('googleDraftTo').value,subject:byId('googleDraftSubject').value,text:byId('googleDraftText').value,applicationId:byId('googleDraftApplication').value,attachmentFileIds:[...selected.keys()]});showDraft(host,draft);}catch(error){byId('googleDraftNotice').textContent=permissionText(error);}};
  }
  function showDraft(host,draft){
    pendingMail=draft;host.innerHTML='<div class="googleSendReview googleTools"><strong>발송 전 검토</strong><div class="googleToolDetail" id="googleDraftPreview"></div><button id="googleSendDraft">검토한 수신자에게 보내기</button><p id="googleSendResult" class="googleToolNotice"></p></div>';
    byId('googleDraftPreview').textContent=`보내는 계정: ${draft.from}\n받는 사람: ${draft.to}\n제목: ${draft.subject}\n첨부: ${draft.attachments.map(file=>file.name).join(', ')||'없음'}\n상태: ${draft.status}\n\n${draft.text}`;
    byId('googleSendDraft').disabled=draft.status==='sent'||draft.status==='uncertain';
    byId('googleSendDraft').onclick=async event=>{event.target.disabled=true;try{const result=await call('sendMail',{draftId:draft.id,digest:draft.digest,confirmTo:draft.to});window.secomRecordSentApplication?.(draft.applicationId,result);byId('googleSendResult').textContent=`발송 완료 · ${result.to} · Gmail 메시지 ${result.id}`;}catch(error){byId('googleSendResult').textContent=permissionText(error);event.target.disabled=false;}};
  }
  window.secomReviewGoogleAction=async(action,request)=>{
    if(!action||!request||!/메일|이력서|지원/.test(request))return;
    const host=document.getElementById('workspaceProposal');if(!host)return;
    if(action.type==='mail_draft'){showCompose(host,action);return;}
    if(action.type==='resume_draft'){
      host.innerHTML='<div class="googleSendReview googleTools"><strong>Drive 이력서 초안</strong><div id="googleResumePreview" class="googleToolDetail"></div><button id="googleCreateResume">검토한 초안을 새 문서로 저장</button><p id="googleResumeResult" class="googleToolNotice"></p></div>';
      byId('googleResumePreview').textContent=`${action.title||'이력서 초안'}\n\n${action.text||''}`;
      byId('googleCreateResume').onclick=async()=>{try{const saved=await call('createResume',action);byId('googleResumeResult').textContent=`Drive 새 문서에 저장했습니다: ${saved.url}`;}catch(error){byId('googleResumeResult').textContent=permissionText(error);}};
    }
  };
  window.addEventListener('secom-settings-page',event=>renderSettings(event.detail).catch(()=>{}));
  call('listMailDrafts').then(result=>{for(const draft of result.drafts||[])if(draft.status==='sent'&&draft.applicationId)window.secomRecordSentApplication?.(draft.applicationId,{id:draft.gmailId});}).catch(()=>{});
  setTimeout(()=>syncSnapshot(),1500);
})();

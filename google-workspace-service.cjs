const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { normalizeGoogleScopes } = require('./google-auth-core.cjs');
const S = {
  drive: 'https://www.googleapis.com/auth/drive.readonly',
  docs: 'https://www.googleapis.com/auth/documents',
  files: 'https://www.googleapis.com/auth/drive.file',
  metadata: 'https://www.googleapis.com/auth/gmail.metadata',
  read: 'https://www.googleapis.com/auth/gmail.readonly',
  send: 'https://www.googleapis.com/auth/gmail.send',
};
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const clean = (value, limit = 200) => String(value || '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, limit);
const id = value => { if (!/^[\w-]{6,200}$/.test(String(value || ''))) throw new Error('파일 또는 메일 ID가 올바르지 않습니다.'); return String(value); };
const qstr = value => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
function docParts(document) {
  const bodies = [];
  const visit = tabs => { for (const tab of tabs || []) { if (tab.documentTab?.body) bodies.push(tab.documentTab.body); visit(tab.childTabs); } };
  visit(document.tabs);
  if (!bodies.length && document.body) bodies.push(document.body);
  const text = content => (content || []).map(part => part.paragraph ? (part.paragraph.elements || []).map(item => item.textRun?.content || '').join('') : part.table ? part.table.tableRows.map(row => row.tableCells.map(cell => text(cell.content)).join('\t')).join('\n') : part.tableOfContents ? text(part.tableOfContents.content) : '').join('');
  return { bodies, text: bodies.map(body => text(body.content)).join('\n').slice(0, 200000) };
}
function requiredError(features) {
  return Object.assign(new Error('Google에서 추가 권한을 승인해야 이 작업을 사용할 수 있습니다.'), {code:'permission_required',features});
}
function createGoogleWorkspaceService({api, download, getAccount, userData}) {
  let queue = Promise.resolve();
  async function execute(operation, payload = {}) {
    const account = getAccount();
    if (!account.connected || !account.email) throw Object.assign(new Error('먼저 Google 계정을 연결하세요.'), {code:'not_connected'});
    const scopes = normalizeGoogleScopes(account.scopes || []);
    const capabilities = {driveRead:scopes.includes(S.drive),documents:scopes.includes(S.docs),driveFiles:scopes.includes(S.files),mailMetadata:scopes.includes(S.metadata) || scopes.includes(S.read),mailRead:scopes.includes(S.read),mailSend:scopes.includes(S.send)};
    const root = path.join(userData, 'google-workspace', hash(account.email.toLowerCase()).slice(0,16));
    await fs.mkdir(root, {recursive:true});
    const lockPath = path.join(root,'operation.lock');
    let lock;
    for (let attempt=0; attempt<40; attempt++) {
      try { lock = await fs.open(lockPath,'wx',0o600); await lock.writeFile(String(process.pid)); break; }
      catch (error) {
        if (error.code !== 'EEXIST') throw error;
        try { const pid = Number(await fs.readFile(lockPath,'utf8')); if (Number.isInteger(pid) && pid>0) { try { process.kill(pid,0); } catch(e) { if(e.code==='ESRCH') { await fs.unlink(lockPath); continue; } } } } catch {}
        await new Promise(resolve=>setTimeout(resolve,100));
      }
    }
    if (!lock) throw new Error('다른 Secom Google 작업이 진행 중입니다. 잠시 후 다시 시도하세요.');
    try {
      const statePath=path.join(root,'index.json');
      let state={conversations:{},library:{},drafts:{},activity:[]};
      try { state={...state,...JSON.parse(await fs.readFile(statePath,'utf8'))}; } catch(error) { if(error.code!=='ENOENT') throw error; }
      const save=async()=>{const tmp=statePath+'.'+process.pid+'.tmp';await fs.writeFile(tmp,JSON.stringify(state,null,2),{mode:0o600});await fs.rename(tmp,statePath);};
      const audit=async(action,detail)=>{state.activity.unshift({at:new Date().toISOString(),action,...detail});state.activity=state.activity.slice(0,300);await save();};
      const requireCap=(name,feature)=>{if(!capabilities[name])throw requiredError([feature||name]);};
      const docUrl=docId=>`https://docs.google.com/document/d/${docId}/edit`;
      const readDocument=async docId=>{
        requireCap('documents');
        const document=await api(`https://docs.googleapis.com/v1/documents/${id(docId)}?includeTabsContent=true`);
        return {id:document.documentId,title:document.title,revisionId:document.revisionId,text:docParts(document).text,url:docUrl(document.documentId),document};
      };
      const searchFiles=async(query,limit=30,exact=false)=>{
        requireCap('driveRead');
        const terms=['trashed = false'];
        const queries=(Array.isArray(query)?query:[query]).map(value=>clean(value,120)).filter(Boolean).slice(0,8);
        if(queries.length){const clauses=queries.map(value=>`name ${exact?'=':'contains'} '${qstr(value)}'`);terms.push(clauses.length>1?`(${clauses.join(' or ')})`:clauses[0]);}
        const params=new URLSearchParams({q:terms.join(' and '),pageSize:String(Math.min(50,Math.max(1,Number(limit)||30))),orderBy:'modifiedTime desc',fields:'nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink,size,parents)'});
        return api(`https://www.googleapis.com/drive/v3/files?${params}`);
      };
      if(operation==='status')return {email:account.email,capabilities,localRoot:root,conversationCount:Object.keys(state.conversations).length,libraryCount:Object.keys(state.library).length};
      if(operation==='searchFiles')return searchFiles(payload.query,payload.limit);
      if(operation==='readDocument'){const item=await readDocument(payload.id);delete item.document;return item;}
      if(operation==='activity')return {items:state.activity.slice(0,60)};
      if(operation==='library')return {root,files:Object.values(state.library).filter(item=>item.localPath)};
      if(operation==='syncConversation'){
        requireCap('documents');
        const key=hash(clean(payload.workspaceId||'default')+'\n'+clean(payload.chatId||'default'));
        const turns=(Array.isArray(payload.turns)?payload.turns:[]).filter(turn=>['user','assistant'].includes(turn.role)&&String(turn.text||'').trim()).slice(-200);
        if(!turns.length)return {skipped:true,reason:'empty_chat'};
        const text=`Secom 대화 기록\n${clean(payload.title||'취업 상담')}\n\n`+turns.map(turn=>`${turn.role==='user'?'사용자':'세콤'}\n${String(turn.text).slice(0,12000)}\n`).join('\n');
        if(text.length>180000)throw new Error('이 대화는 Google 기록 길이 제한을 넘었습니다. 새 채팅을 시작하세요.');
        const contentHash=hash(text);
        let mapping=state.conversations[key];
        if(mapping?.hash===contentHash)return {...mapping,unchanged:true};
        const title=`Secom 대화 · ${key.slice(0,12)} · ${clean(payload.title||'취업 상담',70)}`;
        if(!mapping){
          const found=await searchFiles(title,5,true);
          const candidates=(found.files||[]).filter(file=>file.mimeType==='application/vnd.google-apps.document');
          if(candidates.length>1)throw new Error('같은 이름의 Secom 대화 문서가 여러 개입니다. 중복 파일을 확인해 주세요.');
          const created=candidates[0]||await api('https://docs.googleapis.com/v1/documents',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title})});
          mapping={id:created.id||created.documentId,title,url:docUrl(created.id||created.documentId)};
          state.conversations[key]=mapping;await save();
        }
        const current=await readDocument(mapping.id);
        if(!mapping.hash && current.text.trim() && current.text.trim()!==text.trim())throw Object.assign(new Error('기존 Drive 대화 문서에 내용이 있어 자동 덮어쓰기를 멈췄습니다.'),{code:'document_conflict'});
        if(mapping.hash && hash(current.text)!==mapping.remoteHash)throw Object.assign(new Error('Drive에서 대화 문서가 직접 수정되어 자동 덮어쓰기를 멈췄습니다.'),{code:'document_conflict'});
        const parts=docParts(current.document);
        if(parts.bodies.length!==1)throw new Error('여러 탭이 있는 문서는 자동 덮어쓰기를 하지 않습니다.');
        const end=Number(parts.bodies[0]?.content?.at(-1)?.endIndex||2)-1;
        const requests=[];
        const tabId=current.document.tabs?.[0]?.documentTab?.tabId||current.document.tabs?.[0]?.tabProperties?.tabId;
        if(end>1)requests.push({deleteContentRange:{range:{startIndex:1,endIndex:end,...(tabId?{tabId}:{})}}});
        requests.push({insertText:{location:{index:1,...(tabId?{tabId}:{})},text}});
        await api(`https://docs.googleapis.com/v1/documents/${id(mapping.id)}:batchUpdate`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({requests,writeControl:{requiredRevisionId:current.revisionId}})});
        const saved=await readDocument(mapping.id);
        Object.assign(mapping,{hash:contentHash,remoteHash:hash(saved.text),updatedAt:new Date().toISOString()});
        await audit('conversation_saved',{documentId:mapping.id,title:mapping.title});
        return mapping;
      }
      if(operation==='createResume'){
        requireCap('documents');
        const title=clean(payload.title||'Secom 이력서 초안',120),text=String(payload.text||'').slice(0,180000);
        if(!text.trim())throw new Error('이력서 내용이 비어 있습니다.');
        const key=hash(title+'\n'+text);
        if(state.library[key]?.documentId)return {...state.library[key],unchanged:true};
        const document=await api('https://docs.googleapis.com/v1/documents',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title})});
        await api(`https://docs.googleapis.com/v1/documents/${id(document.documentId)}:batchUpdate`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({requests:[{insertText:{location:{index:1},text}}]})});
        const item={documentId:document.documentId,title,url:docUrl(document.documentId),kind:'resume_draft',sources:(payload.sources||[]).map(String).slice(0,20)};
        state.library[key]=item;await audit('resume_draft_created',{documentId:item.documentId,title});return item;
      }
      if(operation==='formatCareerDocument'){
        requireCap('documents');
        const owned=Object.values(state.library).find(item=>item.documentId===payload.id&&item.kind==='resume_draft');
        if(!owned)throw new Error('Secom이 생성한 지원용 문서 사본만 서식을 변경할 수 있습니다.');
        const current=await readDocument(payload.id),parts=docParts(current.document);
        if(parts.bodies.length!==1)throw new Error('한 개 본문인 지원 문서만 서식을 변경합니다.');
        const end=Number(parts.bodies[0]?.content?.at(-1)?.endIndex||2)-1;
        const tabId=current.document.tabs?.[0]?.documentTab?.tabId||current.document.tabs?.[0]?.tabProperties?.tabId;
        const range={startIndex:1,endIndex:end,...(tabId?{tabId}:{})};
        const requests=[
          {updateDocumentStyle:{documentStyle:{marginTop:{magnitude:36,unit:'PT'},marginBottom:{magnitude:36,unit:'PT'},marginLeft:{magnitude:44,unit:'PT'},marginRight:{magnitude:44,unit:'PT'}},fields:'marginTop,marginBottom,marginLeft,marginRight'}},
          {updateTextStyle:{range,textStyle:{weightedFontFamily:{fontFamily:'Arial'},fontSize:{magnitude:11,unit:'PT'}},fields:'weightedFontFamily,fontSize'}},
          {updateParagraphStyle:{range,paragraphStyle:{lineSpacing:110,spaceAbove:{magnitude:0,unit:'PT'},spaceBelow:{magnitude:2,unit:'PT'}},fields:'lineSpacing,spaceAbove,spaceBelow'}}
        ];
        const firstEnd=1+current.text.indexOf('\n');
        if(firstEnd>1)requests.push({updateTextStyle:{range:{...range,endIndex:firstEnd},textStyle:{bold:true,fontSize:{magnitude:17,unit:'PT'}},fields:'bold,fontSize'}});
        await api(`https://docs.googleapis.com/v1/documents/${id(payload.id)}:batchUpdate`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({requests,writeControl:{requiredRevisionId:current.revisionId}})});
        await audit('career_document_formatted',{documentId:owned.documentId,title:owned.title});return {documentId:owned.documentId,formatted:true};
      }
      if(operation==='importFiles'){
        requireCap('driveRead');
        const imported=[];await fs.mkdir(path.join(root,'library'),{recursive:true});
        for(const fileId of [...new Set(payload.ids||[])].slice(0,20)){
          const file=await api(`https://www.googleapis.com/drive/v3/files/${id(fileId)}?fields=id,name,mimeType,modifiedTime,webViewLink,size`);
          let bytes,extension;
          if(file.mimeType==='application/vnd.google-apps.document'){const doc=await readDocument(file.id);bytes=Buffer.from(`# ${file.name}\n\nDrive: ${doc.url}\n\n${doc.text}`);extension='md';}
          else if(file.mimeType==='application/pdf'||['text/plain','text/markdown','text/csv'].includes(file.mimeType)){bytes=await download(`https://www.googleapis.com/drive/v3/files/${id(file.id)}?alt=media`);extension=file.mimeType==='application/pdf'?'pdf':file.mimeType==='text/markdown'?'md':'txt';}
          else {imported.push({id:file.id,name:file.name,skipped:true,reason:'지원 형식: Google Docs, PDF, 텍스트·Markdown·CSV'});continue;}
          if(bytes.length>15*1024*1024)throw new Error('자료 한 개는 15MB 이하여야 합니다.');
          const sha256=hash(bytes),localPath=path.join(root,'library',`${file.id}-${sha256.slice(0,12)}.${extension}`);
          try{await fs.writeFile(localPath,bytes,{flag:'wx',mode:0o600});}catch(error){if(error.code!=='EEXIST')throw error;}
          const item={id:file.id,name:file.name,mimeType:file.mimeType,modifiedTime:file.modifiedTime,url:file.webViewLink||docUrl(file.id),localPath,sha256};state.library[file.id]=item;imported.push(item);
        }
        await audit('career_material_imported',{fileIds:imported.filter(file=>!file.skipped).map(file=>file.id)});return {files:imported};
      }
      const decodePart=part=>{
        let text='';
        if(part.mimeType==='text/plain'&&part.body?.data)text=Buffer.from(part.body.data,'base64url').toString('utf8');
        for(const child of part.parts||[])text+=decodePart(child);
        return text.slice(0,100000);
      };
      const mailSummary=message=>{const h=Object.fromEntries((message.payload?.headers||[]).map(item=>[item.name.toLowerCase(),item.value]));return {id:message.id,threadId:message.threadId,from:h.from||'',to:h.to||'',subject:h.subject||'',date:h.date||'',snippet:message.snippet||''};};
      if(operation==='listMail'){
        requireCap('mailMetadata');if(payload.query)requireCap('mailRead','mailRead');
        const params=new URLSearchParams({maxResults:String(Math.min(30,Math.max(1,Number(payload.limit)||15)))});
        if(payload.query)params.set('q',clean(payload.query,400));else params.set('labelIds','INBOX');
        const list=await api(`https://gmail.googleapis.com/gmail/v1/users/me/messages?${params}`);
        const messages=[];
        for(const message of list.messages||[]){const item=await api(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id(message.id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`);messages.push(mailSummary(item));}
        return {messages,nextPageToken:list.nextPageToken||'',metadataOnly:!capabilities.mailRead};
      }
      if(operation==='readMail'){
        requireCap('mailRead','mailRead');const message=await api(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id(payload.id)}?format=full`);return {...mailSummary(message),text:decodePart(message.payload||{})};
      }
      if(operation==='prepareMail'){
        const to=String(payload.to||'').trim(),subject=String(payload.subject||'').trim(),text=String(payload.text||'');
        if(!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(to)||/[\r\n]/.test(subject)||!subject||!text.trim()||text.length>100000)throw new Error('수신자 한 명의 이메일, 제목, 본문을 확인하세요.');
        const attachments=[];
        for(const fileId of [...new Set(payload.attachmentFileIds||[])].slice(0,5)){
          requireCap('driveRead');const file=await api(`https://www.googleapis.com/drive/v3/files/${id(fileId)}?fields=id,name,mimeType,size`);
          const isDoc=file.mimeType==='application/vnd.google-apps.document';
          if(!isDoc && !['application/pdf','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(file.mimeType))throw new Error('첨부는 Google Docs(PDF 변환), PDF, TXT, DOCX만 지원합니다.');
          const bytes=await download(isDoc?`https://www.googleapis.com/drive/v3/files/${id(file.id)}/export?mimeType=application%2Fpdf`:`https://www.googleapis.com/drive/v3/files/${id(file.id)}?alt=media`);
          if(bytes.length>15*1024*1024)throw new Error('첨부파일은 15MB 이하여야 합니다.');
          attachments.push({fileId:file.id,name:clean(file.name,120)+(isDoc?'.pdf':''),mimeType:isDoc?'application/pdf':file.mimeType,sha256:hash(bytes),base64:bytes.toString('base64')});
        }
        if(attachments.reduce((sum,file)=>sum+file.base64.length,0)>20*1024*1024)throw new Error('첨부파일 합계가 메일 크기 제한을 넘습니다.');
        const digest=hash(JSON.stringify({from:account.email,to,subject,text,attachments:attachments.map(({base64,...file})=>file)}));
        const existing=Object.values(state.drafts).find(draft=>draft.digest===digest);
        if(existing)return {...existing,attachments:existing.attachments.map(({base64,...file})=>file),duplicate:true};
        const applicationId=/^[\da-f-]{36}$/i.test(String(payload.applicationId||''))?String(payload.applicationId):'';
        const draft={id:crypto.randomUUID(),from:account.email,to,subject,text,attachments,digest,applicationId,status:'prepared',createdAt:new Date().toISOString(),messageId:`<secom-${digest.slice(0,40)}@secom.local>`};
        state.drafts[draft.id]=draft;await audit('mail_prepared',{draftId:draft.id,to,subject});return {...draft,attachments:attachments.map(({base64,...file})=>file)};
      }
      if(operation==='listMailDrafts')return {drafts:Object.values(state.drafts).map(draft=>({...draft,attachments:draft.attachments.map(({base64,...file})=>file)}))};
      if(operation==='sendMail'){
        requireCap('mailSend','mailSend');const draft=state.drafts[payload.draftId];if(!draft)throw new Error('저장된 메일 초안이 없습니다.');
        if(draft.status==='sent')return {sent:true,duplicate:true,id:draft.gmailId,to:draft.to};
        if(draft.status==='sending'||draft.status==='uncertain')throw new Error('이 메일의 이전 전송 결과가 불확실합니다. 보낸편지함에서 확인하기 전에는 다시 보내지 않습니다.');
        if(payload.digest!==draft.digest||payload.confirmTo!==draft.to)throw new Error('검토한 초안과 수신자 확인 값이 일치하지 않습니다.');
        const encoded=value=>`=?UTF-8?B?${Buffer.from(value).toString('base64')}?=`;
        const wrap=value=>value.match(/.{1,76}/g)?.join('\r\n')||'';
        const boundary='secom_'+crypto.randomBytes(16).toString('hex');
        const lines=[`From: ${account.email}`,`To: ${draft.to}`,`Subject: ${encoded(draft.subject)}`,`Message-ID: ${draft.messageId}`,'MIME-Version: 1.0',`Content-Type: multipart/mixed; boundary="${boundary}"`,'',`--${boundary}`,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',wrap(Buffer.from(draft.text).toString('base64'))];
        for(const attachment of draft.attachments)lines.push(`--${boundary}`,`Content-Type: ${attachment.mimeType}`,`Content-Disposition: attachment; filename*=UTF-8''${encodeURIComponent(attachment.name)}`,'Content-Transfer-Encoding: base64','',wrap(attachment.base64));
        lines.push(`--${boundary}--`,'');draft.status='sending';await save();
        try{const result=await api('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({raw:Buffer.from(lines.join('\r\n')).toString('base64url')})});draft.status='sent';draft.gmailId=result.id;draft.sentAt=new Date().toISOString();await audit('mail_sent',{draftId:draft.id,to:draft.to,subject:draft.subject,gmailId:result.id,applicationId:draft.applicationId});return {sent:true,id:result.id,threadId:result.threadId,to:draft.to,applicationId:draft.applicationId};}
        catch(error){draft.status=error.status>=400&&error.status<500?'failed':'uncertain';draft.lastError=String(error.message).slice(0,300);await save();throw error;}
      }
      throw new Error('지원하지 않는 Google 작업입니다.');
    } finally {await lock.close();await fs.unlink(lockPath).catch(()=>{});}
  }
  return {run(operation,payload){const job=queue.then(()=>execute(operation,payload));queue=job.catch(()=>{});return job;}};
}
module.exports={createGoogleWorkspaceService,docParts,S};

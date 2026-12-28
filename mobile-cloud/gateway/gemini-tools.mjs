// Run in a trusted backend. Never put OAuth access tokens in a browser bundle or model prompt.
export function geminiDeclarations(tools) {
  return tools.map(t=>({
    name:t.name,description:t.description,
    parameters:{
      type:'OBJECT',
      properties:Object.fromEntries(Object.entries(t.inputSchema.properties||{}).map(([k,p])=>[k,{
        type:p.type.toUpperCase(),description:p.description,...(p.enum?{enum:p.enum}:{})
      }])),
      required:t.inputSchema.required||[]
    }
  }));
}
export async function getGeminiTools(origin,accessToken){
  const r=await fetch(origin+'/v1/tools',{headers:{authorization:'Bearer '+accessToken},redirect:'error'});
  if(!r.ok)throw Error('도구 목록을 가져오지 못했습니다.');
  const {tools}=await r.json();
  return {declarations:geminiDeclarations(tools),tools};
}
// The host must obtain an explicit user decision for each write before returning true.
export async function executeGeminiCall(origin,accessToken,tools,call,approveWrite=async()=>false){
  const tool=tools.find(t=>t.name===call.name);
  if(!tool)throw Error('알 수 없는 도구입니다.');
  if(!tool.annotations?.readOnlyHint&&!await approveWrite(call))throw Error('사용자 승인이 필요합니다.');
  const r=await fetch(origin+'/v1/call',{method:'POST',redirect:'error',headers:{
    authorization:'Bearer '+accessToken,'content-type':'application/json'
  },body:JSON.stringify({name:call.name,arguments:call.args||{}})});
  if(!r.ok)throw Error('세콤 도구 실행에 실패했습니다.');
  return r.json();
}

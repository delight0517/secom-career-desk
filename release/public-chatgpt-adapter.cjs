// The separately licensed ChatGPT DevKit is excluded from the public distribution.
const unavailable = async () => { throw new Error('이 공개 버전에서는 ChatGPT 직접 연결을 지원하지 않습니다. Only Chat 연결을 사용하세요.'); };
function createChatGPT() {
  return { getSession: async () => ({ status: 'disconnected', sharing: false }), listModels: async () => [], signIn: unavailable, disconnect: async () => {}, cancelSignIn() {}, streamResponse: unavailable };
}
module.exports = { createChatGPT, CHATGPT_USAGE_URL: 'https://chatgpt.com/' };

'use strict';

const BLOCKERS = Object.freeze([
  ['ai-request', (state) => Boolean(state.activeAIRequest)],
  ['agent-chat', (state) => Number(state.pendingAgentChats) > 0],
  ['only-chat-request', (state) => Number(state.onlyChatRequestsInFlight) > 0],
  ['only-chat-account-change', (state) => Boolean(state.onlyChatMutationInFlight)],
  ['google-connection', (state) => Boolean(state.pendingGoogleConnection || state.googleAuthKeepAlive)],
  ['gmail-check', (state) => Boolean(state.gmailCheckInFlight)],
  ['aside-task', (state) => Boolean(state.activeAsideTask)],
]);

function getLiveUpdateBlocker(activity = {}) {
  for (const [reason, isBusy] of BLOCKERS) {
    if (isBusy(activity)) return reason;
  }
  return '';
}

module.exports = { getLiveUpdateBlocker };

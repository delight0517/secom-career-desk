const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/documents';
const GOOGLE_GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.metadata';
const GOOGLE_ACCOUNT_SCOPES = `openid email ${GOOGLE_DRIVE_SCOPE} ${GOOGLE_GMAIL_SCOPE}`;
const GOOGLE_OPTIONAL_SCOPES = {mailRead:'https://www.googleapis.com/auth/gmail.readonly',mailSend:'https://www.googleapis.com/auth/gmail.send',driveFiles:'https://www.googleapis.com/auth/drive.file'};
function googleScopesForFeatures(features = {}, previous = []) {
  const allowed = normalizeGoogleScopes([...GOOGLE_ACCOUNT_SCOPES.split(' '),...Object.values(GOOGLE_OPTIONAL_SCOPES)]);
  return normalizeGoogleScopes([...GOOGLE_ACCOUNT_SCOPES.split(' '),...normalizeGoogleScopes(previous).filter(scope=>allowed.includes(scope)),...Object.entries(GOOGLE_OPTIONAL_SCOPES).filter(([key])=>features[key]===true).map(([,scope])=>scope)]);
}

function normalizeGoogleScopes(scopes = []) {
  const values = Array.isArray(scopes) ? scopes : String(scopes).split(/\s+/);
  return [...new Set(values.filter(Boolean).map(value => value === 'email' ? 'https://www.googleapis.com/auth/userinfo.email' : value === 'profile' ? 'https://www.googleapis.com/auth/userinfo.profile' : String(value)))];
}

function grantedGoogleScopes(config = {}) {
  if (Array.isArray(config.scopes)) return config.scopes.map(String);
  // Older saved Drive tokens never requested the Gmail scope.
  return config.encryptedRefreshToken ? ['openid', 'email', ...GOOGLE_DRIVE_SCOPE.split(' ')] : [];
}

function hasGoogleScope(scope, config = {}) {
  return grantedGoogleScopes(config).includes(scope);
}

function needsGoogleAuthorization(config = {}, features = {}, forceAccountChooser = false) {
  if (forceAccountChooser) return true;
  if (!config.encryptedRefreshToken || !config.email) return true;
  const granted = normalizeGoogleScopes(grantedGoogleScopes(config));
  return googleScopesForFeatures(features, granted).some(scope => !granted.includes(scope));
}

function canStartGoogleAuthorization(config = {}, features = {}, userInitiated = false, forceAccountChooser = false) {
  return userInitiated === true && needsGoogleAuthorization(config, features, forceAccountChooser);
}

module.exports = { GOOGLE_DRIVE_SCOPE, GOOGLE_GMAIL_SCOPE, GOOGLE_ACCOUNT_SCOPES, GOOGLE_OPTIONAL_SCOPES, googleScopesForFeatures, normalizeGoogleScopes, grantedGoogleScopes, hasGoogleScope, needsGoogleAuthorization, canStartGoogleAuthorization };

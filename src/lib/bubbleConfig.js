export const BUBBLE_APP_ENVIRONMENTS = {
  live: 'https://app.equalreach.io',
  development: 'https://app.equalreach.io/version-83k77',
}

export const BUBBLE_WORKFLOW_ENVIRONMENTS = {
  live: 'https://admin-83903.bubbleapps.io/api/1.1/wf',
  development: 'https://admin-83903.bubbleapps.io/version-83k77/api/1.1/wf',
}

export function resolveBubbleAppBaseUrl(environment = 'live') {
  return BUBBLE_APP_ENVIRONMENTS[environment] || BUBBLE_APP_ENVIRONMENTS.live
}

export function resolveBubbleWorkflowBaseUrl(environment = 'live') {
  return BUBBLE_WORKFLOW_ENVIRONMENTS[environment] || BUBBLE_WORKFLOW_ENVIRONMENTS.live
}

// Vite reads this at build time. Live is the default; set VITE_BUBBLE_APP_ENV
// to "development" only when intentionally targeting the Bubble branch.
export const BUBBLE_APP_ENV = import.meta.env?.VITE_BUBBLE_APP_ENV || 'live'

// --- Per-branch targeting (development builds only) -----------------------
// Bubble has several development branches (version-test, version-83k77, …).
// A development build of the drafter (the staging deployment) can be told
// which branch the user came from, and then sends every redirect and workflow
// call there. Production never honours this: live users always stay on live.
const BUBBLE_APP_ORIGIN = 'https://app.equalreach.io'
const BUBBLE_WORKFLOW_ORIGIN = 'https://admin-83903.bubbleapps.io'
const BUBBLE_HOSTS = ['app.equalreach.io', 'admin-83903.bubbleapps.io']
const BRANCH_STORAGE_KEY = 'er_bubble_branch'

// "version-83k77" / "test" -> "version-…"; anything else (incl. live) -> ''.
// Strict on purpose: the value ends up in redirect URLs.
export function normalizeBubbleBranch(value) {
  const branch = String(value || '').trim().toLowerCase()
  if (branch === 'test') return 'version-test'
  return /^version-[a-z0-9-]{1,40}$/.test(branch) ? branch : ''
}

// Bubble's "Website home URL" (e.g. https://app.equalreach.io/version-83k77/)
// -> "version-83k77". A live or foreign URL -> ''.
export function branchFromBubbleHome(value) {
  try {
    const url = new URL(String(value || ''))
    if (url.protocol !== 'https:' || !BUBBLE_HOSTS.includes(url.hostname)) return ''
    return normalizeBubbleBranch(url.pathname.split('/').filter(Boolean)[0])
  } catch {
    return ''
  }
}

export function bubbleBranchOverridesAllowed(environment = BUBBLE_APP_ENV) {
  return environment === 'development'
}

export function bubbleAppBaseForBranch(branch) {
  return `${BUBBLE_APP_ORIGIN}/${branch}`
}

export function bubbleWorkflowBaseForBranch(branch) {
  return `${BUBBLE_WORKFLOW_ORIGIN}/${branch}/api/1.1/wf`
}

// Reads ?bv=version-… or ?bubble_home=<Website home URL> from the page URL and
// remembers it for the tab, so Bubble's iframe reloads keep the same branch.
export function readBubbleBranch(search = '', storage = null) {
  const params = new URLSearchParams(search)
  const fromUrl =
    normalizeBubbleBranch(params.get('bv')) || branchFromBubbleHome(params.get('bubble_home'))
  try {
    if (fromUrl) {
      storage?.setItem(BRANCH_STORAGE_KEY, fromUrl)
      return fromUrl
    }
    return normalizeBubbleBranch(storage?.getItem(BRANCH_STORAGE_KEY))
  } catch {
    return fromUrl
  }
}

function browserBubbleBranch() {
  if (typeof window === 'undefined') return ''
  let storage = null
  try { storage = window.sessionStorage } catch { /* unavailable */ }
  return readBubbleBranch(window.location.search, storage)
}

// '' means "use the build's default environment".
export const BUBBLE_BRANCH = bubbleBranchOverridesAllowed() ? browserBubbleBranch() : ''

export const BUBBLE_APP_BASE_URL = BUBBLE_BRANCH
  ? bubbleAppBaseForBranch(BUBBLE_BRANCH)
  : resolveBubbleAppBaseUrl(BUBBLE_APP_ENV)
export const BUBBLE_WORKFLOW_BASE_URL = BUBBLE_BRANCH
  ? bubbleWorkflowBaseForBranch(BUBBLE_BRANCH)
  : resolveBubbleWorkflowBaseUrl(BUBBLE_APP_ENV)

// Server side (no browser): the branch arrives on the X-Bubble-Branch header
// and is honoured only by a development deployment.
export function resolveServerWorkflowBaseUrl(environment = 'live', branchValue = '') {
  const branch = bubbleBranchOverridesAllowed(environment) ? normalizeBubbleBranch(branchValue) : ''
  return branch ? bubbleWorkflowBaseForBranch(branch) : resolveBubbleWorkflowBaseUrl(environment)
}

// The website AI Drafter page that the in-app Marketplace drafter hands off to.
// A development build sends users to the Webflow staging site (which embeds the
// staging drafter) and carries the Bubble branch along as ?bv=, so the whole
// flow stays on that branch. Production goes to the live website.
const WEBSITE_DRAFTER_URLS = {
  live: 'https://www.equalreach.io/project-drafter-equalreach',
  development: 'https://equalreach.webflow.io/project-drafter-equalreach',
}

export function websiteDrafterUrl(environment = BUBBLE_APP_ENV, branch = BUBBLE_BRANCH) {
  const development = bubbleBranchOverridesAllowed(environment)
  const url = new URL(development ? WEBSITE_DRAFTER_URLS.development : WEBSITE_DRAFTER_URLS.live)
  const validBranch = development ? normalizeBubbleBranch(branch) : ''
  if (validBranch) url.searchParams.set('bv', validBranch)
  return url
}

export function bubbleAppUrl(path = '', baseUrl = BUBBLE_APP_BASE_URL) {
  const normalizedPath = String(path).replace(/^\/+/, '')
  return normalizedPath ? `${baseUrl}/${normalizedPath}` : baseUrl
}

export function bubbleProjectRequestUrl(projectId, baseUrl = BUBBLE_APP_BASE_URL) {
  return bubbleAppUrl(`/client/project-request/${encodeURIComponent(projectId)}`, baseUrl)
}

export function bubbleWorkflowUrl(path = '', baseUrl = BUBBLE_WORKFLOW_BASE_URL) {
  const normalizedPath = String(path).replace(/^\/+/, '')
  return normalizedPath ? `${baseUrl}/${normalizedPath}` : baseUrl
}

// Talks to our own Express proxy (server.js), never directly to Google.
// The API key lives on the server, so it is never exposed to the browser.

import { CATEGORIES } from '../../shared/categories.js'
import {
  BUBBLE_ORG_TYPE_VALUES,
  BUBBLE_ORG_SIZE_VALUES,
} from '../../shared/orgProfile.js'
import {
  BUBBLE_BRANCH,
  BUBBLE_WORKFLOW_BASE_URL,
  bubbleAppUrl,
  bubbleWorkflowUrl,
} from './bubbleConfig.js'

// Stable anonymous identity — generated once, persisted in localStorage.
// Lets the server filter history to this browser without requiring an account.
export function getVisitorId() {
  const KEY = 'er_visitor_id'
  let id = localStorage.getItem(KEY)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(KEY, id)
  }
  return id
}

// Tells our server which Bubble development branch to call (staging only).
const branchHeader = () => (BUBBLE_BRANCH ? { 'X-Bubble-Branch': BUBBLE_BRANCH } : {})

function jsonHeaders() {
  return { 'Content-Type': 'application/json', 'X-Visitor-ID': getVisitorId(), ...branchHeader() }
}

// One conversational turn. Returns { reply, readyToDraft }.
export async function sendChat(messages, options = {}) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: jsonHeaders(),
    body: JSON.stringify({ messages, ...options }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}

// Drafts a full project request from a drafter conversation transcript.
// Returns { draft, id } — id is the saved conversation row id.
export async function generateDraftFromChat(messages, options = {}) {
  const res = await fetch('/api/draft', {
    method: 'POST',
    headers: jsonHeaders(),
    body: JSON.stringify({ messages, ...options }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return { draft: data.draft, id: data.id }
}

export async function getAdminSession() {
  const res = await fetch('/api/admin-auth', { credentials: 'same-origin' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}

export async function savePlatformConversation({ u, p, messages, funnelSessionId }) {
  const res = await fetch('/api/platform-conversation', {
    method: 'POST',
    headers: jsonHeaders(),
    body: JSON.stringify({ u, p, messages, funnelSessionId }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data.conversation
}

export async function fetchPlatformConversation({ u, p, id = '' }) {
  const query = new URLSearchParams({ u, p })
  if (id) query.set('id', id)
  const res = await fetch(`/api/platform-conversation?${query}`, {
    headers: { 'X-Visitor-ID': getVisitorId(), ...branchHeader() },
  })
  if (res.status === 404) return null
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data.conversation
}

export async function attachPlatformConversation({ u, p, conversationId, aiDrafterToken }) {
  const res = await fetch('/api/platform-conversation', {
    method: 'POST',
    headers: jsonHeaders(),
    body: JSON.stringify({
      u,
      p,
      ai_drafter_token: aiDrafterToken || generateDrafterToken(),
      id: conversationId,
      action: 'attach',
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(errorMessageOf(data) || `Unable to attach the conversation (${res.status}).`)
  }
  return data
}

export async function syncPlatformDraftToBubble({ u, p, conversationId, draft, aiDrafterToken }) {
  const payload = buildSubmissionPayload('', draft, {
    userId: u,
    projectId: p,
    conversationId,
  }, aiDrafterToken || generateDrafterToken())
  delete payload.email
  delete payload.password
  const res = await fetch('/api/platform-conversation', {
    method: 'POST',
    headers: jsonHeaders(),
    body: JSON.stringify({ u, p, id: conversationId, action: 'sync_draft', payload }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(errorMessageOf(data) || `Unable to update the project (${res.status}).`)
  return data
}

export async function loginAdmin(email, password) {
  const res = await fetch('/api/admin-auth', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}

export async function logoutAdmin() {
  const res = await fetch('/api/admin-auth', {
    method: 'DELETE',
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}

// Admin-only history: list every saved conversation (newest first).
export async function listConversations() {
  const res = await fetch('/api/conversations', { credentials: 'same-origin' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data.conversations || []
}

// History: fetch one conversation's transcript + draft.
export async function getConversation(id) {
  const res = await fetch(`/api/conversations?id=${encodeURIComponent(id)}`, {
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data.conversation
}

// Funnel numbers split between Website and Platform. Counts come back from
// Postgres as strings (bigint), so both summaries are coerced to numbers.
export async function getFunnelSummary() {
  const res = await fetch('/api/funnel', { credentials: 'same-origin' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  const summary = data.summary || {}
  return {
    website: normalizeFunnelSummary(summary.website),
    platform: normalizeFunnelSummary(summary.platform),
  }
}

export async function listProjectFunnels() {
  const res = await fetch('/api/project-funnels', { credentials: 'same-origin' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data.projects || []
}

export async function getMarketplaceSuggestions(query) {
  const res = await fetch(`/api/marketplace-suggestions?q=${encodeURIComponent(query)}`)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return Array.isArray(data.suggestions) ? data.suggestions : []
}

function normalizeFunnelSummary(summary = {}) {
  return {
    conversationsStarted: Number(summary.conversations_started || 0),
    leftInConversation: Number(summary.left_in_conversation || 0),
    leftInReview: Number(summary.left_in_review || 0),
    leftInSignup: Number(summary.left_in_signup || 0),
    completed: Number(summary.completed || 0),
    uniqueVisitors: Number(summary.unique_visitors || 0),
  }
}

// Geographic autocomplete for the organisation's Location. Goes through our
// own proxy (/api/places), so the Google Maps key stays server-side.
//
// Returns { suggestions, configured }. `configured: false` means no Maps key is
// set on the server — the caller should fall back to plain text rather than
// showing an error, and stop asking. Anything that actually fails resolves the
// same way: an address field that still accepts typing beats one that shouts.
export const MIN_PLACE_QUERY = 3

export async function fetchPlaceSuggestions(query, { signal } = {}) {
  const q = String(query ?? '').trim()
  if (q.length < MIN_PLACE_QUERY) return { suggestions: [], configured: true }
  try {
    const res = await fetch(`/api/places?q=${encodeURIComponent(q)}`, { signal })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      // 400/403 is a key or project problem (invalid key, Places API not
      // enabled) — permanent until someone fixes the config, so report it as
      // "not configured" and let the caller stop asking. Other failures are
      // treated as transient.
      const permanent = res.status === 400 || res.status === 403
      return { suggestions: [], configured: !permanent, error: data.error || 'Lookup failed' }
    }
    return { suggestions: data.suggestions || [], configured: data.configured !== false }
  } catch (err) {
    // An aborted request is a superseded keystroke, not a failure — let the
    // caller ignore it rather than clearing the menu it is about to refill.
    if (err?.name === 'AbortError') throw err
    return { suggestions: [], configured: true, error: 'Lookup failed' }
  }
}

export function bubbleWorkflowBaseForHost(_hostname = '') {
  return BUBBLE_WORKFLOW_BASE_URL
}

const CREATE_USER_AND_DRAFT_URL =
  bubbleWorkflowUrl('/webhook-create-user-and-draft-project')

const EXISTING_USER_DRAFT_URL =
  bubbleWorkflowUrl('/webhook-draft-project')

// The dedicated Bubble-app embed uses its existing-user internal workflow.
const BUBBLE_EMBED_DRAFT_URL =
  bubbleWorkflowUrl('/webhook-draft-project_internal')

// The Bubble workflow types several params as Option Sets / Date / number, so
// the free-text draft values must be coerced to match before sending.
const COMPLEXITY_MAP = { Large: 'large', Medium: 'medium', Small: 'small' }
const EXPERIENCE_MAP = { Entry: 'entry', Intermediate: 'intermediate', Expert: 'expert' }
const PRICING_MAP = {
  'Per Unit': 'Per Unit',
  'Monthly Rate': 'Monthly Rate',
  'Fixed Price': 'Fixed Price',
  'Not Sure': 'Not Sure',
}

function toOption(value, map) {
  if (!value) return null
  return map[value] || String(value).trim().toLowerCase().replace(/\s+/g, '_')
}

// "£4,500 - £5,500" -> 4500 ; 5000 -> 5000 ; "" -> null
function parseCost(value) {
  if (typeof value === 'number') return value
  if (!value) return null
  const m = String(value).replace(/,/g, '').match(/\d+(\.\d+)?/)
  return m ? Number(m[0]) : null
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Resolves fuzzy human dates ("Mid-July 2026", "End of September 2026") — and
// machine ones ("2026-09-28") — to {y, m, d}, m being 0-based. Null if unparsable.
// The single source of truth for reading a date: everything below builds on it.
function fuzzyDateParts(value) {
  if (!value) return null
  const s = String(value).trim()
  const lower = s.toLowerCase()

  // Match a month + year first, so fuzzy modifiers ("Mid", "End of") are
  // honoured. Longer names before abbreviations to avoid partial matches.
  const months = [
    ['january', 0], ['february', 1], ['march', 2], ['april', 3], ['may', 4],
    ['june', 5], ['july', 6], ['august', 7], ['september', 8], ['october', 9],
    ['november', 10], ['december', 11], ['sept', 8], ['jan', 0], ['feb', 1],
    ['mar', 2], ['apr', 3], ['jun', 5], ['jul', 6], ['aug', 7], ['sep', 8],
    ['oct', 9], ['nov', 10], ['dec', 11],
  ]
  const found = months.find(([name]) => new RegExp(`\\b${name}`).test(lower))
  const year = lower.match(/\b(20\d{2})\b/)

  if (found && year) {
    const month = found[1]
    const y = Number(year[1])
    // An explicit day number (1–31) that isn't part of the year wins.
    const dayToken = lower.replace(String(year[1]), '').match(/\b([0-3]?\d)(?:st|nd|rd|th)?\b/)
    let day
    if (dayToken) day = Math.min(31, Number(dayToken[1]))
    else if (/\bearly\b|\bbeginning\b|\bstart\b/.test(lower)) day = 1
    else if (/\blate\b/.test(lower)) day = 25
    else if (/\bend\b/.test(lower)) day = new Date(y, month + 1, 0).getDate()
    else day = 15 // default / "mid"
    return { y, m: month, d: day }
  }

  // Fall back to native parsing for real formatted dates (ISO, "2026-09-28").
  const direct = new Date(s)
  if (Number.isNaN(direct.getTime())) return null
  // Read back in UTC: an ISO date string parses to UTC midnight, and local
  // getters would roll it to the previous day west of Greenwich.
  return { y: direct.getUTCFullYear(), m: direct.getUTCMonth(), d: direct.getUTCDate() }
}

// ISO string Bubble can read as a Date. Returns null if it can't be parsed.
function parseFuzzyDate(value) {
  const p = fuzzyDateParts(value)
  return p ? new Date(Date.UTC(p.y, p.m, p.d)).toISOString() : null
}

// "yyyy-mm-dd" — the only shape <input type="date"> accepts as a value.
export function toDateInputValue(value) {
  const p = fuzzyDateParts(value)
  if (!p) return ''
  return `${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
}

// The house display format: "12 Aug, 2026".
export function formatDisplayDate(value) {
  const p = fuzzyDateParts(value)
  return p ? `${p.d} ${MONTH_ABBR[p.m]}, ${p.y}` : ''
}

// Where the user lands after signing up. The token we mint below is handed to
// the web app so it can pick up the draft the webhook just created.
// /redirect, not /login: the account already exists by this point, so the web
// app resolves the token and drops them straight in rather than asking them to
// authenticate against the credentials they just set.
// `ai_redirect=yes` marks this as an arrival from the AI drafter, so the web
// app sends them straight in instead of bouncing them to /login. No token
// rides along — the app resolves the draft itself.
export const REDIRECT_URL = bubbleAppUrl('/redirect?ai_redirect=yes')

// Where an existing account is sent instead: they authenticate normally.
export const LOGIN_URL = bubbleAppUrl('/login')

// 32 hex chars of CSPRNG randomness, sent to the workflow as
// `ai_drafter_token`. No longer echoed in the redirect URL — the web app is
// expected to resolve the draft itself.
export function generateDrafterToken() {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

// Client account type for Bubble: "individual" or "organization" (lowercase). Mirrors the
// signup form's own rule (ProjectDraftModal's isBusinessSignup). '' when the
// draft carries no profile at all (existing Bubble users), so we never guess.
export function deriveClientType(orgProfile) {
  const p = orgProfile || {}
  const submittingAs = String(p.submittingAs || '').trim().toLowerCase()
  const type = String(p.type || '').trim()
  if (['organisation', 'organization', 'business'].includes(submittingAs)) return 'organization'
  if (submittingAs === 'individual') return 'individual'
  if (type === 'Solo Business') return 'individual'
  if (type) return 'organization'
  return ''
}

// Coerce the editable form draft into the shape/types the Bubble workflow wants
// (nested), so Option Sets, Date and number params line up.
export function buildSubmissionPayload(email, draft, contact = {}, aiDrafterToken = '') {
  const d = draft || {}
  const scope = d.scope || {}
  const budget = d.budget || {}
  // Internal bookkeeping for the Location field's "must be a real address"
  // check — it has done its job by now and is not part of the brief.
  const profile = d.orgProfile || {}
  // Convert the dropdown labels through the explicit Bubble mappings. These
  // values are never derived by lowercasing or replacing punctuation/spaces.
  const orgProfile = {
    type: BUBBLE_ORG_TYPE_VALUES[profile.type] ?? '',
    size: BUBBLE_ORG_SIZE_VALUES[profile.size] ?? '',
    industry: profile.industry ?? '',
    location: profile.location ?? '',
  }
  return {
    // Existing-user Bubble embeds identify the signed-in user by Bubble's
    // unique id instead of sending or exposing their email.
    ...(contact.userId ? { u: contact.userId } : { email }),
    ...(contact.projectId ? { p: contact.projectId } : {}),
    ...(contact.conversationId ? { conversation_id: contact.conversationId } : {}),
    ai_drafter_token: aiDrafterToken,
    // Every draft that reaches this endpoint came out of the AI drafter, so this
    // is constant here. It exists so the web app can tell these apart from
    // projects a user typed in by hand.
    created_by_ai: true,
    clientType: deriveClientType(profile),
    organizationName: contact.organizationName || '',
    firstName: contact.firstName || '',
    lastName: contact.lastName || '',
    // A JSON boolean lets Bubble initialize this parameter as a Yes/No field.
    receiveNews: contact.receiveNews === true,
    // "How did you hear about EqualReach?" — only asked on the website signup,
    // so existing-user submissions simply omit both fields.
    ...(contact.heardAboutUs
      ? {
          heardAboutUs: contact.heardAboutUs,
          heardAboutUsDetail: contact.heardAboutUsDetail || '',
        }
      : {}),
    // Sent top-level, deliberately NOT inside `draft`: drafts are persisted to
    // our own history store and echoed back to the browser, and a credential
    // must not ride along into either.
    password: contact.password || '',
    draft: {
      ...d,
      orgProfile,
      // Enforced again at the boundary, not just in the form: whatever the
      // model or a stored draft supplied, only predefined categories leave the
      // browser. A category the user could not have selected must never reach
      // the EqualReach app.
      categories: (d.categories || []).filter((c) => CATEGORIES.includes(c)),
      levelOfExperience: toOption(d.levelOfExperience, EXPERIENCE_MAP),
      scope: {
        ...scope,
        complexity: toOption(scope.complexity, COMPLEXITY_MAP),
        startDate: parseFuzzyDate(scope.startDate),
        completionDate: parseFuzzyDate(scope.completionDate),
      },
      budget: {
        ...budget,
        pricingType: toOption(budget.pricingType, PRICING_MAP),
        currency: budget.currency ? String(budget.currency).toLowerCase() : null,
        estimatedCostFrom: parseCost(budget.estimatedCostFrom),
        estimatedCostTo: parseCost(budget.estimatedCostTo),
      },
    },
  }
}

// `keepalive` caps the body at 64 KiB. A draft is a few KB, so this is headroom
// rather than a real limit — but exceeding it makes fetch reject outright, so
// fall back to a normal request rather than losing the submission entirely.
const KEEPALIVE_MAX_BYTES = 64 * 1024

// The two ways a signup can end, as far as the redirect is concerned.
export const SIGNUP_DUPLICATE = 'duplicate' // account exists -> send to login
export const SIGNUP_PROCEED = 'proceed'     // everything else -> send to redirect

// How long we are willing to wait to learn whether the email was a duplicate.
// The workflow is slow (a bare 404 from that app measured ~4s), so this is a
// ceiling, not an expected wait: past it we stop listening and let them
// through. We never abort the request itself — see below.
const DUPLICATE_CHECK_TIMEOUT_MS = 8000

// Bubble nests workflow errors as { statusCode, body: { status, message } },
// so the message is NOT at the top level. Read both shapes.
function errorMessageOf(data) {
  return String(data?.body?.message || data?.message || data?.error || '')
}

// Duplicate-email detection is phrase-matched because the workflow reports it
// as a plain message, not a distinguishable code. Kept deliberately broad —
// Bubble's signup action has worded this several ways across versions. If the
// workflow is ever changed to return a machine-readable flag, prefer that.
function isDuplicateEmail(data) {
  const msg = errorMessageOf(data).toLowerCase()
  if (!msg) return false
  return (
    /already\s+(in\s+use|used|exists|taken|registered|have)/.test(msg) ||
    /(email|account|user)\s+.*already/.test(msg) ||
    /duplicate/.test(msg) ||
    /not\s+unique/.test(msg)
  )
}

function after(ms, value) {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms))
}

// --- Post-signup login ------------------------------------------------------
// After the account exists, we log the user in and let the web app tell us
// where to send them: this workflow answers with the destination URL, already
// carrying whatever session it wants to hand over. We never construct that URL
// ourselves.
const LOGIN_WORKFLOW_URL =
  bubbleWorkflowUrl('/log-in')

const EXISTING_USER_LOGIN_URL =
  bubbleWorkflowUrl('/log-in')

// Same ceiling as the duplicate check. Past it we stop waiting and fall back to
// the plain redirect — the account and draft already exist by then, so the
// worst case is the user signing in by hand, not losing their work.
const LOGIN_TIMEOUT_MS = 8000

// Only absolute http(s) URLs are accepted as a destination. This is what stops
// a malformed or hostile value ("javascript:…") from being handed to the
// browser as a navigation target. The host is deliberately NOT restricted —
// the web app is free to point at whatever domain it likes.
function asHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

// The workflow answers:
//   { status: "success",
//     response: { redirect_link, token, user_id, expires } }
// `redirect_link` is a one-shot /api/1.1/login-link?key=… URL that establishes
// the session and forwards into the app, so we hand the browser that and let
// the web app decide where the user ends up.
//
// The alternate keys and the URL-shaped scan below are belt-and-braces: if the
// workflow is ever reworded, the redirect keeps working instead of silently
// falling back to the signed-out page.
function extractRedirect(data) {
  const fields = { ...(data || {}), ...(data?.response || {}) }
  const named = ['redirect_link', 'redirect', 'redirect_url', 'redirectUrl', 'url', 'link', 'login_url']
  for (const key of named) {
    const url = asHttpUrl(fields[key])
    if (url) return url
  }
  for (const value of Object.values(fields)) {
    const url = asHttpUrl(value)
    if (url) return url
  }
  return null
}

// Bubble reports a bad login as HTTP 400 with reason INVALID_LOGIN_CREDENTIALS.
// Here that CANNOT mean a wrong password: we are logging in with the exact
// credentials the create-user webhook was just given. It can only mean the
// account does not exist yet — the webhook creates it as its first action, but
// we may still have got there first. So this is a "not ready" signal to wait
// on, not a rejection, and it is the one error worth retrying.
function isAccountNotReady(status, data) {
  return status === 400 && String(data?.reason || '') === 'INVALID_LOGIN_CREDENTIALS'
}

// Backoff between attempts, in ms. Short at first because the account is
// created as the webhook's FIRST action and should appear almost immediately,
// then widening so a genuinely slow workflow still gets caught without
// hammering the endpoint. Six attempts spread over ~11s.
const LOGIN_RETRY_DELAYS_MS = [700, 1200, 2000, 3000, 4000]

// Hard ceiling on the whole sequence, retries included. Past this we stop and
// use the fallback redirect: the account and the draft are already saved, so
// waiting longer only keeps the user staring at the success screen.
const LOGIN_TOTAL_DEADLINE_MS = 15000

// Logs the freshly created user in and returns where to send them. Null on any
// failure — no throw, because the caller always has a usable fallback and a
// login hiccup must not strand someone whose account was just created.
//
// The only expected failure is losing the race with the create-user webhook,
// which reports as "account not ready" — so that is retried on a backoff until
// the account appears or the deadline passes. Every other outcome (a timeout,
// a refused login, a malformed answer) stops immediately: none of them get
// better by asking again.
export async function fetchLoginRedirect(
  email,
  password,
  { drafterSource = 'website' } = {},
) {
  const deadline = Date.now() + LOGIN_TOTAL_DEADLINE_MS
  const workflowUrl = LOGIN_WORKFLOW_URL

  for (let attempt = 0; ; attempt++) {
    const { url, retryable } = await loginAttempt(email, password, workflowUrl)
    if (url) {
      if (attempt > 0) console.info(`[login] account ready after ${attempt + 1} attempts`)
      return url
    }
    if (!retryable) return null

    const delay = LOGIN_RETRY_DELAYS_MS[attempt]
    // Out of attempts, or the next wait would run past the ceiling.
    if (delay === undefined || Date.now() + delay >= deadline) {
      console.warn('[login] account still not ready — falling back to the plain redirect')
      return null
    }
    await after(delay)
  }
}

// Login waits for Bubble's one-shot navigation link before returning.
export async function loginWithCredentials(
  email,
  password,
  { drafterSource = 'website' } = {},
) {
  const workflowUrl = EXISTING_USER_LOGIN_URL
  const { url, retryable } = await loginAttempt(email, password, workflowUrl)
  if (url) return url
  throw new Error(
    retryable
      ? 'The email or password you entered is incorrect.'
      : 'Unable to log in right now. Please try again.',
  )
}

// One call. Returns { url } on success, or { retryable } explaining whether a
// second attempt is worth making.
async function loginAttempt(email, password, workflowUrl = LOGIN_WORKFLOW_URL) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), LOGIN_TIMEOUT_MS)
  try {
    const res = await fetch(workflowUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: controller.signal,
    })
    const data = await res.json().catch(() => ({}))

    if (!res.ok) {
      console.warn('[login] workflow returned', res.status, errorMessageOf(data))
      return { url: null, retryable: isAccountNotReady(res.status, data) }
    }
    // A 200 that is not a success is still a failure — Bubble can report a
    // refused login in the body rather than the status line.
    if (data?.status && data.status !== 'success') {
      console.warn('[login] workflow status:', data.status, errorMessageOf(data))
      return { url: null, retryable: false }
    }

    const url = extractRedirect(data)
    if (!url) {
      // Logged without the token/user_id, which do not belong in a console.
      console.warn('[login] no redirect URL in response; keys were', Object.keys(data?.response || data || {}))
    }
    return { url, retryable: false }
  } catch (err) {
    const timedOut = err?.name === 'AbortError'
    console.warn('[login] request failed:', timedOut ? 'timed out' : err)
    return { url: null, retryable: false }
  } finally {
    clearTimeout(timer)
  }
}

// Dispatches the signup and reports back ONLY whether the email was already
// taken. Returns synchronously with the token plus an `outcome` promise the
// caller awaits just long enough to pick a destination.
//
// Everything that is not a confirmed duplicate resolves to SIGNUP_PROCEED —
// a network failure, an edge timeout, an unrelated workflow error. This is
// deliberate: the duplicate check is the only gate, so anything ambiguous
// lets the user through rather than stranding them on a login page for an
// account that may not exist.
//
// `keepalive` matters here: on the timeout path we redirect while the request
// is still in flight, and without it the browser may cancel it on navigation.
export function submitDraftSignup(
  email,
  draft,
  contact = {},
  { drafterSource = 'website' } = {},
) {
  const aiDrafterToken = generateDrafterToken()
  const body = JSON.stringify(buildSubmissionPayload(email, draft, contact, aiDrafterToken))
  const workflowUrl = CREATE_USER_AND_DRAFT_URL

  const request = fetch(workflowUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: new Blob([body]).size <= KEEPALIVE_MAX_BYTES,
  })
    .then(async (res) => {
      if (res.ok) return { outcome: SIGNUP_PROCEED, accepted: true }
      const data = await res.json().catch(() => ({}))
      return isDuplicateEmail(data)
        ? { outcome: SIGNUP_DUPLICATE, accepted: false }
        : { outcome: SIGNUP_PROCEED, accepted: false }
    })
    .catch(() => ({ outcome: SIGNUP_PROCEED, accepted: false }))

  // Race rather than abort: letting the timer win stops us WAITING, but the
  // request keeps running so a slow workflow still creates the account.
  const outcome = Promise.race([
    request,
    after(DUPLICATE_CHECK_TIMEOUT_MS, { outcome: SIGNUP_PROCEED, accepted: false }),
  ])

  // The token is still sent to the workflow in the payload, but the caller has
  // no use for it now that the redirect carries no query string.
  return { outcome, submission: request.then((result) => result.accepted) }
}

// Existing users submit the same normalized payload as sign-up, but to the
// workflow that initializes a draft for an account that already exists.
export async function submitDraftLogin(
  email,
  draft,
  contact = {},
  { bubbleEmbed = false, drafterSource = 'website' } = {},
) {
  const aiDrafterToken = contact.aiDrafterToken || generateDrafterToken()
  const payload = buildSubmissionPayload(email, draft, contact, aiDrafterToken)
  let workflowUrl = EXISTING_USER_DRAFT_URL

  if (bubbleEmbed) {
    const userId = String(contact.userId || '').trim()
    if (!userId) throw new Error('The signed-in Bubble user ID is missing.')
    workflowUrl = BUBBLE_EMBED_DRAFT_URL
    // Bubble resolves the existing user from top-level `u` in the payload.
    // Existing users do not send authentication fields through this workflow.
    delete payload.email
    delete payload.password
  }

  const body = JSON.stringify(payload)
  const res = await fetch(workflowUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: new Blob([body]).size <= KEEPALIVE_MAX_BYTES,
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(errorMessageOf(data) || `Unable to submit the project (${res.status}).`)
  }
}

export async function checkHealth() {
  try {
    const res = await fetch('/api/health')
    return await res.json()
  } catch {
    return { ok: false, keyConfigured: false }
  }
}

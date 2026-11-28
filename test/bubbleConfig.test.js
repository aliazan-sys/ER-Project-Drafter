import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BUBBLE_APP_ENV,
  BUBBLE_APP_ENVIRONMENTS,
  BUBBLE_WORKFLOW_ENVIRONMENTS,
  bubbleAppUrl,
  bubbleProjectRequestUrl,
  bubbleAppBaseForBranch,
  bubbleBranchOverridesAllowed,
  branchFromBubbleHome,
  normalizeBubbleBranch,
  readBubbleBranch,
  resolveServerWorkflowBaseUrl,
  websiteDrafterUrl,
  bubbleWorkflowUrl,
  resolveBubbleAppBaseUrl,
  resolveBubbleWorkflowBaseUrl,
} from '../src/lib/bubbleConfig.js'

test('defaults builds to the live Bubble environment', () => {
  assert.equal(BUBBLE_APP_ENV, 'live')
})

test('resolves live and development Bubble app branches', () => {
  assert.equal(resolveBubbleAppBaseUrl('live'), 'https://app.equalreach.io')
  assert.equal(
    resolveBubbleAppBaseUrl('development'),
    'https://app.equalreach.io/version-83k77',
  )
  assert.equal(resolveBubbleAppBaseUrl('unknown'), BUBBLE_APP_ENVIRONMENTS.live)
})

test('resolves live and development Bubble workflow API bases', () => {
  assert.equal(
    resolveBubbleWorkflowBaseUrl('live'),
    'https://admin-83903.bubbleapps.io/api/1.1/wf',
  )
  assert.equal(
    resolveBubbleWorkflowBaseUrl('development'),
    'https://admin-83903.bubbleapps.io/version-83k77/api/1.1/wf',
  )
  assert.equal(
    resolveBubbleWorkflowBaseUrl('unknown'),
    BUBBLE_WORKFLOW_ENVIRONMENTS.live,
  )
})

test('builds Bubble navigation URLs from the selected base', () => {
  assert.equal(
    bubbleAppUrl('/client/proposals', BUBBLE_APP_ENVIRONMENTS.development),
    'https://app.equalreach.io/version-83k77/client/proposals',
  )
})

test('builds the project-request URL from the selected base', () => {
  assert.equal(
    bubbleProjectRequestUrl('1700000000000x123', BUBBLE_APP_ENVIRONMENTS.development),
    'https://app.equalreach.io/version-83k77/client/project-request/1700000000000x123',
  )
  assert.equal(
    bubbleProjectRequestUrl('1700000000000x123', bubbleAppBaseForBranch('version-test')),
    'https://app.equalreach.io/version-test/client/project-request/1700000000000x123',
  )
})

test('accepts only Bubble development branch names', () => {
  assert.equal(normalizeBubbleBranch('version-83k77'), 'version-83k77')
  assert.equal(normalizeBubbleBranch('Version-Test'), 'version-test')
  assert.equal(normalizeBubbleBranch('test'), 'version-test')
  for (const bad of ['', 'live', 'version-', 'version-a/b', '../evil', 'https://evil.com', 'version-x?y']) {
    assert.equal(normalizeBubbleBranch(bad), '', bad)
  }
})

test("reads the branch from Bubble's Website home URL, only for Bubble hosts", () => {
  assert.equal(branchFromBubbleHome('https://app.equalreach.io/version-83k77/'), 'version-83k77')
  assert.equal(branchFromBubbleHome('https://admin-83903.bubbleapps.io/version-test/'), 'version-test')
  assert.equal(branchFromBubbleHome('https://app.equalreach.io/'), '')
  assert.equal(branchFromBubbleHome('https://evil.example/version-83k77/'), '')
  assert.equal(branchFromBubbleHome('http://app.equalreach.io/version-83k77/'), '')
  assert.equal(branchFromBubbleHome('not a url'), '')
})

test('remembers the branch for the tab so iframe reloads keep it', () => {
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  assert.equal(readBubbleBranch('?bubble_home=https%3A%2F%2Fapp.equalreach.io%2Fversion-abc12%2F', storage), 'version-abc12')
  assert.equal(readBubbleBranch('?conversation_id=x', storage), 'version-abc12')
  assert.equal(readBubbleBranch('?bv=version-83k77', storage), 'version-83k77')
  assert.equal(readBubbleBranch('?bv=nope', null), '')
})

test('server honours the branch only on a development deployment', () => {
  assert.equal(
    resolveServerWorkflowBaseUrl('development', 'version-test'),
    'https://admin-83903.bubbleapps.io/version-test/api/1.1/wf',
  )
  assert.equal(resolveServerWorkflowBaseUrl('development', ''), BUBBLE_WORKFLOW_ENVIRONMENTS.development)
  assert.equal(resolveServerWorkflowBaseUrl('development', '../x'), BUBBLE_WORKFLOW_ENVIRONMENTS.development)
  assert.equal(resolveServerWorkflowBaseUrl('live', 'version-test'), BUBBLE_WORKFLOW_ENVIRONMENTS.live)
  assert.equal(bubbleBranchOverridesAllowed('live'), false)
})

test('builds workflow URLs from the selected Bubble environment', () => {
  assert.equal(
    bubbleWorkflowUrl(
      '/webhook-draft-project_internal',
      BUBBLE_WORKFLOW_ENVIRONMENTS.development,
    ),
    'https://admin-83903.bubbleapps.io/version-83k77/api/1.1/wf/webhook-draft-project_internal',
  )
})

test('hands the Marketplace drafter off to the website drafter for the same branch', () => {
  assert.equal(
    websiteDrafterUrl('development', 'version-test').toString(),
    'https://equalreach.webflow.io/project-drafter-equalreach?bv=version-test',
  )
  assert.equal(
    websiteDrafterUrl('development', '').toString(),
    'https://equalreach.webflow.io/project-drafter-equalreach',
  )
  assert.equal(
    websiteDrafterUrl('live', 'version-test').toString(),
    'https://www.equalreach.io/project-drafter-equalreach',
  )
})

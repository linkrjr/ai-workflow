// The agent teams pane in plugins/ai-workflow/hooks/register.tsx is the reference: these tests
// pin this copy of its prices, cost math, secret mask and tool-call text to the same outputs.
import { assert, test } from 'orca/testing'
import {
  costLine,
  costOf,
  describeCall,
  formatDuration,
  formatTokens,
  mask,
  shortName,
  tokenLine
} from './format'

test('shortName reads "claude-opus-5-5[1m]", "Opus 5.5" and dated ids alike', () => {
  assert.equal(shortName('claude-opus-5-5[1m]'), 'OPUS 5.5')
  assert.equal(shortName('Opus 5.5'), 'OPUS 5.5')
  assert.equal(shortName('claude-sonnet-5-5'), 'SONNET 5.5')
  assert.equal(shortName('claude-haiku-4-5-20251001'), 'HAIKU 4.5')
  assert.equal(shortName('claude-fable-5-1'), 'FABLE 5.1')
  assert.equal(shortName('some-local-model'), 'SOME LOCAL MODEL')
})

test('AC13: cost uses the pane price table, cache write at 1.25x input', () => {
  // $ per 1M: [input, output, cache read]; tokens are [in, out, cache read, cache write]
  assert.equal(costOf([1_000_000, 0, 0, 0], 'SONNET 5.5'), 2)
  assert.equal(costOf([0, 1_000_000, 0, 0], 'SONNET 5.5'), 10)
  assert.equal(costOf([0, 0, 1_000_000, 0], 'SONNET 5.5'), 0.2)
  assert.equal(costOf([0, 0, 0, 1_000_000], 'SONNET 5.5'), 2.5)
  assert.equal(costOf([1_000_000, 1_000_000, 0, 0], 'OPUS 5.5'), 24)
  assert.equal(costOf([1_000_000, 1_000_000, 0, 0], 'OPUS 4.8'), 30)
  assert.equal(costOf([1_000_000, 1_000_000, 0, 0], 'HAIKU 4.5'), 6)
  assert.equal(costOf([1_000_000, 1_000_000, 0, 0], 'FABLE 5'), 60)
})

test('AC13: a model missing from the table costs $0', () => {
  assert.equal(costOf([5_000_000, 5_000_000, 5_000_000, 5_000_000], 'SOME LOCAL MODEL'), 0)
  assert.equal(costLine([1000, 1000, 0, 0], 'SOME LOCAL MODEL'), '$0.0000 (1.0k×$0/M + 1.0k×$0/M)')
})

test('cost and token lines read as the pane writes them', () => {
  assert.equal(costLine([1000, 1000, 0, 0], 'SONNET 5.5'), '$0.0120 (1.0k×$2/M + 1.0k×$10/M)')
  assert.equal(costLine([0, 0, 0, 0], 'SONNET 5.5'), '$0.0000')
  assert.equal(tokenLine([1000, 1000, 0, 0]), '2.0k (1.0k in / 1.0k out)')
  assert.equal(tokenLine([0, 0, 0, 0]), '0')
  assert.equal(tokenLine([5, 0, 1_500_000, 2000]), '1.5M (5 in / 1.5M cache read / 2.0k cache write)')
})

test('formatTokens and formatDuration', () => {
  assert.equal(formatTokens(999), '999')
  assert.equal(formatTokens(96_000), '96.0k')
  assert.equal(formatTokens(2_400_000), '2.4M')
  assert.equal(formatDuration(0), '0s')
  assert.equal(formatDuration(12_400), '12s')
  assert.equal(formatDuration(61_000), '1m01s')
  assert.equal(formatDuration(3_725_000), '1h02m')
})

test('AC16: values of KEY, TOKEN, SECRET, PASSWORD and SESSION variables become •••', () => {
  assert.equal(mask('API_KEY=abc123 npm test'), 'API_KEY=••• npm test')
  assert.equal(mask('GITHUB_TOKEN=ghp_x gh pr list'), 'GITHUB_TOKEN=••• gh pr list')
  assert.equal(mask('CLIENT_SECRET=s3 DB_PASSWORD=p4 SESSION_ID=9 run'), 'CLIENT_SECRET=••• DB_PASSWORD=••• SESSION_ID=••• run')
  assert.equal(mask('api_key=lower'), 'api_key=•••')
  assert.equal(mask('NODE_ENV=production npm start'), 'NODE_ENV=production npm start')
})

test('describeCall names the tool and what it works on, as the pane does', () => {
  assert.equal(describeCall('Bash', { command: 'npm test' }), 'Bash → npm test')
  assert.equal(describeCall('Edit', { file_path: '/repo/todo-app/app.js' }), 'Edit → todo-app/app.js')
  assert.equal(describeCall('Edit', { file_path: 'C:\\repo\\todo-app\\app.js' }), 'Edit → todo-app/app.js')
  assert.equal(describeCall('Grep', { pattern: 'foo.*bar' }), 'Grep → foo.*bar')
  assert.equal(describeCall('WebFetch', { url: 'https://example.com/x' }), 'WebFetch → https://example.com/x')
  assert.equal(describeCall('Agent', { description: 'Review the diff' }), 'Agent → Review the diff')
  assert.equal(describeCall('TaskList', {}), 'TaskList')
  assert.equal(describeCall('Bash', { command: 42 }), 'Bash')
})

test('AC16: describeCall masks secrets in the command', () => {
  assert.equal(describeCall('Bash', { command: 'AWS_SECRET_KEY=zzz aws s3 ls' }), 'Bash → AWS_SECRET_KEY=••• aws s3 ls')
})

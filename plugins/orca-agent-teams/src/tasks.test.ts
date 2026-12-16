import { assert, test } from 'orca/testing'
import { engineerOf, plannedByEngineer, tasksDone } from './tasks'
import { feed, newTranscript } from './transcript'

let n = 0
const call = (t: ReturnType<typeof newTranscript>, tool: string, input: Record<string, unknown>, result?: { isError: boolean }) => {
  const id = `c${n++}`
  feed(t, {
    type: 'assistant',
    timestamp: '2026-01-01T00:00:00Z',
    message: { id: `m${id}`, model: 'claude-opus-5-5', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name: tool, input }], usage: {} }
  })
  if (result) {
    feed(t, {
      type: 'user',
      timestamp: '2026-01-01T00:00:01Z',
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'x', is_error: result.isError }] }
    })
  }
}

test('engineerOf reads the "Engineer: <name>" line of a task description', () => {
  assert.equal(engineerOf('Build the panel.\nEngineer: eng\nChecks: bun test'), 'eng')
  assert.equal(engineerOf('Engineer:   backend-1  trailing'), 'backend-1')
  assert.equal(engineerOf('No owner here'), undefined)
  assert.equal(engineerOf('Not an Engineer: line start'), undefined)
  assert.equal(engineerOf(42), undefined)
})

test('AC18: planned counts the lead\'s TaskCreate calls naming each engineer', () => {
  const lead = newTranscript()
  call(lead, 'TaskCreate', { subject: 'T1', description: 'Engineer: eng\nbuild' }, { isError: false })
  call(lead, 'TaskCreate', { subject: 'T2', description: 'Engineer: eng\nbuild' }, { isError: false })
  call(lead, 'TaskCreate', { subject: 'T3', description: 'Engineer: other' }, { isError: false })
  call(lead, 'TaskCreate', { subject: 'Review', description: 'no engineer' }, { isError: false })
  assert.deepEqual(plannedByEngineer(lead), { eng: 2, other: 1 })
})

test('AC18: a refused TaskCreate does not count as planned', () => {
  const lead = newTranscript()
  call(lead, 'TaskCreate', { subject: 'T1', description: 'Engineer: eng' }, { isError: true })
  call(lead, 'TaskCreate', { subject: 'T2', description: 'Engineer: eng' }, { isError: false })
  assert.deepEqual(plannedByEngineer(lead), { eng: 1 })
})

test('AC18: done counts the engineer\'s distinct tasks marked completed', () => {
  const t = newTranscript()
  call(t, 'TaskUpdate', { taskId: '1', status: 'in_progress' }, { isError: false })
  call(t, 'TaskUpdate', { taskId: '1', status: 'completed' }, { isError: false })
  call(t, 'TaskUpdate', { taskId: '1', status: 'completed' }, { isError: false })
  call(t, 'TaskUpdate', { taskId: '2', status: 'completed' }, { isError: false })
  assert.equal(tasksDone(t), 2)
})

test('AC18: a completion the task gate refused does not count', () => {
  const t = newTranscript()
  call(t, 'TaskUpdate', { taskId: '1', status: 'completed' }, { isError: true })
  call(t, 'TaskUpdate', { taskId: '2', status: 'completed' }) // no result yet
  assert.equal(tasksDone(t), 0)
})

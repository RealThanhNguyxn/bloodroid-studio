// Read Android Studio's own index diagnostics after an Orbit trial.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')

function secondsSince(value, wallMs) {
  // Date.parse truncates ISO timestamps to milliseconds.
  const fraction = value.match(/\.\d{3}(\d+)Z$/)?.[1] || '0'
  return (Date.parse(value) - wallMs + Number('0.'+fraction)) / 1000
}

function indexing(records, wallMs) {
  const activities = []
  for (const record of records) {
    const { times, projectName } = record.projectIndexingActivityHistory
    const start = secondsSince(times.updatingStart,wallMs)
    if (start < 0 || projectName !== 'Orbit') continue
    const end = secondsSince(times.updatingEnd,wallMs)
    assert.ok(!times.isCancelled && end >= start, 'Incomplete index activity')
    activities.push({type:record.type, start, end})
  }
  assert.ok(activities.length,'No Orbit activities for this launch')
  const complete = Math.max(...activities.map(a=>a.end))
  return { activities, index:complete-Math.min(...activities.map(a=>a.start)), complete }
}

if (require.main === module) {
  const [, , folder, epochMs] = process.argv
  assert.ok(folder && Number(epochMs)>0, 'node perf/studio.cjs indexing-diagnostic/orbit.ID launch-epoch-ms')
  const records = fs.readdirSync(folder).filter(name=>/^diagnostic-.*\.json$/.test(name))
    .map(name=>JSON.parse(fs.readFileSync(join(folder,name))))
  console.log(JSON.stringify(indexing(records,Number(epochMs)),null,2))
}
module.exports = { indexing }

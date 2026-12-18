import { parseArgs } from "node:util"
import { listItems, needsAgent, now, readItem, updateItem } from "../lib/store.mjs"

const STATUSES = ["open", "working", "needs-reply", "in-review", "done"]
const POLL_MS = 30000

const [command, ...rest] = process.argv.slice(2)

const print = (value) => console.info(JSON.stringify(value, null, 2))

async function pending() {
  print((await listItems()).filter(needsAgent).reverse())
}

async function watch() {
  const seen = new Set()
  for (;;) {
    try {
      for (const item of (await listItems()).filter(needsAgent).reverse()) {
        const key = `${item.id}:${item.messages.length}`
        if (seen.has(key)) continue
        seen.add(key)
        const last = item.messages.at(-1).text.replace(/\s+/g, " ").slice(0, 140)
        console.info(`feedback ${item.id} on ${item.page}: ${last}`)
      }
    } catch (error) {
      console.info(`feedback watch error: ${error.message}`)
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
}

async function show(id) {
  const current = await readItem(id)
  if (!current) throw new Error(`no feedback item ${id}`)
  print(current.item)
}

async function update(id, args) {
  const { values } = parseArgs({
    args,
    options: { status: { type: "string" }, pr: { type: "string" }, message: { type: "string" } },
  })
  if (values.status && !STATUSES.includes(values.status)) {
    throw new Error(`status must be one of ${STATUSES.join(", ")}`)
  }
  const item = await updateItem(
    id,
    (item) => ({
      ...item,
      ...(values.status ? { status: values.status } : {}),
      ...(values.pr ? { pr: values.pr } : {}),
      messages: values.message
        ? [...item.messages, { from: "agent", author: "agent", at: now(), text: values.message }]
        : item.messages,
    }),
    [values.status, values.message].filter(Boolean).join(" - ") || "update"
  )
  print({ id: item.id, status: item.status, pr: item.pr })
}

const commands = {
  pending: () => pending(),
  watch: () => watch(),
  show: () => show(rest[0]),
  update: () => update(rest[0], rest.slice(1)),
}

const run = commands[command]
if (!run) {
  console.error("usage: node agent/feedback.mjs pending | watch | show <id> | update <id> [--status s] [--pr url] [--message text]")
  process.exit(1)
}
run().catch((error) => {
  console.error(error.message)
  process.exit(1)
})

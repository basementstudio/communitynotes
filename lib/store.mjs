import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"

export const REPOSITORY = "basementstudio/communitynotes"
export const BRANCH = "guide-feedback"
const ITEMS_DIR = "items"

const githubToken =
  process.env.GITHUB_TOKEN ??
  execFileSync("gh", ["auth", "token"], { encoding: "utf8" }).trim()

export async function github(path, init = {}) {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${githubToken}`,
      "user-agent": "guide-feedback",
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
  })
  const body = await response.text()
  return { status: response.status, json: body ? JSON.parse(body) : null }
}

export async function viewerLogin() {
  return (await github("/user")).json?.login ?? "reviewer"
}

export async function listItems() {
  const [owner, name] = REPOSITORY.split("/")
  const query = `query($owner:String!,$name:String!,$expr:String!){repository(owner:$owner,name:$name){object(expression:$expr){... on Tree{entries{name object{... on Blob{text}}}}}}}`
  const { json } = await github("/graphql", {
    method: "POST",
    body: JSON.stringify({ query, variables: { owner, name, expr: `${BRANCH}:${ITEMS_DIR}` } }),
  })
  if (json?.errors) throw new Error(json.errors.map((error) => error.message).join("; "))
  const entries = json?.data?.repository?.object?.entries ?? []
  return entries
    .filter((entry) => entry.name.endsWith(".json") && entry.object?.text)
    .map((entry) => JSON.parse(entry.object.text))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

const itemPath = (id) => `/repos/${REPOSITORY}/contents/${ITEMS_DIR}/${id}.json`

export async function readItem(id) {
  const { status, json } = await github(`${itemPath(id)}?ref=${BRANCH}`)
  if (status !== 200) return null
  return {
    sha: json.sha,
    item: JSON.parse(Buffer.from(json.content, "base64").toString("utf8")),
  }
}

async function writeItem(item, sha, message) {
  return github(itemPath(item.id), {
    method: "PUT",
    body: JSON.stringify({
      message,
      branch: BRANCH,
      content: Buffer.from(`${JSON.stringify(item, null, 2)}\n`).toString("base64"),
      ...(sha ? { sha } : {}),
    }),
  })
}

export const now = () => new Date().toISOString()
const firstLine = (text) => text.split("\n")[0].slice(0, 60)

function newId() {
  const stamp = now().replace(/[-:]/g, "").replace("T", "-").slice(0, 15)
  return `${stamp}-${randomBytes(2).toString("hex")}`
}

export function sourceFileFor(page) {
  const match = /^\/[a-z]{2}(?:-[a-z]+)?\/guide\/?(.*)$/.exec(page)
  if (!match) return null
  const rest = match[1].replace(/\/$/, "")
  return rest ? `documentation/${rest}.md` : "documentation/index.md"
}

export async function createItem({ text, page, heading, quote, author }) {
  const item = {
    id: newId(),
    status: "open",
    page,
    source: sourceFileFor(page),
    heading: heading || null,
    quote: quote || null,
    pr: null,
    createdAt: now(),
    updatedAt: now(),
    messages: [{ from: "user", author, at: now(), text }],
  }
  const result = await writeItem(item, null, `feedback: ${firstLine(text)}`)
  if (result.status !== 201) throw new Error(result.json?.message ?? `GitHub answered ${result.status}`)
  return item
}

export async function updateItem(id, change, summary) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await readItem(id)
    if (!current) throw new Error(`no feedback item ${id}`)
    const next = { ...change(current.item), updatedAt: now() }
    const result = await writeItem(next, current.sha, `feedback(${id}): ${firstLine(summary)}`)
    if (result.status === 200) return next
    if (result.status !== 409 && result.status !== 422) {
      throw new Error(result.json?.message ?? `GitHub answered ${result.status}`)
    }
  }
  throw new Error(`feedback item ${id} kept changing, try again`)
}

export const needsAgent = (item) =>
  item.status !== "done" && item.messages.at(-1)?.from === "user"

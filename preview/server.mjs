import { readFileSync } from "node:fs"
import http from "node:http"
import https from "node:https"
import net from "node:net"
import { BRANCH, REPOSITORY, createItem, listItems, now, updateItem, viewerLogin } from "../lib/store.mjs"

const UI_PREFIX = "/__feedback"
const PORT = Number(process.env.PORT ?? 4400)
const UPSTREAM = new URL(process.env.GUIDE_UPSTREAM ?? "http://localhost:3000")
const START_PATH = process.env.GUIDE_START_PATH ?? "/en/guide/about/introduction"
const APP_HTML = readFileSync(new URL("./app.html", import.meta.url), "utf8")

const viewer = await viewerLogin()

async function readJson(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")
}

function send(response, status, body) {
  response.writeHead(status, { "content-type": "application/json" })
  response.end(JSON.stringify(body))
}

const text = (input) => String(input.text ?? "").trim()

async function handleApi(request, response, path) {
  if (path === "/api/items" && request.method === "GET") {
    return send(response, 200, { viewer, items: await listItems() })
  }
  if (path === "/api/items" && request.method === "POST") {
    const input = await readJson(request)
    if (!text(input)) return send(response, 400, { error: "empty message" })
    const item = await createItem({
      text: text(input),
      page: String(input.page ?? ""),
      heading: input.heading ? String(input.heading) : null,
      quote: input.quote ? String(input.quote) : null,
      author: viewer,
    })
    return send(response, 201, item)
  }
  const action = /^\/api\/items\/([\w-]+)\/(reply|resolve|reopen)$/.exec(path)
  if (action && request.method === "POST") {
    const [, id, verb] = action
    const message = text(await readJson(request))
    if (verb === "reply" && !message) return send(response, 400, { error: "empty message" })
    const item = await updateItem(
      id,
      (item) => ({
        ...item,
        status: verb === "resolve" ? "done" : "open",
        messages: message
          ? [...item.messages, { from: "user", author: viewer, at: now(), text: message }]
          : item.messages,
      }),
      [verb, message].filter(Boolean).join(" - ")
    )
    return send(response, 200, item)
  }
  return send(response, 404, { error: "not found" })
}

function upstreamHeaders(headers) {
  const next = { ...headers, host: UPSTREAM.host }
  for (const name of ["origin", "referer"]) {
    if (next[name]) {
      const original = new URL(next[name])
      next[name] = `${UPSTREAM.origin}${original.pathname}${original.search}`
    }
  }
  return next
}

function proxy(request, response) {
  const target = new URL(request.url, UPSTREAM)
  const transport = target.protocol === "https:" ? https : http
  const upstreamRequest = transport.request(
    target,
    { method: request.method, headers: upstreamHeaders(request.headers) },
    (upstream) => {
      const headers = { ...upstream.headers }
      if (headers.location?.startsWith(UPSTREAM.origin)) {
        headers.location = headers.location.slice(UPSTREAM.origin.length) || "/"
      }
      delete headers["x-frame-options"]
      delete headers["content-security-policy"]
      response.writeHead(upstream.statusCode ?? 502, headers)
      upstream.pipe(response)
    }
  )
  upstreamRequest.on("error", (error) => {
    response.writeHead(502, { "content-type": "text/plain" })
    response.end(`Guide upstream ${UPSTREAM.origin} is not answering: ${error.message}`)
  })
  request.pipe(upstreamRequest)
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, "http://preview")
  if (url.pathname === "/" && !url.search) {
    response.writeHead(302, { location: `${UI_PREFIX}/` })
    return response.end()
  }
  if (!url.pathname.startsWith(UI_PREFIX)) return proxy(request, response)
  const path = url.pathname.slice(UI_PREFIX.length) || "/"
  if (path === "/") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" })
    return response.end(APP_HTML.replace("__START_PATH__", JSON.stringify(START_PATH)))
  }
  try {
    await handleApi(request, response, path)
  } catch (error) {
    send(response, 500, { error: error.message })
  }
})

server.on("upgrade", (request, socket, head) => {
  const upstream = net.connect(Number(UPSTREAM.port || 80), UPSTREAM.hostname, () => {
    const headers = upstreamHeaders(request.headers)
    const lines = Object.entries(headers).map(([name, value]) => `${name}: ${value}`)
    upstream.write(`${request.method} ${request.url} HTTP/1.1\r\n${lines.join("\r\n")}\r\n\r\n`)
    upstream.write(head)
    socket.pipe(upstream).pipe(socket)
  })
  upstream.on("error", () => socket.destroy())
  socket.on("error", () => upstream.destroy())
})

server.listen(PORT, () => {
  console.info(`Guide feedback preview: http://localhost:${PORT}${UI_PREFIX}/`)
  console.info(`Guide from ${UPSTREAM.origin}, feedback to ${REPOSITORY}@${BRANCH} as ${viewer}`)
})

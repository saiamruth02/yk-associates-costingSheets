// Serve the staff sign-in and the offline estimator preview on this computer.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const files = new Map([
  ["/","index.html"], ["/index.html","index.html"],
  ...["app.js","cloud-workspace.js","cloud-config.js","costing.js","expenses.js","excel.js","icons.js","styles.css","mark.svg","logo.png","air.svg",
    "review/YK-Estimate.html"].map(name => ["/"+name,name])
]);
const contentType = {".html":"text/html", ".css":"text/css", ".js":"application/javascript", ".svg":"image/svg+xml", ".png":"image/png"};
const url = process.env.YK_SUPABASE_URL?.trim().replace(/\/$/, "");
const publishableKey = process.env.YK_SUPABASE_PUBLISHABLE_KEY?.trim();
const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url || "") && /^sb_publishable_[a-zA-Z0-9_-]+$/.test(publishableKey || "");
const port = Number(process.env.YK_LOCAL_PORT ?? 4173);

const server = http.createServer((request,response) => {
  const filename = files.get(request.url.split("?",1)[0]);
  if (!filename) return response.writeHead(404).end();
  if (request.method !== "GET" && request.method !== "HEAD") return response.writeHead(405,{Allow:"GET, HEAD"}).end();
  const headers = {"Content-Type":contentType[path.extname(filename)],"Cache-Control":"no-store"};
  const send = content => response.writeHead(200,headers).end(request.method === "HEAD" ? undefined : content);
  if (filename === "cloud-config.js" && configured) return send(`globalThis.YKStaffConfig = ${JSON.stringify({url,publishableKey})};\n`);
  fs.readFile(path.join(__dirname,filename),(error,content) => {
    if (error) response.writeHead(404).end();
    else send(content);
  });
});
server.listen(port,"127.0.0.1",() => {
  console.log(`Staff app: http://127.0.0.1:${server.address().port}/`);
  console.log(`Offline preview: http://127.0.0.1:${server.address().port}/review/YK-Estimate.html`);
  if (!configured) console.log("Supabase is not configured. The staff app will show the setup message on its sign-in page.");
});

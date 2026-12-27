// Build the signed-in site for Cloudflare Pages using the project's public connection settings.
const fs = require("node:fs");
const path = require("node:path");

const url = process.env.YK_SUPABASE_URL?.trim().replace(/\/$/, "");
const publishableKey = process.env.YK_SUPABASE_PUBLISHABLE_KEY?.trim();
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url || "") || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(publishableKey || "")) {
  console.error("Set YK_SUPABASE_URL and YK_SUPABASE_PUBLISHABLE_KEY with the Supabase project URL and publishable key.");
  process.exit(1);
}

const output = path.join(__dirname,"deploy","staff");
const assets = ["styles.css","costing.js","icons.js","excel.js","cloud-workspace.js","app.js","mark.svg","air.svg"];
const html = fs.readFileSync(path.join(__dirname,"index.html"),"utf8");

fs.mkdirSync(output,{recursive:true});
for (const asset of assets) fs.copyFileSync(path.join(__dirname,asset),path.join(output,asset));
fs.writeFileSync(path.join(output,"index.html"),html);
fs.writeFileSync(path.join(output,"cloud-config.js"),`globalThis.YKStaffConfig = ${JSON.stringify({url,publishableKey})};\n`);
fs.writeFileSync(path.join(output,"_headers"),"/*\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n");
console.log(`Ready to upload: ${output}`);

// Bundle the offline customer preview without a server, package manager or build dependencies.
const fs = require("node:fs");
const path = require("node:path");
const read = name => fs.readFileSync(path.join(__dirname,name), "utf8");
const svg = name => "data:image/svg+xml;base64,"+Buffer.from(read(name)).toString("base64");
const html = read("index.html")
  .replace(" data-staff", "")
  .replace("Sign in | YK Associates", "Cost Estimate | YK Associates")
  .replace(">Staff workspace<", ">Local workspace<")
  .replaceAll('="mark.svg"', '="'+svg("mark.svg")+'"')
  .replace('="logo.png"', '="data:image/png;base64,'+fs.readFileSync(path.join(__dirname,"logo.png")).toString("base64")+'"')
  .replace('<link rel="stylesheet" href="styles.css">', () => '<style>'+read("styles.css").replace('"air.svg"','"'+svg("air.svg")+'"')+'</style>')
  .replace(/\s*<script defer src="[^"]+"><\/script>/g, "")
  .replace("</body>", () => ["costing","expenses","icons","excel","app"].map(f=>"<script>\n"+read(f+".js")+"\n</script>").join("\n")+"\n</body>");
fs.mkdirSync(path.join(__dirname,"review"), {recursive:true});
fs.writeFileSync(path.join(__dirname,"review/YK-Estimate.html"),html);

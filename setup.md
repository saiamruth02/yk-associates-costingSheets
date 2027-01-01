# Run YK Associates locally

YK Associates is an HVAC costing app. Use it to build project estimates, maintain a material library, review material and installation totals, and export Excel workbooks.

## Start with the offline preview

1. Open the project folder in Finder or File Explorer.
2. Open [review/YK-Estimate.html](review/YK-Estimate.html) in your browser.
3. Select **Home → New project** to start fresh, or open the sample project to explore the app.

The preview runs without Node.js, a login, or a Supabase connection. It saves estimates in the current browser profile. Use the same browser and file location to reopen them. Clearing site data or using private browsing can make those records unavailable. Excel exports are separate files.

## Run from a local server

1. Install Node.js LTS if needed. Run `node --version` to check that it is available.
2. Open Terminal or PowerShell in the project folder, where `serve-local.cjs` is located. There are no npm dependencies to install.
3. If you changed the source files and want to refresh the bundled preview, run `node build-review.cjs`.
4. Start the server:

   ```bash
   node serve-local.cjs
   ```

5. Open [the local preview](http://127.0.0.1:4173/review/YK-Estimate.html). Keep the terminal open while using it, and press **Ctrl+C** to stop the server.

Browser data saved by opening the HTML file directly is separate from data saved at the local server address. Use the same address and port each time to find your records.

## Use the staff login on your computer

Use this option if you already have a configured Supabase workspace and an approved staff account. The app runs on your computer and reads and writes data in the connected Supabase workspace. For sample data or experiments, use the offline preview.

1. Get the Supabase project URL and publishable key from your workspace administrator. The publishable key starts with `sb_publishable_`. Use these sample values as placeholders and replace them with your workspace values.
2. Set both variables and start the server from the project folder.

   **macOS or Linux**

   ```bash
   export YK_SUPABASE_URL="https://your-project-ref.supabase.co"
   export YK_SUPABASE_PUBLISHABLE_KEY="sb_publishable_replace_me"
   node serve-local.cjs
   ```

   **Windows PowerShell**

   ```powershell
   $env:YK_SUPABASE_URL = "https://your-project-ref.supabase.co"
   $env:YK_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_replace_me"
   node serve-local.cjs
   ```

3. Open the [staff login](http://127.0.0.1:4173/) and sign in with your approved username and password.

See the [hosted account setup](README.md#hosted-account-setup) if you need to configure a new Supabase project.

## Create and export an estimate

1. In **Materials**, add reusable material names and details such as sizes or gauges.
2. In **Home**, create or select a project. You can also open an existing project from the searchable **Projects** panel in Materials.
3. Add an item, pick its material and detail, then enter the quantities, units, rates, and charges.
4. Open **Summary** in the top navigation to review the project totals. Select **Export Excel** to download the workbook.

## Fix common startup issues

- **“Workspace setup is pending.”** You opened the staff login without valid Supabase settings. Open the offline preview, or set both variables and restart the server.
- **“Cannot find module” for `serve-local.cjs`.** Switch to the project folder in Terminal or PowerShell and rerun the command.
- **“Address already in use.”** Stop the earlier server or start on a different port. On macOS or Linux, run `YK_LOCAL_PORT=4174 node serve-local.cjs`. In PowerShell, run `$env:YK_LOCAL_PORT = "4174"`, then `node serve-local.cjs`. Open the preview address printed in the terminal.

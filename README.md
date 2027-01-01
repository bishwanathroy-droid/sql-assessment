# SQL assessment: setup guide

    github/        index.html, style.css, script.js   -> upload to GitHub
    apps-script/   Code.gs                            -> paste into Google Apps Script only

**Never upload Code.gs to GitHub.** It contains the answers.

## 1. Backend (Google Sheet + Apps Script)
1. Create a new Google Sheet (e.g. "SQL Test Results").
2. Extensions > Apps Script. Delete the sample code, paste all of Code.gs, save.
3. Choose the function `setup` in the toolbar and click Run. Approve the permissions.
   (Google may warn that the app is unverified. It is your own script: Advanced > continue.)
4. Deploy > New deployment > type "Web app". Execute as: **Me**. Who has access: **Anyone**.
5. Copy the Web app URL (ends in /exec).
6. In the sheet's **Candidates** tab, add one invited email per row, below the header.

## 2. Website (GitHub Pages)
1. Open script.js and replace PASTE_YOUR_WEB_APP_URL_HERE with the URL from step 1.5.
2. On GitHub, create a **public** repository (e.g. sql-assessment).
3. Add file > Upload files: index.html, style.css, script.js (in the repository root). Commit.
4. Settings > Pages > Source: Deploy from a branch > Branch: main, folder / (root) > Save.
5. After a few minutes the site is at https://YOUR-USERNAME.github.io/sql-assessment/
6. Send that link to candidates.

## 3. Reviewing
- **Attempts** tab: status, score, basic/intermediate, Pass/Fail, tab switches, interruptions.
- Google Drive > "SQL Quiz Proctoring" > one folder per email with the snapshots.
- To allow a retake, delete that candidate's row in Attempts.

## Changing things later
- Duration or pass mark: SETTINGS at the top of Code.gs.
- After editing Code.gs: Deploy > Manage deployments > Edit > Version: New version > Deploy.
  (This keeps the same URL.)

## Limits
- A free Gmail account can email 100 recipients a day, so about 100 sign-in codes daily (resends count).
- Apps Script allows 30 simultaneous executions per user. Start with small batches (20-25) and load-test before more.
- Snapshots use your Drive space. Delete them when your review is over.
- Tab-switch and interruption counts come from the candidate's browser and can be tampered with.
  Snapshots cannot show a second device or someone off camera.
- Tell candidates how long you keep their images, and check the privacy rules that apply to you.

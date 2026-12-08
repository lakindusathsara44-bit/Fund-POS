# Fund-POS setup

## Current repository foundation

This is a static HTML/CSS/JavaScript project and requires no package installation or build command.

1. Clone or download the repository.
2. Open `index.html` in a modern browser, or serve the folder using a local static HTTP server.
3. The theme control switches between dark and light modes and remembers the selected theme in that browser.

## Backend setup — not yet configured

The next implementation stage is Supabase. Do not enter real fundraising data until the schema, authentication, Row Level Security (RLS), and trusted database functions have been implemented and tested.

The production account plan is 17 individual Sales User accounts plus one separate Head Admin account. Accounts must be provisioned securely through Supabase Auth; never share credentials or store plaintext passwords.

## GitHub Pages

The app is designed for static GitHub Pages hosting. Once the backend integration is complete, configure the repository's Pages source to the approved production branch and verify the live app from separate devices.

Do not add a service-role key to GitHub Pages or any browser JavaScript. Only a Supabase publishable/anon key may be used client-side, protected by strict RLS policies.

#!/usr/bin/env node
// Builds the Firefox version of AdCheck from extension/ into dist/firefox and
// docs/download/adcheck-firefox-v<version>.zip. Usage: node tools/build-firefox.js
// Firefox has no side panel API: the same panel page runs as a sidebar instead.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');
const src = path.join(root, 'extension');
const out = path.join(root, 'dist', 'firefox');

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });

const m = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8'));
delete m.side_panel;
if (m.homepage_url) m.homepage_url = m.homepage_url.replace('utm_source=edge-addons', 'utm_source=firefox-addons');
m.permissions = m.permissions.filter((p) => p !== 'sidePanel');
m.background = { scripts: ['background.js'] };
m.sidebar_action = {
  default_panel: 'sidepanel.html',
  default_title: 'AdCheck',
  default_icon: m.icons,
  open_at_install: false,
};
m.commands = {
  _execute_sidebar_action: {
    suggested_key: { default: 'Alt+Shift+A' },
    description: 'Open AdCheck',
  },
};
m.browser_specific_settings = {
  gecko: {
    id: 'adcheck@aiinmarketing.in',
    strict_min_version: '128.0',
    data_collection_permissions: { required: ['websiteContent'] },
  },
};
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(m, null, 2) + '\n');

// Background: toolbar button and right-click open the sidebar.
fs.writeFileSync(
  path.join(out, 'background.js'),
  `// Firefox build: the panel runs as a sidebar.
browser.runtime.onInstalled.addListener(() => {
  browser.contextMenus.create({
    id: "check-selection",
    title: "Check selected text with AdCheck",
    contexts: ["selection"],
  });
});

browser.action.onClicked.addListener(() => { browser.sidebarAction.toggle(); });

// Right-click selected text: open the sidebar first (needs the user action), then hand it the text.
browser.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId !== "check-selection" || !info.selectionText) return;
  browser.sidebarAction.open();
  browser.storage.session.set({ pending: { text: info.selectionText, at: Date.now() } });
});
`
);

// Panel: Firefox grants host access only when the user agrees, so ask on the Fetch click.
fs.writeFileSync(
  path.join(out, 'ff-permissions.js'),
  `// Firefox build: ask for access to Ads Manager pages the first time the user clicks Fetch.
(function () {
  const origins = ["https://*.facebook.com/*", "https://*.fbcdn.net/*"];
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("#fetch, #grab");
    if (b) browser.permissions.request({ origins }).catch(() => {});
  }, true);
})();
`
);
const htmlPath = path.join(out, 'sidepanel.html');
let html = fs.readFileSync(htmlPath, 'utf8');
html = html.replace(/<script /, '<script src="ff-permissions.js"></script>\n<script ');
fs.writeFileSync(htmlPath, html);

const zip = path.join(root, 'docs', 'download', `adcheck-firefox-v${m.version}.zip`);
fs.rmSync(zip, { force: true });
execSync(`cd "${out}" && zip -qr "${zip}" . -x "*.DS_Store"`);
console.log('built', path.relative(root, zip));

/**
 * TRH Admin Panel — injected into Twenty CRM via nginx sub_filter.
 * Adds a "TRH Admin" button to Twenty's sidebar and toggles an iframe overlay.
 */
(function () {
  'use strict';

  // Prevent double-init (HMR / SPA re-renders)
  if (window.__trhAdminInjected) return;
  window.__trhAdminInjected = true;

  // Don't run inside the admin iframe itself
  if (window.location.pathname.startsWith('/admin')) return;

  // ── Styles ────────────────────────────────────────────────────────────
  var style = document.createElement('style');
  style.textContent =
    '#trh-nav-item{display:flex;align-items:center;gap:10px;width:100%;padding:4px 12px 4px 6px;height:32px;border:none;border-radius:4px;background:transparent;color:rgba(153,153,153,1);font-family:inherit;font-size:13px;font-weight:500;cursor:pointer;transition:background .1s,color .1s;text-align:left;line-height:1}' +
    '#trh-nav-item:hover{background:rgba(0,0,0,.04);color:rgba(102,102,102,1)}' +
    '#trh-nav-item.active{background:rgba(0,0,0,.04);color:rgba(51,51,51,1)}' +
    '#trh-nav-item svg{flex-shrink:0;width:16px;height:16px}' +
    '#trh-float-btn{position:fixed;bottom:16px;left:16px;z-index:10000;width:44px;height:44px;border-radius:10px;background:#1e293b;color:#fff;border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 12px rgba(0,0,0,.25);transition:transform .15s,background .15s}' +
    '#trh-float-btn:hover{background:#334155;transform:scale(1.05)}' +
    '#trh-panel{position:fixed;top:0;left:0;right:0;bottom:0;z-index:9999;display:none;flex-direction:column;background:#f9fafb}' +
    '#trh-panel.open{display:flex}' +
    '#trh-panel-bar{display:flex;align-items:center;justify-content:space-between;height:40px;padding:0 16px;background:#1e293b;color:#fff;flex-shrink:0}' +
    '#trh-panel-bar span{font-size:13px;font-weight:600;letter-spacing:.02em}' +
    '#trh-panel-close{display:flex;align-items:center;gap:6px;background:rgba(255,255,255,.1);border:none;color:rgba(255,255,255,.8);cursor:pointer;padding:4px 12px;border-radius:4px;font-size:12px;font-weight:500;transition:background .1s,color .1s}' +
    '#trh-panel-close:hover{background:rgba(255,255,255,.2);color:#fff}' +
    '#trh-panel iframe{flex:1;width:100%;border:none}';
  document.head.appendChild(style);

  // ── SVG Icons ─────────────────────────────────────────────────────────
  var adminIcon =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3" y="3" width="7" height="7" rx="1"/>' +
    '<rect x="14" y="3" width="7" height="7" rx="1"/>' +
    '<rect x="3" y="14" width="7" height="7" rx="1"/>' +
    '<rect x="14" y="14" width="7" height="7" rx="1"/>' +
    '</svg>';

  var closeIcon =
    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>' +
    '</svg>';

  // ── Create overlay panel (once, persists across toggles) ──────────────
  var panel = document.createElement('div');
  panel.id = 'trh-panel';
  panel.innerHTML =
    '<div id="trh-panel-bar">' +
    '  <span>TRH Admin Panel</span>' +
    '  <button id="trh-panel-close">' + closeIcon + ' Back to CRM</button>' +
    '</div>' +
    '<iframe id="trh-iframe" src="/admin/"></iframe>';
  document.body.appendChild(panel);

  var isOpen = false;

  function toggle() {
    isOpen = !isOpen;
    panel.classList.toggle('open', isOpen);
    // Update nav button state if it was injected
    var navBtn = document.getElementById('trh-nav-item');
    if (navBtn) navBtn.classList.toggle('active', isOpen);
  }

  panel.querySelector('#trh-panel-close').addEventListener('click', toggle);

  // Listen for close messages from the admin iframe
  window.addEventListener('message', function (e) {
    if (e.data === 'trh-admin-close' && isOpen) {
      toggle();
    }
  });

  // ── Keyboard shortcut: Escape closes the panel ────────────────────────
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isOpen) {
      toggle();
    }
  });

  // ── Inject nav item into Twenty's sidebar ─────────────────────────────
  function createNavButton() {
    var btn = document.createElement('button');
    btn.id = 'trh-nav-item';
    btn.className = 'navigation-drawer-item';
    btn.innerHTML = adminIcon + '<span>TRH Admin</span>';
    btn.addEventListener('click', toggle);
    return btn;
  }

  function injectIntoSidebar() {
    // Twenty's sidebar scroll wrapper has this specific ID
    var scrollWrapper = document.getElementById('scroll-wrapper-scroll-wrapper-navigation-drawer');
    if (!scrollWrapper) return false;

    var sidebar = scrollWrapper.parentElement;
    if (!sidebar) return false;

    // Verify there are nav items rendered
    var navItems = sidebar.querySelectorAll('.navigation-drawer-item');
    if (navItems.length === 0) return false;

    // Check if we already injected
    if (document.getElementById('trh-nav-item')) return true;

    // Create a wrapper div that sits below the scroll area (fixed at bottom of sidebar)
    var wrapper = document.createElement('div');
    wrapper.style.cssText = 'padding: 4px 12px 12px; border-top: 1px solid rgba(0,0,0,0.08); margin-top: 4px;';
    wrapper.appendChild(createNavButton());

    // Append after the scroll wrapper so it's fixed at the bottom
    sidebar.appendChild(wrapper);

    return true;
  }

  // ── Attempt injection with retry (sidebar may not be rendered yet) ────
  var attempts = 0;
  var maxAttempts = 50; // 50 × 200ms = 10 seconds

  function tryInject() {
    if (injectIntoSidebar()) {
      // Success — also watch for SPA re-renders that might remove our button
      observeForReinjection();
      return;
    }

    attempts++;
    if (attempts < maxAttempts) {
      setTimeout(tryInject, 200);
    } else {
      // Fallback: floating button
      addFloatingButton();
    }
  }

  function observeForReinjection() {
    var observer = new MutationObserver(function () {
      if (!document.getElementById('trh-nav-item')) {
        injectIntoSidebar();
      }
    });

    var scrollWrapper = document.getElementById('scroll-wrapper-scroll-wrapper-navigation-drawer');
    var sidebar = scrollWrapper ? scrollWrapper.parentElement : null;
    if (sidebar) {
      observer.observe(sidebar, { childList: true, subtree: true });
    }
  }

  function addFloatingButton() {
    // Only add if sidebar injection never succeeded
    if (document.getElementById('trh-nav-item')) return;
    if (document.getElementById('trh-float-btn')) return;

    var btn = document.createElement('button');
    btn.id = 'trh-float-btn';
    btn.innerHTML = adminIcon;
    btn.title = 'TRH Admin Panel';
    btn.addEventListener('click', toggle);
    document.body.appendChild(btn);
  }

  // ── Start ─────────────────────────────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(tryInject, 500);
    });
  } else {
    setTimeout(tryInject, 500);
  }
})();

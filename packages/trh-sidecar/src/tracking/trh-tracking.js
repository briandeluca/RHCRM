/**
 * TRH Tracking Script — HubSpot-style client-side attribution capture.
 *
 * Drop this on any page to:
 *  1. Capture UTM params + click IDs (gclid, fbclid, li_fat_id) from the URL
 *  2. Persist first-touch & last-touch attribution in a _trh cookie (400-day)
 *  3. Generate a stable visitor ID (_trh_vid, 400-day)
 *  4. Auto-inject hidden fields into every <form> on the page
 *  5. Optionally initialise Google Tag Manager (set data-gtm-id on the script tag)
 *  6. Push attribution to window.dataLayer for GTM/GA4
 *  7. Generate a session ID (_trh_sid, 30-min sliding)
 *  8. Beacon pageviews to the server for server-side tracking
 *  9. Beacon identify events on form submit (email → visitor linking)
 *
 * Usage (on Webflow / any site):
 *   <script src="https://your-crm.example.com/api/tracking/trh.js"
 *           data-gtm-id="GTM-XXXXXXX"
 *           async></script>
 *
 * The hidden fields match what the /webhooks/webflow handler already expects:
 *   utm_source, utm_medium, utm_campaign, utm_content, utm_term,
 *   click_id, click_id_type, landing_page, referring_url, captured_at, _trh_vid
 */
(function () {
  'use strict';

  // Prevent double-init
  if (window.__trhTrackingLoaded) return;
  window.__trhTrackingLoaded = true;

  // ── Helpers ──────────────────────────────────────────────────────────────

  function getParam(name) {
    try {
      var url = new URL(window.location.href);
      return url.searchParams.get(name) || '';
    } catch (e) {
      return '';
    }
  }

  function setCookie(name, value, days) {
    var d = new Date();
    d.setTime(d.getTime() + days * 24 * 60 * 60 * 1000);
    document.cookie = name + '=' + encodeURIComponent(value) +
      ';expires=' + d.toUTCString() +
      ';path=/;SameSite=Lax';
  }

  function getCookie(name) {
    var match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
    if (match) {
      try { return decodeURIComponent(match[2]); } catch (e) { return ''; }
    }
    return '';
  }

  function generateId() {
    // Simple UUID v4
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function jsonParse(str) {
    try { return JSON.parse(str); } catch (e) { return null; }
  }

  // ── Read current URL attribution ────────────────────────────────────────

  var utmSource   = getParam('utm_source');
  var utmMedium   = getParam('utm_medium');
  var utmCampaign = getParam('utm_campaign');
  var utmContent  = getParam('utm_content');
  var utmTerm     = getParam('utm_term');
  var gclid       = getParam('gclid');
  var fbclid      = getParam('fbclid');
  var liFatId     = getParam('li_fat_id');

  // Determine click ID and type
  var clickId = '';
  var clickIdType = '';
  if (gclid)    { clickId = gclid;    clickIdType = 'google'; }
  else if (fbclid)  { clickId = fbclid;  clickIdType = 'facebook'; }
  else if (liFatId) { clickId = liFatId; clickIdType = 'linkedin'; }

  var landingPage  = window.location.href;
  var referringUrl = document.referrer || '';
  var capturedAt   = new Date().toISOString();

  var hasAttribution = !!(utmSource || utmMedium || utmCampaign || clickId);

  // ── Cookie persistence (400 days — max recommended for first-party) ────

  var COOKIE_NAME = '_trh';
  var VID_COOKIE  = '_trh_vid';
  var COOKIE_DAYS = 400;

  // Visitor ID — stable across sessions
  var visitorId = getCookie(VID_COOKIE);
  if (!visitorId) {
    visitorId = generateId();
    setCookie(VID_COOKIE, visitorId, COOKIE_DAYS);
  }

  // Session ID — 30-minute sliding window
  var SID_COOKIE = '_trh_sid';
  var SESSION_MINUTES = 30;
  var sessionId = getCookie(SID_COOKIE);
  if (!sessionId) {
    sessionId = generateId();
  }
  // Reset sliding expiry on every page load
  setCookie(SID_COOKIE, sessionId, SESSION_MINUTES / (24 * 60));

  // Attribution cookie — stores first_touch + last_touch
  var stored = jsonParse(getCookie(COOKIE_NAME)) || {};

  var currentTouch = {
    src: utmSource,
    med: utmMedium,
    cam: utmCampaign,
    con: utmContent,
    trm: utmTerm,
    cid: clickId,
    cit: clickIdType,
    lp:  landingPage,
    ref: referringUrl,
    ts:  capturedAt
  };

  // First touch: set once, never overwrite
  if (!stored.ft) {
    stored.ft = currentTouch;
  }

  // Last touch: update every visit that has attribution params
  if (hasAttribution) {
    stored.lt = currentTouch;
  } else if (!stored.lt) {
    // No prior last-touch and no params — store landing context anyway
    stored.lt = currentTouch;
  }

  setCookie(COOKIE_NAME, JSON.stringify(stored), COOKIE_DAYS);

  // ── Resolve which attribution to inject into forms ──────────────────────
  // Use last-touch if it has UTM/click data, otherwise fall back to first-touch.
  var attr = (stored.lt && (stored.lt.src || stored.lt.cid)) ? stored.lt : stored.ft || currentTouch;

  // ── Hidden field injection ──────────────────────────────────────────────

  var FIELD_MAP = {
    'utm_source':     attr.src  || '',
    'utm_medium':     attr.med  || '',
    'utm_campaign':   attr.cam  || '',
    'utm_content':    attr.con  || '',
    'utm_term':       attr.trm  || '',
    'click_id':       attr.cid  || '',
    'click_id_type':  attr.cit  || '',
    'landing_page':   attr.lp   || '',
    'referring_url':  attr.ref  || '',
    'captured_at':    attr.ts   || '',
    '_trh_vid':       visitorId,
    '_trh_sid':       sessionId
  };

  function injectFields(form) {
    // Skip if already injected
    if (form.getAttribute('data-trh-injected')) return;
    form.setAttribute('data-trh-injected', 'true');

    for (var name in FIELD_MAP) {
      if (!FIELD_MAP.hasOwnProperty(name)) continue;
      // Don't overwrite if the form already has this field
      if (form.querySelector('input[name="' + name + '"]')) continue;

      var input = document.createElement('input');
      input.type  = 'hidden';
      input.name  = name;
      input.value = FIELD_MAP[name];
      form.appendChild(input);
    }
  }

  function injectAllForms() {
    var forms = document.querySelectorAll('form');
    for (var i = 0; i < forms.length; i++) {
      injectFields(forms[i]);
    }
  }

  // Inject into existing forms
  injectAllForms();

  // Watch for dynamically added forms (SPAs, Webflow interactions, etc.)
  if (typeof MutationObserver !== 'undefined') {
    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var node = added[j];
          if (node.nodeType !== 1) continue;
          if (node.tagName === 'FORM') injectFields(node);
          // Also check descendants
          if (node.querySelectorAll) {
            var nested = node.querySelectorAll('form');
            for (var k = 0; k < nested.length; k++) injectFields(nested[k]);
          }
        }
      }
    });
    observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
  }

  // ── dataLayer push ──────────────────────────────────────────────────────

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: 'trh_attribution_loaded',
    trh_visitor_id:   visitorId,
    trh_utm_source:   attr.src  || undefined,
    trh_utm_medium:   attr.med  || undefined,
    trh_utm_campaign: attr.cam  || undefined,
    trh_utm_content:  attr.con  || undefined,
    trh_utm_term:     attr.trm  || undefined,
    trh_click_id:     attr.cid  || undefined,
    trh_click_id_type: attr.cit || undefined,
    trh_landing_page: attr.lp   || undefined,
    trh_referring_url: attr.ref || undefined
  });

  // ── GTM initialisation (optional) ───────────────────────────────────────

  var scriptTag = document.currentScript ||
    document.querySelector('script[data-gtm-id]') ||
    document.querySelector('script[src*="trh.js"]');

  var gtmId = scriptTag ? scriptTag.getAttribute('data-gtm-id') : null;

  if (gtmId && !window.__trhGtmLoaded) {
    window.__trhGtmLoaded = true;

    // Standard GTM snippet
    (function (w, d, s, l, i) {
      w[l] = w[l] || [];
      w[l].push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
      var f = d.getElementsByTagName(s)[0];
      var j = d.createElement(s);
      var dl = l !== 'dataLayer' ? '&l=' + l : '';
      j.async = true;
      j.src = 'https://www.googletagmanager.com/gtm.js?id=' + i + dl;
      f.parentNode.insertBefore(j, f);
    })(window, document, 'script', 'dataLayer', gtmId);

    // GTM noscript fallback iframe
    var noscript = document.createElement('noscript');
    var iframe = document.createElement('iframe');
    iframe.src = 'https://www.googletagmanager.com/ns.html?id=' + gtmId;
    iframe.height = '0';
    iframe.width = '0';
    iframe.style.cssText = 'display:none;visibility:hidden';
    noscript.appendChild(iframe);
    document.body.appendChild(noscript);
  }

  // ── Server-side beacon ──────────────────────────────────────────────────

  // Derive the tracking API base URL from the script's src
  var beaconScriptTag = document.currentScript ||
    document.querySelector('script[src*="trh.js"]');
  var beaconBase = '';
  if (beaconScriptTag && beaconScriptTag.src) {
    beaconBase = beaconScriptTag.src.replace(/\/trh\.js.*$/, '');
  }

  function sendTrackingBeacon(path, data) {
    if (!beaconBase) return;
    try {
      var url = beaconBase + path;
      var blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      navigator.sendBeacon(url, blob);
    } catch (e) { /* silent fail — tracking should never break the page */ }
  }

  // Fire pageview beacon on every page load
  sendTrackingBeacon('/pageview', {
    vid: visitorId,
    sid: sessionId,
    url: landingPage,
    referrer: referringUrl || undefined,
    title: document.title || undefined,
    utm_source: utmSource || undefined,
    utm_medium: utmMedium || undefined,
    utm_campaign: utmCampaign || undefined,
    utm_content: utmContent || undefined,
    utm_term: utmTerm || undefined,
    click_id: clickId || undefined,
    click_id_type: clickIdType || undefined
  });

  // Fire identify beacon when a form with tracking fields is submitted
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.getAttribute || !form.getAttribute('data-trh-injected')) return;
    var emailInput = form.querySelector('input[type="email"], input[name="email"], input[name="Email"], input[name="EMAIL"]');
    if (!emailInput || !emailInput.value) return;
    sendTrackingBeacon('/identify', {
      vid: visitorId,
      sid: sessionId,
      email: emailInput.value.trim().toLowerCase()
    });
  }, true); // capture phase to fire before navigation

  // ── Public API (for custom integrations) ────────────────────────────────

  window.TRHTracking = {
    getVisitorId: function () { return visitorId; },
    getSessionId: function () { return sessionId; },
    getAttribution: function () { return { firstTouch: stored.ft, lastTouch: stored.lt }; },
    getFieldMap: function () { return FIELD_MAP; },
    injectFields: injectFields,
    trackEvent: function (eventName, properties) {
      sendTrackingBeacon('/event', {
        vid: visitorId,
        sid: sessionId,
        event_name: eventName,
        properties: properties
      });
    }
  };

})();

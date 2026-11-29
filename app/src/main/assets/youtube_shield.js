// RoadBrowser Shields for YouTube. Installed at document start on YouTube origins while Shields
// is on (see YouTubeAdShield.kt), in the browser tabs and in the hidden car player.
//
// 1. Removes the ad schedule from YouTube's player data before the player reads it, so pre-roll
//    and mid-roll ads are never requested.
// 2. Fallback when an ad still starts: mutes it, clicks "Skip" and jumps to its end, then restores
//    the previous volume and speed.
// 3. Hides ad cards and banners in the feed and on the watch page.
// 4. Answers "Video paused. Continue watching?" / "Are you still there?" so music doesn't stop on
//    a long drive.
(function () {
  'use strict';
  try {
    if (window.__rbYtShield) return;

    var AD_KEYS = ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams', 'adBreakParams'];
    var NESTED = ['playerResponse', 'response'];
    var MAX_DEPTH = 3;

    function prune(value, depth) {
      if (!value || typeof value !== 'object' || depth > MAX_DEPTH) return value;
      try {
        if (Array.isArray(value)) {
          for (var a = 0; a < value.length && a < 8; a++) prune(value[a], depth + 1);
          return value;
        }
        for (var i = 0; i < AD_KEYS.length; i++) {
          if (Object.prototype.hasOwnProperty.call(value, AD_KEYS[i])) delete value[AD_KEYS[i]];
        }
        for (var j = 0; j < NESTED.length; j++) {
          var inner = value[NESTED[j]];
          if (inner && typeof inner === 'object') prune(inner, depth + 1);
        }
      } catch (e) {}
      return value;
    }

    var state = {
      prune: function (v) { return prune(v, 0); },
      inAd: false,
      savedMuted: false,
      savedRate: 1,
      adsSkipped: 0,
      prompts: 0
    };
    window.__rbYtShield = state;

    // --- 1. Player data -----------------------------------------------------------------------
    try {
      var originalParse = JSON.parse;
      JSON.parse = function () {
        return prune(originalParse.apply(this, arguments), 0);
      };
    } catch (e) {}

    try {
      if (window.Response && Response.prototype && Response.prototype.json) {
        var originalJson = Response.prototype.json;
        Response.prototype.json = function () {
          return originalJson.apply(this, arguments).then(function (v) { return prune(v, 0); });
        };
      }
    } catch (e) {}

    function trap(name) {
      try {
        var held = prune(window[name], 0);
        Object.defineProperty(window, name, {
          configurable: true,
          enumerable: true,
          get: function () { return held; },
          set: function (v) { held = prune(v, 0); }
        });
      } catch (e) {}
    }
    trap('ytInitialPlayerResponse');
    trap('ytInitialData');

    // --- 3. Ad cards and banners --------------------------------------------------------------
    var HIDE = [
      '#player-ads', '#masthead-ad', '#panels > ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"]',
      '.ytp-ad-overlay-container', '.ytp-ad-overlay-slot', '.ytp-ad-image-overlay', '.ytp-ad-text-overlay',
      'ad-slot-renderer', 'ytm-ad-slot-renderer', 'ytd-ad-slot-renderer',
      'ytm-promoted-sparkles-web-renderer', 'ytd-promoted-sparkles-web-renderer',
      'ytm-promoted-video-renderer', 'ytd-promoted-video-renderer',
      'ytm-companion-ad-renderer', 'ytm-companion-slot', 'ytd-companion-slot-renderer',
      'ytd-action-companion-ad-renderer', 'ytd-display-ad-renderer', 'ytd-in-feed-ad-layout-renderer',
      'ytd-banner-promo-renderer', 'ytd-statement-banner-renderer', 'ytd-merch-shelf-renderer',
      'ytd-player-legacy-desktop-watch-ads-renderer', 'ytm-paid-content-overlay-renderer',
      'ytd-rich-item-renderer:has(ytd-ad-slot-renderer)', 'ytm-rich-item-renderer:has(ad-slot-renderer)',
      'ytm-item-section-renderer:has(> lazy-list > ad-slot-renderer)',
      'ytmusic-mealbar-promo-renderer', 'ytmusic-statement-banner-renderer'
    ];
    var CSS_ID = '__rb_yt_shield_css';

    function injectCss() {
      try {
        if (document.getElementById(CSS_ID)) return;
        var root = document.head || document.documentElement;
        if (!root) return;
        var style = document.createElement('style');
        style.id = CSS_ID;
        style.textContent = HIDE.join(',') + '{display:none!important;}';
        root.appendChild(style);
      } catch (e) {}
    }

    // --- 2. Ads that still start --------------------------------------------------------------
    var SKIP = [
      '.ytp-skip-ad-button', '.ytp-ad-skip-button', '.ytp-ad-skip-button-modern',
      '.ytp-ad-skip-button-slot button', '.ytm-skip-ad-button', 'button[id^="skip-button"]',
      '[class*="skip-ad"] button', 'button[class*="skip-ad"]'
    ];

    function click(selectors, scope) {
      for (var i = 0; i < selectors.length; i++) {
        var found = (scope || document).querySelectorAll(selectors[i]);
        for (var j = 0; j < found.length; j++) {
          try { found[j].click(); return true; } catch (e) {}
        }
      }
      return false;
    }

    function handleAd() {
      var player = document.querySelector('.html5-video-player');
      if (!player) return;
      var video = player.querySelector('video');
      var adShowing = player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
      if (adShowing && video) {
        if (!state.inAd) {
          state.inAd = true;
          state.savedMuted = video.muted;
          state.savedRate = video.playbackRate || 1;
          state.adsSkipped++;
        }
        try { video.muted = true; } catch (e) {}
        click(SKIP, player);
        try {
          if (isFinite(video.duration) && video.duration > 0 && video.currentTime < video.duration - 0.25) {
            video.currentTime = video.duration - 0.1;
          }
        } catch (e) {}
        try { video.playbackRate = 16; } catch (e) {}
      } else if (state.inAd) {
        state.inAd = false;
        if (video) {
          try { video.muted = state.savedMuted; } catch (e) {}
          try { video.playbackRate = state.savedRate; } catch (e) {}
          try { if (video.paused) video.play(); } catch (e) {}
        }
      }
    }

    // --- 4. "Are you still there?" ------------------------------------------------------------
    var PROMPT_TEXT = /(continue watching|still watching|still listening|still there|you there\?)/i;
    var CONFIRM_TEXT = /^(yes|continue|keep (watching|listening)|resume)/i;
    var DIALOGS = [
      'yt-confirm-dialog-renderer', 'ytm-confirm-dialog-renderer', 'ytmusic-you-there-renderer',
      'tp-yt-paper-dialog', '[role="dialog"]', '[role="alertdialog"]'
    ];

    function answerStillThere() {
      for (var i = 0; i < DIALOGS.length; i++) {
        var boxes = document.querySelectorAll(DIALOGS[i]);
        for (var j = 0; j < boxes.length; j++) {
          var box = boxes[j];
          if (!PROMPT_TEXT.test(box.textContent || '')) continue;
          var buttons = box.querySelectorAll('button, tp-yt-paper-button, yt-button-renderer, [role="button"]');
          for (var k = 0; k < buttons.length; k++) {
            var label = String(buttons[k].getAttribute('aria-label') || buttons[k].textContent || '').trim();
            if (CONFIRM_TEXT.test(label)) {
              try { buttons[k].click(); state.prompts++; return true; } catch (e) {}
            }
          }
        }
      }
      return false;
    }

    function tick() {
      try {
        injectCss();
        handleAd();
        answerStillThere();
        // YouTube pauses after a long time without input; it measures that with _lact.
        window._lact = Date.now();
      } catch (e) {}
    }
    state.tick = tick;

    injectCss();
    try { document.addEventListener('DOMContentLoaded', tick, { once: true }); } catch (e) {}
    setInterval(tick, 400);
  } catch (e) {}
})();

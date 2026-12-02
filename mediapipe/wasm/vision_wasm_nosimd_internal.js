<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#16203a" />
    <title>Begena በገና</title>
    <meta name="description" content="Play the begena, Ethiopia’s ten-string lyre, in your browser: with your hand in front of the camera, the keyboard or a tap. Tuned in the Ethiopian qenet, with lessons and recording." />
    <link rel="canonical" href="https://begena.makense.org/" />
    <!-- The card under a shared link (LinkedIn, WhatsApp, Telegram, X). The picture must be an absolute URL. -->
    <meta property="og:type" content="website" />
    <meta property="og:url" content="https://begena.makense.org/" />
    <meta property="og:site_name" content="Begena" />
    <meta property="og:title" content="Play a digital Begena with your hand, in your browser" />
    <meta property="og:description" content="A begena in your browser. Curl a finger in front of the camera to pluck a string, or use the keyboard or a tap. Tuned in the qenet, with lessons and recording. Nothing to install." />
    <meta property="og:image" content="https://begena.makense.org/og.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="A ten-string begena drawn in the browser, its strings ringing." />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='3' y='3' width='26' height='4' rx='2' fill='%238f5a33'/%3E%3Crect x='4' y='18' width='24' height='11' rx='2' fill='%23c39a64'/%3E%3Cpath d='M8 7v14M12 7v14M16 7v14M20 7v14M24 7v14' stroke='%23ecdcb4' stroke-width='1.4'/%3E%3C/svg%3E" />
    <script type="module" crossorigin src="./assets/index-Ce7JfBQU.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-Dfh1UvR5.css">
  </head>
  <body>
    <!--
      Text is marked for translation (src/i18n.ts): data-i18n sets an element's text,
      data-i18n-aria its aria-label and data-i18n-title its title, in the language showing.
      The English here is what shows before the script runs. Text that depends on a setting
      (the start and record buttons, the hand and key order in How to play) is set from main.ts.
    -->
    <div class="app" id="app">
      <header class="topbar">
        <h1 class="brand">
          <span class="brand-geez" lang="am">በገና</span>
          <span class="brand-latin">Begena</span>
        </h1>
        <p class="status" id="status" role="status" aria-live="polite"></p>
        <div class="top-actions">
          <button type="button" class="btn btn-primary" id="start">Start camera</button>
          <button type="button" class="btn btn-quiet" id="silence" data-i18n="top.silence" data-i18n-title="top.silenceTitle" title="Silence every string (Space)">Silence</button>
        </div>
        <div class="learn" id="learn-wrap">
          <button type="button" class="btn btn-quiet" id="learn" aria-expanded="false" aria-controls="learn-menu" data-i18n="top.learn">Learn</button>
          <div class="pop-menu learn-menu" id="learn-menu" hidden></div>
        </div>
        <div class="record" id="record-wrap">
          <button type="button" class="btn btn-quiet rec-btn" id="record" aria-expanded="false" aria-controls="record-menu">
            <span class="rec-dot" aria-hidden="true"></span><span id="record-label">Record</span>
          </button>
          <div class="pop-menu" id="record-menu" hidden>
            <button type="button" data-record="audio">
              <span class="pop-choice" data-i18n="rec.audio">Sound only</span>
              <span class="pop-hint" data-i18n="rec.audioHint">The begena’s sound, nothing else.</span>
            </button>
            <button type="button" data-record="video">
              <span class="pop-choice" data-i18n="rec.video">Sound and video</span>
              <span class="pop-hint" data-i18n="rec.videoHint">The screen as you see it. With the camera on, you’re in the picture.</span>
            </button>
          </div>
        </div>
        <button type="button" class="btn btn-quiet lang-btn" id="lang" lang="am" data-i18n="lang.switch" data-i18n-aria="lang.switchLabel" aria-label="Show the app in Amharic">አማርኛ</button>
        <button type="button" class="btn btn-quiet menu-btn" id="menu" aria-expanded="false" aria-controls="panel" data-i18n-aria="menu.open" aria-label="Settings">
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
        </button>
      </header>

      <section class="lesson" id="lesson" aria-labelledby="lesson-title" hidden>
        <div class="lesson-head">
          <h2 class="lesson-title" id="lesson-title"></h2>
          <span class="lesson-where" id="lesson-where"></span>
          <div class="lesson-actions">
            <button type="button" class="btn btn-quiet lesson-action" id="lesson-finish" data-i18n="lesson.finish" hidden>Done</button>
            <button type="button" class="btn btn-quiet lesson-action" id="lesson-watch" aria-expanded="false" aria-controls="lesson-video" hidden>Watch</button>
            <button type="button" class="lesson-close" id="lesson-close" data-i18n-aria="lesson.close" aria-label="Close the lesson">×</button>
          </div>
        </div>
        <div class="lesson-body">
          <p class="lesson-line" id="lesson-line"></p>
          <div class="lesson-done" id="lesson-done" hidden>
            <p class="lesson-result" id="lesson-result"></p>
            <button type="button" class="btn btn-primary" id="lesson-again" data-i18n="lesson.again">Again</button>
            <button type="button" class="btn btn-quiet" id="lesson-end" data-i18n="lesson.end">Close</button>
          </div>
        </div>
      </section>

      <!-- The song's video (main.ts openVideo). A child of the page grid, not of the
           lesson bar, so CSS can put it in a column of its own on wide screens and
           under the notes on phones without moving it: moving an iframe reloads it. -->
      <div class="lesson-video" id="lesson-video" hidden>
        <p class="lesson-video-by" id="lesson-video-by"></p>
      </div>

      <main class="stage" id="stage">
        <canvas id="begena" aria-label="Begena with ten strings. Press keys 1 to 5 (pinky to thumb) for the played strings and Q to T for the rest strings, or drag across the strings, to play."></canvas>
        <video id="cam" playsinline muted aria-hidden="true"></video>
      </main>

      <section class="strings" id="strings" data-i18n-aria="strings.label" aria-label="String tuning"></section>

      <aside class="panel" id="panel" tabindex="-1" data-i18n-aria="panel.label" aria-label="Qenet and sound">
        <div class="panel-head">
          <h2 class="panel-title" data-i18n="menu.title">Settings</h2>
          <button type="button" class="panel-close" id="menu-close" data-i18n-aria="menu.close" aria-label="Close settings">×</button>
        </div>
        <section class="group">
          <label class="field field-check" id="field-strings" for="show-strings">
            <span class="field-head">
              <span class="field-name" data-i18n="strings.show">Tune strings</span>
              <input type="checkbox" id="show-strings" />
            </span>
            <span class="field-hint" data-i18n="strings.showHint">Shows each string’s − / + and fine tuning under the begena.</span>
          </label>
        </section>
        <section class="group">
          <h2><span data-i18n="panel.qenet">Qenet</span> <span lang="am" class="en-only">ቅኝት</span></h2>
          <div class="presets" id="presets" role="radiogroup" data-i18n-aria="panel.qenet" aria-label="Qenet"></div>
          <div class="field" id="field-layout">
            <span class="field-head"><span class="field-name" id="layout-label" data-i18n="layout.name">Begena</span></span>
            <div class="segmented" role="radiogroup" aria-labelledby="layout-label">
              <button type="button" role="radio" data-layout="traditional" aria-checked="true" data-i18n="layout.traditional">Traditional</button>
              <button type="button" role="radio" data-layout="ten-string" aria-checked="false" data-i18n="layout.ten">10-string</button>
              <button type="button" role="radio" data-layout="unison" aria-checked="false" data-i18n="layout.unison">Unison</button>
            </div>
            <span class="field-hint" id="layout-hint" data-i18n="layout.hint.traditional">Sounds the five played strings. The rest strings are tuned with them and stay quiet until you switch them on.</span>
          </div>
        </section>

        <section class="group" id="group-skin">
          <h2 id="skin-label" data-i18n="panel.skin">Skin</h2>
          <div class="skins" id="skins" role="radiogroup" aria-labelledby="skin-label"></div>
        </section>

        <section class="group">
          <label class="field" id="field-root" for="root">
            <span class="field-head">
              <span class="field-name" data-i18n="root.name">Root pitch</span>
              <span class="field-value"><output id="root-note">C2</output> <span class="hz" id="root-hz">65.4 Hz</span></span>
            </span>
            <input type="range" id="root" min="33" max="55" step="1" value="36" />
            <span class="field-hint" data-i18n="root.hint">The index finger’s string. Every other string follows it.</span>
          </label>
        </section>

        <section class="group" id="group-sound">
          <label class="field" id="field-buzz" for="buzz">
            <span class="field-head">
              <span class="field-name" data-i18n="buzz.name">Enzira buzz</span>
              <output class="field-value" id="buzz-value">65%</output>
            </span>
            <input type="range" id="buzz" min="0" max="100" step="1" value="65" />
          </label>
          <label class="field" id="field-rattle" for="rattle">
            <span class="field-head">
              <span class="field-name" data-i18n="rattle.name">Rattle</span>
              <output class="field-value" id="rattle-value">Medium, 50%</output>
            </span>
            <input type="range" id="rattle" min="0" max="100" step="1" value="50" />
            <span class="field-hint" data-i18n="rattle.hint">How loose the leather is. Tight leather buzzes briefly; loose leather chatters more and keeps rattling longer.</span>
          </label>
          <label class="field" for="vol">
            <span class="field-head">
              <span class="field-name" data-i18n="volume.name">Volume</span>
              <output class="field-value" id="vol-value">80%</output>
            </span>
            <input type="range" id="vol" min="0" max="100" step="1" value="80" />
          </label>
        </section>

        <section class="group" id="group-reset">
          <div class="field">
            <button type="button" class="btn btn-quiet reset-btn" id="reset" aria-describedby="reset-hint" disabled>Reset to default</button>
            <span class="field-hint" id="reset-hint" data-i18n="reset.hint">Puts the strings, root pitch, buzz, rattle and volume back as they start. The qenet and everything else you chose stay.</span>
          </div>
        </section>

        <details class="group more" id="more">
          <summary><h2 data-i18n="more.title">More settings</h2></summary>
          <label class="field" for="sens">
            <span class="field-head">
              <span class="field-name" data-i18n="sens.name">Gesture sensitivity</span>
              <output class="field-value" id="sens-value">10%</output>
            </span>
            <input type="range" id="sens" min="0" max="100" step="1" value="10" />
          </label>
          <div class="field">
            <span class="field-head"><span class="field-name" id="hand-label" data-i18n="hand.name">Playing hand</span></span>
            <div class="segmented" role="radiogroup" aria-labelledby="hand-label">
              <button type="button" role="radio" data-hand="Left" aria-checked="true" data-i18n="hand.leftButton">Left</button>
              <button type="button" role="radio" data-hand="Right" aria-checked="false" data-i18n="hand.rightButton">Right</button>
            </div>
          </div>
          <div class="field">
            <span class="field-head"><span class="field-name" id="keys-label" data-i18n="keys.name">Keys 1–5</span></span>
            <div class="segmented" role="radiogroup" aria-labelledby="keys-label">
              <button type="button" role="radio" data-key-order="pinky-first" aria-checked="true" data-i18n="keys.pinkyFirst">Pinky → thumb</button>
              <button type="button" role="radio" data-key-order="thumb-first" aria-checked="false" data-i18n="keys.thumbFirst">Thumb → pinky</button>
            </div>
            <span class="field-hint" data-i18n="keys.hint">Q to T, the row below, follow the same order.</span>
          </div>
          <label class="field field-check" id="field-flip" for="flip">
            <span class="field-head">
              <span class="field-name" data-i18n="flip.name">Flip the begena</span>
              <input type="checkbox" id="flip" />
            </span>
            <span class="field-hint" data-i18n="flip.hint">Mirrors it, so string 1, the thumb’s, moves to the other side. The numbers and keys stay with their fingers.</span>
          </label>
          <div class="field" id="camera-field" hidden>
            <span class="field-head"><span class="field-name" id="camera-label" data-i18n="camera.name">Camera</span></span>
            <div class="segmented" role="radiogroup" aria-labelledby="camera-label">
              <button type="button" role="radio" data-camera="user" aria-checked="true" data-i18n="camera.front">Front</button>
              <button type="button" role="radio" data-camera="environment" aria-checked="false" data-i18n="camera.rear">Rear</button>
            </div>
            <span class="field-hint" data-i18n="camera.hint">The rear camera’s picture isn’t mirrored.</span>
          </div>
        </details>

        <section class="group howto">
          <h2 id="howto-title" data-i18n="howto.title">How to play</h2>
          <h3 data-i18n="howto.camera">With the camera</h3>
          <ol>
            <li id="howto-hold">Hold up your left hand, back to the camera, fingers up.</li>
            <li data-i18n="howto.curl">Curl a finger toward your palm to pluck its string: thumb 1, index 4, middle 6, ring 8, pinky 10.</li>
            <li data-i18n="howto.fist">Close your other hand into a fist to silence the strings.</li>
          </ol>
          <h3 data-i18n="howto.keyboard">With the keyboard</h3>
          <p id="howto-keys">Each finger has two keys: a number for the string it plays, and the letter below it for the rest string beside it. The numbers run pinky to thumb.</p>
          <table class="keymap" id="keymap" data-i18n-aria="howto.keymap" aria-label="Which key plays each string"></table>
          <p data-i18n="howto.letters">The letters sound in 10-string and Unison modes, or on any rest string you switch on. Shift plucks harder and Space silences everything. You can also click or drag across the strings.</p>
          <p class="howto-links">
            <button type="button" class="link-btn" id="about" data-i18n="howto.about">About this begena</button>
            <button type="button" class="link-btn" id="tour-again" data-i18n="tour.again">Show the tour again</button>
          </p>
        </section>
      </aside>
    </div>

    <dialog class="take" id="take" aria-labelledby="take-title">
      <h2 id="take-title" data-i18n="take.title">Your recording</h2>
      <div class="take-media" id="take-media"></div>
      <p class="take-meta" id="take-meta"></p>
      <p class="take-note" id="take-note" role="status"></p>
      <div class="take-actions">
        <button type="button" class="btn btn-primary" id="take-share" hidden data-i18n="take.share">Share</button>
        <button type="button" class="btn btn-quiet" id="take-save" data-i18n="take.save">Save</button>
        <button type="button" class="btn btn-quiet" id="take-close">Discard</button>
      </div>
    </dialog>
    <dialog class="take" id="qenet-lock" aria-labelledby="qenet-lock-title">
      <h2 id="qenet-lock-title"></h2>
      <p class="take-meta" id="qenet-lock-text"></p>
      <div class="take-actions">
        <button type="button" class="btn btn-primary" id="qenet-lock-stay"></button>
        <button type="button" class="btn btn-quiet" id="qenet-lock-change" data-i18n="lock.change">Change and close the lesson</button>
      </div>
    </dialog>
    <dialog class="take welcome" id="welcome" aria-labelledby="welcome-title" tabindex="-1">
      <button type="button" class="link-btn welcome-lang" id="welcome-lang" lang="am" data-i18n="lang.switch" data-i18n-aria="lang.switchLabel" aria-label="Show the app in Amharic">አማርኛ</button>
      <h2 id="welcome-title"><span data-i18n="welcome.title">Welcome to the begena</span> <span lang="am" class="en-only">በገና</span></h2>
      <p data-i18n="welcome.intro">The begena is Ethiopia’s ten-string lyre, played in prayer and reflection. This one plays in your browser, and its sound is made as you play, the buzz of its leather included.</p>
      <h3 data-i18n="welcome.ways">Ways to play</h3>
      <ul>
        <li><strong data-i18n="welcome.handLead">With your hand:</strong> <span data-i18n="welcome.hand">hold it up to the camera and curl a finger to pluck its string.</span></li>
        <li data-device="keyboard"><strong data-i18n="welcome.keysLead">With the keyboard:</strong> <span data-i18n="welcome.keys">keys 1 to 5 pluck the five played strings.</span></li>
        <li data-device="keyboard"><strong data-i18n="welcome.mouseLead">With the mouse:</strong> <span data-i18n="welcome.mouse">click a string, or drag across the strings.</span></li>
        <li data-device="touch" hidden><strong data-i18n="welcome.touchLead">By touch:</strong> <span data-i18n="welcome.touch">tap a string, or drag across the strings.</span></li>
      </ul>
      <p data-i18n="welcome.learn">Learn takes you through exercises and songs a note at a time, and Record keeps a take you can share.</p>
      <p class="welcome-small" id="welcome-names" data-i18n="welcome.names">By tradition, strings 1, 6, 8 and 10 are called በጎች, the sheep, and string 4 ንሥር, the eagle: the animals whose sounds King David was said to hear in them.</p>
      <p class="welcome-small" data-i18n="welcome.recordings">The strings you hear are recordings of a real begena from the Play Begena app by Dima Creative, used with their permission.</p>
      <p class="welcome-small" data-i18n="welcome.small">No account and nothing to install. Nothing you play or film leaves your device unless you share it.</p>
      <div class="take-actions">
        <button type="button" class="btn btn-quiet" id="welcome-tour" data-i18n="tour.start">Show me around</button>
        <button type="button" class="btn btn-quiet" id="welcome-plain" data-i18n="welcome.plain">Play without the camera</button>
        <button type="button" class="btn btn-primary" id="welcome-camera" data-i18n="welcome.camera">Play with the camera</button>
      </div>
    </dialog>
    <!-- The introduction tour (src/tour.ts, main.ts startTour): a spotlight around one
         control and a note beside it. A modal dialog, so focus stays in the note and
         Escape skips the tour. -->
    <dialog class="tour" id="tour" data-i18n-aria="tour.label" aria-label="Tour of the app" aria-describedby="tour-text">
      <div class="tour-spot" id="tour-spot" aria-hidden="true"></div>
      <div class="tour-tip" id="tour-tip">
        <!-- Read out at each step: focus stays on Next, so nothing else would be. -->
        <div class="tour-words" aria-live="polite">
          <p class="tour-count" id="tour-count"></p>
          <h2 class="tour-title" id="tour-title"></h2>
          <p class="tour-text" id="tour-text"></p>
        </div>
        <div class="tour-actions">
          <button type="button" class="link-btn tour-skip" id="tour-skip" data-i18n="tour.skip">Skip tour</button>
          <button type="button" class="btn btn-quiet" id="tour-back" data-i18n="tour.back">Back</button>
          <button type="button" class="btn btn-primary" id="tour-next" data-i18n="tour.next">Next</button>
        </div>
      </div>
    </dialog>
    <!-- Lesson news for screen readers: started, next level, the result. -->
    <p class="visually-hidden" id="announce" aria-live="polite"></p>
  <!-- Cloudflare Pages Analytics --><script defer src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "b9f377f77444476393e6292c53b605ae"}'></script><!-- Cloudflare Pages Analytics --><script type="module" src="https://static.cloudflareinsights.com/beacon.min.js/vce701823e78c4301a35b7e07294d87301792088814092" integrity="sha512-UKNk8GbxkABxKcXYuLkO16EleLGUkcvJWtpSNmExE0Too3ZaFAxTscNWEc1OdAv5/BikHawapSCaiD2XCmp+Bw==" data-cf-beacon='{"version":"2024.11.0","token":"79f3212d93c743ca92ba680e812c67d0","r":1,"spa":2}' crossorigin="anonymous"></script>
</body>
</html>

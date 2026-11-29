/* Codelore landing page — plain JS, no build step.
   TODO(deploy): wire the waitlist to a backend (Supabase `waitlist` table works
   well), and point dl-cards at real release URLs when beta builds exist. */

(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ---------- Toast ---------- */

  const toastEl = $("#toast");
  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    requestAnimationFrame(() => toastEl.classList.add("is-in"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("is-in");
      setTimeout(() => (toastEl.hidden = true), 220);
    }, 3400);
  }

  /* ---------- Explanations (the sample retry helper) ---------- */

  const EXPLAIN = {
    hinglish:
      "Yeh helper `fn` ko chalata hai; fail hone par khud ko ek kam try ke saath dobara call karta hai. Teen koshishon ke baad last error throw karta hai, taaki bahar ka code usse handle kar sake. Recursion yahan bas ek counter wala loop hai.",
    hi: "यह हेल्पर `fn` को चलाता है; फेल होने पर एक कम try के साथ खुद को दोबारा बुलाता है। तीन कोशिशों के बाद आख़िरी error फेंकता है, ताकि बाहर का कोड उसे संभाल सके। यहाँ recursion असल में एक गिनती वाला लूप है।",
    ta: "இந்த ஹெல்ப்பர் `fn`-ஐ இயக்குகிறது; தோல்வி ஏற்பட்டால் ஒரு முயற்சி குறைத்து தன்னையே மீண்டும் அழைக்கிறது. மூன்று முயற்சிகளுக்குப் பிறகு கடைசி பிழையை மீண்டும் எறிகிறது, அதை வெளியே உள்ள கோட் கையாளும். இங்கே recursion என்பது ஒரு எண்ணும் வளையம் தான்.",
    te: "ఈ హెల్పర్ `fn` ని రన్ చేస్తుంది; ఫెయిల్ అయితే ఒక ప్రయత్నం తక్కువతో మళ్లీ తనను తాను పిలుచుకుంటుంది. మూడు ప్రయత్నాల తర్వాత చివరి ఎర్రర్‌ని తిరిగి విసిరేస్తుంది, దాన్ని బయటి కోడ్ హ్యాండిల్ చేయగలదు. ఇక్కడ recursion అంటే లెక్క పెట్టే లూప్ మాత్రమే.",
    bn: "এই হেল্পার `fn` চালায়; ব্যর্থ হলে এক চেষ্টা কমিয়ে নিজেকেই আবার ডাকে। তিন চেষ্টার পর শেষ এররটা ছুঁড়ে দেয়, যাতে বাইরের কোড সেটা সামলাতে পারে। এখানে recursion আসলে একটা গোনা-লুপ মাত্র।",
    mr: "हा हेल्पर `fn` चालवतो; अपयश आल्यास एक प्रयत्न कमी करून स्वतःलाच पुन्हा कॉल करतो. तीन प्रयत्नांनंतर शेवटची त्रुटी पुन्हा टाकतो, म्हणजे बाहेरचा कोड ती हाताळू शकतो. इथे recursion म्हणजे नेमका एक मोजणी-लूप.",
    kn: "ಈ ಹೆಲ್ಪರ್ `fn` ಅನ್ನು ಚಲಾಯಿಸುತ್ತದೆ; ವಿಫಲವಾದರೆ ಒಂದು ಪ್ರಯತ್ನ ಕಡಿಮೆ ಮಾಡಿ ತಾನೇ ಮತ್ತೊಮ್ಮೆ ಕರೆ ಮಾಡುತ್ತದೆ. ಮೂರು ಪ್ರಯತ್ನಗಳ ನಂತರ ಕೊನೆಯ ದೋಷವನ್ನು ಎಸೆಯುತ್ತದೆ, ಅದನ್ನು ಹೊರಗಿನ ಕೋಡ್ ನಿಭಾಯಿಸುತ್ತದೆ. ಇಲ್ಲಿ recursion ಎಂದರೆ ಎಣಿಕೆಯ ಲೂಪ್ ಮಾತ್ರ.",
    gu: "આ હેલ્પર `fn` ને ચલાવે છે; નિષ્ફળ થાય તો એક પ્રયત્ન ઘટાડીને પોતાને ફરી બોલાવે છે. ત્રણ પ્રયત્નો પછી છેલ્લી ભૂલ ફેંકે છે જેથી બહારનો કોડ તેને સંભાળી શકે. અહીં recursion એટલે બસ એક ગણતરીનું લૂપ.",
    en: "This helper runs `fn`; if it fails, it calls itself with one fewer try. After three attempts it re-throws the last error so the caller can handle it. The recursion here is just a loop with a counter.",
  };

  const LANG_LABEL = {
    hinglish: "Hinglish", hi: "हिंदी", ta: "தமிழ்", te: "తెలుగు", bn: "বাংলা",
    mr: "मराठी", kn: "ಕನ್ನಡ", gu: "ગુજરાતી", en: "English",
  };

  const DEMO_FALLBACK =
    "Demo mode only explains the sample above. In the real beta, paste anything — a Copilot suggestion, a ChatGPT answer, gnarly error output — press the shortcut, and I explain it in your language. Join the waitlist and I'll explain yours.";

  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- OS detection ---------- */

  function detectOS() {
    const ua = navigator.userAgent;
    const isMac = /Mac|iPhone|iPad/i.test(ua);
    const isWin = /Windows/i.test(ua);
    let label = "Your computer";
    if (isMac) label = "Your Mac";
    else if (isWin) label = "Your Windows PC";
    const osEl = $("#dl-os");
    if (osEl) osEl.textContent = label;
    const cta = $("#cta-get");
    if (cta) cta.textContent = isMac ? "Get the beta for Mac" : isWin ? "Get the beta for Windows" : "Get the beta";
  }
  detectOS();

  /* ---------- Hero typing cycle ---------- */

  const HERO_CYCLE = ["hinglish", "hi", "ta", "en"];
  const heroTextEl = $("#mock-text");
  const heroLangEl = $("#mock-lang");

  function typewrite(el, text, speed, done) {
    el.textContent = "";
    if (prefersReduced) { el.textContent = text; if (done) done(); return; }
    let i = 0;
    const t = setInterval(() => {
      i += 1;
      el.textContent = text.slice(0, i);
      if (i >= text.length) { clearInterval(t); if (done) setTimeout(done, 600); }
    }, speed);
    // remember timer so we can stop it if needed
    el._timer = t;
  }

  function stopType(el) { if (el._timer) clearInterval(el._timer); }

  if (heroTextEl && heroLangEl) {
    let idx = 0;
    const next = () => {
      const lang = HERO_CYCLE[idx % HERO_CYCLE.length];
      heroLangEl.textContent = LANG_LABEL[lang];
      typewrite(heroTextEl, EXPLAIN[lang], 22, () => setTimeout(next, 2600));
      idx += 1;
    };
    next();
  }

  /* ---------- Language switcher (section demo) ---------- */

  const langText = $("#lang-text");
  const langLabel = $("#lang-label");

  $$(".lang-chips:not(.demo-chips) .chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const lang = btn.dataset.lang;
      $$(".lang-chips:not(.demo-chips) .chip").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
        b.setAttribute("aria-pressed", String(b === btn));
      });
      langLabel.textContent = LANG_LABEL[lang];
      langText.classList.add("is-swapping");
      setTimeout(() => {
        langText.textContent = EXPLAIN[lang];
        langText.classList.remove("is-swapping");
      }, 180);
    });
  });

  /* ---------- Demo modal ---------- */

  const modal = $("#demo-modal");
  let demoLang = "hinglish";
  let demoTimer = null;

  function openDemo(source) {
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    toast(
      source === "egg"
        ? "You found it — Ctrl+U is Codelore's whole soul. (I borrowed it from view-source. 😄)"
        : "Demo mode — same flow as the beta, just smaller."
    );
    $("#demo-input").focus();
  }
  function closeDemo() {
    modal.hidden = true;
    document.body.style.overflow = "";
    if (demoTimer) clearInterval(demoTimer);
    $("#demo-out").hidden = true;
  }

  ["try-demo-nav", "try-demo-hero", "try-demo-pricing", "try-demo-dl"].forEach((id) => {
    const b = document.getElementById(id);
    if (b) b.addEventListener("click", () => openDemo());
  });
  $$("[data-close-demo]").forEach((el) => el.addEventListener("click", closeDemo));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.hidden) closeDemo();
  });

  // Ctrl+U easter egg (Ctrl/Cmd+U usually opens view-source)
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "u") {
      e.preventDefault();
      openDemo("egg");
    }
  });

  // demo language chips
  $$(".demo-chips .chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      demoLang = btn.dataset.dlang;
      $$(".demo-chips .chip").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
        b.setAttribute("aria-pressed", String(b === btn));
      });
    });
  });

  // demo run — streams the explanation word by word
  const runBtn = $("#demo-run");
  if (runBtn) {
    runBtn.addEventListener("click", () => {
      const out = $("#demo-out");
      const textEl = $("#demo-text");
      const input = $("#demo-input").textContent || "";
      const isSample = /retry/.test(input) && /tries/.test(input);
      const text = isSample ? EXPLAIN[demoLang] : DEMO_FALLBACK;
      $("#demo-lang-label").textContent = isSample ? LANG_LABEL[demoLang] : LANG_LABEL.en;
      out.hidden = false;
      if (demoTimer) clearInterval(demoTimer);
      if (prefersReduced) {
        textEl.textContent = text;
        return;
      }
      out.classList.add("is-working");
      textEl.textContent = "";
      const words = text.split(" ");
      let w = 0;
      demoTimer = setInterval(() => {
        w += 1;
        textEl.textContent = words.slice(0, w).join(" ");
        if (w >= words.length) {
          clearInterval(demoTimer);
          out.classList.remove("is-working");
        }
      }, 38);
    });
  }

  /* ---------- Waitlist (demo) ---------- */

  const form = $("#waitlist-form");
  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const email = $("#waitlist-email").value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        toast("That email doesn't look right — try again?");
        $("#waitlist-email").focus();
        return;
      }
      try {
        const list = JSON.parse(localStorage.getItem("codelore-waitlist") || "[]");
        if (!list.includes(email)) list.push(email);
        localStorage.setItem("codelore-waitlist", JSON.stringify(list));
      } catch (_) { /* private mode etc. — still show success */ }
      toast("You're on the list ✦ " + email);
      form.reset();
      $("#waitlist-note").textContent = "Saved in this browser (" + (JSON.parse(localStorage.getItem("codelore-waitlist") || "[]").length) + " signup" + (JSON.parse(localStorage.getItem("codelore-waitlist") || "[]").length === 1 ? "" : "s") + " so far). Connect Supabase to collect for real.";
    });
  }

  /* ---------- Copy install command ---------- */

  const copyBtn = $("#copy-install");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText($("#install-cmd").textContent);
        copyBtn.textContent = "Copied";
        toast("Copied. (It'll work on launch day — this is the placeholder.)");
        setTimeout(() => (copyBtn.textContent = "Copy"), 2200);
      } catch (_) {
        toast("Copy didn't work here — select the line manually.");
      }
    });
  }

  /* ---------- Reveal on scroll ---------- */

  const revealEls = $$(".reveal");
  if ("IntersectionObserver" in window && !prefersReduced) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add("in");
            io.unobserve(en.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("in"));
  }

  /* ---------- Year ---------- */

  const yearEl = $("#year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();
})();

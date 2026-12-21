#!/usr/bin/env python3
"""Builds every page of datumatelier.uk from one shared head, header and footer.

Run from the repository root:  python3 _build/build.py
GitHub Pages does not publish folders starting with "_", so this script is never served.
Every page is written to the repository root, the home page included. Edit content here, not in
the HTML files.

The site shows the product plainly: light pages (paper and white), a dark opening on the home page
with the car in a black studio and the app in front of it, and the app's own screens wherever a page
explains what the app does. The screens are drawn in HTML and CSS (phone_*() and record_table()
below), so their words stay as sharp and as easy to change as the rest of the page. One stylesheet,
datum.css, and no script beyond the phone menu and the invitation form.

Pictures: assets/studio/ holds the studio renders of the car (Car Concept, CC BY 4.0, credited in
the footer): exhibit-1600 and -2400 (wide, 16:10), exhibit-phone and -780 (tall, for phones) and
car-thumb (the car as the app lists it). The link preview is assets/og/datum-1200x630.jpg, made
from _build/og.html at 1200x630.

The night drive that the home page used before (its source is the claude/home-road-v7 branch)
and the stills taken from it are no longer used by any page. assets/drive/, assets/stills/,
site.css, pages.css, pages.js and film.js stay for a while for pages that browsers may still hold
from before.
"""
from pathlib import Path
from html import escape
import hashlib
import json

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://datumatelier.uk"
OG_IMAGE = f"{SITE}/assets/og/datum-1200x630.jpg"


def v(path):
    """Asset address that changes whenever the file changes, so no browser mixes old and new files."""
    digest = hashlib.sha256((ROOT / path).read_bytes()).hexdigest()[:10]
    return f"/{path}?v={digest}"


NAV = [
    ("record", "/record.html", "The record"),
    ("keepers", "/keepers.html", "Keepers"),
    ("workshops", "/workshops.html", "Workshops"),
    ("buyers", "/buyers.html", "Buyers"),
    ("partners", "/partners.html", "Partners"),
]

# Who runs the site: shown on the home, partners and privacy pages.
OPERATOR = 'Vaishnav Deshmukh'
ADDRESS = '<span class="todo">[Service address]</span>'
EMAIL = '<a href="mailto:www.vaishnavdeshmukh@gmail.com">www.vaishnavdeshmukh@gmail.com</a>'


def head(title, description, path, robots="index, follow", extra=""):
    canonical = f'<link rel="canonical" href="{SITE}{path}">\n' if robots.startswith("index") else ""
    return f"""<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{escape(title)}</title>
<meta name="description" content="{escape(description)}">
<meta name="robots" content="{robots}">
{canonical}<meta name="theme-color" content="#F4F3EF">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:site_name" content="Datum Atelier">
<meta property="og:title" content="{escape(title)}">
<meta property="og:description" content="{escape(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="{SITE}{path}">
<meta property="og:image" content="{OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Datum Atelier: your car’s whole history, in one record. The app on a phone in front of the car.">
<meta property="og:locale" content="en_GB">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="/fonts/Archivo-wdth-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/Inter-Var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{v('datum.css')}">
{extra}</head>
"""


# The app's status bar icons, drawn once per page and used by every phone on it.
SPRITE = """<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
  <symbol id="i-sig" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx=".8"/><rect x="5" y="5.5" width="3" height="6.5" rx=".8"/><rect x="10" y="3" width="3" height="9" rx=".8"/><rect x="15" y="0" width="3" height="12" rx=".8"/></symbol>
  <symbol id="i-wifi" viewBox="0 0 16 12"><path d="M8 2.2c2.4 0 4.6.9 6.3 2.5l1.2-1.3A10.8 10.8 0 0 0 8 .4 10.8 10.8 0 0 0 .5 3.4l1.2 1.3A9 9 0 0 1 8 2.2Zm0 3.5c1.5 0 2.8.5 3.9 1.5l1.2-1.3A7.4 7.4 0 0 0 8 3.9a7.4 7.4 0 0 0-5.1 2l1.2 1.3c1-1 2.4-1.5 3.9-1.5Zm0 3.4c.6 0 1.1.2 1.5.6L8 11.5 6.5 9.7c.4-.4.9-.6 1.5-.6Z"/></symbol>
  <symbol id="i-bat" viewBox="0 0 27 12"><rect x=".5" y=".5" width="23" height="11" rx="3" fill="none" stroke="#fff" stroke-opacity=".45"/><rect x="2" y="2" width="17" height="8" rx="1.6"/><path d="M25 4v4c.8-.3 1.3-1.1 1.3-2S25.8 4.3 25 4Z" fill-opacity=".45"/></symbol>
</svg>
"""


def header(current, sprite=False):
    """One row on every screen: the brand, the pages, and the invitation.
    Phones keep the brand, Invitation and a Menu that drops a sheet of the pages."""
    def cur(key):
        return ' aria-current="page"' if key == current else ""
    links = "".join(f'<a href="{href}"{cur(key)}>{label}</a>' for key, href, label in NAV)
    return f"""<body>
{SPRITE if sprite else ""}<a class="skip-link" href="#main">Skip to content</a>
<header class="top">
  <div class="wrap top-row">
    <a class="brand" href="/">DATUM <small>ATELIER</small></a>
    <nav class="nav-desk" aria-label="Primary">{links}</nav>
    <div class="top-right">
      <a class="btn sm invite-btn" href="/invite.html"{cur("invite")}><span class="w">Request an invitation</span><span class="n">Invitation</span></a>
      <details class="menu">
        <summary>Menu</summary>
        <nav class="menu-sheet" aria-label="Primary, small screens">{links}</nav>
      </details>
    </div>
  </div>
</header>
<main id="main" tabindex="-1">
"""


CREDIT = ('The car pictured is <a href="https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept">Car Concept</a> '
          'by Eric Chadwick, &copy; 2024 Darmstadt Graphics Group GmbH, used under '
          '<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>: re-coloured, without its badges, and rendered for this site.')


def footer():
    return f"""</main>
<footer><div class="wrap foot">
  <div>
    <a class="brand" href="/">DATUM <small>ATELIER</small></a>
    <p>An independent project in development. Free while in development; pricing will be published before anyone pays.</p>
    <p class="small">Datum Atelier is not a vehicle ownership registry, a government database or an inspection authority. The sample car, its record and the app screens on this site are illustrative. {CREDIT}</p>
  </div>
  <div>
    <nav class="foot-links" aria-label="Who it is for"><a href="/keepers.html">For keepers</a><a href="/buyers.html">For buyers</a><a href="/workshops.html">For workshops</a><a href="/partners.html">Clubs and press</a></nav>
    <nav class="foot-links" aria-label="Site information"><a href="/record.html">The sample record</a><a href="/invite.html">Request an invitation</a><a href="/privacy.html">Privacy and site information</a></nav>
    <p class="small">Copyright &copy; 2026 Datum Atelier</p>
  </div>
</div></footer>
"""


MENU_JS = """<script>
/* The phone menu closes on a tap outside it, on Escape, on a link inside it, and when the window grows to desktop width. */
(function(){var m=document.querySelector('.top .menu');if(!m)return;
document.addEventListener('click',function(e){if(m.open&&!m.contains(e.target))m.open=false;});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&m.open){m.open=false;m.querySelector('summary').focus();}});
m.querySelector('.menu-sheet').addEventListener('click',function(e){if(e.target.closest('a'))m.open=false;});
var w=window.matchMedia&&matchMedia('(min-width:960px)');if(w){var f=function(q){if(q.matches)m.open=false;};if(w.addEventListener)w.addEventListener('change',f);else if(w.addListener)w.addListener(f);}})();
</script>
"""


def end(scripts=""):
    return f"{MENU_JS}{scripts}</body>\n</html>\n"


# ---------------------------------------------------------------- building blocks
def tag(state):
    cls = {"Live": "tag live", "In development": "tag dev", "Planned": "tag planned"}[state]
    return f'<span class="{cls}">{state}</span>'


def acts(*buttons):
    """Buttons in a row: (href, label) is the main one, (href, label, "ghost") a quiet one."""
    out = ""
    for b in buttons:
        cls = "btn ghost" if len(b) > 2 and b[2] == "ghost" else "btn"
        out += f'<a class="{cls}" href="{b[0]}">{b[1]}</a>'
    return f'<div class="acts">{out}</div>'


FINE = '<p class="fine">Free while in development · No adverts · Your data isn’t sold</p>'


def pg_hero(eyebrow, title, body, art=None):
    """The opening of a page: what it is about, and (where it helps) the app showing it."""
    solo = "" if art else " solo"
    art_html = f'\n  <div class="pg-art">{art}</div>' if art else ""
    return f"""<section class="pg-hero{solo}">
<div class="wrap pg-in">
  <div>
    <p class="eyebrow">{eyebrow}</p>
    <h1>{title}</h1>
    {body}
  </div>{art_html}
</div>
</section>
"""


def band(eyebrow, title, intro="", body="", white=False, anchor=None):
    """A section: a label and a heading (with an introduction beside it on wide screens), then the detail."""
    cls = "band white" if white else "band"
    idattr = f' id="{anchor}"' if anchor else ""
    lede = f'<p class="lede">{intro}</p>' if intro else ""
    solo = "" if intro else " solo"
    return f"""<section class="{cls}"{idattr}><div class="wrap">
<div class="band-hd{solo}"><div><p class="eyebrow">{eyebrow}</p><h2>{title}</h2></div>{lede}</div>
{body}
</div></section>
"""


def row(title, body, state=""):
    """A ruled line. Everything on the site is in development, which each page says once, so a
    line carries a status only when it differs from that: Planned, meaning not built yet."""
    mark = tag(state) if state == "Planned" else "<span></span>"
    return f'<div class="row"><h3>{title}</h3><p>{body}</p>{mark}</div>'


def steps(items, four=False):
    lis = "".join(f'<li><h3>{h}</h3><p>{p}</p>{extra}</li>' for h, p, extra in items)
    return f'<ol class="steps{" s4" if four else ""}">{lis}</ol>'


GRADES = {1: "Recorded", 2: "Supported by evidence", 3: "Independently corroborated"}


def grade(n):
    """A grade, drawn as one, two or three bars and named in words."""
    return f'<span class="g g{n}"><i><span></span></i>{GRADES[n]}</span>'


# ---------------------------------------------------------------- the app's screens
# The sample car: one imagined car, the same on every page. Its timeline in the app, newest first:
# (mileage, date, title, detail, grade or 0, kind)
TIMELINE = [
    ("64,210", "20 Nov 2026", "Timing belt and water pump", "Specialist · invoice, 4 photos", 2, ""),
    ("62,905", "12 Apr 2025", "Annual service", "Oil and filter, brake fluid · invoice", 2, ""),
    ("61,380", "3 Sep 2024", "Change of keeper", "Mileage photographed · 3 documents", 0, "keeper"),
    ("60,904", "18 Jun 2024", "MOT passed", "Test certificate", 3, ""),
    ("58,300", "2 Feb 2024", "Four new tyres", "Keeper’s note", 1, ""),
]

SB = ('<div class="sb"><span>9:41</span><span class="sb-i"><svg viewBox="0 0 18 12"><use href="#i-sig"/></svg>'
      '<svg viewBox="0 0 16 12"><use href="#i-wifi"/></svg><svg viewBox="0 0 27 12"><use href="#i-bat"/></svg></span></div>')
TABBAR = ('<div class="tabbar">'
          '<span class="on"><svg viewBox="0 0 24 24"><path d="M5 6h14M5 12h14M5 18h9"/></svg>Record</span>'
          '<span><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Add</span>'
          '<span><svg viewBox="0 0 24 24"><path d="M4 12h13M13 7l5 5-5 5"/></svg>Hand on</span>'
          '<span><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5"/></svg>You</span>'
          '</div>')
LOCK = '<svg class="lock" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
CAR_THUMB = '<img src="/assets/studio/car-thumb.webp" alt="" width="720" height="405" loading="lazy" decoding="async">'
CAR_THUMB_EAGER = '<img src="/assets/studio/car-thumb.webp" alt="" width="720" height="405" decoding="async">'
INVOICE = ('<div class="ph inv"><div class="h"><span>INVOICE</span><span>No. 4471</span></div><div class="ln m"></div><div class="ln"></div>'
           '<div class="ln s"></div><div class="ln m"></div><div class="tot"><span>Total</span><span>£ ···</span></div><span class="lbl">Invoice</span></div>')
ODOMETER = ('<div class="ph odo"><div class="dig">' + "".join(f"<span>{d}</span>" for d in "064210") +
            '</div><span class="lbl">Odometer</span></div>')


def tl(n):
    out = ""
    for mi, date, title, sub, g, kind in TIMELINE[:n]:
        cls = f' class="{kind}"' if kind else ""
        out += (f'<li{cls}><span class="mi">{mi} · {date}</span><b>{title}</b><span class="s">{sub}</span>'
                f'{grade(g) if g else ""}</li>')
    return f'<ol class="tl">{out}</ol>'


def phone(label, inner):
    return f'<div class="phone" role="img" aria-label="{escape(label)}"><div class="scr">{SB}{inner}</div></div>'


def phone_record():
    """The car's record: the car, its tabs, its timeline."""
    return phone("The Datum Atelier app showing the sample car’s record: 64,210 miles, 31 entries, and its timeline, newest first: "
                 "timing belt and water pump, annual service, change of keeper, MOT passed.",
                 '<div class="nav-r"><span>‹ Cars</span><span class="x">•••</span></div>'
                 f'<div class="carrow">{CAR_THUMB_EAGER}<div><b>The sample car</b><span>64,210 miles</span><span>31 entries</span></div></div>'
                 '<div class="seg"><span class="on">Timeline</span><span>Evidence</span><span>Hand on</span></div>'
                 + tl(4) + TABBAR)


def phone_timeline():
    return phone("The car’s timeline: each entry with its mileage, date, evidence and how well it is supported; a change of keeper is marked.",
                 '<div class="nav-r"><span>‹ Cars</span><span class="x">•••</span></div>'
                 '<p class="ttl">The sample car</p>'
                 '<div class="seg"><span class="on">Timeline</span><span>Evidence</span><span>Hand on</span></div>'
                 + tl(5))


def phone_add():
    return phone("Adding an entry: a photo of the invoice and of the odometer reading 64,210; the title, mileage, date and who did the work; "
                 "a private note that stays with the keeper.",
                 '<div class="nav-r"><span class="x">Cancel</span><b>New entry</b><span>Save</span></div>'
                 f'<div class="shots">{INVOICE}{ODOMETER}</div>'
                 '<div class="fields"><div><span>Title</span><b>Timing belt and water pump</b></div>'
                 '<div><span>Mileage</span><b>64,210<span class="ok">from photo</span></b></div>'
                 '<div><span>Date</span><b>20 Nov 2026</b></div>'
                 '<div><span>Done by</span><b>Specialist workshop</b></div></div>'
                 '<div class="pnote"><span>PRIVATE NOTE · STAYS WITH YOU</span>Done before the coast run.</div>'
                 '<div class="grow"></div><div class="cta-bar"><span class="b">Add to the record</span></div>')


def phone_handon():
    return phone("Handing the record on: ticked to go with the car are mileage readings, services and MOTs; drives are not ticked; "
                 "private notes, receipts and photos, and what you paid stay with you; the buyer accepts with a passcode.",
                 '<div class="nav-r"><span>‹ Record</span><b>Hand on</b><span class="x"> </span></div>'
                 '<p class="sect">GOES WITH THE CAR</p><div class="list">'
                 '<div><span class="cb on"></span>Mileage readings<span class="n">31</span></div>'
                 '<div><span class="cb on"></span>Services<span class="n">22</span></div>'
                 '<div><span class="cb on"></span>MOTs<span class="n">9</span></div>'
                 '<div><span class="cb"></span>Drives<span class="n">6</span></div></div>'
                 '<p class="sect">STAYS WITH YOU</p><div class="list mine">'
                 f'<div>{LOCK}Private notes</div><div>{LOCK}Receipts and photos</div><div>{LOCK}What you paid</div></div>'
                 '<div class="pass"><span>Buyer’s passcode</span><b>482 917</b></div>'
                 '<div class="grow"></div><div class="cta-bar"><span class="b">Send to the buyer</span>'
                 '<span class="h">Only the buyer you name can accept.</span></div>')


# The sample record as a buyer receives it, newest first:
# (date, mileage, title, detail, grade or the keeper's words, evidence, kind)
RECORD = [
    ("20 Nov 2026", "64,210", "Timing belt and water pump", "Specialist workshop", 2, "Invoice, 4 photos", ""),
    ("12 Apr 2025", "62,905", "Annual service", "Oil and filter, brake fluid", 2, "Invoice", ""),
    ("3 Sep 2024", "61,380", "Change of keeper", "Marked “From the previous keeper” before this", 2, "3 documents", "keeper"),
    ("18 Jun 2024", "60,904", "MOT passed", "No advisories", 3, "Test certificate", ""),
    ("2 Feb 2024", "58,300", "Four new tyres", "Keeper’s note", 1, "No evidence attached", ""),
    ("9 Mar 2022", "52,115", "Recommissioned after restoration", "Specialist workshop", 2, "Invoice, 12 photos", ""),
    ("2019 to 2021", "—", "No record found", "Two years without entries", "Keeper: “Laid up during a restoration.”", "Shown, not hidden", "gap"),
    ("2 Feb 2018", "48,770", "Clutch replaced", "Keeper’s note", 1, "No evidence attached", ""),
]


def record_table(which, foot, compact=False):
    rows = ""
    for i in which:
        d, m, t, s, g, ev, kind = RECORD[i]
        words = grade(g) if isinstance(g, int) else g
        gq = "gq" if isinstance(g, int) else "gq q"
        cls = f' class="{kind}"' if kind else ""
        rows += (f'<li{cls}><span class="d">{d}</span><span class="m">{m}</span><span class="t"><b>{t}</b><span>{s}</span></span>'
                 f'<span class="{gq}">{words}</span><span class="ev">{ev}</span></li>')
    legend = "" if compact else f'<div class="legend">{grade(1)}{grade(2)}{grade(3)}</div>'
    return f"""<div class="rec{" compact" if compact else ""}" role="group" aria-label="The sample record, as a buyer sees it">
  <div class="rec-hd">{CAR_THUMB}<div><b>The sample car</b><span class="sub">Illustrative · 64,210 miles · 31 entries · 2 keepers</span></div>{legend}</div>
  <ol class="rec-rows">{rows}</ol>
  <div class="rec-ft">{foot}</div>
</div>"""


NOT_INSPECTION = "<span>A record isn’t an inspection: it doesn’t prove ownership, condition or mileage.</span>"

ENTRY = f"""<div class="entry" role="img" aria-label="An entry as a workshop adds it, signed at the ramp: timing belt and water pump at 64,210 miles on 20 November 2026, with photos of the invoice and the odometer, done by a specialist workshop and signed by the technician, graded supported by evidence, with the keeper’s note: done before the coast run.">
  <div class="entry-hd"><span>ENTRY 14 · 20 NOV 2026</span><span class="seal">Signed at the ramp</span></div>
  <p class="entry-t">Timing belt and water pump</p>
  <div class="entry-pics">{INVOICE}{ODOMETER}</div>
  <dl class="entry-rows">
    <div><dt>Mileage</dt><dd class="fig">64,210 miles</dd></div>
    <div><dt>Done by</dt><dd>Specialist workshop, signed by the technician</dd></div>
    <div><dt>Evidence</dt><dd>Invoice and 4 photos{grade(2)}</dd></div>
    <div><dt>Keeper</dt><dd>“Done before the coast run.”</dd></div>
  </dl>
</div>"""


# ---------------------------------------------------------------- the home page
JSONLD = ('<script type="application/ld+json">\n' + json.dumps({
    "@context": "https://schema.org", "@graph": [
        {"@type": "WebSite", "@id": f"{SITE}/#website", "url": f"{SITE}/", "name": "Datum Atelier", "inLanguage": "en-GB",
         "publisher": {"@id": f"{SITE}/#org"}},
        {"@type": "Organization", "@id": f"{SITE}/#org", "name": "Datum Atelier", "url": f"{SITE}/",
         "description": "An independent project in development: an app that keeps a car’s whole history in one record, with the evidence beside each entry.",
         "founder": {"@type": "Person", "name": OPERATOR}},
    ]}, ensure_ascii=False) + '\n</script>\n')
# Old addresses that pointed into the earlier home pages keep working.
DEEP_LINKS = ("<script>(function(){var m={record:'/record.html',method:'/record.html',workshops:'/workshops.html',studies:'/keepers.html',"
              "network:'/partners.html',invite:'/invite.html'};function go(){var h=location.hash.slice(1);if(m[h])location.replace(m[h]);}"
              "go();window.addEventListener('hashchange',go);})();</script>\n")

home = head("Datum Atelier: your car’s whole history, in one record",
            "Keep every service, repair and mileage reading with the invoice or photo that proves it. When you sell, the record goes with the car; your receipts, notes and what you paid stay with you.",
            "/", extra=JSONLD + DEEP_LINKS)
home += header("", sprite=True)
home += f"""<section class="hero dark" aria-labelledby="h-hero">
  <div class="wrap hero-top">
    <h1 id="h-hero">Your car’s whole history, in one record.</h1>
    <div>
      <p class="lede">Add every service, repair and mileage reading with the invoice or photo that proves it. When you sell, the record goes with the car. <b>Your receipts, notes and what you paid stay with you.</b></p>
      {acts(("/invite.html", "Request an invitation"), ("/record.html", "See a sample record", "ghost"))}
      {FINE}
    </div>
  </div>
  <div class="stage">
    <div class="stage-pic"><picture>
      <source media="(max-width:699px)" srcset="/assets/studio/exhibit-phone-780.webp 780w, /assets/studio/exhibit-phone.webp 1170w" sizes="100vw" width="1170" height="2340">
      <img src="/assets/studio/exhibit-1600.webp" srcset="/assets/studio/exhibit-1600.webp 1600w, /assets/studio/exhibit-2400.webp 2400w" sizes="(min-width:1024px) 88vw, 100vw" width="2400" height="1500" alt="The sample car, a red coupé, in a black studio lit from above. An imagined car, rendered for this site." fetchpriority="high" decoding="async">
    </picture></div>
    <div class="stage-phone">{phone_record()}</div>
  </div>
</section>

<section class="band problem wrap" aria-labelledby="h-problem">
  <div class="band-hd">
    <div><p class="eyebrow">The problem</p><h2 id="h-problem">Most car histories are a folder of paper.</h2></div>
    <p class="lede">And a folder is easy to lose, hard to check, and shares more than you mean to when the car is sold.</p>
  </div>
  <div class="three">
    <div><span class="k">01</span><h3>Paper goes missing</h3><p>Stamps fade, invoices sit in a drawer, and the folder doesn’t always go with the car.</p></div>
    <div><span class="k">02</span><h3>Buyers can’t check it</h3><p>A stamp says a service happened. Not what was done, at what mileage, or by whom.</p></div>
    <div><span class="k">03</span><h3>Selling shares too much</h3><p>Hand over the folder and you also hand over what you paid, your notes and where you live.</p></div>
  </div>
  <div class="answer"><span class="dot" aria-hidden="true"></span><p>Datum Atelier keeps the history with the car, with the proof beside each entry, and you choose what passes on.</p></div>
</section>

<section class="band white" id="how" aria-labelledby="h-how"><div class="wrap">
  <div class="band-hd">
    <div><p class="eyebrow">How it works</p><h2 id="h-how">Three steps, all on your phone.</h2></div>
    <p class="lede">No new habits. You take the photos you would take anyway, and the app files them in the right place.</p>
  </div>
  <div class="screens">
    <div class="screen"><div class="tile">{phone_add()}</div>
      <p class="screen-n">01</p><h3>Add an entry in a minute</h3>
      <p>Photograph the invoice and the odometer. The entry goes on the car’s timeline at the right mileage, with its proof attached.</p></div>
    <div class="screen"><div class="tile">{phone_timeline()}</div>
      <p class="screen-n">02</p><h3>See the car’s whole life</h3>
      <p>Services, MOTs, mileage readings and drives on one line. Each entry shows how well it is supported, and gaps are shown, not hidden.</p></div>
    <div class="screen"><div class="tile">{phone_handon()}</div>
      <p class="screen-n">03</p><h3>Hand it on when you sell</h3>
      <p>Tick what goes with the car. The buyer you name accepts with a passcode. Your receipts, notes and prices stay with you.</p></div>
  </div>
</div></section>

<section class="band wrap" id="buyer" aria-labelledby="h-buyer">
  <div class="band-hd">
    <div><p class="eyebrow">For the next keeper</p><h2 id="h-buyer">A buyer sees what’s proven, and what’s missing.</h2></div>
    <p class="lede">Every entry says how well it is supported. Gaps show as gaps, with the keeper’s explanation. Nothing can be quietly removed before a sale.</p>
  </div>
  {record_table([0, 1, 2, 3, 6, 7], NOT_INSPECTION + '<a href="/record.html">Open the sample record →</a>')}
  <div class="notes3">
    <div><h3>Graded, entry by entry</h3><p>Recorded by the keeper, supported by evidence, or confirmed by a second qualified party. You see which.</p></div>
    <div><h3>Gaps in plain sight</h3><p>A missing period shows as “No record found”, never hidden and never called neglect.</p></div>
    <div><h3>Nothing quietly removed</h3><p>A seller can’t delete entries before a sale without leaving a visible mark.</p></div>
  </div>
</section>

<section class="band white" aria-labelledby="h-who"><div class="wrap">
  <div class="band-hd solo"><div><p class="eyebrow">Who it’s for</p><h2 id="h-who">Made for everyone around a car.</h2></div></div>
  <div class="who">
    <a class="card" href="/keepers.html"><span class="k">Keepers and collectors</span><h3>Keep the story your car has earned.</h3><p>One dated history per car, with evidence beside every entry and your own notes kept apart.</p><span class="go">For keepers →</span></a>
    <a class="card" href="/buyers.html"><span class="k">Buyers</span><h3>Know what you’re buying, and what’s missing.</h3><p>See how each entry is supported before you hand over the money.</p><span class="go">For buyers →</span></a>
    <a class="card" href="/workshops.html"><span class="k">Workshops {tag("Planned")}</span><h3>Your work, signed and kept with the car.</h3><p>A minute at the ramp: forward the invoice, add two photos, and your name stays on the work.</p><span class="go">For workshops →</span></a>
  </div>
</div></section>

<section class="band wrap" aria-labelledby="h-trust">
  <div class="band-hd">
    <div><p class="eyebrow">Why trust it</p><h2 id="h-trust">Independent, and on the keeper’s side.</h2></div>
    <p class="lede">The record is yours. Nothing is shared unless you share it, and you can take it with you at any time.</p>
  </div>
  <div class="trust">
    <div><b>No adverts</b><p>Nothing to sell you while you look after your car.</p></div>
    <div><b>No paid placement</b><p>No workshop or dealer can pay to be shown.</p></div>
    <div><b>No insurance commission</b><p>No upsell, and no cut from anyone.</p></div>
    <div><b>Your data isn’t sold</b><p>Not to insurers, dealers or anyone else.</p></div>
    <div><b>Your address stays on your phone</b><p>Drives are kept without where you live.</p></div>
    <div><b>Export everything</b><p>A PDF and an open data file that open without us.</p></div>
  </div>
  <p class="who-runs"><b>Who’s behind it.</b> Datum Atelier is an independent project run by {OPERATOR}. It is free while in development, and pricing will be published before anyone pays.</p>
</section>

<section class="band white" aria-labelledby="h-now"><div class="wrap">
  <div class="band-hd solo"><div><p class="eyebrow">Where it stands</p><h2 id="h-now">Honest about what’s ready.</h2></div></div>
  <div class="status">
    <div>{tag("Live")}<p><b>This website and the sample record.</b> Open the record to see exactly what a buyer would see.</p></div>
    <div>{tag("In development")}<p><b>The app,</b> and choosing what goes with the car at a handover.</p></div>
    <div>{tag("Planned")}<p><b>Workshops adding entries,</b> signed at the ramp. We’re talking to independent specialists now.</p></div>
  </div>
</div></section>

<section class="band wrap" id="act" aria-labelledby="h-act">
  <div class="cta-in">
    <div><h2 id="h-act">Be one of the first keepers.</h2><p class="lede">The app is in development. Request an invitation to be among the first to try it with your own car.</p></div>
    <div>{acts(("/invite.html", "Request an invitation"), ("/record.html", "See a sample record", "ghost"))}{FINE}</div>
  </div>
</section>
"""
home += footer() + end()

# ---------------------------------------------------------------- the record
record = head("The sample record, Datum Atelier",
              "One car, one dated history: every entry says where it came from and what supports it, and gaps are shown plainly.",
              "/record.html")
record += header("record", sprite=True)
record += pg_hero("The sample record", "One car, one record.",
                  """<p class="lede">This is a Datum record: one imagined car’s history, newest first, as a buyer would receive it. Every entry says where it came from and what supports it, and gaps are shown plainly.</p>
    <p class="note">Illustrative. The car, the people and the entries are imagined.</p>""")
record += f"""<section class="band first"><div class="wrap">
{record_table(range(len(RECORD)), NOT_INSPECTION + '<span>Showing 8 of 31 entries</span>')}
</div></section>
"""
record += band("How to read it", "Every entry is graded.",
               "The record never claims more than it can support. It doesn’t certify ownership, condition or mileage.",
               f"""<div class="cols c3 ladder">
  <div>{grade(1)}<p>Each entry carries a source, a date and the person who made it.</p></div>
  <div>{grade(2)}<p>Invoices, photographs and documents sit beside the claim they support.</p></div>
  <div>{grade(3)}<p>A second qualified party confirms the work, so one voice is never the only witness.</p>{tag("Planned")}</div>
</div>""", white=True)
record += band("What isn’t there", "Gaps are part of the story.", "",
               f"""<div class="callout"><div><h3>No record found, shown plainly</h3><p>A missing year is shown as “No record found”, never hidden and never called neglect. Keepers can explain a gap, for example a car laid up off the road, and official records can support the explanation.</p></div>{tag("Planned")}</div>
<div class="callout"><div><h3>A good record is not an inspection</h3><p>A Datum record doesn’t prove ownership, condition or that a mileage reading is true. Check the car’s official history, and have it inspected by someone you trust.</p></div></div>""")
record += f"""<section class="band white"><div class="wrap split">
  <div>
    <p class="eyebrow">What stays with you</p>
    <h2>You choose what goes with the car.</h2>
    <p class="lede">When the car is sold, its history goes with it, and only what you tick. Your private notes, your receipts and photos, and what you paid stay with you.</p>
    <ul class="bullets">
      <li><span><b>Drives are memories.</b> A drive is kept apart from the mechanical facts, with its start and finish trimmed, and goes with the car only if you tick it.</span></li>
      <li><span><b>Only the buyer you name.</b> The buyer accepts with a passcode, and nobody else can open the handover.</span></li>
      <li><span><b>Take it with you.</b> Export everything as a PDF and an open data file that open without us. {tag("Planned")}</span></li>
    </ul>
  </div>
  <div class="pg-art"><div class="tile">{phone_handon()}</div></div>
</div></section>
"""
record += band("How it works", "From the garage to the record.", "",
               steps([("The car", "Kept in the garage, used on the road.", ""),
                      ("A passport", "A QR code links the car to its record.", tag("Planned")),
                      ("The work", "Recorded at the ramp and signed by the person who did it.", ""),
                      ("The record", "Evidence beside each entry, in one history that lasts.", "")], four=True)
               + acts(("/invite.html", "Request an invitation"), ("/keepers.html", "For keepers", "ghost")))
record += footer() + end()

# ---------------------------------------------------------------- keepers
keepers = head("For keepers and collectors, Datum Atelier",
               "Keep the story your car has earned: every service, receipt and mileage reading, with its evidence beside it and the gaps in plain sight.",
               "/keepers.html")
keepers += header("keepers", sprite=True)
keepers += pg_hero("For keepers and collectors", "Keep the story your car has earned.",
                   f"""<p class="lede">One dated history for each car, with the evidence beside every entry. Your own notes and memories stay apart from the mechanical facts, and stay yours.</p>
    {acts(("/invite.html?role=owner", "Request an invitation"), ("/record.html", "See the sample record", "ghost"))}""",
                   art=f'<div class="tile">{phone_add()}</div>')
keepers += band("What worries keepers, answered", "The usual ways a car’s history gets lost.", "",
                f"""<div class="rows">
  {row("Paperwork goes missing", "Photograph a receipt once and it stays with the car’s record, next to the work it proves.", "In development")}
  {row("Gaps cost money at sale", "Gaps are shown plainly, with room to explain them, so a buyer isn’t left guessing.", "Planned")}
  {row("Your address gets shared", "The home address never leaves your device, and nothing is shared unless you choose to share it.", "In development")}
  {row("The app shuts down", "Export everything as a PDF and an open data file, and keep a copy that opens without us.", "Planned")}
  {row("Being sold to", "No adverts, no insurance upsell, and your data isn’t sold.", "Live")}
</div>""")
keepers += band("Several cars", "One record per car, ready for any handover.",
                "Export a car’s full history for an insurer, an auction house or your family, in a form they can read without an account.",
                tag("Planned") + acts(("/invite.html?role=collector", "Request an invitation as a collector"), ("/record.html", "See the sample record", "ghost")),
                white=True)
keepers += footer() + end()

# ---------------------------------------------------------------- workshops
workshops = head("For workshops and technicians, Datum Atelier",
                 "Your work, signed and kept with the car. Designed for independent specialists: log a job at the ramp from the invoice you already send.",
                 "/workshops.html")
workshops += header("workshops")
workshops += pg_hero("For workshops and technicians", "Your work, signed and kept with the car.",
                     f"""<p class="lede">Designed for independent specialists who want good work to stay visible long after the car leaves the ramp.</p>
    {acts(("/invite.html?role=workshop", "Join the workshop pilot"))}
    <p class="note">{tag("Planned")}&nbsp; This is the design we want to test with workshops, not a working service yet.</p>""",
                     art=ENTRY)
workshops += band("How it would work", "No new software. A minute at the ramp.", "",
                  steps([("Scan or forward", "Scan the car’s code, or forward the invoice you already email to the customer.", ""),
                         ("Add the proof", "Two photographs and a line about what you found.", ""),
                         ("Signed and kept", "The entry carries your name and stays with the car through every keeper.", "")]))
workshops += band("What is in it for you", "Credit where the work happens.", "",
                  f"""<div class="rows">
  {row("Your name on your work", "Every car you have worked on carries a signed record of what you did.", "Planned")}
  {row("Fewer disputes", "The invoice and photographs sit beside the claim, so questions are settled by evidence.", "Planned")}
  {row("What we will not do", "No ratings, no leaderboards, no selling your customers’ data, and no system to replace the one you run.", "Live")}
</div>""", white=True)
workshops += band("The pilot", "We’re looking for a few independent workshops to shape this with us.",
                  "A short conversation, then trying early versions on real jobs if it suits you. No cost, and no commitment.",
                  acts(("/invite.html?role=workshop", "Join the workshop pilot")))
workshops += footer() + end()

# ---------------------------------------------------------------- buyers
buyers = head("For buyers, Datum Atelier",
              "Know what you’re buying, and what’s missing: a Datum record shows how each entry is supported and where the history has gaps.",
              "/buyers.html")
buyers += header("buyers")
buyers += pg_hero("For buyers", "Know what you’re buying, and what’s missing.",
                  f"""<p class="lede">When a car comes with a Datum record, you see how each entry is supported before you hand over the money.</p>
    {acts(("/record.html", "See the sample record"))}""",
                  art=record_table([0, 2, 6, 7], '<a href="/record.html">Open the sample record →</a>', compact=True))
buyers += band("What a buyer sees", "The whole history, graded honestly.", "",
               f"""<div class="rows">
  {row("Every entry graded", "Recorded, supported by evidence, or independently corroborated. You see which.", "In development")}
  {row("Gaps in plain sight", "Missing periods show as “No record found”, with any explanation the keeper has given.", "Planned")}
  {row("Nothing quietly removed", "The seller can’t hide entries before a sale. A removal leaves a visible mark.", "Planned")}
</div>""")
buyers += band("What a record cannot do", "A good record is not an inspection.",
               "A Datum record doesn’t prove ownership, condition or that a mileage reading is true. Check the car’s official history and have it inspected by someone you trust.",
               acts(("/invite.html?role=other", "Request an invitation"), ("/keepers.html", "For keepers", "ghost")), white=True)
buyers += footer() + end()

# ---------------------------------------------------------------- partners
partners = head("Partners and press, Datum Atelier",
                "Clubs, registers, heritage bodies, industry and press: certificates count as evidence in the record, shared only with the keeper’s permission.",
                "/partners.html")
partners += header("partners")
partners += pg_hero("Clubs, industry and press", "Your certificates count as evidence.",
                    f"""<p class="lede">Datum works alongside the people who already keep marque history. It recognises your records, and never replaces them.</p>
    {acts(("/invite.html?role=other", "Start a conversation"))}""")
# every line here is planned, so the section says so once instead of on each line
partners += band("Who we want to talk to", "Partners in the car’s life.", "",
                 f"""{tag("Planned")}
<div class="rows" style="margin-top:20px">
  {row("Clubs, registers and heritage bodies", "Certificates and register entries can sit in the record as evidence, credited to you. Datum has no marketplace and does not compete for your members.")}
  {row("Insurers, valuers and auction houses", "Records shared only with the keeper’s permission, in open formats you can read without an account.")}
  {row("Garage software", "Connections to the systems workshops already use, so nobody types a job twice.")}
</div>""")
partners += band("Engineering directions", "Further out, and clearly labelled.",
                 "The record comes first. These are directions under exploration, with no performance claims or launch dates.",
                 """<div class="cols c2">
  <div><h3>Datum ADAS</h3><p>Presenting the car’s own information in the windscreen: navigation, diagnostics and its record, with no subscription fees and no data selling. Early technology preview, SAE Level 0.</p></div>
  <div><h3>Vision intelligence</h3><p>Computer vision that understands the scene on the device, rather than streaming footage to a cloud.</p></div>
</div>""", white=True)
partners += band("Press and investors", "Who is behind Datum.",
                 f"Datum Atelier is an independent project run by {OPERATOR}. Write to {EMAIL}.",
                 acts(("/invite.html?role=other", "Start a conversation")))
partners += footer() + end()

# ---------------------------------------------------------------- invite
invite = head("Request an invitation, Datum Atelier",
              "Request an invitation to try Datum. We invite keepers and workshops in small groups, so we can talk to every one.",
              "/invite.html")
invite += header("invite")
invite += pg_hero("Invitation", "Request an invitation.",
                  """<p class="lede" id="invite-lede" data-live="We invite keepers and workshops in small groups, so we can talk to every one. We use your email only to arrange that.">This form is a preview. It does not send an invitation request or collect your details yet.</p>
    <p class="note">Free while in development. Pricing will be published before anyone pays. <a href="/privacy.html">Privacy and site information</a></p>""")
invite += """<section class="band first"><div class="wrap"><div class="form-wrap">
  <form class="invite-form" id="invite-form" novalidate data-endpoint="/api/invite" data-sitekey="">
    <div class="field">
      <label for="if-email">Email</label>
      <input id="if-email" name="email" type="email" autocomplete="email" inputmode="email" required maxlength="254" placeholder="you@example.com" aria-describedby="if-email-err">
      <p class="field-err" id="if-email-err" hidden></p>
    </div>
    <fieldset class="field" aria-describedby="if-role-err">
      <legend>Which describes you best?</legend>
      <label class="choice"><input type="radio" name="role" value="owner"> I keep a car</label>
      <label class="choice"><input type="radio" name="role" value="collector"> I keep several cars</label>
      <label class="choice"><input type="radio" name="role" value="workshop"> I run or work in a workshop</label>
      <label class="choice"><input type="radio" name="role" value="other"> Something else</label>
      <p class="field-err" id="if-role-err" hidden></p>
    </fieldset>
    <div class="field">
      <label for="if-note">Your car, or your workshop <span class="opt">(optional)</span></label>
      <textarea id="if-note" name="note" maxlength="500" placeholder="A sentence is enough."></textarea>
    </div>
    <label class="choice consent"><input type="checkbox" name="updates" id="if-updates"> Email me occasional news about Datum. Optional, and you can stop at any time.</label>
    <div class="hp" aria-hidden="true"><label for="if-company">Company</label><input id="if-company" name="company" type="text" tabindex="-1" autocomplete="off"></div>
    <div id="if-turnstile" class="turnstile-slot"></div>
    <button class="btn" type="submit">Preview response</button>
    <p class="form-note" id="form-note" role="status" aria-live="polite">Preview only. Nothing leaves your device yet.</p>
  </form>
</div></div></section>
"""
invite += footer() + end(f'<script src="{v("invite.js")}" defer></script>\n')

# ---------------------------------------------------------------- privacy
privacy = head("Privacy and site information, Datum Atelier",
               "Who runs datumatelier.uk, what the site stores and sends, and your rights.",
               "/privacy.html")
privacy += header("privacy")
privacy += pg_hero("Site information", "Privacy and site information",
                   '<p class="lede">Who runs this website, what it stores and sends, and what you can ask of us. Written for the site as it works today.</p>')
privacy += f"""<section class="band first"><div class="wrap"><div class="prose">
<h2>Who runs this site</h2>
<p>Datum Atelier is an independent automotive software project in development. It is a trading name, not a limited company.</p>
<dl class="facts"><dt>Operated by</dt><dd>{OPERATOR}</dd><dt>Email</dt><dd>{EMAIL}</dd></dl>

<h2>What this site collects today</h2>
<p><b>Form status: preview.</b> The invitation form does not send anything yet, and nothing you enter leaves your device. When it is switched on, this line will say so and give the date.</p>
<p>There are no advertising or tracking cookies on this site, and the site stores nothing in your browser.</p>
<p><b>Visit counts.</b> We use Cloudflare Web Analytics to see how many people visit and which pages they read. It does not use cookies or store anything in your browser, and it does not identify you. It records the page visited, the page you came from, your browser and device type, and your approximate country. See the <a href="https://www.cloudflare.com/web-analytics/">Cloudflare Web Analytics page</a> and the <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare privacy policy</a>.</p>

<h2>If you request an invitation</h2>
<p>Once the form is switched on, this is exactly what happens to what you send.</p>
<dl class="facts">
  <dt>What we keep</dt><dd>Your email address, the option that describes you (keeper, collector, workshop or something else), the note you write if any, and whether you asked for news by email, with the exact wording you agreed to and the date.</dd>
  <dt>Why</dt><dd>To invite you to try Datum and talk to you about it. If, and only if, you tick the separate news box, to send occasional news about Datum.</dd>
  <dt>Lawful basis</dt><dd>Your consent. You can withdraw it at any time by writing to {EMAIL}, and every news email will include a way to stop.</dd>
  <dt>Where it is kept</dt><dd>In a database run by Cloudflare, which acts on our instructions as our processor. Cloudflare may process data outside the UK under the safeguards in its data processing terms.</dd>
  <dt>Spam check</dt><dd>Cloudflare Turnstile checks that a person is using the form. It loads only on the invitation page and processes technical information about your browser for that purpose. See the <a href="https://www.cloudflare.com/turnstile-privacy-policy/">Turnstile privacy notice</a>.</dd>
  <dt>How long</dt><dd>Deleted automatically 24 months after you last sent the form, or sooner if you ask.</dd>
  <dt>Who sees it</dt><dd>Only the person who runs Datum. It is not sold, published or shared.</dd>
</dl>
<p>Sending the form does not trigger an automatic email.</p>

<h2>Hosting and security</h2>
<p>The site is hosted by GitHub Pages and delivered through Cloudflare. To deliver and protect the site, they process technical information about each request, such as your IP address and browser type. Cloudflare may run a security check and set a cookie that is strictly necessary to tell people from automated traffic. See the <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub privacy statement</a> and the <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare privacy policy</a>.</p>

<h2>Your rights</h2>
<p>Under UK data protection law you can ask what information we hold about you, and ask for it to be corrected or deleted. Write to {EMAIL}. If you are unhappy with how we handle your information, you can complain to the Information Commissioner’s Office at <a href="https://ico.org.uk/make-a-complaint/">ico.org.uk</a>.</p>

<h2>Pictures, app screens and type</h2>
<p>The car on this site, the sample car, is imagined: it is not a customer’s car, and no picture of it is a photograph. It is rendered for this site in a studio scene.</p>
<p>The car is <a href="https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept">Car Concept</a> by Eric Chadwick, &copy; 2024 Darmstadt Graphics Group GmbH, used under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. We re-coloured and simplified it and removed its badges.</p>
<p>The app is in development. The app screens on this site are drawn for it, to show how the app will work, and the record they show is the sample car’s, with imagined entries.</p>
<p>Typefaces: Archivo, Inter and IBM Plex Mono, used under the SIL Open Font Licence.</p>
<p class="note">Last updated 21 December 2026.</p>
</div></div></section>
"""
privacy += footer() + end()

# ---------------------------------------------------------------- 404
notfound = head("No record at this address, Datum Atelier", "This page does not exist. It may have moved when the Datum Atelier site was reorganised.", "/404.html", robots="noindex")
notfound += header("")
notfound += pg_hero("404", "No record found at this address.",
                    f"""<p class="lede">The page may have moved when the site was reorganised. Start again from the beginning.</p>
    {acts(("/", "Go to the home page"), ("/record.html", "See the sample record", "ghost"))}""")
notfound += footer() + end()


def moved(to, label):
    """An old address that now lives elsewhere: noindex, and straight on to the new one."""
    return f"""<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Datum Atelier</title>
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url={to}">
<script>location.replace('{to}' + location.hash)</script>
</head>
<body style="margin:0;background:#F4F3EF;color:#0B0B0C;font:16px/1.5 system-ui,sans-serif">
<p style="padding:24px">This page has moved: <a href="{to}" style="color:#0B0B0C">{label}</a>.</p>
</body>
</html>
"""


# overview.html was the whole site on one calm page, beside the night drive; compact.html was the
# preview address before that. The home page is that calm page now, so both lead there.
PAGES = {
    "index.html": home, "record.html": record, "keepers.html": keepers, "workshops.html": workshops,
    "buyers.html": buyers, "partners.html": partners, "invite.html": invite, "privacy.html": privacy,
    "404.html": notfound,
    "overview.html": moved("/", "the home page"), "compact.html": moved("/", "the home page"),
}

for name, html in PAGES.items():
    (ROOT / name).write_text(html, encoding="utf-8")

urls = ["/", "/record.html", "/keepers.html", "/workshops.html", "/buyers.html", "/partners.html", "/invite.html", "/privacy.html"]
sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
for u in urls:
    sitemap += f"  <url>\n    <loc>{SITE}{u}</loc>\n    <lastmod>2026-12-21</lastmod>\n  </url>\n"
sitemap += "</urlset>\n"
(ROOT / "sitemap.xml").write_text(sitemap, encoding="utf-8")
print("built", ", ".join(PAGES))

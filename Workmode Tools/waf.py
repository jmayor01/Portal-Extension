#!/usr/bin/env python3
"""
waf.py - WAF detection & trigger discovery (double-click friendly)

Features:
 - Baseline request (clean)
 - Optional proxy (Direct / Burp default / Custom)
 - If 401, prompts for auth (Basic or Bearer) and retries baseline
 - Query/path/post/header payloads + explicit path tests
 - Heuristic WAF detection + optional wafw00f subprocess fingerprint
 - Responsive interactive HTML summary (auto-append .html if missing)
 - Keeps console open after completion (press Enter to exit)
"""

import os
import sys
import subprocess
import datetime
import time
import webbrowser
import getpass
import urllib.parse

# --------------------------
# Attempt to ensure requests is present
# --------------------------
def ensure_package(pkg_name, pip_name=None):
    pip_name = pip_name or pkg_name
    try:
        __import__(pkg_name)
        return True
    except Exception:
        print(f"[i] Package '{pkg_name}' missing — attempting pip install '{pip_name}'...")
        try:
            subprocess.check_call([sys.executable, "-m", "pip", "install", pip_name], stdout=subprocess.DEVNULL)
            __import__(pkg_name)
            return True
        except Exception as e:
            print(f"[!] Failed to install {pip_name}: {e}")
            return False

if not ensure_package("requests"):
    input("Press Enter to exit...")
    sys.exit(1)

import requests
from requests.auth import HTTPBasicAuth
from requests.exceptions import RequestException

# --------------------------
# Configuration / payloads / signatures
# --------------------------
DEFAULT_BURP = "http://127.0.0.1:8080"
TIMEOUT = 18  # seconds

QUICK_PAYLOADS = [
    "' OR '1'='1",
    "<script>alert(1)</script>",
    "/etc/passwd",
]

FULL_PAYLOADS = [
    "<script>alert(1)</script>",
    '"></svg><script>alert(1)</script>',
    "<img src=x onerror=alert(1)>",
    "' OR '1'='1",
    "' UNION SELECT NULL--",
    "/etc/passwd",
    "../../etc/passwd",
    "| ping -c 10 127.0.0.1 |",
    "; ls -la",
    "() { :;}; echo vulnerable",
    "%0d%0aSet-Cookie:%20x=1",
    "<?php system('id');?>",
    "A" * 700,
]

URL_PATH_PAYLOADS = [
    "/etc/passwd",
    "/.env",
    "/admin/login",
    "/wp-login.php",
    "/robots.txt",
    "/.git/config",
    "/assets/icon/",
    "/phpinfo.php",
    "/.well-known/security.txt",
]

HEADER_FUZZ = [
    {"X-Forwarded-For": "127.0.0.1"},
    {"X-Original-URL": "/admin"},
    {"Referer": "<script>alert(1)</script>"},
]

BODY_PAYLOADS = [
    {"username": "admin' OR '1'='1", "password": "pass"},
    {"search": "<img src=x onerror=alert(1)>"},
]

WAF_SIGNATURES = {
    "Cloudflare": ["cf-ray", "cloudflare", "__cfduid", "cf-request-id", "cf-error"],
    "Akamai": ["akamai", "akamaiedge", "AkamaiGHost"],
    "Imperva/Incapsula": ["incapsula", "imperva", "visid_incap_"],
    "ModSecurity": ["mod_security", "modsec", "mod_security2"],
    "F5 BIG-IP": ["bigipserver", "bigip", "f5"],
    "AWS WAF": ["x-amzn-requestid", "aws-waf", "x-amzn-"],
    "Sucuri": ["sucuri", "cloudproxy"],
    "Barracuda": ["barracuda", "bw-"],
    "FortiWeb": ["fortiwaf", "fortinet"],
}

BLOCK_KEYWORDS = [
    "access denied", "request was blocked", "forbidden", "this site is protected",
    "bot detected", "incapsula", "you don't have permission to access",
    "blocked by", "cf-error", "cloudflare", "denied by security policy", "this request has been blocked"
]

# --------------------------
# wafw00f subprocess (optional)
# --------------------------
def wafw00f_subprocess(target, proxy=None, timeout_sec=45):
    vendors = []
    cmd = ["wafw00f", target]
    env = os.environ.copy()
    if proxy:
        env["http_proxy"] = proxy
        env["https_proxy"] = proxy
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_sec, env=env)
        out = (proc.stdout or "") + "\n" + (proc.stderr or "")
        if out.strip():
            for vendor in WAF_SIGNATURES.keys():
                if vendor.lower() in out.lower() and vendor not in vendors:
                    vendors.append(vendor)
            for vname, pats in WAF_SIGNATURES.items():
                for s in pats:
                    if s.lower() in out.lower() and vname not in vendors:
                        vendors.append(vname)
    except Exception:
        # wafw00f not installed or failed — silently ignore
        pass
    return sorted(vendors)

# --------------------------
# Utilities
# --------------------------
def build_proxies(proxy_uri):
    if not proxy_uri:
        return None
    return {"http": proxy_uri, "https": proxy_uri}

def fingerprint_waf(headers: dict, body: str):
    guesses = []
    if headers:
        for vendor, patterns in WAF_SIGNATURES.items():
            for pat in patterns:
                lp = pat.lower()
                for hk, hv in headers.items():
                    try:
                        if hk and lp in str(hk).lower() and vendor not in guesses:
                            guesses.append(vendor)
                        if hv and lp in str(hv).lower() and vendor not in guesses:
                            guesses.append(vendor)
                    except Exception:
                        continue
    if body:
        lb = body.lower()
        for vendor, patterns in WAF_SIGNATURES.items():
            for pat in patterns:
                if pat.lower() in lb and vendor not in guesses:
                    guesses.append(vendor)
        for kw in BLOCK_KEYWORDS:
            if kw in lb and "GenericBlock" not in guesses:
                guesses.append("GenericBlock")
    return sorted(guesses)

def safe_print(s=""):
    try:
        print(s)
    except UnicodeEncodeError:
        print(s.encode("utf-8", errors="replace"))

# --------------------------
# HTTP wrapper
# --------------------------
def send_request(session, method, url, proxy_uri=None, headers=None, data=None, auth=None, timeout=TIMEOUT, verify=True):
    proxies = build_proxies(proxy_uri)
    try:
        if method.upper() == "GET":
            r = session.get(url, headers=headers, proxies=proxies, auth=auth, timeout=timeout, verify=verify)
        else:
            r = session.post(url, headers=headers, data=data, proxies=proxies, auth=auth, timeout=timeout, verify=verify)
        info = {
            "url": url,
            "method": method,
            "status_code": r.status_code,
            "headers": dict(r.headers),
            "body": r.text,
            "body_length": len(r.text) if r.text is not None else 0,
            "error": None,
            "elapsed_ms": int(r.elapsed.total_seconds() * 1000) if r.elapsed else None
        }
        return info
    except RequestException as e:
        return {
            "url": url,
            "method": method,
            "status_code": None,
            "headers": {},
            "body": None,
            "body_length": 0,
            "error": str(e),
            "elapsed_ms": None
        }
    except Exception as e:
        return {
            "url": url,
            "method": method,
            "status_code": None,
            "headers": {},
            "body": None,
            "body_length": 0,
            "error": str(e),
            "elapsed_ms": None
        }

# --------------------------
# Analysis heuristics
# --------------------------
def analyze(info, baseline):
    reasons = []
    triggered = False
    vendor_guesses = []

    if info["error"]:
        reasons.append(f"Error: {info['error']}")
        triggered = True

    if baseline and baseline.get("status_code") is not None and info.get("status_code") is not None:
        if info["status_code"] != baseline["status_code"] and info["status_code"] in (403, 406, 429, 503):
            reasons.append(f"Status changed: {baseline['status_code']} -> {info['status_code']}")
            triggered = True

    if baseline and baseline.get("body_length") is not None and info.get("body_length") is not None:
        if info["body_length"] != baseline["body_length"]:
            reasons.append(f"Body length changed: {baseline['body_length']} -> {info['body_length']}")

    vendor_guesses = fingerprint_waf(info.get("headers") or {}, info.get("body") or "")
    if vendor_guesses:
        reasons.append("Fingerprint: " + ", ".join(vendor_guesses))
        triggered = True

    body = (info.get("body") or "").lower()
    for kw in BLOCK_KEYWORDS:
        if kw in body:
            reasons.append(f"Block keyword matched: {kw}")
            triggered = True
            break

    return {"info": info, "reasons": reasons, "vendor": vendor_guesses, "triggered": triggered}

# --------------------------
# HTML report generator
# --------------------------
def generate_html_report(base_target, findings, wafw00f_vendors, output_file="waf_report.html"):
    now = datetime.datetime.now().isoformat()

    # Build sections (group by mode)
    sections = {}
    for f in findings:
        mode = f.get("mode", "other")
        sections.setdefault(mode, []).append(f)

    # row HTML builder (use .format to avoid raw f-string brace parsing)
    def row_html(f):
        info = f["info"]
        label = f.get("label", "")
        display = label if label else (info.get("url") or "")
        candidate = info.get("url") or display or ""
        href = candidate if candidate.lower().startswith(("http://", "https://")) else urllib.parse.urljoin(base_target, candidate)
        status = info.get("status_code") if info and info.get("status_code") is not None else (info.get("error") or "N/A")
        reasons = "<br>".join(f["reasons"]) if f["reasons"] else ""
        vendor = ", ".join(f["vendor"]) if f["vendor"] else ""
        cls = "trigger" if f["triggered"] else "ok"
        # escape display
        esc_display = str(display).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        return "<tr class='{cls}'><td><a href='{href}' target='_blank' rel='noopener'>{disp}</a></td><td>{mode}</td><td>{status}</td><td>{vendor}</td><td>{reasons}</td></tr>".format(
            cls=cls, href=href, disp=esc_display, mode=f.get("mode", ""), status=status, vendor=vendor, reasons=reasons
        )

    sections_html = ""
    for mode, items in sections.items():
        rows = "".join(row_html(i) for i in items)
        section_block = """<div class="section card"><details open><summary><strong>{mode} ({count})</strong></summary><div style="overflow:auto;margin-top:8px"><table><thead><tr><th>Payload / URL</th><th>Mode</th><th>Status / Error</th><th>Vendor Guess</th><th>Reasons</th></tr></thead><tbody>{rows}</tbody></table></div></details></div>""".format(
            mode=mode, count=len(items), rows=rows
        )
        sections_html += section_block

    # HTML template: use double braces for literal CSS/JS braces, and .format variables
    html_template = """<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>WAF Scan Report - {target}</title>
<style>
body{{font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial;background:#f5f7fb;color:#111;margin:0;padding:16px}}
.container{{max-width:1100px;margin:0 auto}}
.header{{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px}}
.title{{font-size:1.1rem;font-weight:700}}
.card{{background:#fff;padding:12px;border-radius:10px;box-shadow:0 6px 18px rgba(16,24,40,0.06);margin-top:12px}}
.controls{{display:flex;gap:8px;align-items:center;margin:10px 0;flex-wrap:wrap}}
.search{{flex:1;min-width:200px;padding:8px;border-radius:8px;border:1px solid #e6e9ef}}
.legend{{display:flex;gap:8px;align-items:center;font-size:0.9rem;color:#6b7280}}
.legend .ok{{background:#e9f7ef;padding:6px 10px;border-radius:6px;border:1px solid #cbeeda}}
.legend .trigger{{background:#fff1f0;padding:6px 10px;border-radius:6px;border:1px solid #f1b7b1}}
.section{{margin-top:12px}}
table{{width:100%;border-collapse:collapse;min-width:680px}}
th,td{{padding:10px;border-bottom:1px solid #eef2f7;text-align:left;vertical-align:top}}
th{{background:#0f1724;color:#fff;position:sticky;top:0}}
tr.ok{{background:#e9f7ef}}
tr.trigger{{background:#fdecea}}
.footer{{margin-top:14px;color:#6b7280;font-size:0.9rem}}
@media (max-width:720px){{
  .header{{flex-direction:column;align-items:flex-start}}
  table{{min-width:0}}
  th,td{{font-size:0.9rem}}
}}
</style>
</head>
<body>
<div class="container">
  <div class="header">
    <div class="title">WAF Scan Report</div>
    <div style="font-size:0.9rem;color:#374151">Target: {target} • Generated: {now}</div>
  </div>

  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap">
      <div style="font-weight:600">wafw00f: {wafw00f}</div>
      <div class="controls">
        <input id="searchBox" class="search" placeholder="Filter payload/path/vendor/status and press Enter">
        <div class="legend"><div class="ok">Allowed / OK</div><div class="trigger">Blocked / Suspicious</div></div>
      </div>
    </div>
    <div style="margin-top:8px;color:#6b7280;font-size:0.9rem">Click a payload to open it in a new tab. Relative payloads are resolved to the target domain.</div>
  </div>

  {sections}

  <div class="footer">Note: detection is heuristic. Validate findings manually and only test with permission.</div>
</div>

<script>
document.getElementById('searchBox').addEventListener('keydown', function(e){{ if(e.key==='Enter') filterTable(); }});
function filterTable(){{ var q=document.getElementById('searchBox').value.toLowerCase().trim(); var tbodies=document.querySelectorAll('tbody'); tbodies.forEach(function(tb){{ Array.from(tb.rows).forEach(function(r){{ r.style.display=(q===''? '' : (r.innerText.toLowerCase().indexOf(q)!==-1? '' : 'none')); }}); }}); }}
</script>
</body>
</html>""".format(
        target=base_target if (base_target := base_target_placeholder()) else "unknown",
        now=now,
        wafw00f=", ".join(wafw00f_vendors) if wafw00f_vendors else "None",
        sections=sections_html
    )

    # Write to file
    try:
        with open(output_file, "w", encoding="utf-8") as fh:
            fh.write(html_template)
        safe_print("[+] HTML report written to: {}".format(output_file))
        try:
            webbrowser.open("file://" + os.path.abspath(output_file))
        except Exception:
            pass
    except Exception as e:
        safe_print("[!] Failed to write HTML report: {}".format(e))

# --------------------------
# Helper to get base target for template formatting without globals
# --------------------------
def base_target_placeholder():
    # This is used only while constructing the template string (format call).
    # We return a placeholder that will be replaced in the .format call above.
    # The actual value used in the call is the 'base_target' variable from the outer scope.
    # To keep the code clean and avoid referencing globals, we return None so the inline
    # expression "(base_target := base_target_placeholder())" yields None and falls back to "unknown".
    return None

# --------------------------
# Main interactive flow
# --------------------------
def main():
    safe_print("\nwaf.py — WAF detection & trigger discovery (interactive). Only test with permission.\n")

    # Get target
    target = input("Enter target URL (include http:// or https://): ").strip()
    if not target:
        safe_print("No target provided. Exiting.")
        return

    # Normalize target
    try:
        parsed = urllib.parse.urlparse(target)
        if not parsed.scheme:
            raise ValueError("Missing scheme")
    except Exception as e:
        safe_print(f"Invalid URL: {e}")
        return

    # Proxy option: simple (applies to all requests)
    print("\nProxy options:\n  1) Direct (no proxy)\n  2) Default Burp (http://127.0.0.1:8080)\n  3) Custom proxy")
    pc = input("Choose proxy option [1/2/3] (default 1): ").strip() or "1"
    proxy_uri = None
    if pc == "2":
        proxy_uri = DEFAULT_BURP
        safe_print(f"[*] Proxy set to {proxy_uri}")
    elif pc == "3":
        proxy_uri = input("Enter proxy URI (include scheme, e.g. http://127.0.0.1:8080): ").strip() or None

    # TLS verify
    vb = input("\nBypass TLS certificate verification? (useful with Burp) (y/N): ").strip() or "n"
    verify_cert = not (vb.lower().startswith("y"))
    if not verify_cert:
        safe_print("[i] TLS certificate verification will be skipped (verify=False).")

    # Scan mode
    sm = input("\nScan mode: 1) Full  2) Quick (default 2): ").strip() or "2"
    payloads = FULL_PAYLOADS if sm == "1" else QUICK_PAYLOADS

    ua = input("\nUser-Agent (press Enter for default 'waf-detector/1.0'): ").strip() or "waf-detector/1.0"
    add_h = input("Add custom headers for payload requests? (y/N): ").strip() or "n"
    custom_headers = {}
    if add_h.lower().startswith("y"):
        while True:
            hn = input("Header name (blank to finish): ").strip()
            if not hn:
                break
            hv = input("Header value: ")
            custom_headers[hn] = hv

    # Create session
    session = requests.Session()

    # wafw00f via subprocess (best-effort)
    safe_print("\n[*] Running wafw00f (best-effort)...")
    wafw00f_vendors_local = wafw00f_subprocess(target, proxy=proxy_uri)
    if wafw00f_vendors_local:
        safe_print("[+] wafw00f suggests: " + ", ".join(wafw00f_vendors_local))
    else:
        safe_print("[-] wafw00f did not detect a WAF or is not available.")

    # Baseline (clean)
    safe_print(f"\n[*] Performing baseline (clean) request to {target}")
    baseline_headers = {"User-Agent": ua}
    base_info = send_request(session, "GET", target, proxy_uri=proxy_uri, headers=baseline_headers, timeout=TIMEOUT, verify=verify_cert)
    if base_info["error"]:
        safe_print("[!] Baseline error: " + str(base_info["error"]))
    else:
        safe_print(f"[OK] Baseline status: {base_info['status_code']}  BodyLen: {base_info['body_length']}  Time(ms): {base_info['elapsed_ms']}")

    # 401 handling
    global_auth_header = None
    global_auth = None
    if base_info.get("status_code") == 401:
        safe_print("\n[!] Baseline returned 401 Unauthorized.")
        t = input("Auth type: 1) Basic (username/password)  2) Bearer token (default 1): ").strip() or "1"
        if t == "2":
            token = getpass.getpass("Enter Bearer token: ")
            global_auth_header = f"Bearer {token}"
        else:
            u = input("Username: "); p = getpass.getpass("Password: ")
            global_auth = HTTPBasicAuth(u, p)
        # rerun baseline with auth
        if global_auth_header:
            h = dict(baseline_headers); h["Authorization"] = global_auth_header
            base_info = send_request(session, "GET", target, proxy_uri=proxy_uri, headers=h, timeout=TIMEOUT, verify=verify_cert)
        else:
            base_info = send_request(session, "GET", target, proxy_uri=proxy_uri, headers=baseline_headers, auth=global_auth, timeout=TIMEOUT, verify=verify_cert)
        if base_info["error"]:
            safe_print("[!] Baseline (with auth) error: " + base_info["error"])
        else:
            safe_print("[OK] Baseline (with auth) status: " + str(base_info.get("status_code")))

    # Start scanning
    findings = []
    safe_print("\n[*] Starting payload scanning (query/path/post/explicit paths/header fuzzing)...")

    for p in payloads:
        label = str(p)
        headers_for_payload = {"User-Agent": ua}
        headers_for_payload.update(custom_headers)
        if global_auth_header:
            headers_for_payload["Authorization"] = global_auth_header

        # Query injection
        try:
            up = urllib.parse.urlparse(target)
            new_q = "q=" + urllib.parse.quote_plus(label)
            q_url = urllib.parse.urlunparse((up.scheme, up.netloc, up.path, up.params, new_q, up.fragment))
        except Exception:
            q_url = target

        info_q = send_request(session, "GET", q_url, proxy_uri=proxy_uri, headers=headers_for_payload, timeout=TIMEOUT, verify=verify_cert, auth=global_auth)
        an_q = analyze(info_q, base_info); an_q.update({"label": label, "mode": "query", "info": info_q})
        findings.append(an_q)
        safe_print(f" [Query] {label} -> {'TRIGGERED' if an_q['triggered'] else 'ok'}")
        time.sleep(0.18)

        # Path injection
        try:
            up = urllib.parse.urlparse(target)
            cur_path = up.path.rstrip("/")
            if not cur_path:
                cur_path = "/"
            new_path = (cur_path + "/" + urllib.parse.quote_plus(label)).replace("//", "/")
            path_url = urllib.parse.urlunparse((up.scheme, up.netloc, new_path, up.params, up.query, up.fragment))
        except Exception:
            path_url = target

        info_p = send_request(session, "GET", path_url, proxy_uri=proxy_uri, headers=headers_for_payload, timeout=TIMEOUT, verify=verify_cert, auth=global_auth)
        an_p = analyze(info_p, base_info); an_p.update({"label": label, "mode": "path", "info": info_p})
        findings.append(an_p)
        safe_print(f" [Path] {label} -> {'TRIGGERED' if an_p['triggered'] else 'ok'}")
        time.sleep(0.18)

        # POST body
        info_post = send_request(session, "POST", target, proxy_uri=proxy_uri, headers=headers_for_payload, data={"testparam": label}, timeout=TIMEOUT, verify=verify_cert, auth=global_auth)
        an_post = analyze(info_post, base_info); an_post.update({"label": label, "mode": "post", "info": info_post})
        findings.append(an_post)
        safe_print(f" [POST] {label} -> {'TRIGGERED' if an_post['triggered'] else 'ok'}")
        time.sleep(0.22)

    # explicit top-level paths
    safe_print("\n[*] Testing explicit top-level URL/path payloads...")
    headers_for_payload = {"User-Agent": ua}; headers_for_payload.update(custom_headers)
    if global_auth_header:
        headers_for_payload["Authorization"] = global_auth_header

    for pp in URL_PATH_PAYLOADS:
        path = pp if pp.startswith("/") else "/" + pp
        up = urllib.parse.urlparse(target)
        hostport = up.netloc
        target_url = f"{up.scheme}://{hostport}{path}"
        info = send_request(session, "GET", target_url, proxy_uri=proxy_uri, headers=headers_for_payload, timeout=TIMEOUT, verify=verify_cert, auth=global_auth)
        an = analyze(info, base_info); an.update({"label": pp, "mode": "explicit-path", "info": info})
        findings.append(an)
        safe_print(f" [Explicit] {pp} -> {'TRIGGERED' if an['triggered'] else 'ok'}")
        time.sleep(0.22)

    # header fuzzing
    safe_print("\n[*] Running header fuzzing tests...")
    for h in HEADER_FUZZ:
        hdrs = dict(headers_for_payload); hdrs.update(h)
        info_h = send_request(session, "GET", target, proxy_uri=proxy_uri, headers=hdrs, timeout=TIMEOUT, verify=verify_cert, auth=global_auth)
        an_h = analyze(info_h, base_info); an_h.update({"label": str(list(h.keys())), "mode": "header-fuzz", "info": info_h})
        findings.append(an_h)
        safe_print(f" [Header-fuzz] {list(h.keys())} -> {'TRIGGERED' if an_h['triggered'] else 'ok'}")
        time.sleep(0.18)

    # Summary and vendor merging
    total_triggered = sum(1 for f in findings if f["triggered"])
    vendor_guesses = set(wafw00f_vendors_local or [])
    for f in findings:
        for v in f["vendor"]:
            vendor_guesses.add(v)

    safe_print("\n\n========== WAF DETECTION SUMMARY ==========")
    if total_triggered == 0 and not vendor_guesses:
        safe_print("No obvious WAF triggers detected by payloads/heuristics.")
        safe_print("Result: NO WAF DETECTED")
    else:
        safe_print(f"Total suspicious responses: {total_triggered}")
        if vendor_guesses:
            safe_print("Possible WAF vendors (merged wafw00f + heuristics): " + ", ".join(sorted(vendor_guesses)))
        else:
            safe_print("No clear vendor fingerprint, but anomalies observed.")
        safe_print("Result: WAF DETECTED (see report).")

    # Ask for HTML filename; append .html if missing
    default_name = f"waf_report_{datetime.datetime.now().strftime('%Y%m%d_%H%M%S')}.html"
    out_name = input(f"\nEnter HTML report filename (or press Enter for default '{default_name}'): ").strip() or default_name
    if not out_name.lower().endswith(".html"):
        out_name = out_name + ".html"

    # Generate the report
    generate_html_report(target, findings, list(vendor_guesses), output_file=out_name)

    safe_print("\nScan complete.")

# --------------------------
# Run and pause so double-click won't close immediately
# --------------------------
if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        safe_print(f"[!] Fatal error: {e}")
    try:
        input("\n[+] Finished. Press Enter to exit...")
    except Exception:
        pass

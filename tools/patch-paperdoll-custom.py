#!/usr/bin/env python3
"""Add the custom-monster bridge to a stock/hvportrait HV Paper Doll build.

The input is the large single-file userscript. The patch uses six exact,
unique anchors and refuses to write anything unless every anchor is found
exactly once. Run on a fresh copy of the upstream file; never chain patches.
"""
from pathlib import Path
import argparse
import sys


def replace_once(text, old, new, label):
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"{label}: expected 1 anchor, found {count}")
    return text.replace(old, new, 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", help="fresh untouched paperdoll userscript")
    parser.add_argument("output", nargs="?", help="output path (omit with --in-place)")
    parser.add_argument("--in-place", action="store_true", help="overwrite source after validation")
    args = parser.parse_args()
    if not args.in_place and not args.output:
        parser.error("give an output path or --in-place")
    src = Path(args.source)
    out = src if args.in_place else Path(args.output)
    s = src.read_text(encoding="utf-8")

    if "__HVPD_CUSTOM_MONSTERS__" in s or "__hvpdCustomMonstersRefresh" in s:
        raise SystemExit("input already contains the custom-monster patch; start from an untouched file")

    anchor = '      window.__hvpdMseenReset = () => {'
    insert = '''      // HV custom monster registry. The companion gallery publishes a page-level snapshot;
      // custom art only enters a known race's ordinary pool, never the unknown-race fallback.
      let mCVer = null, mCByRace = Object.create(null), mCSrc = Object.create(null);
      const mCSync = () => {
        const snap = window.__HVPD_CUSTOM_MONSTERS__;
        if (!snap || snap.version === mCVer) return;
        mCVer = snap.version;
        const byRace = Object.create(null), seen = Object.create(null), list = Array.isArray(snap.entries) ? snap.entries : [];
        for (const x of list) {
          if (!x || x.enabled === false || !MRA.includes(x.race) || typeof x.id !== "string" || !/^[a-z0-9]+$/i.test(x.id) || typeof x.src !== "string" || !(x.src.startsWith("data:image/png;base64,") || x.src.startsWith("data:image/webp;base64,") || x.src.startsWith("blob:"))) continue;
          const w = +x.width, h = +x.height;
          if (!(w > 0 && h > 0 && w <= 4096 && h <= 4096)) continue;
          const key = "mon_" + x.race + "_cus_" + x.id;
          if (seen[key] || mAll.includes(key)) continue;
          seen[key] = 1, MD[key] = [w, h], mCSrc[key] = x.src;
          (byRace[x.race] || (byRace[x.race] = [])).push(key);
        }
        mCByRace = byRace;
        try { sessionStorage.removeItem("hvpd_mmdl"); } catch (e) {}
        mDl = null;
      };
      window.__hvpdCustomMonstersInfo = () => ({ version: mCVer, races: Object.keys(mCByRace), sources: Object.keys(mCSrc) });
'''
    s = replace_once(s, anchor, insert + anchor, "insert registry")

    s = replace_once(
        s,
        'const same = (si, nm) => mAll.includes(mDl.k[si]) && typeof mDl.n[si] == "string"',
        'const same = (si, nm) => (mAll.includes(mDl.k[si]) || !!mCSrc[mDl.k[si]]) && typeof mDl.n[si] == "string"',
        "allow cached custom selection",
    )
    s = replace_once(
        s,
        '      const mDeal = (sis, names, races) => {\n        if (!mDl) {',
        '      const mDeal = (sis, names, races) => {\n        mCSync();\n        if (!mDl) {',
        "sync before dealing",
    )
    s = replace_once(
        s,
        '            const P = mk.filter((x) => mRc(x) === rc);',
        '            const P = mk.filter((x) => mRc(x) === rc).concat(mCByRace[rc] || []);',
        "append custom keys to race pool",
    )
    s = replace_once(
        s,
        '      const msrc = (k) => mu[k] || (mu[k] = "data:" + (/^UklGR/.test(HVPD_A[k]) ? "image/webp" : "image/png") + ";base64," + HVPD_A[k]);',
        '      const msrc = (k) => mu[k] || (mu[k] = mCSrc[k] || ("data:" + (/^UklGR/.test(HVPD_A[k]) ? "image/webp" : "image/png") + ";base64," + HVPD_A[k]));',
        "resolve custom image source",
    )
    s = replace_once(
        s,
        '      mObs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] }), mSched();',
        '      mObs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] }), mSched();\n'
        '      window.__hvpdCustomMonstersRefresh = () => {\n'
        '        try { sessionStorage.removeItem("hvpd_mmdl"); } catch (e) {}\n'
        '        mDl = null, mSched();\n'
        '      };',
        "expose refresh hook",
    )

    if "__HVPD_CUSTOM_MONSTERS__" not in s or "__hvpdCustomMonstersRefresh" not in s:
        raise SystemExit("internal check failed after patching")
    out.write_text(s, encoding="utf-8", newline="")
    print(f"patched {out} ({len(s)} chars)")


if __name__ == "__main__":
    main()

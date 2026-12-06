# Builds src/lib/leaked-data.ts: the list Asterisk checks your passwords against, offline.
#
# Source: the 100,000 passwords seen most often in data breaches, published by the UK's
# National Cyber Security Centre from Troy Hunt's "Pwned Passwords" (Have I Been Pwned).
# Get the list (one password per line), e.g. from SecLists:
#   Passwords/Common-Credentials/100k-most-used-passwords-NCSC.txt
# Run:  python3 scripts/build-leaked.py path/to/list.txt
#
# The app never ships the passwords themselves. Each one is scrambled with SHA-256 and only
# the first 5 bytes are kept, sorted, so the app can look one up quickly. Two different
# passwords landing on the same 5 bytes is a one-in-ten-million chance per check.
import base64, hashlib, sys
src = sys.argv[1]
seen = set()
with open(src, encoding="utf-8", errors="ignore") as f:
    for line in f:
        pw = line.rstrip("\r\n")
        if pw:
            seen.add(hashlib.sha256(pw.encode("utf-8")).digest()[:5])
blob = b"".join(sorted(seen))
out = "src/lib/leaked-data.ts"
with open(out, "w", encoding="utf-8") as f:
    f.write("// Made by scripts/build-leaked.py. Don't edit by hand.\n")
    f.write("// %d of the passwords seen most often in data breaches (NCSC / Have I Been Pwned),\n" % len(seen))
    f.write("// each as the first 5 bytes of its SHA-256, sorted. No readable password is in here.\n")
    f.write("export const LEAKED_COUNT = %d;\n" % len(seen))
    f.write('export const LEAKED_B64 = "%s";\n' % base64.b64encode(blob).decode())
print(len(seen), "entries,", len(blob), "bytes ->", out)

These files are @noble/hashes 1.8.0 (MIT, see LICENSE.txt), copied unchanged except for the
places marked "ASTERISK CHANGE", which remove the use of BigInt so that Argon2id can run in
Safari 13 on macOS Catalina. They are only used when the faster WebAssembly Argon2 cannot run.

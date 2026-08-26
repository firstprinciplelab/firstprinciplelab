# RNFS 3.0.1 archive portability correction

RNFS 3.0.0 contained two physical files whose names differed only by the capitalization of `Only`: `HttpReadOnlyDriver.js` and `HttpReadonlyDriver.js`. They are distinct on case-sensitive Linux filesystems but the same path on default macOS and Windows filesystems. Extracting the archive could overwrite the canonical driver and make the installer checksum fail.

RNFS 3.0.1 contains only `HttpReadonlyDriver.js`, exports both class names from that file, maps both supported package subpaths to it, and validates release/manifest paths for case-fold collisions.

The 3.0.0 installer stopped during checksum preflight before writing target files, so a failed dry run requires no rollback.

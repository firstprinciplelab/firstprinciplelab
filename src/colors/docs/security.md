# Terminal security

Terminal output is an active control channel. RawNode Colors recognizes CSI, OSC, DCS, APC, PM, SOS, C0, and C1 sequences and applies the selected policy before rendering untrusted text.

The safe and strict profiles block terminal injection, bidi-control confusion, oversized values, and disallowed hyperlink schemes. Trusted ANSI requires an explicit `TrustedAnsi` wrapper. Plain and HTML renderers never preserve trusted escape bytes.

Use the compatibility profile only for trusted historical output or while migrating existing applications.

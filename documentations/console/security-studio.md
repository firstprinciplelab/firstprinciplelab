I have also been thinking: We have a powerful security (rawnode-security) with source : rawnode-src-security-full-code.txt and others: rawnode-src-access-full-code.txt, rawnode-src-hash-full-code.txt, rawnode-src-auth-full-code.txt, rawnode-src-events-full-code.txt,rawnode-src-fs-full-code.txt, rawnode-src-pm-full-code.txt,  rawnode-src-monitor-full-code.txt etc. Is possible to implement production grade and enterprise security  commands : manage security on every single level available, and much much more etc  (specific securities etc . with variables, etc), etc. Please be as creative as your wish. Is it possible? If yes: it is even worth it/needed?


There current is a en entire .env.d/90-security.env:
SECURITY_ENABLED=false
SECURITY_PROFILE=enterprise

# RawNode Security v1.0.1 development boot policy
SECURITY_BOOT_SUMMARY=false

# Keep whole-application diagnostics available through security:* commands,
# but do not run them during every development server boot.
SECURITY_POSTURE_ON_BOOT=false
SECURITY_POSTURE_DIAGNOSTICS_ON_BOOT=false
SECURITY_POSTURE_LIGHTWEIGHT_ON_BOOT=true
SECURITY_KEYS_DISCOVER_ON_BOOT=false

# Broad framework-event projection is opt-in during development.
SECURITY_EVENT_BRIDGE_ENABLED=false
SECURITY_EVENT_INCLUDE_ROUTINE=false
SECURITY_EVENT_MIN_SEVERITY=medium
SECURITY_EVENT_QUEUE_ITEMS=2048
SECURITY_EVENT_BATCH_SIZE=64
SECURITY_EVENT_OVERFLOW=drop-new

# Use bounded in-memory audit during development.
SECURITY_AUDIT_SINKS=memory
SECURITY_AUDIT_OVERFLOW=drop-new
SECURITY_AUDIT_LOGGER_MIN_SEVERITY=high
SECURITY_AUDIT_LOGGER_STRUCTURED=false
SECURITY_AUDIT_LOGGER_INCLUDE_EVIDENCE=false
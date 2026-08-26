Improve this prompt for the best outcome of our security module examples and full usages : Provide full usage examples of our security module (rawnode-security) with source rawnode-src-security-full-code.txt etc from very basic to advanced production grade  and enterprise  level.


 Here is .env.dev/90-security.env:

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
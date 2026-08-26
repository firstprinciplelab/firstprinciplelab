# Current-source bridges

These files isolate the only internal imports used by this suite. The active package exports Core, Client, testing, and configuration, but does not yet publish Enterprise, Studio, or the Enterprise browser transport. Application code should import through these bridge files only until the additive export patch is merged. Do not copy bridge imports throughout an application.

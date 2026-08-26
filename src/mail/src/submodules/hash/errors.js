"use strict";

class HashError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "HashError";
    this.code = code || "EHASH";
  }
}

class AlgError extends HashError {
  constructor(message) {
    super(message || "UnsupportedAlgorithm", "EALGO");
    this.name = "AlgError";
  }
}
class LimitError extends HashError {
  constructor(message) {
    super(message || "LimitExceeded", "ELIMIT");
    this.name = "LimitError";
  }
}
class AbortError extends HashError {
  constructor(message) {
    super(message || "Aborted", "EABORT");
    this.name = "AbortError";
  }
}
class SignError extends HashError {
  constructor(message) {
    super(message || "SignFailed", "ESIGN");
    this.name = "SignError";
  }
}
class VerifyError extends HashError {
  constructor(message) {
    super(message || "VerifyFailed", "EVFY");
    this.name = "VerifyError";
  }
}
class DkimError extends HashError {
  constructor(message) {
    super(message || "DkimFailed", "EDKIM");
    this.name = "DkimError";
  }
}

module.exports = {
  HashError,
  AlgError,
  LimitError,
  AbortError,
  SignError,
  VerifyError,
  DkimError,
};



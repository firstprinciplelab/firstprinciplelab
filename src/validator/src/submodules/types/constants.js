exports.isRoutingReg = /^(?!(1[3-9])|(20)|(3[3-9])|(4[0-9])|(5[0-9])|(60)|(7[3-9])|(8[1-9])|(9[0-2])|(9[3-9]))[0-9]{9}$/;
exports.ascii = /^[\x00-\x7F]+$/;
exports.base32 = /^[A-Z2-7]+=*$/;
exports.crockfordBase32 = /^[A-HJKMNP-TV-Z0-9]+$/;
exports.base58Reg = /^[A-HJ-NP-Za-km-z1-9]*$/;
exports.base64WithPadding = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{4})$/;
exports.base64WithoutPadding = /^[A-Za-z0-9+/]+$/;
exports.base64UrlWithPadding = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2}==|[A-Za-z0-9_-]{3}=|[A-Za-z0-9_-]{4})$/;
exports.base64UrlWithoutPadding = /^[A-Za-z0-9_-]+$/;




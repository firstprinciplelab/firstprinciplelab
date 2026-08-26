'use strict';
const route = new Proxy({}, { get: () => () => route });
export default route;
export const Route = route;
export const Ws = route;

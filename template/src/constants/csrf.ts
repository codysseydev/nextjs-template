// The CSRF names of the backend (ACCESS-009). These are the Laravel Sanctum names: the API sets the cookie,
// the client copies its value into the header, and a CSRF failure answers 419.
export const CSRF_COOKIE_NAME = 'XSRF-TOKEN';
export const CSRF_HEADER_NAME = 'X-XSRF-TOKEN';
export const CSRF_FAILURE_STATUS = 419;

/**
 * Sent by the app on every `/api/` call to its local server. A page cannot add
 * a header to an `<img>` or `<script>` request, and adding one to a cross-origin
 * fetch costs a preflight the server refuses, so it proves the call is the
 * app's own when the browser names no origin.
 */
export const appClientHeader = "x-reviewflow-app";

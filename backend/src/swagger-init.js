/* global SwaggerUIBundle */
(() => {
  let csrfToken;
  const apiBase = new URL('../', window.location.href);
  SwaggerUIBundle({
    url: new URL('openapi.json', apiBase).href,
    dom_id: '#swagger-ui',
    deepLinking: true,
    filter: true,
    displayRequestDuration: true,
    persistAuthorization: false,
    validatorUrl: null,
    withCredentials: true,
    requestInterceptor(request) {
      const url = new URL(request.url, window.location.href);
      if (
        csrfToken &&
        url.origin === apiBase.origin &&
        url.pathname.startsWith(apiBase.pathname) &&
        !['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())
      ) {
        request.headers['X-CSRF-Token'] = csrfToken;
      }
      return request;
    },
    responseInterceptor(response) {
      const url = new URL(response.url, window.location.href);
      if (url.origin === apiBase.origin) {
        if (
          response.status === 401 ||
          (url.pathname === `${apiBase.pathname}auth/logout` && response.status === 200)
        )
          csrfToken = undefined;
        if (
          [`${apiBase.pathname}auth/login`, `${apiBase.pathname}auth/me`].includes(url.pathname) &&
          response.status === 200
        )
          csrfToken = response.obj?.csrfToken;
      }
      return response;
    },
  });
})();

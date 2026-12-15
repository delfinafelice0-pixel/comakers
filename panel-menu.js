/* ═══════════════════════════════════════════════════════════════
   Menú del panel, compartido.

   Lo usan panel.html y crm.html (Consultas). Es UN solo menú: los
   ítems, su orden, sus íconos y qué módulos se muestran salen de acá.
   Si se agrega, saca o renombra un ítem, se cambia en este archivo y
   cambia en las dos páginas.

   Ítems: un ítem por módulo que el cliente tiene prendido
   (cliente_modulo; sin fila = apagado) y Reportes al final, siempre.
   crm.html agrega además Consultas (la página en la que está), antes
   de Reportes.

   panel.html dibuja botones con data-seccion y escucha el clic (cambia
   de sección sin recargar). crm.html pasa `href` y cada ítem es un link
   a esa sección del panel: panel.html?c=<cliente>&seccion=<clave>.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const ICO = p => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';

  // Orden del menú (22/10/2026): Servicio, One Shot, Estrategia,
  // Calendario y, al final, Reportes.
  // Objetivos: oculto desde el 11/10/2026 (viven en Estrategia). Su
  // código en panel-modulos.js y la tabla `objetivo` quedan, sin ítem.
  const MODULOS = [
    ['servicio', 'Servicio', ICO('<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line>')],
    ['one_shot', 'One Shot', ICO('<path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>')],
    ['estrategia', 'Estrategia', ICO('<circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle>')],
    ['calendario', 'Calendario', ICO('<rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line>')]
  ];
  const CONSULTAS = ['consultas', 'Consultas', ICO('<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>')];
  const REPORTES = ['reportes', 'Reportes', ICO('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="8" y1="13" x2="16" y2="13"></line><line x1="8" y1="17" x2="13" y2="17"></line>')];

  const CLAVES = MODULOS.map(m => m[0]);

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Qué módulos del menú están prendidos, a partir de las filas de
  // cliente_modulo ({modulo, activo}). Sin fila = apagado.
  function prendidos(filas) {
    const r = {};
    CLAVES.forEach(k => { r[k] = false; });
    (filas || []).forEach(f => { if (CLAVES.indexOf(f.modulo) !== -1) r[f.modulo] = f.activo === true; });
    return r;
  }

  // El nombre visible de un ítem ('servicio' → 'Servicio').
  function nombre(clave) {
    const it = MODULOS.concat([CONSULTAS, REPORTES]).find(m => m[0] === clave);
    return it ? it[1] : '';
  }

  // Dibuja el menú dentro de `nav` (reemplaza lo que haya).
  //   o.modulos   {clave: true/false}: qué módulos tiene prendidos el cliente
  //   o.actual    clave del ítem activo
  //   o.href      función(clave) → URL. Si está, los ítems son links
  //               (menos el activo, que es la página en la que estás).
  //   o.consultas true para agregar Consultas antes de Reportes
  //   o.badgeId   id del contador de Consultas (crm.html lo actualiza).
  //               Si ya existía, se conserva su número al redibujar.
  function pintar(nav, o) {
    o = o || {};
    const mods = o.modulos || {};
    const items = MODULOS.filter(m => mods[m[0]]);
    if (o.consultas) items.push(CONSULTAS);
    items.push(REPORTES);

    const badgeViejo = o.badgeId ? document.getElementById(o.badgeId) : null;
    nav.innerHTML = '';
    items.forEach(([clave, nom, svg]) => {
      const activo = clave === o.actual;
      const el = document.createElement(o.href && !activo ? 'a' : 'button');
      if (el.tagName === 'A') el.href = o.href(clave);
      else el.type = 'button';
      el.className = 'nav-item' + (activo ? ' active' : '');
      // aria-current solo en la página de links (crm.html): en el panel
      // el activo cambia con el clic y lo lleva la clase.
      if (activo && o.href) el.setAttribute('aria-current', 'page');
      el.dataset.seccion = clave;
      el.innerHTML = svg + esc(nom);
      if (clave === 'consultas' && o.badgeId) {
        let b = badgeViejo;
        if (!b) {
          b = document.createElement('span');
          b.className = 'badge'; b.id = o.badgeId; b.style.display = 'none';
        }
        el.appendChild(b);
      }
      nav.appendChild(el);
    });
  }

  window.PanelMenu = { MODULOS, CLAVES, prendidos, nombre, pintar };
})();

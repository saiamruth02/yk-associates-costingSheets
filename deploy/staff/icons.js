"use strict";

globalThis.Art = (() => {
  const paths = {
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2M16 5a3 3 0 0 1 0 6m2 3a4.5 4.5 0 0 1 3 4v2"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
    home: '<path d="M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
    sheet: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 7h8M8 12h2m4 0h2m-8 5h2m4 0h2"/>',
    sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    summary: '<path d="M4 4v16h16M9 16v-4m5 4V8m5 8v-6"/>',
    logout: '<path d="M12 4H5v16h7m2-12 4 4-4 4m-5-4h9"/>',
    help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4.5 2.6Q12 12.4 12 14m0 3v.1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    box: '<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v4"/>',
    wrench: '<path d="M21 5.8a6.1 6.1 0 0 1-7.7 7.9L6.6 21a2.6 2.6 0 0 1-3.7-3.7l7.3-6.7A6.1 6.1 0 0 1 18 2.8L14 7l3 3z"/>',
    rupee: '<path d="M6 4h12M6 9h12M8 4c8 0 8 10 0 10H7l8 7"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4"/>',
    saved: '<path d="M6 18a5 5 0 0 1-.8-9.9A7 7 0 0 1 18.8 9a4.6 4.6 0 0 1-.8 9M8 16l3 3 6-7"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    folder: '<path d="M2 7V5q0-2 2-2h5l3 3h8q2 0 2 2v10q0 2-2 2H4q-2 0-2-2zM2 10h20"/>',
    more: '<path stroke-width="3.25" d="M5 12h.01M12 12h.01M19 12h.01"/>',
    edit: '<path d="m4 16 13-13q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM15 5l4 4"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h1"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
    info: '<circle cx="12" cy="12" r="9.3"/><path d="M12 11v5m0-9v.3"/>',
    sliders: '<path d="M3 7h5m4 0h9M3 17h10m4 0h4"/><circle cx="10" cy="7" r="2.3"/><circle cx="15" cy="17" r="2.3"/>',
    expand: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
    shrink: '<path d="M9 4v5H4m11-5v5h5M4 15h5v5m6 0v-5h5"/>',
    check: '<path d="m4 12 5 5L20 6"/>'
  };
  const icon = (name, size = 18) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;

  // Small equipment drawings help identify similar lines in a long estimate.
  const drawings = {
    unit: '<path fill="#f3f6fa" d="M4 10 14 5l23 3-9 5z"/><path fill="#b9c9d6" d="m28 13 9-5v22l-9 5z"/><path fill="#e3eaf0" d="m4 10 24 3v22L4 32z"/><path d="m31 15 4-2m-4 5 4-2m-4 5 4-2m-4 5 4-2m-4 5 4-2m-4 5 4-2M23 13v21"/><ellipse cx="14" cy="22" rx="8" ry="8.5" fill="#8195a8"/><path stroke="white" d="M14 15q-5 1 0 7t0 7m-7-7q1 5 7 0t7 0"/><circle cx="14" cy="22" r="2" fill="white"/>',
    cassette: '<path fill="#bccbd7" d="m4 17 15-9 17 7v9l-16 9-16-8z"/><path fill="#edf2f6" d="m2 16 16-9 20 8-17 10z"/><path fill="#9eafbf" d="m8 16 11-6 13 5-11 6z"/><path stroke="#f6fafc" d="m13 14 12 5m-9-6 12 5m-10-6 12 5m-19-1 11 4"/><path d="m7 21 11 5m6 0 10-6M20 26v6"/>',
    copper: '<g stroke="#9e5935" fill="#dc9160"><path d="m5 15 22-11q6 0 6 7L11 23zm7 9L33 13q6 0 5 7L17 32zM4 26l11-6 4 8-11 6z"/><g fill="#834325" stroke="#efb383" stroke-width="2"><ellipse cx="8" cy="19" rx="4" ry="5"/><ellipse cx="7" cy="30" rx="4" ry="5"/><ellipse cx="17" cy="28" rx="4" ry="5"/></g><path stroke="#ffd0a3" d="M11 16 29 7M20 25l15-8"/></g>',
    duct: '<path d="M2 17 21 6l16 5v15L18 37 2 31z" fill="#b6c5d1"/><path fill="#e5ebf0" d="m2 17 19-11 16 5-19 11z"/><path fill="#8297a8" stroke-width="2" stroke="#bfcbd7" d="m4 19 12 4v11L4 30z"/><path d="m12 11 16 6v15M18 22v15m-8-25 16 6v14"/>',
    roll: '<path d="m6 16 17-9c12-4 19 13 11 18L17 35z" fill="#8498ac"/><ellipse cx="12" cy="25" rx="9" ry="11" transform="rotate(-30 12 25)" fill="#d4dfe8"/><ellipse cx="12" cy="25" rx="5" ry="7" transform="rotate(-30 12 25)" fill="#8fa2b5"/><ellipse cx="12" cy="25" rx="2" ry="3" fill="#445a70"/><path stroke="#ced9e4" d="m14 17 16-9m-9 19 16-9"/>',
    grille: '<path d="m2 18 16-10 20 7v5L21 32 2 24Z" fill="#b6c9d7"/><path d="m2 18 16-10 20 7-17 12z" fill="#f0f4f8"/><path d="m7 18 12-7 14 5-12 8zM12 18l7-5 9 4-7 4zM17 18l3-2 4 1-3 2z"/>'
  };
  function product(name) {
    const key = /outdoor|vrf|condenser/i.test(name) ? "unit" : /cassette|indoor/i.test(name) ? "cassette" :
      /insulat/i.test(name) ? "roll" : /pipe|piping|copper/i.test(name) ? "copper" :
      /duct/i.test(name) ? "duct" : /grille|diffuser/i.test(name) ? "grille" : "";
    return key ? `<svg aria-hidden="true" viewBox="0 0 40 40" stroke="#657b90" stroke-width="1.15" stroke-linejoin="round">${drawings[key]}</svg>` : icon("box", 23);
  }
  return {icon, product};
})();

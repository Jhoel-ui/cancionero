// Acordes: lectura del formato [G], conversión desde "acordes arriba", transposición.
(function (global) {
  "use strict";

  const RE_ACORDE = /^[A-G][#b]?(?:maj|min|dim|aug|sus|add|ADD|Add|MAJ|SUS|m|M|\d|\+|-|°|ø|\(|\))*(?:\/[A-G][#b]?)?$/;
  const RE_SECCION = /^\s*\[?\s*(intro|verso|estrofa|coro|pre-?coro|precoro|puente|final|outro|interludio|instrumental|solo|tag|vamp)\b[^\]\[]*\]?\s*:?\s*$/i;
  // Notación latina del ministerio: "+" o "M" mayor y "-" o "m" menor (do- = Cm, SIB+ = Bb, SOL+ = G, re7 = D7).
  const LATINAS = { do: "C", re: "D", mi: "E", fa: "F", sol: "G", la: "A", si: "B" };
  const RE_LATINO = /^(do|re|mi|fa|sol|la|si)([#♯]|[b♭](?![a-z]))?([+-]|m(?!aj)|maj|min|dim|aug|sus|add)?((?:\d|sus|add|dim|maj|\(|\)|\+)*)(?:\/(do|re|mi|fa|sol|la|si)([#b]?))?$/i;
  function latinoAAmericano(t) {
    const m = RE_LATINO.exec(String(t).trim());
    if (!m) return null;
    // Sin "+", "-", número u otra marca no lo tomamos como acorde: "la", "mi", "si" son palabras.
    if (!m[3] && !m[4] && !m[2]) return null;
    const alt = (a) => (a ? (/[#♯]/.test(a) ? "#" : "b") : "");
    let tipo = m[3] === "M" ? "" : (m[3] || "").toLowerCase();   // "ReM" = Re mayor, "mim" = mi menor
    tipo = tipo === "+" ? "" : tipo === "-" || tipo === "min" ? "m" : tipo;
    const bajo = m[5] ? "/" + LATINAS[m[5].toLowerCase()] + alt(m[6]) : "";
    return LATINAS[m[1].toLowerCase()] + alt(m[2]) + tipo + (m[4] || "") + bajo;
  }
  const normalizarAcorde = (t) => { const s = String(t).trim(); return RE_ACORDE.test(s) ? s : latinoAAmericano(s); };
  const esAcorde = (t) => normalizarAcorde(t) !== null;

  // Parte una línea en segmentos {acorde, texto}
  function segmentos(linea) {
    const segs = [];
    const re = /\[([^\]]+)\]/g;
    let ultimo = 0, m, actual = { acorde: "", texto: "" };
    while ((m = re.exec(linea))) {
      if (!esAcorde(m[1])) continue;
      actual.texto += linea.slice(ultimo, m.index);
      if (actual.acorde || actual.texto) segs.push(actual);
      actual = { acorde: normalizarAcorde(m[1]), texto: "" };
      ultimo = re.lastIndex;
    }
    actual.texto += linea.slice(ultimo);
    if (actual.acorde || actual.texto) segs.push(actual);
    return segs;
  }

  const esSeccion = (linea) => RE_SECCION.test(linea) && !segmentos(linea).some((s) => s.acorde);
  const nombreSeccion = (linea) => linea.replace(/[\[\]:]/g, "").trim();

  // Convierte "acordes arriba, letra abajo" (formato de las páginas de acordes) a corchetes.
  function convertirAcordesArriba(texto) {
    const lineas = texto.replace(/\r/g, "").split("\n");
    const fuera = [];
    const esLineaAcordes = (l) => {
      const t = l.trim().split(/\s+/).filter(Boolean);
      return t.length > 0 && t.every(esAcorde) && !l.includes("[");
    };
    for (let i = 0; i < lineas.length; i++) {
      const l = lineas[i];
      if (!esLineaAcordes(l)) { fuera.push(l); continue; }
      const acordes = [];
      const re = /\S+/g;
      let m;
      while ((m = re.exec(l))) acordes.push({ col: m.index, ch: m[0] });
      const sig = lineas[i + 1];
      if (sig !== undefined && sig.trim() && !esLineaAcordes(sig) && !RE_SECCION.test(sig)) {
        const ultimaCol = acordes[acordes.length - 1].col;
        let letra = sig.length < ultimaCol ? sig.padEnd(ultimaCol, " ") : sig;
        for (let k = acordes.length - 1; k >= 0; k--) {
          letra = letra.slice(0, acordes[k].col) + `[${normalizarAcorde(acordes[k].ch)}]` + letra.slice(acordes[k].col);
        }
        fuera.push(letra.replace(/\s+$/, ""));
        i++;
      } else {
        fuera.push(acordes.map((a) => `[${normalizarAcorde(a.ch)}]`).join(" "));
      }
    }
    return fuera.join("\n");
  }

  const NOTAS_S = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const NOTAS_B = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  const indiceNota = (n) => { const i = NOTAS_S.indexOf(n); return i >= 0 ? i : NOTAS_B.indexOf(n); };

  function usaBemoles(tono) {
    const m = /^([A-G][#b]?)(m(?!aj))?/.exec(tono || "");
    if (!m) return false;
    let i = indiceNota(m[1]);
    if (i < 0) return false;
    if (m[2]) i = (i + 3) % 12;
    return [5, 10, 3, 8, 1, 6].includes(i);
  }
  function transponerNota(n, pasos, bemoles) {
    const i = indiceNota(n);
    return i < 0 ? n : (bemoles ? NOTAS_B : NOTAS_S)[(i + pasos + 120) % 12];
  }
  function transponerAcorde(ac, pasos, bemoles) {
    if (!pasos) return ac;
    return ac
      .replace(/^([A-G][#b]?)/, (n) => transponerNota(n, pasos, bemoles))
      .replace(/\/([A-G][#b]?)/, (_, n) => "/" + transponerNota(n, pasos, bemoles));
  }
  // Tono escrito, o el primer acorde de la letra
  function tonoDe(c) {
    if (c.tono && c.tono.trim()) return c.tono.trim();
    const m = /\[([^\]]+)\]/.exec(c.letra || "");
    if (!m || !esAcorde(m[1])) return "";
    return m[1].replace(/\/.*/, "").replace(/(maj|sus|add|dim|aug|\d|\+|\(|\)).*$/, "");
  }
  function tonoTranspuesto(c, pasos) {
    const t = tonoDe(c);
    if (!t) return "";
    return transponerAcorde(t, pasos, usaBemoles(transponerAcorde(t, pasos, false)));
  }
  // Medios tonos para pasar de un tono a otro (el camino más corto), p. ej. Cm → Am = -3
  function pasosEntre(de, a) {
    const r = (t) => { const m = /^([A-G][#b]?)/.exec(normalizarAcorde(t || "") || ""); return m ? indiceNota(m[1]) : -1; };
    const i = r(de), j = r(a);
    if (i < 0 || j < 0) return 0;
    const d = (j - i + 12) % 12;
    return d > 6 ? d - 12 : d;
  }
  // Posición del tono en el círculo de quintas (0 = C), para el color de la franja
  function quinta(tono) {
    const m = /^([A-G][#b]?)/.exec(tono || "");
    if (!m) return -1;
    const i = indiceNota(m[1]);
    return i < 0 ? -1 : (i * 7) % 12;
  }

  // Línea de acordes + línea de letra en ancho fijo (para el PDF)
  function lineasMonoespacio(linea, pasos, bem) {
    const segs = segmentos(linea);
    if (!segs.some((s) => s.acorde)) return { acordes: null, letra: linea };
    let a = "", l = "";
    for (const s of segs) {
      if (s.acorde) {
        if (a.length > l.length) l = l.padEnd(a.length, " ");
        a = a.padEnd(l.length, " ") + transponerAcorde(s.acorde, pasos, bem) + " ";
      }
      l += s.texto;
    }
    return { acordes: a.replace(/\s+$/, ""), letra: l.replace(/\s+$/, "") };
  }

  /* "Acordes arriba" tal cual vienen de la foto o el PDF: la línea de acordes encima de la letra, en ancho fijo
     y sin acomodar, para que se vea igual que el original. Se usa cuando la letra no tiene acordes [G]. */
  const DELIM = /([\/()|*\-–—:,.]+)/, SEP = /^[\/()|*\-–—:,.]+$/, REPETIDO = /^([A-G])\1+$|^[A-G][#b]?dis$/;
  // "do-" (do menor) es un solo acorde; "E-B-A(add2)-B": el acorde con paréntesis queda entero
  const partes = (tok) => (esAcorde(tok) ? [tok] : tok.split(/([\/|*\-–—:,.]+)/).flatMap((p) => (!p || esAcorde(p) ? [p] : p.split(DELIM))));
  // Avisos para los músicos que van en la misma línea que los acordes (lacuerda): no la vuelven letra
  const AVISOS = /^(?:intro|outro|cortes?|todos|punteo|intervalo|solo|piano|guitarra|bajo|bater[ií]a|final|fin|pausa|subida|de|en|el)$/i;
  function esLineaArriba(l) {
    if (l.includes("[")) return false;
    // "(Interludio 1)", "(Salida)": nota entre paréntesis al lado de los acordes, no cuenta
    const t = l.replace(/\((?:[^)]*\s)?[A-Za-zÁÉÍÓÚáéíóú][a-záéíóú]{3,}[^)]*\)/g, " ").trim().split(/\s+/).filter(Boolean);
    let acordes = 0, avisos = 0;
    for (const tok of t) {
      if (/^[A-Za-zÁÉÍÓÚáéíóú]+\d*(?:\(\d*x\d*\))?:$/i.test(tok)) continue;  // "Intro:", "Metales:", "INTRO1:", "INTERLUDIO(2x):"
      for (const p of partes(tok)) {
        if (!p || SEP.test(p) || /^x?\d+x?$/i.test(p)) continue;          // separadores, "x2", "2x", "X5"
        if (esAcorde(p) || REPETIDO.test(p)) { acordes++; continue; }       // "GG" = dos golpes de G
        if (AVISOS.test(p)) { avisos++; continue; }                          // "TODOS Bb Bb", "corte G X5 PAUSA"
        return false;
      }
    }
    return acordes > 0 && acordes >= avisos;
  }
  const esArriba = (letra) => !!letra && !/\[[^\]]+\]/.test(letra) && letra.split("\n").some(esLineaArriba);
  // Transpone una línea de acordes sin mover las columnas (si un acorde crece, empuja solo lo que sigue)
  function transponerLinea(l, pasos, bem) {
    if (!pasos) return l;
    let s = ""; const re = /\S+/g; let m;
    while ((m = re.exec(l))) {
      const tok = partes(m[0]).map((p) => (!p || SEP.test(p) ? p : esAcorde(p) ? transponerAcorde(normalizarAcorde(p), pasos, bem)
        : REPETIDO.test(p) ? transponerAcorde(p[0], pasos, bem).repeat(p.length) : p)).join("");
      s = s.padEnd(s ? Math.max(m.index, s.length + 1) : m.index, " ") + tok;
    }
    return s;
  }

  global.Acordes = {
    esAcorde, normalizarAcorde, segmentos, esSeccion, nombreSeccion, convertirAcordesArriba,
    usaBemoles, transponerAcorde, pasosEntre, tonoDe, tonoTranspuesto, quinta, lineasMonoespacio,
    esArriba, esLineaArriba, transponerLinea,
  };
})(window);

// ---------- Configuración ----------
const BASE = document.currentScript.src.replace('assets/js/functions.js', '');
const CLAVE = 'rflp-datos';
const CLAVE_ALIAS = 'rflp-alias';
const PUNTOS_POR_VICTORIA = 3;

const ZONAS = {
    'Centro': [-16.496111, -68.137222],
    'Sopocachi / Centro': [-16.504722, -68.129722],
    'El Prado': [-16.503889, -68.131111],
    'Miraflores': [-16.4990, -68.1170]
};


// ---------- Utilidades ----------
const $ = (selector) => document.querySelector(selector);
const esc = (t = '') => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const hoy = () => new Date().toLocaleDateString('sv-SE');
const miAlias = () => localStorage.getItem(CLAVE_ALIAS) || '';
const urlPerfil = (s) => `${BASE}pages/perfil/perfil.html?mc=${s}`;
const urlEvento = (id) => `${BASE}pages/eventos/eventos.html?id=${id}`;
const mostrarMensaje = (t) => { const m = $('#form-message'); if (m) m.textContent = t; };

function formatearFecha(fecha, hora) {
    if (!fecha) return 'Fecha por definir';
    const d = new Date(`${fecha}T${hora || '00:00'}`);
    const texto = d.toLocaleDateString('es-BO', { weekday: 'short', day: 'numeric', month: 'short' });
    return hora ? `${texto} · ${hora}` : texto;
}

function mapaHtml(lat, lon, titulo = 'Ubicación') {
    if (typeof lat !== 'number' || typeof lon !== 'number') return '';
    const src = `https://www.openstreetmap.org/export/embed.html?bbox=${lon - 0.004}%2C${lat - 0.003}%2C${lon + 0.004}%2C${lat + 0.003}&layer=mapnik&marker=${lat}%2C${lon}`;
    return `<iframe src="${src}" title="Mapa: ${esc(titulo)}" loading="lazy" tabindex="-1"></iframe>`;
}

function aplicarFondoGlobal() {
    const bgImage = $('.bg-image');
    if (!bgImage) return;
    bgImage.style.backgroundImage = `
        linear-gradient(rgba(14, 0, 66, 0.65), rgba(14, 0, 66, 0.92)),
        url('${BASE}assets/images/freestyle%20foto.avif')
    `;
    bgImage.style.backgroundPosition = 'center';
    bgImage.style.backgroundSize = 'cover';
    bgImage.style.backgroundRepeat = 'no-repeat';
}


// ---------- Datos: datos.json + lo registrado en el navegador ----------
let datos = {
    sedes: [],
    mcs: [],
    eventos: [],
    batallas_registradas: [],
    inscripciones: []
};

const leerLocal = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch { return {}; } };

async function cargarDatos() {
    let base = {};
    try {
        base = await (await fetch(`${BASE}assets/data/datos.json`)).json();
    } catch {
        console.warn('No se pudo leer datos.json. Abre el sitio con un servidor local (por ejemplo Live Server).');
    }
    const local = leerLocal();
    for (const tipo of Object.keys(datos)) {
        datos[tipo] = [...(base[tipo] || []), ...(local[tipo] || [])];
    }
}

function guardar(tipo, item) {
    item.creado = Date.now();
    const local = leerLocal();
    (local[tipo] ??= []).push(item);
    localStorage.setItem(CLAVE, JSON.stringify(local));
    datos[tipo].push(item);
}

function obtenerSede(sedeId) {
    return datos.sedes.find(s => s.id === sedeId) || null;
}

function normalizarEvento(e) {
    const sede = obtenerSede(e.sede_id);
    const coords = sede && sede.coordenadas ? sede.coordenadas : null;
    const zonaCoords = e.zona && ZONAS[e.zona] ? { lat: ZONAS[e.zona][0], lon: ZONAS[e.zona][1] } : null;

    return {
        ...e,
        nombre: e.titulo || e.nombre || 'Evento sin título',
        lugar: e.lugar || (sede ? `${sede.nombre} (${sede.zona})` : (e.zona || 'La Paz')),
        lat: typeof e.lat === 'number' ? e.lat : (coords ? coords.lat : (zonaCoords ? zonaCoords.lat : null)),
        lon: typeof e.lon === 'number' ? e.lon : (coords ? coords.lng : (zonaCoords ? zonaCoords.lon : null))
    };
}

const eventosProximos = () => datos.eventos
    .map(normalizarEvento)
    .filter(e => e.fecha >= hoy())
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

function buscarMcPorRef(ref) {
    if (!ref) return null;
    const s = slug(ref);
    return datos.mcs.find(m => slug(m.id) === s || slug(m.aka) === s) || null;
}

function calcularRanking() {
    const mapa = {};

    const obtener = (nombre, foto = '', extra = {}) => {
        const key = slug(nombre);
        if (!mapa[key]) {
            mapa[key] = {
                slug: key,
                nombre,
                foto,
                victorias: 0,
                derrotas: 0,
                puntosBase: 0,
                estadisticas: extra.estadisticas || { flow: 0, metrica: 0, punchline: 0 }
            };
        }
        if (foto) mapa[key].foto = foto;
        return mapa[key];
    };

    datos.mcs.forEach(mc => {
        const m = obtener(mc.aka, mc.foto || '', mc);
        m.victorias += Number(mc.victorias || 0);
        m.puntosBase += Number(mc.puntos || 0);
    });

    datos.batallas_registradas.forEach(b => {
        const mc1Obj = buscarMcPorRef(b.mc_1 && b.mc_1.mc_id);
        const mc2Obj = buscarMcPorRef(b.mc_2 && b.mc_2.mc_id);
        const nom1 = mc1Obj ? mc1Obj.aka : (b.mc_1 && b.mc_1.mc_id) || 'MC 1';
        const nom2 = mc2Obj ? mc2Obj.aka : (b.mc_2 && b.mc_2.mc_id) || 'MC 2';

        const m1 = obtener(nom1);
        const m2 = obtener(nom2);

        const ganadorRef = slug(b.ganador_id);
        if (ganadorRef === slug(b.mc_1 && b.mc_1.mc_id) || ganadorRef === slug(nom1) || ganadorRef === 'mc-1') {
            m1.victorias += 1;
            m2.derrotas += 1;
        } else if (ganadorRef === slug(b.mc_2 && b.mc_2.mc_id) || ganadorRef === slug(nom2) || ganadorRef === 'mc-2') {
            m2.victorias += 1;
            m1.derrotas += 1;
        }
    });

    return Object.values(mapa)
        .map(j => ({
            ...j,
            puntos: j.puntosBase + (j.victorias * PUNTOS_POR_VICTORIA)
        }))
        .sort((a, b) => b.puntos - a.puntos || b.victorias - a.victorias || a.derrotas - b.derrotas)
        .map((j, i) => ({ ...j, posicion: i + 1 }));
}


// ---------- Componentes ----------
function tarjetaEvento(raw) {
    const e = normalizarEvento(raw);
    return `<article class="event-card">
        <div class="event-map">${mapaHtml(e.lat, e.lon, e.lugar)}</div>
        <div class="event-info">
            <h3>${esc(e.nombre)}</h3>
            <span class="event-meta">${esc(formatearFecha(e.fecha, e.hora))} · ${esc(e.lugar)}</span>
            ${e.formato ? `<span>${esc(e.formato)}</span>` : ''}
            ${e.estado ? `<span>Estado: ${esc(e.estado)}</span>` : ''}
            <span>${e.entrada ? `Entrada: ${esc(e.entrada)}` : ''}${e.cupos ? ` · ${esc(e.cupos)} cupos` : ''}</span>
            ${e.organiza ? `<span>Organiza: ${esc(e.organiza)}</span>` : ''}
            <a class="btn btn-secondary" href="${urlEvento(e.id)}">Ver evento</a>
        </div></article>`;
}

function pintarEventos(eventos) {
    const lista = $('#events-list');
    if (!lista) return;
    lista.innerHTML = eventos.length
        ? eventos.map(tarjetaEvento).join('')
        : '<p>No hay eventos para mostrar.</p>';
}

function conBuscador(callback) {
    const input = $('#buscar');
    if (input) input.addEventListener('input', () => callback(input.value.trim().toLowerCase()));
    callback('');
}


// ---------- Portada: botón de descripción ----------
const botonDetalle = $('#boton-detalle');
const detalleHero = $('#detalle-hero');

if (botonDetalle && detalleHero) {
    botonDetalle.addEventListener('click', () => {
        detalleHero.hidden = !detalleHero.hidden;
        botonDetalle.textContent = detalleHero.hidden ? 'Mostrar descripción' : 'Ocultar descripción';
    });
}


// ---------- Página: inicio ----------
function paginaInicio() {
    const ranking = calcularRanking();
    $('#top-3-grid').innerHTML = [0, 1, 2].map(i => {
        const j = ranking[i];
        return `<article class="ranking-card">
            <div class="card-media">
                <span class="badge">Top ${i + 1}</span>
                ${j && j.foto
                    ? `<img src="${BASE}${esc(j.foto)}" alt="Foto de ${esc(j.nombre)}" class="card-foto">`
                    : `<span class="card-initial" aria-hidden="true">${j ? esc(j.nombre.replace(/^MC /, '')[0].toUpperCase()) : '?'}</span>`
                }
            </div>
            <div class="card-body">
                <h3 class="card-title">${j ? esc(j.nombre) : 'Por definir'}</h3>
                <p class="card-victorias">${j ? `${j.victorias} victorias · ${j.puntos} pts` : 'Registra batallas para llenar el top'}</p>
                ${j ? `<a href="${urlPerfil(j.slug)}" class="btn btn-secondary">Ver perfil</a>` : ''}
            </div>
        </article>`;
    }).join('');

    const mapaInicio = $('#map-preview');
    const proximo = eventosProximos()[0] || (datos.eventos[0] ? normalizarEvento(datos.eventos[0]) : null);
    if (mapaInicio && proximo) {
        mapaInicio.innerHTML = mapaHtml(proximo.lat, proximo.lon, proximo.lugar);
    }

    pintarEventos(eventosProximos().slice(0, 2));
}


// ---------- Página: ranking ----------
function paginaRanking() {
    const ranking = calcularRanking();

    conBuscador((q) => {
        const filas = ranking.filter(j => j.nombre.toLowerCase().includes(q));
        $('#ranking-list').innerHTML = filas.length
            ? filas.map(j => `<article class="ranking-row">
                <span class="avatar" aria-hidden="true">${esc(j.nombre.replace(/^MC /, '')[0].toUpperCase())}</span>
                <span class="row-name">${esc(j.nombre)}</span>
                <span class="row-top">Top #${j.posicion} · ${j.puntos} pts</span>
                <a class="btn btn-secondary" href="${urlPerfil(j.slug)}">Ver perfil</a>
            </article>`).join('')
            : '<p>No se encontró ningún MC.</p>';
    });

    $('#stat-mcs').textContent = ranking.length;
    $('#stat-eventos').textContent = eventosProximos().length;
    const yo = ranking.find(j => j.slug === slug(miAlias()));
    $('#stat-victorias').textContent = yo ? yo.victorias : (miAlias() ? 0 : '–');
}


// ---------- Página: eventos (lista y detalle) ----------
function paginaEventos() {
    const id = new URLSearchParams(location.search).get('id');
    const rawEvento = datos.eventos.find(e => e.id === id);

    if (rawEvento) {
        $('#events-list').hidden = true;
        $('#buscar').hidden = true;
        $('#event-detail').hidden = false;
        detalleEvento(normalizarEvento(rawEvento));
        return;
    }

    conBuscador((q) => pintarEventos(
        [...datos.eventos].map(normalizarEvento)
            .sort((a, b) => a.fecha.localeCompare(b.fecha))
            .filter(e => `${e.nombre} ${e.lugar}`.toLowerCase().includes(q))
    ));
}

function detalleEvento(e) {
    const inscritos = datos.inscripciones.filter(i => i.evento === e.id);
    const activo = e.fecha >= hoy();

    $('#event-detail').innerHTML = `
        <a class="link-back" href="eventos.html">← Volver a eventos</a>
        <article class="detail-card">
            <h3>${esc(e.nombre)}</h3>
            <p><strong>Lugar:</strong> ${esc(e.lugar)}</p>
            <div class="detail-map">${mapaHtml(e.lat, e.lon, e.lugar)}</div>
            <p><strong>Fecha:</strong> ${esc(formatearFecha(e.fecha, e.hora))}</p>
            <p><strong>Formato:</strong> ${esc(e.formato || 'Por definir')}</p>
            <p><strong>Estado:</strong> ${esc(e.estado || (activo ? 'Activo' : 'Finalizado'))}</p>
            <p><strong>Entrada:</strong> ${esc(e.entrada || 'Por definir')}</p>
            <p><strong>Descripción:</strong> ${esc(e.descripcion || 'Sin descripción')}</p>
            <p><strong>Inscritos:</strong> ${inscritos.length}${e.cupos ? ` de ${esc(e.cupos)}` : ''}</p>
            ${activo ? '<button class="btn btn-secondary" type="button" id="btn-registrarse">Registrarse</button>' : ''}
            <p id="event-msg" role="status"></p>
        </article>`;

    const boton = $('#btn-registrarse');
    if (!boton) return;
    boton.addEventListener('click', () => {
        const alias = miAlias() || (prompt('¿Con qué alias te registras?') || '').trim();
        if (!alias) return;
        localStorage.setItem(CLAVE_ALIAS, alias);
        const msg = $('#event-msg');
        if (inscritos.some(i => slug(i.mc) === slug(alias))) { msg.textContent = 'Ya estás inscrito en este evento.'; return; }
        if (e.cupos && inscritos.length >= e.cupos) { msg.textContent = 'No quedan cupos.'; return; }
        guardar('inscripciones', { evento: e.id, mc: alias });
        detalleEvento(e);
        $('#event-msg').textContent = 'Inscripción guardada.';
    });
}


// ---------- Página: perfil ----------
function paginaPerfil() {
    const mcParam = new URLSearchParams(location.search).get('mc');
    const form = $('#form-alias');
    const contenido = $('#perfil-contenido');

    function pintarPerfil(s, alias) {
        const j = calcularRanking().find(x => x.slug === s);
        const nombre = j ? j.nombre : alias;
        $('#perfil-titulo').textContent = mcParam ? nombre : `Mi perfil · ${nombre}`;
        if (!j) { contenido.innerHTML = '<p>Aún no hay batallas registradas para este MC.</p>'; return; }

        const historial = datos.batallas_registradas.filter(b => {
            const m1 = buscarMcPorRef(b.mc_1 && b.mc_1.mc_id);
            const m2 = buscarMcPorRef(b.mc_2 && b.mc_2.mc_id);
            const n1 = m1 ? m1.aka : (b.mc_1 && b.mc_1.mc_id) || '';
            const n2 = m2 ? m2.aka : (b.mc_2 && b.mc_2.mc_id) || '';
            return slug(n1) === s || slug(n2) === s;
        }).reverse();

        contenido.innerHTML = `
            <div class="profile-head">
                <span class="avatar" aria-hidden="true">${esc(j.nombre.replace(/^MC /, '')[0].toUpperCase())}</span>
                <h3>${esc(j.nombre)}</h3>
            </div>
            <div class="stat-grid">
                <div class="stat-card"><span class="stat-label">Posición</span><strong>#${j.posicion}</strong></div>
                <div class="stat-card"><span class="stat-label">Puntos</span><strong>${j.puntos}</strong></div>
                <div class="stat-card"><span class="stat-label">Victorias</span><strong>${j.victorias}</strong></div>
                <div class="stat-card"><span class="stat-label">Derrotas</span><strong>${j.derrotas}</strong></div>
            </div>
            <h3 class="list-title">Últimas batallas registradas</h3>
            <div class="table-wrapper"><table class="data-table">
                <thead><tr><th scope="col">Evento</th><th scope="col">Rival</th><th scope="col">Resultado</th></tr></thead>
                <tbody>${historial.length ? historial.map(b => {
                    const m1 = buscarMcPorRef(b.mc_1 && b.mc_1.mc_id);
                    const m2 = buscarMcPorRef(b.mc_2 && b.mc_2.mc_id);
                    const n1 = m1 ? m1.aka : (b.mc_1 && b.mc_1.mc_id) || 'MC 1';
                    const n2 = m2 ? m2.aka : (b.mc_2 && b.mc_2.mc_id) || 'MC 2';
                    const soyMc1 = slug(n1) === s;
                    const rival = soyMc1 ? n2 : n1;
                    const ganadorObj = buscarMcPorRef(b.ganador_id);
                    const ganadorSlug = ganadorObj ? slug(ganadorObj.aka) : slug(b.ganador_id);
                    const gano = ganadorSlug === s || (soyMc1 && slug(b.ganador_id) === 'mc-1') || (!soyMc1 && slug(b.ganador_id) === 'mc-2');
                    const ev = datos.eventos.find(e => e.id === b.evento_id);
                    return `<tr><td>${esc(ev ? (ev.titulo || ev.nombre) : '—')}</td><td>${esc(rival)}</td><td>${gano ? 'Ganó' : 'Perdió'}</td></tr>`;
                }).join('') : '<tr><td colspan="3">Sin batallas registradas todavía.</td></tr>'}</tbody>
            </table></div>`;
    }

    if (!mcParam && form) {
        form.hidden = false;
        form.alias.value = miAlias();
        form.addEventListener('submit', (ev) => {
            ev.preventDefault();
            const alias = form.alias.value.trim();
            localStorage.setItem(CLAVE_ALIAS, alias);
            pintarPerfil(slug(alias), alias);
        });
    }

    const alias = miAlias();
    if (mcParam || alias) pintarPerfil(mcParam || slug(alias), alias);
    else contenido.innerHTML = '<p>Guarda tu alias para ver tu perfil.</p>';
}


// ---------- Página: registros ----------
function paginaRegistros() {
    const formEvento = $('#form-evento');
    const formBatalla = $('#form-batalla');
    const selZona = $('#select-zona');

    document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
        const esEvento = tab.dataset.tab === 'evento';
        formEvento.hidden = !esEvento;
        formBatalla.hidden = esEvento;
        document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', String(t === tab)));
    }));

    const opcionesSedes = datos.sedes.length
        ? datos.sedes.map(s => `<option value="${esc(s.id)}">${esc(s.nombre)} (${esc(s.zona)})</option>`).join('')
        : Object.keys(ZONAS).map(z => `<option value="${esc(z)}">${esc(z)}</option>`).join('');

    selZona.innerHTML = opcionesSedes;

    const pintarMapa = () => {
        const sede = datos.sedes.find(s => s.id === selZona.value);
        if (sede && sede.coordenadas) {
            $('#map-preview').innerHTML = mapaHtml(sede.coordenadas.lat, sede.coordenadas.lng, sede.nombre);
            return;
        }
        const coords = ZONAS[selZona.value];
        $('#map-preview').innerHTML = coords ? mapaHtml(coords[0], coords[1], selZona.value) : '';
    };
    selZona.addEventListener('change', pintarMapa);
    pintarMapa();

    const llenarSelectores = () => {
        $('#select-evento').innerHTML = datos.eventos.map(e => `<option value="${esc(e.id)}">${esc(e.titulo || e.nombre)} (${esc(e.fecha)})</option>`).join('');
        $('#lista-mcs').innerHTML = calcularRanking().map(j => `<option value="${esc(j.nombre)}">`).join('');
    };

    const pintarLista = () => {
        const q = ($('#buscar').value || '').trim().toLowerCase();
        const local = leerLocal();
        const items = [
            ...(local.eventos || []).map(e => ({
                t: e.creado || 0,
                titulo: `Evento: ${e.titulo || e.nombre}`,
                detalle: `${formatearFecha(e.fecha, e.hora)} · ${e.lugar || e.sede_id || ''}`
            })),
            ...(local.batallas_registradas || []).map(b => {
                const n1 = (b.mc_1 && b.mc_1.mc_id) || 'MC 1';
                const n2 = (b.mc_2 && b.mc_2.mc_id) || 'MC 2';
                return {
                    t: b.creado || 0,
                    titulo: `Batalla: ${n1} vs ${n2}`,
                    detalle: `Ganador: ${b.ganador_id}${b.observaciones_jurado ? ` · ${b.observaciones_jurado}` : ''}`
                };
            })
        ].filter(i => `${i.titulo} ${i.detalle}`.toLowerCase().includes(q)).sort((a, b) => b.t - a.t);

        $('#registros-list').innerHTML = items.length
            ? items.map(i => `<article class="record-item"><strong>${esc(i.titulo)}</strong><small>${esc(i.detalle)}</small></article>`).join('')
            : '<p>Aún no has registrado nada.</p>';
    };
    $('#buscar').addEventListener('input', pintarLista);

    formEvento.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = Object.fromEntries(new FormData(formEvento));
        const sede = datos.sedes.find(s => s.id === f.zona);
        guardar('eventos', {
            id: 'evt-' + Date.now(),
            titulo: f.nombre,
            sede_id: sede ? sede.id : '',
            zona: sede ? sede.zona : f.zona,
            lugar: f.lugar,
            fecha: f.fecha,
            hora: f.hora,
            estado: 'Programado',
            formato: f.formato,
            entrada: f.entrada,
            cupos: f.cupos,
            organiza: f.organiza,
            descripcion: f.descripcion
        });
        formEvento.reset(); pintarMapa(); llenarSelectores(); pintarLista();
        mostrarMensaje('Evento guardado.');
    });

    formBatalla.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const f = Object.fromEntries(new FormData(formBatalla));
        const a = (f.mc_1 || '').trim();
        const b = (f.mc_2 || '').trim();
        if (slug(a) === slug(b)) return mostrarMensaje('Los dos MC deben ser distintos.');

        const mc1Obj = buscarMcPorRef(a);
        const mc2Obj = buscarMcPorRef(b);
        const mc1Id = mc1Obj ? mc1Obj.id : slug(a);
        const mc2Id = mc2Obj ? mc2Obj.id : slug(b);
        const ganadorId = f.ganador_id === 'mc_2' ? mc2Id : mc1Id;

        guardar('batallas_registradas', {
            id: 'bat-' + Date.now(),
            evento_id: f.evento,
            fecha: f.fecha || hoy(),
            mc_1: {
                mc_id: mc1Id,
                puntajes: {
                    flow: Number(f.mc_1_flow || 0),
                    metrica: Number(f.mc_1_metrica || 0),
                    punchline: Number(f.mc_1_punchline || 0)
                }
            },
            mc_2: {
                mc_id: mc2Id,
                puntajes: {
                    flow: Number(f.mc_2_flow || 0),
                    metrica: Number(f.mc_2_metrica || 0),
                    punchline: Number(f.mc_2_punchline || 0)
                }
            },
            ganador_id: ganadorId,
            observaciones_jurado: (f.observaciones_jurado || '').trim()
        });

        formBatalla.reset(); llenarSelectores(); pintarLista();
        mostrarMensaje('Batalla guardada. El ranking se actualizó.');
    });

    llenarSelectores();
    pintarLista();
}


// ---------- Animaciones de botones y elementos ----------
function activarAnimaciones() {
    document.addEventListener('click', (ev) => {
        const btn = ev.target.closest('.btn, .tab');
        if (!btn) return;
        btn.classList.remove('is-pulsing');
        void btn.offsetWidth;
        btn.classList.add('is-pulsing');
        setTimeout(() => btn.classList.remove('is-pulsing'), 180);
    });

    const elementos = document.querySelectorAll('.ranking-card, .event-card, .ranking-row, .record-item, .stat-card, .form-card');
    elementos.forEach((el) => el.classList.add('animar-entrada'));

    if (!('IntersectionObserver' in window)) {
        elementos.forEach((el) => el.classList.add('visible'));
        return;
    }

    const observador = new IntersectionObserver((entradas) => {
        entradas.forEach((entrada) => {
            if (entrada.isIntersecting) {
                entrada.target.classList.add('visible');
                observador.unobserve(entrada.target);
            }
        });
    }, { threshold: 0.12 });

    elementos.forEach((el) => observador.observe(el));
}


// ---------- Inicio: cada página dibuja lo suyo ----------
aplicarFondoGlobal();

cargarDatos().then(() => {
    if ($('#top-3-grid')) paginaInicio();
    if ($('#ranking-list')) paginaRanking();
    if ($('#event-detail')) paginaEventos();
    if ($('#perfil-contenido')) paginaPerfil();
    if ($('#form-evento')) paginaRegistros();
    activarAnimaciones();
});
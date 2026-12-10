const API_BASE = "https://straining-catalyze-consuming.ngrok-free.dev";
const WS_URL = API_BASE.replace(/^http/, "ws") + "/ws";

const INTERVALO_ACTUALIZACION = 15000;
const elementos = {
    conexion: document.getElementById("connectionText"),
    ph: document.getElementById("phValue"),
    turbidez: document.getElementById("turbidityValue"),
    nivel: document.getElementById("waterValue"),
    estado: document.getElementById("iaValue"),
    descripcion: document.getElementById("iaDescription"),
    sistema: document.getElementById("systemStatus"),
    actualizacion: document.getElementById("lastUpdate"),

    clustering: document.getElementById("clusteringChart"),
    matriz: document.getElementById("confusionChart"),
    historico: document.getElementById("historyChart"),

    mensajeClustering: document.getElementById("clusterMessage"),
    mensajeMatriz: document.getElementById("matrixMessage"),
    mensajeHistorico: document.getElementById("historyMessage"),

    actualizar: document.getElementById("refreshBtn"),
    cantidad: document.getElementById("historyCount")
};

let graficaClustering = null;
let graficaMatriz = null;
let graficaHistorico = null;

// Asegura que el contenedor del canvas tenga altura.
// Con maintainAspectRatio:false, si el contenedor mide 0 la gráfica no se ve.
function asegurarAltura(canvas, altura = 320) {
    if (!canvas || !canvas.parentElement) return;

    const contenedor = canvas.parentElement;

    if (contenedor.clientHeight < 50) {
        contenedor.style.position = "relative";
        contenedor.style.height = `${altura}px`;
    }
}

function mostrarMensaje(elemento, texto) {
    if (elemento) {
        elemento.textContent = texto;
    }
}

function esNumero(valor) {
    return valor !== null &&
        valor !== undefined &&
        valor !== "" &&
        Number.isFinite(Number(valor));
}

async function consultarAPI(ruta) {

    let respuesta;

    try {
        respuesta = await fetch(`${API_BASE}${ruta}`, {
            headers: {
                // Evita la página de advertencia de ngrok (plan gratuito)
                "ngrok-skip-browser-warning": "true",
                "Accept": "application/json"
            }
        });
    } catch (error) {

        console.error("Error de conexión con la API:", error);

        throw new Error(
            "No fue posible conectar con la API. Comprueba Ngrok y CORS."
        );
    }

    if (!respuesta.ok) {
        throw new Error(`Error HTTP: ${respuesta.status}`);
    }

    let datos;

    try {
        datos = await respuesta.json();
    } catch (error) {
        throw new Error(
            "La respuesta de la API no contiene JSON válido " +
            "(posible página de aviso de ngrok)."
        );
    }

    if (datos && datos.error) {
        throw new Error(datos.error);
    }

    return datos;
}

// ==========================================
// ESTADO DE CONEXIÓN Y TARJETAS
// ==========================================

function actualizarConexion(conectada, mensaje) {

    if (elementos.conexion) {
        elementos.conexion.textContent = mensaje;
    }

    const punto = document.querySelector(".pulse");

    if (punto) {
        punto.style.background = conectada
            ? "#269766"
            : "#e2a23a";
    }
}

function actualizarEstado(datos) {

    if (!datos) return;

    const ph = datos.ph;
    const turbidez = datos.turbidez;
    const nivel = datos.nivel;

    if (elementos.ph) {
        elementos.ph.textContent = esNumero(ph)
            ? Number(ph).toFixed(2)
            : "--";
    }

    if (elementos.turbidez) {
        elementos.turbidez.textContent = esNumero(turbidez)
            ? Number(turbidez).toFixed(2)
            : "--";
    }

    if (elementos.nivel) {
        elementos.nivel.textContent = esNumero(nivel)
            ? `${nivel}%`
            : "--";
    }

    const nombresEstado = {
        0: "Óptima",
        1: "Precaución",
        2: "Alerta"
    };

    const estado = datos.ia_estado;

    if (elementos.estado) {
        elementos.estado.textContent =
            estado !== undefined && estado !== null
                ? (nombresEstado[Number(estado)] ?? estado)
                : "--";
    }

    if (elementos.descripcion) {
        elementos.descripcion.textContent =
            datos.recomendacion || "Clasificación del sistema";
    }

    if (elementos.sistema) {

        if (datos.alerta_activa) {
            elementos.sistema.textContent = "Alerta";
            elementos.sistema.className = "status-pill warn";
        } else {
            elementos.sistema.textContent = "Sistema activo";
            elementos.sistema.className = "status-pill ok";
        }
    }

    if (elementos.actualizacion) {
        elementos.actualizacion.textContent =
            "Actualizado: " + new Date().toLocaleTimeString();
    }
}

async function cargarEstado() {

    try {

        const datos = await consultarAPI("/");

        actualizarEstado(datos);

        actualizarConexion(true, "API conectada");

    } catch (error) {

        console.error("Error al consultar estado:", error);

        actualizarConexion(false, "Error de conexión");
    }
}

async function cargarClustering() {

    try {

        if (!elementos.clustering) {
            throw new Error("No se encontró el canvas clusteringChart.");
        }

        if (typeof Chart === "undefined") {
            throw new Error("Chart.js no está cargado.");
        }

        const datos = await consultarAPI("/api/ia/clustering");

        const puntos = datos.puntos || [];
        const clusters = datos.clusters || [];

        if (!puntos.length) {
            throw new Error("No hay mediciones para clustering.");
        }

        if (puntos.length !== clusters.length) {
            throw new Error("Los datos de clustering no coinciden.");
        }

        const cantidadClusters = Math.max(...clusters) + 1;

        const colores = [
            "#3978d6",
            "#1a9cad",
            "#8962cf"
        ];

        const conjuntos = [];

        for (let i = 0; i < cantidadClusters; i++) {

            const grupo = puntos
                .map((punto, indice) => ({
                    x: Number(punto[0]),
                    y: Number(punto[1]),
                    cluster: clusters[indice]
                }))
                .filter(punto =>
                    punto.cluster === i &&
                    Number.isFinite(punto.x) &&
                    Number.isFinite(punto.y)
                );

            conjuntos.push({
                label: `Clúster ${i + 1}`,
                data: grupo,
                backgroundColor: colores[i % colores.length],
                pointRadius: 5,
                pointHoverRadius: 8
            });
        }

        asegurarAltura(elementos.clustering);

        if (graficaClustering) {
            graficaClustering.destroy();
        }

        graficaClustering = new Chart(elementos.clustering, {

            type: "scatter",

            data: {
                datasets: conjuntos
            },

            options: {

                responsive: true,
                maintainAspectRatio: false,

                plugins: {

                    legend: {
                        position: "bottom"
                    },

                    tooltip: {
                        callbacks: {
                            label: context =>
                                `pH: ${context.raw.x} | Turbidez: ${context.raw.y}`
                        }
                    }
                },

                scales: {

                    x: {
                        title: {
                            display: true,
                            text: "pH"
                        }
                    },

                    y: {
                        title: {
                            display: true,
                            text: "Turbidez"
                        }
                    }
                }
            }
        });

        mostrarMensaje(
            elementos.mensajeClustering,
            `${puntos.length} mediciones agrupadas mediante K-Means.`
        );

    } catch (error) {

        console.error("Error en clustering:", error);

        mostrarMensaje(elementos.mensajeClustering, error.message);
    }
}

async function cargarMatriz() {

    try {

        if (!elementos.matriz) {
            throw new Error("No se encontró el canvas confusionChart.");
        }

        if (typeof Chart === "undefined") {
            throw new Error("Chart.js no está cargado.");
        }

        // El tipo "matrix" requiere el plugin chartjs-chart-matrix
        if (!Chart.registry.controllers.get("matrix")) {
            throw new Error(
                "Falta el plugin chartjs-chart-matrix. " +
                "Cárgalo después de Chart.js y antes de app.js."
            );
        }

        const datos = await consultarAPI("/api/ia/matriz-confusion");

        const matriz = datos.matriz || [];
        const etiquetas = (datos.labels || []).map(String);

        if (!matriz.length) {
            throw new Error("No hay datos para generar la matriz.");
        }

        const n = matriz.length;

        // Si la API no manda etiquetas, se generan automáticamente
        while (etiquetas.length < n) {
            etiquetas.push(String(etiquetas.length));
        }

        const puntos = [];

        matriz.forEach((fila, y) => {

            fila.forEach((valor, x) => {

                puntos.push({
                    x,
                    y: n - 1 - y,
                    v: Number(valor) || 0
                });
            });
        });

        // Se calcula una sola vez, no en cada celda
        const maximo = Math.max(...puntos.map(p => p.v), 1);

        asegurarAltura(elementos.matriz);

        if (graficaMatriz) {
            graficaMatriz.destroy();
        }

        graficaMatriz = new Chart(elementos.matriz, {

            type: "matrix",

            data: {

                datasets: [{

                    label: "Matriz de confusión",

                    data: puntos,

                    backgroundColor(context) {

                        const punto = context.raw;

                        if (!punto) return "rgba(57, 120, 214, 0.15)";

                        const intensidad = punto.v / maximo;

                        return `rgba(57, 120, 214, ${0.15 + intensidad * 0.75})`;
                    },

                    borderColor: "#ffffff",
                    borderWidth: 3,

                    width(context) {

                        const area = context.chart.chartArea;

                        return area ? area.width / n - 4 : 40;
                    },

                    height(context) {

                        const area = context.chart.chartArea;

                        return area ? area.height / n - 4 : 40;
                    }
                }]
            },

            options: {

                responsive: true,
                maintainAspectRatio: false,

                plugins: {

                    legend: {
                        display: false
                    },

                    tooltip: {

                        callbacks: {

                            title() {
                                return "";
                            },

                            label(context) {

                                const p = context.raw;

                                return `Real: ${etiquetas[n - 1 - p.y]} | ` +
                                       `Predicción: ${etiquetas[p.x]} | ` +
                                       `Valor: ${p.v}`;
                            }
                        }
                    }
                },

                scales: {

                    x: {

                        type: "linear",
                        position: "bottom",
                        min: -0.5,
                        max: n - 0.5,

                        offset: false,

                        grid: {
                            display: false
                        },

                        ticks: {

                            stepSize: 1,

                            callback(value) {
                                return Number.isInteger(value)
                                    ? (etiquetas[value] ?? "")
                                    : "";
                            }
                        },

                        title: {
                            display: true,
                            text: "Predicción"
                        }
                    },

                    y: {

                        type: "linear",
                        min: -0.5,
                        max: n - 0.5,

                        offset: false,

                        grid: {
                            display: false
                        },

                        ticks: {

                            stepSize: 1,

                            callback(value) {
                                return Number.isInteger(value)
                                    ? (etiquetas[n - 1 - value] ?? "")
                                    : "";
                            }
                        },

                        title: {
                            display: true,
                            text: "Valor real"
                        }
                    }
                }
            }
        });

        mostrarMensaje(
            elementos.mensajeMatriz,
            `Muestras evaluadas: ${datos.total_muestras ?? "No disponible"}`
        );

    } catch (error) {

        console.error("Error en matriz:", error);

        mostrarMensaje(elementos.mensajeMatriz, error.message);
    }
}

async function cargarHistorico() {

    try {

        if (!elementos.historico) {
            throw new Error("No se encontró el canvas historyChart.");
        }

        if (typeof Chart === "undefined") {
            throw new Error("Chart.js no está cargado.");
        }

        const cantidad = elementos.cantidad?.value || 10;

        const datos = await consultarAPI(
            `/api/historico?results=${cantidad}`
        );

        const registros = datos.registros || [];

        if (!Array.isArray(registros) || registros.length === 0) {
            throw new Error("No hay registros históricos disponibles.");
        }

        // Validar registros y convertir valores a números
        const registrosValidos = registros

            .map(registro => ({
                fecha: registro.created_at,
                ph: esNumero(registro.field2)
                    ? Number(registro.field2)
                    : null,
                turbidez: esNumero(registro.field3)
                    ? Number(registro.field3)
                    : null
            }))

            .filter(registro => {

                const fechaValida =
                    registro.fecha &&
                    !isNaN(new Date(registro.fecha).getTime());

                return fechaValida &&
                    (registro.ph !== null || registro.turbidez !== null);
            })

            .reverse();

        if (registrosValidos.length === 0) {
            throw new Error("No se encontraron mediciones válidas.");
        }

        const etiquetas = registrosValidos.map(registro =>
            new Date(registro.fecha).toLocaleString("es-MX")
        );

        const ph = registrosValidos.map(registro => registro.ph);

        const turbidez = registrosValidos.map(registro => registro.turbidez);

        asegurarAltura(elementos.historico);

        if (graficaHistorico) {
            graficaHistorico.destroy();
        }

        graficaHistorico = new Chart(elementos.historico, {

            type: "line",

            data: {

                labels: etiquetas,

                datasets: [

                    {
                        label: "pH",
                        data: ph,

                        borderColor: "#3978d6",
                        backgroundColor: "#3978d6",

                        borderWidth: 2,
                        tension: 0.3,
                        spanGaps: false,

                        pointRadius: 6,
                        pointHoverRadius: 9,

                        pointBackgroundColor: "#3978d6",
                        pointBorderColor: "#ffffff",
                        pointBorderWidth: 2
                    },

                    {
                        label: "Turbidez",
                        data: turbidez,

                        borderColor: "#1a9cad",
                        backgroundColor: "#1a9cad",

                        borderWidth: 2,
                        tension: 0.3,
                        spanGaps: false,

                        pointRadius: 6,
                        pointHoverRadius: 9,

                        pointBackgroundColor: "#1a9cad",
                        pointBorderColor: "#ffffff",
                        pointBorderWidth: 2
                    }
                ]
            },

            options: {

                responsive: true,
                maintainAspectRatio: false,

                interaction: {
                    mode: "index",
                    intersect: false
                },

                plugins: {

                    legend: {
                        position: "bottom"
                    },

                    tooltip: {

                        callbacks: {

                            label(context) {

                                const valor = context.raw;

                                return `${context.dataset.label}: ${
                                    valor !== null ? valor : "Sin dato"
                                }`;
                            }
                        }
                    }
                },

                scales: {

                    x: {
                        title: {
                            display: true,
                            text: "Fecha y hora"
                        }
                    },

                    y: {
                        beginAtZero: false,

                        title: {
                            display: true,
                            text: "Valor de medición"
                        }
                    }
                }
            }
        });

        if (registrosValidos.length === 1) {

            mostrarMensaje(
                elementos.mensajeHistorico,
                "Se muestra 1 medición. Se necesitan más registros para observar tendencias."
            );

        } else {

            mostrarMensaje(
                elementos.mensajeHistorico,
                `${registrosValidos.length} mediciones históricas mostradas.`
            );
        }

    } catch (error) {

        console.error("Error al cargar historial:", error);

        mostrarMensaje(
            elementos.mensajeHistorico,
            `No se pudo cargar el historial: ${error.message}`
        );
    }
}

async function actualizarDashboard() {

    // allSettled: si una sección falla, las demás se siguen mostrando
    await Promise.allSettled([
        cargarEstado(),
        cargarClustering(),
        cargarMatriz(),
        cargarHistorico()
    ]);
}

function conectarWebSocket() {

    let socket;

    try {
        socket = new WebSocket(WS_URL);
    } catch (error) {
        console.error("No se pudo crear el WebSocket:", error);
        setTimeout(conectarWebSocket, 5000);
        return;
    }

    socket.onopen = () => {
        actualizarConexion(true, "WebSocket conectado");
    };

    socket.onmessage = (evento) => {

        try {

            const datos = JSON.parse(evento.data);

            actualizarEstado(datos);

        } catch (error) {

            console.error("Error al recibir datos:", error);
        }
    };

    socket.onclose = () => {

        actualizarConexion(false, "Reconectando...");

        setTimeout(conectarWebSocket, 5000);
    };

    socket.onerror = () => {
        socket.close();
    };
}

function iniciar() {

    if (elementos.actualizar) {
        elementos.actualizar.addEventListener("click", actualizarDashboard);
    }

    if (elementos.cantidad) {
        elementos.cantidad.addEventListener("change", cargarHistorico);
    }

    actualizarDashboard();

    conectarWebSocket();

    // Actualización automática cada 15 segundos
    setInterval(actualizarDashboard, INTERVALO_ACTUALIZACION);
}

// Espera a que el HTML esté listo antes de arrancar
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar);
} else {
    iniciar();
}

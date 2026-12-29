# Guion de Video Demo — `design-system-doctor` (50–60 segundos)

> Pensado para funcionar tanto **en silencio con carteles/subtítulos** (LinkedIn / GIF de README) como **narrado con tu voz** (Loom / OBS).

## Preparación previa (1 minuto antes de grabar)
1. Abrir terminal limpia en `design-system-doctor/` (fuente grande: 16–18 px, ventana 1280×720 o 1920×1080).
2. Abrir en el navegador `docs/demo-report.html` en una pestaña y `docs/index.html` en otra.
3. Limpiar pantalla (`clear`).

---

## Plano por plano (4 escenas · ~55 s)

| Tiempo | Qué mostrar en pantalla | Comando / acción | Subtítulo corto / qué decir |
|---|---|---|---|
| **0:00 – 0:12** | **Terminal:** corrida real de `scan` | `node dist/cli.js scan ./examples/demo-ds --html ./docs/demo-report.html` | *"Cuando diseñás con agentes de IA, `DESIGN.md` queda viejo en semanas. Armé una herramienta local para auditar desfasajes entre tu Design System en código y la documentación."* |
| **0:12 – 0:26** | **Navegador:** `docs/demo-report.html` (gauge `75/100`, scroll suave por los 4 pilares, clic en **Toggle dark mode**, clic en filtro **Errors**, mostrar matriz **Multi-platform Parity**) | Clics suaves en `demo-report.html` | *"Calcula un puntaje de preparación para agentes (0–100), detecta colores hardcodeados, variantes faltantes y diferencias entre Web y Mobile."* |
| **0:26 – 0:42** | **Terminal:** corrida real de `sync` (dry-run) | `node dist/cli.js sync ./examples/demo-ds` | *"Al sincronizar, muestra el diff antes de escribir, actualiza solo el inventario técnico sin pisar tus reglas humanas Do/Don't, y frena para revisión manual si hay componentes borrados."* |
| **0:42 – 0:55** | **Cierre:** `docs/index.html` (sección MCP + 4 tools) o una captura real del agente llamando `get_component_contract` + `check_drift` | Scroll suave a `#mcp` en `docs/index.html` | *"Y con su servidor MCP local + `SKILL.md`, Cursor, Claude Code o Antigravity consultan tus componentes reales antes de armar una pantalla. 100% open-source y local."* |

---

## Recomendaciones rápidas de grabación
- **Resolución:** 16:9 (1920×1080) si va a GitHub/YouTube, o **16:9 / 4:5 con zoom alto en terminal** para que se lea cómodo desde el celular en LinkedIn.
- **Sin audio vs con voz:**
  - Para el **README de GitHub:** versión muda de ~30–40 s en loop (MP4 o GIF).
  - Para **LinkedIn:** grabarlo con tu voz explicando en 1 minuto *por qué lo hiciste* + subtítulos grandes (muchos lo ven en silencio al principio).
- **Truco de ritmo:** usar los comandos ya preparados en el historial (flecha arriba) para no perder segundos tipeando en cámara.

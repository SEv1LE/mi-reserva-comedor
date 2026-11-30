const express = require("express");
const cors = require("cors");
const crypto = require("crypto");

const app = express();
app.use(cors());
app.use(express.json());

const CLAVE_ADMIN = "ELVIS0308"; // <-- Pon aquí la clave que tú elijas
const SOLICITUDES = {};

// Lógica exacta que se descifrará en el navegador del alumno autorizado
const LOGICA_RESERVA = `
(() => {
  const TEXTO_BOTON = "Registrar mi reserva";
  const MAX_INTENTOS = 12;
  const INTERVALO_MS = 200;
  let intentos = 0, disparoIniciado = false, intervaloReintento = null;

  const badge = document.createElement("div");
  badge.style.cssText = "position:fixed;bottom:16px;right:16px;z-index:99999;background:#1e293b;color:#4ade80;padding:10px 14px;border-radius:8px;font-family:monospace;font-size:13px;box-shadow:0 4px 12px rgba(0,0,0,0.3);border:1px solid #4ade80;";
  badge.textContent = "⚡ Licencia activa (0ms): vigilando botón...";
  document.body.appendChild(badge);

  const buscarBoton = () => Array.from(document.querySelectorAll("button[type='button']")).find(b => b.textContent.trim().includes(TEXTO_BOTON));
  const estaListo = (b) => b && !b.disabled && !b.hasAttribute("disabled") && b.getAttribute("aria-busy") !== "true";

  const iniciarRafaga = (btn) => {
    if (disparoIniciado) return;
    disparoIniciado = true;
    btn.click();
    intentos++;
    intervaloReintento = setInterval(() => {
      const b = buscarBoton();
      const txt = document.body.innerText;
      if (txt.includes("registró correctamente") || txt.includes("Cupos agotados") || txt.includes("ya cuentas con una reserva") || intentos >= MAX_INTENTOS) {
        clearInterval(intervaloReintento);
        badge.textContent = "✅ Finalizado (" + intentos + " envíos).";
        return;
      }
      if (estaListo(b)) {
        b.click();
        intentos++;
        badge.textContent = "⚡ Reintento " + intentos + "/" + MAX_INTENTOS;
      }
    }, INTERVALO_MS);
  };

  const obs = new MutationObserver(() => {
    const b = buscarBoton();
    if (estaListo(b)) { obs.disconnect(); iniciarRafaga(b); }
  });
  obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "aria-busy"] });
  const bInit = buscarBoton();
  if (estaListo(bInit)) { obs.disconnect(); iniciarRafaga(bInit); }
})();
`;

// 1. Validación de la extensión
app.post("/api/solicitar-acceso", (req, res) => {
  const { deviceId, codigoAlumno } = req.body;
  if (!deviceId || !codigoAlumno) return res.status(400).json({ ok: false });

  const llaveUnica = `${codigoAlumno}_${deviceId}`;

  if (!SOLICITUDES[llaveUnica]) {
    SOLICITUDES[llaveUnica] = {
      codigoAlumno,
      deviceId,
      estado: "PENDIENTE",
      fecha: new Date().toISOString()
    };
    return res.json({ estado: "PENDIENTE" });
  }

  const registro = SOLICITUDES[llaveUnica];

  if (registro.estado === "BLOQUEADO") {
    return res.json({ estado: "BLOQUEADO" });
  }

  if (registro.estado !== "APROBADO") {
    return res.json({ estado: "PENDIENTE" });
  }

  const key = crypto.createHash("sha256").update(deviceId + codigoAlumno).digest();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  let encrypted = cipher.update(LOGICA_RESERVA, "utf8", "base64");
  encrypted += cipher.final("base64");

  return res.json({
    estado: "APROBADO",
    iv: iv.toString("base64"),
    payload: encrypted
  });
});

// 2. APROBAR o DESBLOQUEAR a una sola persona por su código
app.get("/api/admin/aprobar", (req, res) => {
  const { clave, codigo } = req.query;
  if (clave !== CLAVE_ADMIN) return res.status(401).send("❌ Clave incorrecta");

  let afectados = 0;
  for (const k in SOLICITUDES) {
    if (SOLICITUDES[k].codigoAlumno === codigo) {
      SOLICITUDES[k].estado = "APROBADO";
      afectados++;
    }
  }
  res.send(`✅ Se habilitó/desbloqueó ${afectados} dispositivo(s) para el código ${codigo}.`);
});

// 3. BLOQUEAR solo a una persona por su código
app.get("/api/admin/bloquear", (req, res) => {
  const { clave, codigo } = req.query;
  if (clave !== CLAVE_ADMIN) return res.status(401).send("❌ Clave incorrecta");

  let afectados = 0;
  for (const k in SOLICITUDES) {
    if (SOLICITUDES[k].codigoAlumno === codigo) {
      SOLICITUDES[k].estado = "BLOQUEADO";
      afectados++;
    }
  }
  res.send(`⛔ Se bloqueó ${afectados} dispositivo(s) para el código ${codigo}.`);
});

// 4. Ver quién está aprobado, pendiente o bloqueado
app.get("/api/admin/lista", (req, res) => {
  if (req.query.clave !== CLAVE_ADMIN) return res.status(401).send("❌ Clave incorrecta");
  res.json(SOLICITUDES);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Servidor activo en puerto ${PORT}`));
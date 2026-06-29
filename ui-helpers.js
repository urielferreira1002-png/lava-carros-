// ui-helpers.js — Toasts e utilitários de interface compartilhados
// Substitui os alert()/confirm() nativos por algo condizente com um app premium.

let container = null;

function getContainer() {
  if (!container) {
    container = document.createElement("div");
    container.className = "toast-container";
    document.body.appendChild(container);
  }
  return container;
}

/**
 * Mostra uma notificação temporária (toast).
 * @param {string} mensagem
 * @param {"info"|"sucesso"|"erro"} tipo
 */
export function mostrarToast(mensagem, tipo = "info", duracaoMs = 4000) {
  const el = document.createElement("div");
  el.className = `toast ${tipo}`;
  el.textContent = mensagem;
  getContainer().appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(-8px)";
    setTimeout(() => el.remove(), 250);
  }, duracaoMs);
}

/**
 * Modal de confirmação simples baseado em Promise, para ações destrutivas
 * (cancelar agendamento, excluir conta etc.) em vez do confirm() nativo.
 * @returns {Promise<boolean>}
 */
export function confirmarAcao(titulo, mensagem, textoConfirmar = "Confirmar") {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;z-index:1000;padding:20px;`;
    overlay.innerHTML = `
      <div class="card-glass" style="max-width:360px;width:100%;">
        <h3 style="margin-bottom:10px;color:var(--destaque);">${titulo}</h3>
        <p style="color:var(--texto-sec);font-size:0.9rem;margin-bottom:20px;">${mensagem}</p>
        <div style="display:flex;gap:10px;">
          <button class="btn btn-fantasma btn-bloco" id="modalCancelar">Cancelar</button>
          <button class="btn btn-perigo btn-bloco" id="modalConfirmar" style="background:var(--erro);color:#fff;">${textoConfirmar}</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    overlay.querySelector("#modalCancelar").onclick = () => {
      overlay.remove();
      resolve(false);
    };
    overlay.querySelector("#modalConfirmar").onclick = () => {
      overlay.remove();
      resolve(true);
    };
  });
}

/** Formata número como moeda BRL (R$ 0,00). */
export function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Formata data ISO/yyyy-mm-dd para dd/mm/yyyy. */
export function formatarData(dataStr) {
  if (!dataStr) return "—";
  const parteData = dataStr.split("T")[0];
  const [ano, mes, dia] = parteData.split("-");
  if (!ano || !mes || !dia) return dataStr;
  return `${dia}/${mes}/${ano}`;
}

export const LABELS_STATUS = {
  aguardando: "Aguardando",
  confirmado: "Confirmado",
  deslocamento: "Em Deslocamento",
  atendimento: "Em Atendimento",
  finalizado: "Finalizado",
  cancelado: "Cancelado"
};

export function classeBadgeStatus(status) {
  const mapa = {
    aguardando: "badge-aguardando",
    confirmado: "badge-confirmado",
    deslocamento: "badge-deslocamento",
    atendimento: "badge-atendimento",
    finalizado: "badge-finalizado",
    cancelado: "badge-cancelado"
  };
  return mapa[status] || "badge-aguardando";
}
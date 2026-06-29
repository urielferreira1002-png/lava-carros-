/* =========================================================================
ADMIN.JS — PAINEL ADMINISTRATIVO (INTEGRADO COM DB.JS E AUTH.JS)
========================================================================= */
import { auth } from "./firebase.js";
import { protegerPainelStaff, CARGOS, logout } from "./auth.js";
import {
    escutarAgendamentos, atualizarStatusAgendamento, atribuirServico, excluirAgendamento,
    escutarFuncionarios, atualizarStatusFuncionario, excluirFuncionario,
    escutarGaleria, fazerUploadFoto, excluirFoto,
    STATUS_PEDIDO, STATUS_LABEL
} from "./Db.js";
import { mostrarToast, formatarMoeda, formatarData } from "./ui-helpers.js";
import { inicializarTemaLocal, sincronizarTemaComFirebase } from "./tema.js";

// Inicialização de Tema
inicializarTemaLocal();
sincronizarTemaComFirebase();

// Proteção de Rota (Só Admin/Gerente acessa)
protegerPainelStaff(({ user, perfil }) => {
    document.getElementById("adminNome").textContent = perfil.nome || user.email;
    inicializarPainel();
}, [CARGOS.ADMIN, CARGOS.GERENTE]);

let estado = {
    agendamentos: [],
    funcionarios: [],
    clientes: [],
    galeria: []
};

function inicializarPainel() {
    configurarTabs();
    configurarUploadGaleria();
    configurarLogout();

    // Escutas em Tempo Real
    escutarAgendamentos((lista) => {
        estado.agendamentos = lista;
        renderizarDashboard();
        renderizarAgendamentos();
    });

    escutarFuncionarios((lista) => {
        estado.funcionarios = lista;
        renderizarDashboard();
        renderizarFuncionarios();
    });

    escutarGaleria((lista) => {
        estado.galeria = lista;
        renderizarGaleria();
    });
}

/* ==============================
NAVEGAÇÃO (TABS)
============================== */
function configurarTabs() {
    document.querySelectorAll(".tab-item").forEach(btn => {
        btn.addEventListener("click", () => {
            document.querySelectorAll(".tab-item").forEach(b => b.classList.remove("ativo"));
            document.querySelectorAll(".secao").forEach(s => s.classList.remove("ativa"));
            
            btn.classList.add("ativo");
            document.getElementById(`secao-${btn.dataset.tab}`).classList.add("ativa");
        });
    });
}

/* ==============================
DASHBOARD & KPIs
============================== */
function renderizarDashboard() {
    const faturamento = estado.agendamentos
        .filter(a => a.status === STATUS_PEDIDO.FINALIZADO)
        .reduce((soma, a) => soma + Number(a.valor || a.valorTotal || 0), 0);
    
    const ativos = estado.funcionarios.filter(f => f.statusFuncionario === "aprovado").length;
    const pendentes = estado.funcionarios.filter(f => f.statusFuncionario === "pendente").length;

    document.getElementById("kpiFaturamento").textContent = formatarMoeda(faturamento);
    document.getElementById("kpiAgendamentos").textContent = estado.agendamentos.length;
    document.getElementById("kpiFuncionariosAtivos").textContent = ativos;
    document.getElementById("kpiPendentes").textContent = pendentes;
}

/* ==============================
AGENDAMENTOS
============================== */
function renderizarAgendamentos() {
    const container = document.getElementById("listaAgendamentos");
    if (estado.agendamentos.length === 0) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">📭</span><p>Nenhum agendamento encontrado.</p></div>`;
        return;
    }

    // Opções de funcionários para atribuição
    const funcsAprovados = estado.funcionarios.filter(f => f.statusFuncionario === "aprovado");
    const optionsFuncs = funcsAprovados.map(f => `<option value="${f.id}">${f.nome}</option>`).join("");

    container.innerHTML = estado.agendamentos.map(a => {
        const statusAtual = a.status || "aguardando";
        const dataFmt = formatarData(a.data);
        const valor = formatarMoeda(a.valor || a.valorTotal || 0);

        return `
            <div class="item-lista" style="margin-bottom: 12px; padding: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 10px;">
                    <div>
                        <h4 style="margin: 0 0 4px 0; color: var(--texto);">${a.nome || "Cliente"} — ${a.servico || "Serviço"}</h4>
                        <small style="color: var(--texto-sec);">📅 ${dataFmt} às ${a.hora || "--:--"} | 🚗 ${a.veiculo || "-"} (${a.placa || "-"})</small><br>
                        <small style="color: var(--texto-sec);">📱 ${a.telefone || "-"}</small>
                    </div>
                    <div style="text-align: right;">
                        <span class="badge badge-${statusAtual}">${STATUS_LABEL[statusAtual] || statusAtual}</span>
                        <div style="margin-top: 6px; font-weight: 700; color: var(--destaque);">${valor}</div>
                    </div>
                </div>

                <div style="margin-top: 12px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
                    <select class="select-status" data-id="${a.id}" style="background: var(--bg2); color: var(--texto); border: 1px solid var(--border); padding: 8px; border-radius: 6px; font-size: 0.85rem;">
                        ${Object.values(STATUS_PEDIDO).map(s => `<option value="${s}" ${s === statusAtual ? "selected" : ""}>${STATUS_LABEL[s]}</option>`).join("")}
                    </select>

                    <select class="select-func" data-id="${a.id}" style="background: var(--bg2); color: var(--texto); border: 1px solid var(--border); padding: 8px; border-radius: 6px; font-size: 0.85rem;">
                        <option value="">Atribuir Funcionário...</option>
                        ${optionsFuncs}
                    </select>

                    <button class="btn btn-perigo" style="padding: 8px 12px; font-size: 0.8rem; margin-left: auto;" data-excluir="${a.id}">🗑️ Excluir</button>
                </div>
                ${a.funcionarioNome ? `<div style="margin-top: 8px; font-size: 0.8rem; color: var(--sucesso);">👤 Profissional: ${a.funcionarioNome}</div>` : ""}
            </div>
        `;
    }).join("");

    // Eventos dos selects e botões
    container.querySelectorAll(".select-status").forEach(sel => {
        sel.addEventListener("change", async (e) => {
            try {
                await atualizarStatusAgendamento(e.target.dataset.id, e.target.value);
                mostrarToast("Status atualizado!", "sucesso");
            } catch (err) {
                mostrarToast("Erro ao atualizar status.", "erro");
            }
        });
    });

    container.querySelectorAll(".select-func").forEach(sel => {
        sel.addEventListener("change", async (e) => {
            const funcId = e.target.value;
            if (!funcId) return;
            const funcionario = funcsAprovados.find(f => f.id === funcId);
            try {
                await atribuirServico(e.target.dataset.id, funcionario);
                mostrarToast(`Serviço atribuído a ${funcionario.nome}!`, "sucesso");
            } catch (err) {
                mostrarToast("Erro ao atribuir serviço.", "erro");
            }
        });
    });

    container.querySelectorAll("[data-excluir]").forEach(btn => {
        btn.addEventListener("click", async (e) => {
            if (confirm("Deseja realmente excluir este agendamento?")) {
                try {
                    await excluirAgendamento(e.target.dataset.excluir);
                    mostrarToast("Agendamento excluído.", "sucesso");
                } catch (err) {
                    mostrarToast("Erro ao excluir.", "erro");
                }
            }
        });
    });
}

/* ==============================
FUNCIONÁRIOS (Aprovar/Rejeitar/Suspender)
============================== */
function renderizarFuncionarios() {
    const container = document.getElementById("listaFuncionarios");
    if (estado.funcionarios.length === 0) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">📭</span><p>Nenhum funcionário cadastrado.</p></div>`;
        return;
    }

    container.innerHTML = estado.funcionarios.map(f => {
        const status = f.statusFuncionario || "pendente";
        const badgeClass = status === "aprovado" ? "badge-atendimento" : status === "pendente" ? "badge-aguardando" : "badge-cancelado";

        let botoes = "";
        if (status === "pendente") {
            botoes = `
                <button class="btn btn-primario" style="padding: 6px 12px; font-size: 0.8rem;" data-acao="aprovar" data-id="${f.id}">✅ Aprovar</button>
                <button class="btn btn-perigo" style="padding: 6px 12px; font-size: 0.8rem;" data-acao="rejeitar" data-id="${f.id}">❌ Rejeitar</button>
            `;
        } else if (status === "aprovado") {
            botoes = `<button class="btn btn-fantasma" style="padding: 6px 12px; font-size: 0.8rem;" data-acao="suspender" data-id="${f.id}">⏸️ Suspender</button>`;
        } else if (status === "suspenso") {
            botoes = `<button class="btn btn-primario" style="padding: 6px 12px; font-size: 0.8rem;" data-acao="aprovar" data-id="${f.id}"> Reativar</button>`;
        }

        return `
            <div class="item-lista" style="margin-bottom: 12px; padding: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                    <div>
                        <h4 style="margin: 0 0 4px 0;">${f.nome || "Sem nome"}</h4>
                        <small style="color: var(--texto-sec);"> ${f.telefone || "-"} | ️ ${f.email || "-"}</small><br>
                        <small style="color: var(--texto-sec);">📍 ${f.cidade || f.endereco || "-"} | 💼 ${f.experiencia || 0} anos exp.</small>
                    </div>
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <span class="badge ${badgeClass}">${status.toUpperCase()}</span>
                        ${botoes}
                        <button class="btn btn-perigo" style="padding: 6px 12px; font-size: 0.8rem;" data-acao="excluir" data-id="${f.id}">🗑️</button>
                    </div>
                </div>
            </div>
        `;
    }).join("");

    // Eventos de ação
    container.querySelectorAll("[data-acao]").forEach(btn => {
        btn.addEventListener("click", async (e) => {
            const acao = e.target.dataset.acao;
            const id = e.target.dataset.id;
            
            let novoStatus = "";
            if (acao === "aprovar") novoStatus = "aprovado";
            if (acao === "rejeitar") novoStatus = "rejeitado";
            if (acao === "suspender") novoStatus = "suspenso";

            if (novoStatus) {
                try {
                    await atualizarStatusFuncionario(id, novoStatus);
                    mostrarToast(`Funcionário ${novoStatus} com sucesso!`, "sucesso");
                } catch (err) {
                    mostrarToast("Erro ao atualizar funcionário.", "erro");
                }
            } else if (acao === "excluir") {
                if (confirm("Excluir este funcionário permanentemente?")) {
                    try {
                        await excluirFuncionario(id);
                        mostrarToast("Funcionário excluído.", "sucesso");
                    } catch (err) {
                        mostrarToast("Erro ao excluir.", "erro");
                    }
                }
            }
        });
    });
}

/* ==============================
GALERIA
============================== */
function configurarUploadGaleria() {
    const input = document.getElementById("inputUploadFoto");
    input.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        
        mostrarToast("Enviando foto...", "info");
        try {
            await fazerUploadFoto(file);
            mostrarToast("Foto enviada com sucesso!", "sucesso");
            input.value = "";
        } catch (err) {
            mostrarToast("Erro ao enviar foto.", "erro");
        }
    });
}

function renderizarGaleria() {
    const container = document.getElementById("gridGaleria");
    if (estado.galeria.length === 0) {
        container.innerHTML = `<div class="empty-state" style="grid-column: 1/-1;"><span class="emoji">📷</span><p>Nenhuma foto na galeria.</p></div>`;
        return;
    }

    container.innerHTML = estado.galeria.map(f => `
        <div style="position: relative; border-radius: 8px; overflow: hidden; border: 1px solid var(--border);">
            <img src="${f.url}" style="width: 100%; height: 120px; object-fit: cover; display: block;">
            <button class="btn btn-perigo" style="position: absolute; top: 4px; right: 4px; padding: 4px 8px; font-size: 0.7rem;" data-del="${f.id}" data-path="${f.path}">✕</button>
        </div>
    `).join("");

    container.querySelectorAll("[data-del]").forEach(btn => {
        btn.addEventListener("click", async (e) => {
            if (confirm("Excluir esta foto?")) {
                try {
                    await excluirFoto(e.target.dataset.del, e.target.dataset.path);
                    mostrarToast("Foto excluída.", "sucesso");
                } catch (err) {
                    mostrarToast("Erro ao excluir foto.", "erro");
                }
            }
        });
    });
}

/* ==============================
LOGOUT
============================== */
function configurarLogout() {
    document.getElementById("btnSair").addEventListener("click", () => logout("index.html"));
}
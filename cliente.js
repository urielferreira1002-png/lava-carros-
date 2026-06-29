// cliente.js — Lógica completa da área do cliente
// Dashboard, Agendamentos, Rastreamento, Perfil, Avaliações e Temas
// Integrado com Db.js, auth.js, ui-helpers.js e tema.js

import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
    doc, getDoc, updateDoc, deleteDoc,
    collection, query, where, orderBy, onSnapshot 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { mostrarToast, formatarMoeda, formatarData } from "./ui-helpers.js";
import { inicializarTemaLocal, TEMAS_DISPONIVEIS, salvarPreferenciaTema } from "./tema.js";
import { STATUS_LABEL } from "./Db.js";

// ===== ESTADO GLOBAL =====
let usuarioAtual = null;
let perfilAtual = null;
let agendamentos = [];
let mapaInstancia = null;
let marcadorCliente = null;

// ===== PROTEÇÃO DE ROTA =====
onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    const perfilDoc = await getDoc(doc(db, "usuarios", user.uid));
    perfilAtual = perfilDoc.exists() ? perfilDoc.data() : {};
    usuarioAtual = user;

    // Preencher header e formulário de perfil
    const nomeEl = document.getElementById("clienteNome");
    if (nomeEl) nomeEl.textContent = perfilAtual.nome || user.email;
    
    const inputNome = document.getElementById("perfilNome");
    if (inputNome) inputNome.value = perfilAtual.nome || "";
    
    const inputTel = document.getElementById("perfilTelefone");
    if (inputTel) inputTel.value = perfilAtual.telefone || "";
    
    const inputEmail = document.getElementById("perfilEmail");
    if (inputEmail) inputEmail.value = user.email;

    inicializarTemaLocal();
    carregarTemas();
    carregarAgendamentos(user.uid);
});

// ===== NAVEGAÇÃO ENTRE ABAS =====
function mostrarAba(abaId) {
    document.querySelectorAll(".tab-item").forEach(tab => tab.classList.remove("ativo"));
    document.querySelectorAll(".bottom-nav a").forEach(link => link.classList.remove("ativo"));
    
    document.querySelector(`.tab-item[data-tab="${abaId}"]`)?.classList.add("ativo");
    document.querySelector(`.bottom-nav a[data-tab="${abaId}"]`)?.classList.add("ativo");
    
    document.querySelectorAll(".secao-cliente").forEach(secao => secao.classList.remove("ativa"));
    document.getElementById(`secao-${abaId}`)?.classList.add("ativa");

    if (abaId === "rastreamento") inicializarMapa();
}

document.querySelectorAll(".tab-item, .bottom-nav a").forEach(el => {
    el.addEventListener("click", (e) => {
        e.preventDefault();
        mostrarAba(el.dataset.tab);
    });
});

// ===== CARREGAR AGENDAMENTOS EM TEMPO REAL =====
function carregarAgendamentos(uid) {
    const q = query(
        collection(db, "agendamentos"),
        where("userId", "==", uid),
        orderBy("data", "desc")
    );

    onSnapshot(q, (snapshot) => {
        agendamentos = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        renderizarDashboard();
        renderizarAgendamentos();
        renderizarAvaliacoes();
        atualizarRastreamento();
    }, (error) => {
        console.error("Erro ao carregar agendamentos:", error);
        // Fallback: tenta sem orderBy (caso índice não exista ainda)
        const qFallback = query(collection(db, "agendamentos"), where("userId", "==", uid));
        onSnapshot(qFallback, (snap) => {
            agendamentos = snap.docs.map(d => ({ id: d.id, ...d.data() }))
                .sort((a, b) => (b.data || "").localeCompare(a.data || ""));
            renderizarDashboard();
            renderizarAgendamentos();
            renderizarAvaliacoes();
            atualizarRastreamento();
        });
    });
}

// ===== DASHBOARD =====
function renderizarDashboard() {
    const finalizados = agendamentos.filter(a => a.status === "finalizado");
    const totalLavagens = finalizados.length;
    const totalGasto = finalizados.reduce((soma, a) => soma + Number(a.valorTotal || a.valor || 0), 0);
    const pontosFidelidade = totalLavagens % 10;
    
    const proximo = agendamentos.find(a => 
        ["aguardando", "confirmado", "a_caminho", "chegou", "em_atendimento"].includes(a.status)
    );

    setTexto("statTotalLavagens", totalLavagens);
    setTexto("statPontosFidelidade", pontosFidelidade);
    setTexto("statTotalGasto", formatarMoeda(totalGasto));
    setTexto("statProximoAgendamento", 
        proximo ? `${formatarData(proximo.data)} ${proximo.hora || ""}` : "—"
    );

    // Barra de fidelidade
    const progresso = (pontosFidelidade / 10) * 100;
    const barra = document.getElementById("barraFidelidade");
    if (barra) barra.style.width = `${progresso}%`;
    setTexto("textoFidelidade", `${pontosFidelidade} de 10 lavagens`);

    // Próximos serviços
    const ativos = agendamentos.filter(a => 
        ["aguardando", "confirmado", "a_caminho", "chegou", "em_atendimento"].includes(a.status)
    );
    const container = document.getElementById("listaProximosServicos");
    if (!container) return;
    
    container.innerHTML = ativos.length > 0
        ? ativos.map(a => criarCardAgendamento(a)).join("")
        : `<div class="empty-state-cliente"><span class="emoji">📭</span><p>Nenhum serviço agendado no momento.</p></div>`;
}

// ===== LISTA DE AGENDAMENTOS =====
function renderizarAgendamentos() {
    const container = document.getElementById("listaTodosAgendamentos");
    if (!container) return;
    
    container.innerHTML = agendamentos.length > 0
        ? agendamentos.map(a => criarCardAgendamento(a)).join("")
        : `<div class="empty-state-cliente"><span class="emoji">📭</span><p>Nenhum agendamento encontrado.</p></div>`;
}

function criarCardAgendamento(ag) {
    const status = ag.status || "aguardando";
    const label = STATUS_LABEL[status] || status;
    const valor = Number(ag.valorTotal || ag.valor || 0);
    
    return `
        <div class="agendamento-card">
            <div class="agendamento-header">
                <h3>${escapeHtml(ag.servico || "Serviço")}</h3>
                <span class="badge badge-${status}">${label}</span>
            </div>
            <div class="agendamento-info">
                <div class="agendamento-info-item"><span>📅</span><strong>${formatarData(ag.data)}</strong></div>
                <div class="agendamento-info-item"><span>🕐</span><strong>${ag.hora || "—"}</strong></div>
                <div class="agendamento-info-item"><span>🚗</span><strong>${escapeHtml(ag.veiculo || "—")}</strong></div>
                <div class="agendamento-info-item"><span>💰</span><strong>${formatarMoeda(valor)}</strong></div>
            </div>
            ${ag.endereco ? `<div class="agendamento-info-item" style="margin-top:12px;"><span>📍</span><span>${escapeHtml(ag.endereco)}</span></div>` : ""}
            ${ag.funcionarioNome ? `<div class="agendamento-info-item" style="margin-top:6px;"><span>👤</span><span>Profissional: ${escapeHtml(ag.funcionarioNome)}</span></div>` : ""}
        </div>
    `;
}

// ===== RASTREAMENTO =====
function inicializarMapa() {
    if (mapaInstancia) {
        setTimeout(() => mapaInstancia.invalidateSize(), 200);
        return;
    }
    if (typeof L === "undefined") {
        const el = document.getElementById("mapaRastreamento");
        if (el) el.innerHTML = `<div class="empty-state-cliente"><span class="emoji">🗺️</span><p>Mapa não disponível.</p></div>`;
        return;
    }
    mapaInstancia = L.map("mapaRastreamento").setView([-19.9191, -43.9386], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap"
    }).addTo(mapaInstancia);
}

function atualizarRastreamento() {
    const ativo = agendamentos.find(a => 
        ["a_caminho", "chegou", "em_atendimento"].includes(a.status)
    );

    const elStatus = document.getElementById("rastreamentoStatus");
    const elProf = document.getElementById("rastreamentoProfissional");
    const elETA = document.getElementById("rastreamentoETA");

    if (!ativo) {
        if (elStatus) elStatus.textContent = "Nenhum serviço ativo";
        if (elProf) elProf.textContent = "—";
        if (elETA) elETA.textContent = "—";
        return;
    }

    if (elStatus) elStatus.textContent = STATUS_LABEL[ativo.status] || ativo.status;
    if (elProf) elProf.textContent = ativo.funcionarioNome || "Atribuindo profissional...";
    if (elETA) elETA.textContent = ativo.hora ? `Previsto: ${ativo.hora}` : "—";

    // Marcador no mapa
    if (ativo.lat && ativo.lng && mapaInstancia) {
        if (marcadorCliente) mapaInstancia.removeLayer(marcadorCliente);
        marcadorCliente = L.marker([ativo.lat, ativo.lng])
            .addTo(mapaInstancia)
            .bindPopup("Seu endereço")
            .openPopup();
        mapaInstancia.setView([ativo.lat, ativo.lng], 14);
    }
}

// ===== AVALIAÇÕES =====
function renderizarAvaliacoes() {
    const finalizados = agendamentos.filter(a => a.status === "finalizado");
    const pendentes = finalizados.filter(a => !a.avaliado);
    const avaliadas = finalizados.filter(a => a.avaliado);

    // Pendentes
    const containerPend = document.getElementById("listaAvaliacoesPendentes");
    if (containerPend) {
        containerPend.innerHTML = pendentes.length > 0
            ? pendentes.map(a => `
                <div class="avaliacao-card">
                    <h3>${escapeHtml(a.servico)} - ${formatarData(a.data)}</h3>
                    <div class="estrelas-avaliacao" data-agendamento="${a.id}">
                        ${[1,2,3,4,5].map(i => `<span class="estrela" data-valor="${i}">⭐</span>`).join("")}
                    </div>
                    <textarea class="campo" placeholder="Comentário (opcional)" style="width:100%;margin-top:12px;background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:12px;color:var(--texto);"></textarea>
                    <button class="btn btn-primario btn-enviar-avaliacao" data-id="${a.id}" style="margin-top:12px;">Enviar Avaliação</button>
                </div>
            `).join("")
            : `<div class="empty-state-cliente"><span class="emoji">✨</span><p>Nenhum serviço pendente de avaliação.</p></div>`;

        // Eventos das estrelas
        containerPend.querySelectorAll(".estrelas-avaliacao").forEach(container => {
            container.querySelectorAll(".estrela").forEach(estrela => {
                estrela.addEventListener("click", () => {
                    const val = parseInt(estrela.dataset.valor);
                    container.querySelectorAll(".estrela").forEach((e, i) => {
                        e.classList.toggle("ativa", i < val);
                    });
                    container.dataset.nota = val;
                });
            });
        });

        // Evento de enviar avaliação
        containerPend.querySelectorAll(".btn-enviar-avaliacao").forEach(btn => {
            btn.addEventListener("click", async () => {
                const id = btn.dataset.id;
                const containerEstrelas = btn.parentElement.querySelector(".estrelas-avaliacao");
                const nota = parseInt(containerEstrelas?.dataset.nota);
                const comentario = btn.parentElement.querySelector("textarea")?.value.trim() || "";

                if (!nota || nota < 1) {
                    mostrarToast("Selecione uma nota de 1 a 5", "erro");
                    return;
                }

                try {
                    await updateDoc(doc(db, "agendamentos", id), {
                        avaliado: true,
                        nota,
                        comentario
                    });
                    mostrarToast("Avaliação enviada com sucesso!", "sucesso");
                } catch (err) {
                    console.error("Erro ao enviar avaliação:", err);
                    mostrarToast("Erro ao enviar avaliação", "erro");
                }
            });
        });
    }

    // Minhas avaliações
    const containerMinhas = document.getElementById("listaMinhasAvaliacoes");
    if (containerMinhas) {
        containerMinhas.innerHTML = avaliadas.length > 0
            ? avaliadas.map(a => `
                <div class="avaliacao-card">
                    <h3>${escapeHtml(a.servico)} - ${formatarData(a.data)}</h3>
                    <div style="margin:12px 0;">${"⭐".repeat(a.nota || 0)}${"☆".repeat(5 - (a.nota || 0))}</div>
                    ${a.comentario ? `<p style="color:var(--texto-sec);">${escapeHtml(a.comentario)}</p>` : ""}
                </div>
            `).join("")
            : `<div class="empty-state-cliente"><span class="emoji">📝</span><p>Você ainda não fez nenhuma avaliação.</p></div>`;
    }
}

// ===== FORMULÁRIO DE PERFIL =====
document.getElementById("formPerfil")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nome = document.getElementById("perfilNome").value.trim();
    const telefone = document.getElementById("perfilTelefone").value.trim();

    try {
        await updateDoc(doc(db, "usuarios", auth.currentUser.uid), { nome, telefone });
        const nomeEl = document.getElementById("clienteNome");
        if (nomeEl) nomeEl.textContent = nome;
        mostrarToast("Perfil atualizado com sucesso!", "sucesso");
    } catch (error) {
        console.error("Erro ao atualizar perfil:", error);
        mostrarToast("Erro ao salvar alterações", "erro");
    }
});

// ===== TEMAS =====
function carregarTemas() {
    const container = document.getElementById("gridTemas");
    if (!container) return;
    
    const temaAtual = document.documentElement.getAttribute("data-theme") || "preto-premium";
    container.innerHTML = TEMAS_DISPONIVEIS.map(tema => `
        <div class="tema-opcao ${tema.id === temaAtual ? "selecionado" : ""}" data-tema="${tema.id}">
            <span class="emoji">${tema.emoji}</span>
            <span class="nome">${tema.nome}</span>
        </div>
    `).join("");

    container.querySelectorAll(".tema-opcao").forEach(opcao => {
        opcao.addEventListener("click", () => {
            salvarPreferenciaTema(opcao.dataset.tema);
            container.querySelectorAll(".tema-opcao").forEach(o => o.classList.remove("selecionado"));
            opcao.classList.add("selecionado");
            mostrarToast("Tema aplicado!", "sucesso");
        });
    });
}

// ===== BOTÃO SAIR =====
document.getElementById("btnSair")?.addEventListener("click", async () => {
    if (confirm("Deseja realmente sair?")) {
        await signOut(auth);
        window.location.href = "login.html";
    }
});

// ===== EXCLUIR CONTA =====
document.getElementById("btnExcluirConta")?.addEventListener("click", async () => {
    if (!confirm("⚠️ ATENÇÃO: Esta ação é irreversível! Deseja realmente excluir sua conta?")) return;
    if (!confirm("Tem certeza? Todos os seus dados serão perdidos.")) return;
    
    try {
        await deleteDoc(doc(db, "usuarios", auth.currentUser.uid));
        await auth.currentUser.delete();
        mostrarToast("Conta excluída com sucesso", "sucesso");
        setTimeout(() => { window.location.href = "login.html"; }, 2000);
    } catch (error) {
        console.error("Erro ao excluir conta:", error);
        mostrarToast("Erro ao excluir conta. Tente reautenticar.", "erro");
    }
});

// ===== UTILITÁRIOS =====
function setTexto(id, texto) {
    const el = document.getElementById(id);
    if (el) el.textContent = texto;
}

function escapeHtml(texto) {
    if (!texto) return "";
    return String(texto)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
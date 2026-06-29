// Funcionario app.js — Orquestra toda a página Funcionario.html:
// troca de telas (login/cadastro/recuperar/bloqueado/dashboard), cadastro
// e login real via Firebase, edição de perfil e listagem/atualização de
// serviços atribuídos ao funcionário logado.

import { auth, protegerAreaFuncionario, logout } from "./auth.js";
import { 
    cadastrarFuncionario, 
    loginFuncionario, 
    recuperarSenhaFuncionario, 
    atualizarFotoFuncionario, 
    atualizarTelefoneFuncionario, 
    atualizarEnderecoFuncionario, 
    alterarSenhaFuncionario 
} from "./Funcionarios.js";
import { 
    escutarAgendamentosPorFuncionario, 
    atualizarStatusAgendamento, 
    STATUS_LABEL 
} from "./Db.js";
import { SEDE, urlRotaGoogleMaps } from "./frete.js";

/* ==============================
TROCA DE TELAS (login/cadastro/recuperar)
============================== */
const telas = {
    login: document.getElementById("telaLogin"),
    cadastro: document.getElementById("telaCadastro"),
    recuperar: document.getElementById("telaRecuperar")
};

function mostrarTela(nome) {
    Object.values(telas).forEach(t => t.classList.remove("ativa"));
    telas[nome]?.classList.add("ativa");
}

document.getElementById("irParaCadastro")?.addEventListener("click", () => mostrarTela("cadastro"));
document.getElementById("irParaRecuperar")?.addEventListener("click", () => mostrarTela("recuperar"));
document.getElementById("voltarParaLoginDeCadastro")?.addEventListener("click", () => mostrarTela("login"));
document.getElementById("voltarParaLoginDeRecuperar")?.addEventListener("click", () => mostrarTela("login"));

/* ==============================
PRÉ-VISUALIZAÇÃO DE FOTO (cadastro)
============================== */
document.getElementById("cadFoto")?.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const preview = document.getElementById("previewFoto");
    const reader = new FileReader();
    reader.onload = (ev) => { preview.src = ev.target.result; };
    reader.readAsDataURL(file);
});

/* ==============================
LOGIN
============================== */
document.getElementById("formLoginFunc")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const erroDiv = document.getElementById("erroLogin");
    const btn = document.getElementById("btnLoginFunc");
    
    erroDiv.textContent = "";
    const email = document.getElementById("loginEmail").value.trim();
    const senha = document.getElementById("loginSenha").value;
    
    btn.disabled = true;
    btn.textContent = "Entrando...";
    
    try {
        await loginFuncionario(email, senha);
        // onAuthStateChanged (via protegerAreaFuncionario) cuida do redirecionamento.
    } catch (err) {
        erroDiv.textContent = "E-mail ou senha incorretos.";
        btn.disabled = false;
        btn.textContent = "Entrar";
    }
});

/* ==============================
CADASTRO
============================== */
document.getElementById("formCadastroFunc")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const erroDiv = document.getElementById("erroCadastro");
    const btn = document.getElementById("btnCadastrarFunc");
    
    erroDiv.textContent = "";
    const nome = document.getElementById("cadNome").value.trim();
    const cpf = document.getElementById("cadCpf").value.trim();
    const telefone = document.getElementById("cadTelefone").value.trim();
    const email = document.getElementById("cadEmail").value.trim();
    const endereco = document.getElementById("cadEndereco").value.trim();
    const senha = document.getElementById("cadSenha").value;
    const confSenha = document.getElementById("cadConfSenha").value;
    const fotoFile = document.getElementById("cadFoto").files[0] || null;
    
    if (senha !== confSenha) {
        erroDiv.textContent = "As senhas informadas não coincidem.";
        return;
    }
    
    btn.disabled = true;
    btn.textContent = "Cadastrando...";
    
    try {
        await cadastrarFuncionario({ nome, cpf, telefone, email, endereco, senha, fotoFile });
        // onAuthStateChanged cuida do redirecionamento para a tela de "pendente".
    } catch (err) {
        erroDiv.textContent = traduzErroFirebase(err);
        btn.disabled = false;
        btn.textContent = "Cadastrar";
    }
});

/* ==============================
RECUPERAR SENHA
============================== */
document.getElementById("formRecuperar")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const erroDiv = document.getElementById("erroRecuperar");
    const sucessoDiv = document.getElementById("sucessoRecuperar");
    
    erroDiv.textContent = "";
    sucessoDiv.textContent = "";
    const email = document.getElementById("recuperarEmail").value.trim();
    
    try {
        await recuperarSenhaFuncionario(email);
        sucessoDiv.textContent = "Link de recuperação enviado! Verifique seu e-mail.";
    } catch (err) {
        erroDiv.textContent = "Não foi possível enviar o link. Verifique o e-mail digitado.";
    }
});

function traduzErroFirebase(err) {
    const codigo = err?.code || "";
    if (codigo.includes("email-already-in-use")) return "Este e-mail já está cadastrado.";
    if (codigo.includes("weak-password")) return "A senha precisa ter pelo menos 6 caracteres.";
    if (codigo.includes("invalid-email")) return "E-mail inválido.";
    return "Não foi possível concluir o cadastro. Tente novamente.";
}

/* =========================================================================
PROTEÇÃO DE ROTA + ROTEAMENTO POR STATUS
protegerAreaFuncionario() já cuida de: redirecionar não-logados para
esta própria página, verificar cargo "funcionario"/"gerente"/"admin" e
checar statusFuncionario antes de liberar o dashboard.
========================================================================= */
let funcionarioAtual = null;
let perfilAtual = null;
let cancelarEscutaServicos = null;

protegerAreaFuncionario(({ user, perfil, bloqueado, motivoBloqueio }) => {
    funcionarioAtual = user;
    perfilAtual = perfil;
    
    Object.values(telas).forEach(t => t.classList.remove("ativa"));
    document.getElementById("telaBloqueado").style.display = "none";
    document.getElementById("dashboardFuncionario").classList.remove("ativa");
    
    if (bloqueado) {
        mostrarTelaBloqueada(motivoBloqueio);
        return;
    }
    
    mostrarDashboard(perfil);
});

function mostrarTelaBloqueada(motivo) {
    const tela = document.getElementById("telaBloqueado");
    const icone = document.getElementById("iconeBloqueio");
    const titulo = document.getElementById("tituloBloqueio");
    const texto = document.getElementById("textoBloqueio");
    
    const config = {
        pendente: {
            icone: "⏳",
            titulo: "Cadastro em análise",
            texto: "Seu cadastro foi recebido e está aguardando aprovação do administrador. Você será notificado quando puder acessar o sistema."
        },
        rejeitado: {
            icone: "❌",
            titulo: "Cadastro não aprovado",
            texto: "Seu cadastro não foi aprovado pelo administrador. Entre em contato pelo WhatsApp da empresa para mais informações."
        },
        suspenso: {
            icone: "⏸",
            titulo: "Conta suspensa",
            texto: "Sua conta está temporariamente suspensa. Entre em contato com o administrador para regularizar a situação."
        }
    };
    
    const dados = config[motivo] || config.pendente;
    
    icone.textContent = dados.icone;
    titulo.textContent = dados.titulo;
    texto.textContent = dados.texto;
    tela.style.display = "block";
}

document.getElementById("btnSairBloqueado")?.addEventListener("click", () => logout("Funcionario.html"));
document.getElementById("btnSairDash")?.addEventListener("click", () => logout("Funcionario.html"));

/* =========================================================================
DASHBOARD DO FUNCIONÁRIO
========================================================================= */
function mostrarDashboard(perfil) {
    document.getElementById("dashboardFuncionario").classList.add("ativa");
    document.getElementById("dashNome").textContent = perfil.nome || perfil.email || "Funcionário";
    document.getElementById("dashFoto").src = perfil.foto || "https://via.placeholder.com/48";
    document.getElementById("configPreviewFoto").src = perfil.foto || "https://via.placeholder.com/64";
    document.getElementById("configTelefone").value = perfil.telefone || "";
    document.getElementById("configEndereco").value = perfil.endereco || "";
    
    configurarAbasDashboard();
    iniciarEscutaServicos();
    configurarConfiguracoes();
}

function configurarAbasDashboard() {
    document.querySelectorAll(".aba-func-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            document.querySelectorAll(".aba-func-btn").forEach(b => b.classList.remove("ativa"));
            document.querySelectorAll(".painel-func").forEach(p => p.classList.remove("ativa"));
            
            btn.classList.add("ativa");
            document.getElementById("painel-" + btn.dataset.painel).classList.add("ativa");
        });
    });
}

/* ==============================
MEUS SERVIÇOS (atribuídos pelo admin)
============================== */
function iniciarEscutaServicos() {
    if (cancelarEscutaServicos) cancelarEscutaServicos();
    
    cancelarEscutaServicos = escutarAgendamentosPorFuncionario(funcionarioAtual.uid, (lista) => {
        renderServicosFuncionario(lista);
    });
}

const ETAPAS_FUNCIONARIO = ["a_caminho", "chegou", "em_atendimento", "finalizado"];

function renderServicosFuncionario(lista) {
    const div = document.getElementById("listaServicosFuncionario");
    const ativos = lista.filter(s => s.status !== "finalizado" && s.status !== "cancelado");
    const exibir = ativos.length ? ativos : lista;
    
    if (exibir.length === 0) {
        div.innerHTML = `<div class="empty-servicos">📭 Você ainda não recebeu nenhum serviço.</div>`;
        return;
    }
    
    div.innerHTML = exibir.map(item => {
        const statusAtual = item.status || "aguardando";
        const dataFmt = item.data ? item.data.split("-").reverse().join("/") : "-";
        const opcoes = ETAPAS_FUNCIONARIO.map(s => 
            `<option value="${s}" ${s === statusAtual ? "selected" : ""}>${STATUS_LABEL[s]}</option>`
        ).join("");
        
        const urlRota = item.lat && item.lng ? urlRotaGoogleMaps({ lat: item.lat, lon: item.lng }) : null;
        
        return `
            <div class="card-servico">
                <h3>${escapeHtml(item.nome)} — ${escapeHtml(item.servico)}</h3>
                <p>📅 ${dataFmt} às ${item.hora || "-"}</p>
                <p>🚗 ${escapeHtml(item.veiculo || "-")} · 🔖 ${escapeHtml(item.placa || "-")}</p>
                <p>📱 ${escapeHtml(item.telefone || "-")}</p>
                ${item.endereco ? `<p>📍 ${escapeHtml(item.endereco)}</p>` : ""}
                <p style="color:var(--dourado); font-weight:600;">Status atual: ${STATUS_LABEL[statusAtual] || statusAtual}</p>
                
                <div class="acoes-servico">
                    <select class="select-status-func" data-id="${item.id}">
                        ${opcoes}
                    </select>
                    ${urlRota ? `<button class="btn-rota" data-url="${urlRota}">🗺️ Traçar Rota</button>` : ""}
                </div>
            </div>
        `;
    }).join("");
    
    // Eventos de atualização de status
    div.querySelectorAll(".select-status-func").forEach(sel => {
        sel.addEventListener("change", async () => {
            try {
                await atualizarStatusAgendamento(sel.dataset.id, sel.value, {
                    funcionarioId: funcionarioAtual.uid,
                    funcionarioNome: perfilAtual.nome
                });
            } catch (err) {
                alert("Não foi possível atualizar o status do serviço.");
            }
        });
    });
    
    // Eventos de traçar rota
    div.querySelectorAll(".btn-rota").forEach(btn => {
        btn.addEventListener("click", () => window.open(btn.dataset.url, "_blank"));
    });
}

/* ==============================
CONFIGURAÇÕES (foto, telefone, endereço, senha)
============================== */
function configurarConfiguracoes() {
    const erroDiv = document.getElementById("erroConfig");
    const sucessoDiv = document.getElementById("sucessoConfig");
    const limparMsgs = () => { erroDiv.textContent = ""; sucessoDiv.textContent = ""; };
    
    // Atualizar foto
    document.getElementById("configFoto")?.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        
        limparMsgs();
        try {
            const url = await atualizarFotoFuncionario(funcionarioAtual.uid, file);
            document.getElementById("configPreviewFoto").src = url;
            document.getElementById("dashFoto").src = url;
            sucessoDiv.textContent = "Foto atualizada com sucesso!";
        } catch (err) {
            erroDiv.textContent = "Não foi possível atualizar a foto.";
        }
    });
    
    // Salvar telefone
    document.getElementById("btnSalvarTelefone")?.addEventListener("click", async () => {
        limparMsgs();
        try {
            await atualizarTelefoneFuncionario(funcionarioAtual.uid, document.getElementById("configTelefone").value.trim());
            sucessoDiv.textContent = "Telefone atualizado!";
        } catch (err) {
            erroDiv.textContent = "Não foi possível atualizar o telefone.";
        }
    });
    
    // Salvar endereço
    document.getElementById("btnSalvarEndereco")?.addEventListener("click", async () => {
        limparMsgs();
        try {
            await atualizarEnderecoFuncionario(funcionarioAtual.uid, document.getElementById("configEndereco").value.trim());
            sucessoDiv.textContent = "Endereço atualizado!";
        } catch (err) {
            erroDiv.textContent = "Não foi possível atualizar o endereço.";
        }
    });
    
    // Alterar senha
    document.getElementById("btnSalvarSenha")?.addEventListener("click", async () => {
        limparMsgs();
        const senhaAtual = document.getElementById("configSenhaAtual").value;
        const senhaNova = document.getElementById("configSenhaNova").value;
        
        if (!senhaAtual || !senhaNova) {
            erroDiv.textContent = "Preencha a senha atual e a nova senha.";
            return;
        }
        
        try {
            await alterarSenhaFuncionario(senhaAtual, senhaNova);
            sucessoDiv.textContent = "Senha alterada com sucesso!";
            document.getElementById("configSenhaAtual").value = "";
            document.getElementById("configSenhaNova").value = "";
        } catch (err) {
            erroDiv.textContent = "Senha atual incorreta ou nova senha inválida.";
        }
    });
}

/* ==============================
UTILITÁRIO: ESCAPE HTML
============================== */
function escapeHtml(texto) {
    if (!texto) return "";
    return String(texto).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
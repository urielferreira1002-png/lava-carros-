// script.js — Lógica principal da página pública (index.html)
// Gerencia: menu mobile, agendamento, frete, mapa, WhatsApp,
// acompanhamento de pedido em tempo real e galeria pública.
//
// IMPORTANTE: Todos os imports apontam para a RAIZ do projeto.
// Antes este arquivo importava de "./js/Db.js" e "./js/frete.js"
// o que causava carregamento infinito do loader.

import { 
    criarAgendamento, 
    escutarAgendamentoPorId, 
    escutarGaleria, 
    STATUS_LABEL 
} from "./Db.js";

import {
    SEDE,
    TABELA_PRECOS,
    calcularFrete,
    distanciaHaversine,
    estimarTempoChegada,
    buscarEnderecoPorCep,
    geocodificarEndereco,
    capturarLocalizacaoAtual,
    obterEnderecoPorCoordenadas,
    criarOuAtualizarMapa,
    urlRotaGoogleMaps
} from "./frete.js";

// ===== ESTADO GLOBAL =====
let taxaFreteCalculada = 0.00;
let precoServicoSelecionado = 0.00;
let pontoClienteAtual = null; // { lat, lon }
let cancelarEscutaPedido = null;

// ===== INICIALIZAÇÃO =====
window.addEventListener("DOMContentLoaded", () => {
    configurarLoader();
    configurarMenuMobile();
    bloquearDatasPassadas();
    configurarFormulario();
    carregarGaleriaPublica();
    retomarAcompanhamentoSalvo();
});

/* =========================================================================
LOADER COM PROTEÇÃO CONTRA CARREGAMENTO INFINITO
Se em 4s o loader não for removido manualmente, força a remoção.
Isso garante que o site SEMPRE carregue, mesmo se houver erro em
qualquer módulo importado.
========================================================================= */
function configurarLoader() {
    const loader = document.getElementById("loader");
    if (!loader) return;
    
    // Timeout de segurança
    const timeoutId = setTimeout(() => {
        console.warn("⚠️ Loader removido por timeout de segurança");
        removerLoader(loader);
    }, 4000);
    
    // Remove normalmente após 1.2s
    setTimeout(() => {
        clearTimeout(timeoutId);
        removerLoader(loader);
    }, 1200);
}

function removerLoader(loader) {
    if (!loader || loader.style.display === "none") return;
    loader.style.opacity = "0";
    setTimeout(() => { 
        loader.style.display = "none"; 
    }, 500);
}

/* =========================================================================
MENU MOBILE (hamburger + overlay)
========================================================================= */
function configurarMenuMobile() {
    const toggle = document.getElementById('menuToggle');
    const nav = document.getElementById('mobileNav');
    const overlay = document.getElementById('mobileOverlay');
    const header = document.querySelector('header');
    
    if (toggle && nav && overlay) {
        toggle.addEventListener('click', () => {
            const open = nav.classList.toggle('active');
            overlay.classList.toggle('active', open);
            toggle.textContent = open ? '✕' : '☰';
        });
        
        overlay.addEventListener('click', fecharMenuMobile);
        
        nav.querySelectorAll('a').forEach(link => {
            link.addEventListener('click', fecharMenuMobile);
        });
    }
    
    // Header com sombra ao rolar
    window.addEventListener('scroll', () => {
        if (header) {
            header.classList.toggle('scrolled', window.scrollY > 20);
        }
    });
}

function fecharMenuMobile() {
    const nav = document.getElementById('mobileNav');
    const overlay = document.getElementById('mobileOverlay');
    const toggle = document.getElementById('menuToggle');
    
    if (nav) nav.classList.remove('active');
    if (overlay) overlay.classList.remove('active');
    if (toggle) toggle.textContent = '☰';
}

/* =========================================================================
BLOQUEIO DE DATAS PASSADAS
========================================================================= */
function bloquearDatasPassadas() {
    const dataInput = document.getElementById("data");
    if (dataInput) {
        const hoje = new Date().toISOString().split("T")[0];
        dataInput.setAttribute("min", hoje);
    }
}

/* =========================================================================
CÁLCULOS FINANCEIROS E LOGÍSTICOS
100% baseado em frete.js: Haversine real entre SEDE e ponto do cliente.
========================================================================= */
function atualizarTotaisDoFormulario() {
    const totalGeral = precoServicoSelecionado + taxaFreteCalculada;
    
    const elServico = document.getElementById("resumoServico");
    const elFrete = document.getElementById("resumoFrete");
    const elTotal = document.getElementById("resumoTotal");
    
    if (elServico) elServico.innerText = `R$ ${precoServicoSelecionado.toFixed(2).replace('.', ',')}`;
    if (elFrete) elFrete.innerText = `R$ ${taxaFreteCalculada.toFixed(2).replace('.', ',')}`;
    if (elTotal) elTotal.innerText = `R$ ${totalGeral.toFixed(2).replace('.', ',')}`;
}

function processarLogisticaReal(lat, lon, nomeLocal) {
    pontoClienteAtual = { lat, lon };
    
    const distanciaKm = distanciaHaversine(SEDE.lat, SEDE.lon, lat, lon);
    const tempoEstimado = estimarTempoChegada(distanciaKm);
    taxaFreteCalculada = calcularFrete(distanciaKm);
    
    const elDist = document.getElementById("resumoDistancia");
    const elTempo = document.getElementById("resumoTempo");
    
    if (elDist) elDist.innerText = `${distanciaKm.toFixed(1)} km`;
    if (elTempo) elTempo.innerText = `${tempoEstimado} min`;
    
    atualizarTotaisDoFormulario();
    criarOuAtualizarMapa("mapaAgendamento", { lat, lon });
    
    // Configurar botão de rota
    const btnRota = document.getElementById("btnAbrirRota");
    if (btnRota) {
        btnRota.classList.add("visivel");
        btnRota.onclick = () => window.open(urlRotaGoogleMaps({ lat, lon }), "_blank");
    }
}

/* =========================================================================
CONFIGURAÇÃO DO FORMULÁRIO DE AGENDAMENTO
========================================================================= */
function configurarFormulario() {
    const selectServico = document.getElementById("servico");
    const cepInput = document.getElementById("cep");
    const btnUsarGps = document.getElementById("btnUsarGps");
    const form = document.getElementById("formAgendamento");
    
    // Inicializa o mapa vazio
    if (document.getElementById("mapaAgendamento")) {
        criarOuAtualizarMapa("mapaAgendamento", null);
    }
    
    // Seleção de serviço
    if (selectServico) {
        selectServico.addEventListener("change", (e) => {
            const servico = e.target.value;
            precoServicoSelecionado = TABELA_PRECOS[servico] || 0.00;
            atualizarTotaisDoFormulario();
            
            // Se já tem ponto do cliente, recalcula frete
            if (pontoClienteAtual) {
                processarLogisticaReal(
                    pontoClienteAtual.lat, 
                    pontoClienteAtual.lon, 
                    "Recalculando..."
                );
            }
        });
    }
    
    // Busca por CEP
    if (cepInput) {
        cepInput.addEventListener("input", function() {
            const cep = this.value.replace(/\D/g, "");
            if (cep.length === 8) {
                buscarDadosEndereco(cep);
            }
        });
    }
    
    // Botão usar GPS
    if (btnUsarGps) {
        btnUsarGps.addEventListener("click", usarLocalizacaoGPS);
    }
    
    // Submissão do formulário
    if (form) {
        form.addEventListener("submit", processarEnvioAgendamento);
    }
}

/* =========================================================================
CAPTURA DE GPS + GEOCODIFICAÇÃO REVERSA
========================================================================= */
async function usarLocalizacaoGPS() {
    const btnUsarGps = document.getElementById("btnUsarGps");
    if (!btnUsarGps) return;
    
    btnUsarGps.innerText = "📡 Buscando...";
    btnUsarGps.disabled = true;
    
    try {
        const { lat, lon } = await capturarLocalizacaoAtual();
        processarLogisticaReal(lat, lon, "Sua Localização Atual");
        
        // Preenche rua/bairro via geocodificação reversa
        try {
            const enderecoFormatado = await obterEnderecoPorCoordenadas(lat, lon);
            const partes = enderecoFormatado.split(",").map(p => p.trim());
            
            const ruaInput = document.getElementById("rua");
            const bairroInput = document.getElementById("bairro");
            
            if (ruaInput && partes[0]) ruaInput.value = partes[0];
            if (bairroInput && partes[1]) bairroInput.value = partes[1];
        } catch (err) {
            console.warn("Geocodificação reversa falhou:", err.message);
        }
        
        btnUsarGps.innerHTML = "✅ Localização Ativada";
    } catch (err) {
        alert(err.message || "Não foi possível obter sua localização. Digite o CEP.");
        btnUsarGps.innerHTML = "📡 Usar minha localização";
    } finally {
        btnUsarGps.disabled = false;
    }
}

/* =========================================================================
BUSCA DE ENDEREÇO POR CEP (ViaCEP + geocodificação)
========================================================================= */
async function buscarDadosEndereco(cep) {
    const statusEndereco = document.getElementById("statusEndereco");
    
    try {
        if (statusEndereco) {
            statusEndereco.innerText = "Buscando CEP...";
            statusEndereco.className = "status-endereco";
        }
        
        const dados = await buscarEnderecoPorCep(cep);
        
        const ruaInput = document.getElementById("rua");
        const bairroInput = document.getElementById("bairro");
        
        if (ruaInput) ruaInput.value = dados.logradouro || "";
        if (bairroInput) bairroInput.value = dados.bairro || "";
        
        if (statusEndereco) {
            statusEndereco.innerText = "Localizando endereço no mapa...";
        }
        
        const enderecoBusca = `${dados.logradouro}, ${dados.bairro}, ${dados.localidade}, ${dados.uf}`;
        
        try {
            const { lat, lon } = await geocodificarEndereco(enderecoBusca);
            processarLogisticaReal(lat, lon, dados.logradouro);
            
            if (statusEndereco) {
                statusEndereco.innerText = "✅ Endereço localizado!";
                statusEndereco.classList.add("sucesso");
            }
        } catch (geoErr) {
            if (statusEndereco) {
                statusEndereco.innerText = "Endereço encontrado, mas não foi possível localizá-lo no mapa.";
                statusEndereco.className = "status-endereco erro";
            }
            console.warn("Geocodificação falhou:", geoErr.message);
        }
    } catch (error) {
        if (statusEndereco) {
            statusEndereco.innerText = "❌ CEP não encontrado. Tente novamente.";
            statusEndereco.className = "status-endereco erro";
        }
        console.error("Erro ao buscar CEP:", error.message);
    }
}

/* =========================================================================
SUBMISSÃO DO AGENDAMENTO + WHATSAPP
========================================================================= */
async function processarEnvioAgendamento(e) {
    e.preventDefault();
    const form = e.target;
    
    // Coleta de dados
    const nome = document.getElementById("nome")?.value.trim();
    const telefone = document.getElementById("telefone")?.value.trim();
    const veiculo = document.getElementById("veiculo")?.value.trim();
    const placa = document.getElementById("placa")?.value.trim();
    const servico = document.getElementById("servico")?.value;
    const data = document.getElementById("data")?.value;
    const hora = document.getElementById("hora")?.value;
    const cep = document.getElementById("cep")?.value.trim();
    const logradouro = document.getElementById("rua")?.value.trim();
    const numeroCasa = document.getElementById("numero")?.value.trim();
    const bairro = document.getElementById("bairro")?.value.trim();
    
    // Validação
    if (!nome || !telefone || !veiculo || !servico || !data || !hora) {
        alert("⚠️ Por favor, preencha todos os campos obrigatórios.");
        return;
    }
    
    const valorFinalCalculado = precoServicoSelecionado + taxaFreteCalculada;
    const enderecoCompleto = `${logradouro}, Nº ${numeroCasa} - Bairro: ${bairro} - CEP: ${cep}`;
    
    const novoAgendamento = {
        nome,
        telefone,
        veiculo,
        placa,
        servico,
        valor: valorFinalCalculado,
        frete: taxaFreteCalculada,
        data,
        hora,
        endereco: enderecoCompleto,
        lat: pontoClienteAtual ? pontoClienteAtual.lat : null,
        lng: pontoClienteAtual ? pontoClienteAtual.lon : null,
        criadoEm: new Date().toISOString()
    };
    
    const btnConfirmar = document.getElementById("btnConfirmarAgendamento");
    
    try {
        if (btnConfirmar) {
            btnConfirmar.disabled = true;
            btnConfirmar.innerText = "Registrando...";
        }
        
        const idPedido = await criarAgendamento(novoAgendamento);
        
        // Mensagem de sucesso
        const msg = document.getElementById("msgSucesso");
        if (msg) {
            msg.style.display = "block";
            setTimeout(() => { msg.style.display = "none"; }, 5000);
        }
        
        // Monta mensagem para WhatsApp
        const formatarData = data.split("-").reverse().join("/");
        const linkMensagemWhatsApp = 
`🚗 *NOVO AGENDAMENTO — LAVA JATO EXPRESS*

👤 *Cliente:* ${nome}
📱 *WhatsApp:* ${telefone}
🚘 *Veículo:* ${veiculo} (Placa: ${placa})
🧽 *Serviço:* ${servico}
📍 *Local:* ${enderecoCompleto}
💵 *Valor Total:* R$ ${valorFinalCalculado.toFixed(2).replace('.', ',')}
📅 *Agendado para:* ${formatarData} às ${hora}

_Por favor, confirme este horário de atendimento!_`;
        
        const numeroDestinatario = "553191486870";
        const urlFinalWa = `https://wa.me/${numeroDestinatario}?text=${encodeURIComponent(linkMensagemWhatsApp)}`;
        
        // Salva ID do pedido para retomar acompanhamento depois
        try {
            localStorage.setItem("ultimoPedidoId", idPedido);
        } catch (storageErr) {
            console.warn("Não foi possível salvar o ID localmente:", storageErr);
        }
        
        // Inicia acompanhamento em tempo real
        iniciarAcompanhamentoPedido(idPedido);
        
        // Reseta formulário
        form.reset();
        taxaFreteCalculada = 0;
        precoServicoSelecionado = 0;
        pontoClienteAtual = null;
        atualizarTotaisDoFormulario();
        
        // Abre WhatsApp
        window.open(urlFinalWa, "_blank");
        
    } catch (erro) {
        console.error("Erro ao registrar agendamento:", erro);
        alert("❌ Erro ao registrar o agendamento. Tente novamente.");
    } finally {
        if (btnConfirmar) {
            btnConfirmar.disabled = false;
            btnConfirmar.innerHTML = `
                <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                </svg>
                Confirmar Agendamento via WhatsApp
            `;
        }
    }
}

/* =========================================================================
ACOMPANHAMENTO DE STATUS DO PEDIDO EM TEMPO REAL
Mostra ao cliente a evolução: aguardando → a_caminho → em_atendimento → finalizado
========================================================================= */
function iniciarAcompanhamentoPedido(idPedido) {
    if (cancelarEscutaPedido) {
        cancelarEscutaPedido();
        cancelarEscutaPedido = null;
    }
    
    const painel = document.getElementById("painelStatusPedido");
    if (!painel) return;
    
    painel.style.display = "block";
    painel.scrollIntoView({ behavior: "smooth", block: "center" });
    
    cancelarEscutaPedido = escutarAgendamentoPorId(idPedido, (pedido) => {
        if (!pedido) {
            painel.style.display = "none";
            return;
        }
        renderizarStatusPedido(pedido);
    });
}

function retomarAcompanhamentoSalvo() {
    let idSalvo = null;
    try {
        idSalvo = localStorage.getItem("ultimoPedidoId");
    } catch (err) {
        return;
    }
    if (idSalvo) {
        iniciarAcompanhamentoPedido(idSalvo);
    }
}

const ETAPAS_STATUS = ["aguardando", "a_caminho", "em_atendimento", "finalizado"];

function renderizarStatusPedido(pedido) {
    const painel = document.getElementById("painelStatusPedido");
    if (!painel) return;
    
    const statusAtual = pedido.status || "aguardando";
    const label = STATUS_LABEL[statusAtual] || statusAtual;
    
    // Caso especial: cancelado
    if (statusAtual === "cancelado") {
        painel.innerHTML = `
            <div class="status-pedido-card status-cancelado">
                <strong>❌ Pedido cancelado</strong>
                <p>Se isso for um engano, entre em contato pelo WhatsApp.</p>
            </div>
        `;
        return;
    }
    
    const indiceAtual = ETAPAS_STATUS.indexOf(statusAtual);
    
    // Monta timeline de etapas
    const etapasHtml = ETAPAS_STATUS.map((etapa, i) => {
        const concluida = i <= indiceAtual;
        return `
            <div class="etapa-status ${concluida ? "concluida" : ""}">
                <div class="etapa-bolinha">${concluida ? "✓" : i + 1}</div>
                <div class="etapa-label">${STATUS_LABEL[etapa]}</div>
            </div>
        `;
    }).join(`<div class="etapa-linha"></div>`);
    
    painel.innerHTML = `
        <div class="status-pedido-card">
            <div class="status-pedido-titulo">📦 Acompanhe seu agendamento</div>
            <div class="status-pedido-atual">${label}</div>
            <div class="etapas-status-container">${etapasHtml}</div>
            ${pedido.funcionarioNome 
                ? `<p class="status-lavador">👤 Profissional: ${escapeHtmlSimples(pedido.funcionarioNome)}</p>` 
                : ""}
        </div>
    `;
}

/* =========================================================================
GALERIA PÚBLICA (sincronizada em tempo real)
========================================================================= */
function carregarGaleriaPublica() {
    const divPublica = document.getElementById("galeriaPublica");
    if (!divPublica) return;
    
    escutarGaleria((fotos) => {
        divPublica.innerHTML = "";
        
        if (fotos.length === 0) {
            divPublica.innerHTML = `
                <p style="grid-column: 1/-1; text-align: center; color: #888; padding:20px;">
                    Nenhum resultado cadastrado recentemente.
                </p>
            `;
            return;
        }
        
        fotos.forEach((foto, index) => {
            const containerFoto = document.createElement("div");
            containerFoto.className = "card-foto-dinamica";
            containerFoto.style.cssText = "background: var(--bg2); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; margin-top: 15px;";
            
            containerFoto.innerHTML = `
                <img src="${foto.url}" alt="Serviço Realizado ${index + 1}" style="width:100%; height:280px; object-fit:cover; display:block;">
                <div style="padding:15px;">
                    <h3 style="color:#C8A97E; margin-bottom:5px; font-size:1.1rem;">
                        Resultado Recente ${index + 1}
                    </h3>
                    <p style="color:#aaa; font-size:14px; margin:0;">
                        Serviço executado com padrão profissional.
                    </p>
                </div>
            `;
            
            divPublica.appendChild(containerFoto);
        });
    });
}

/* =========================================================================
UTILITÁRIO: ESCAPE HTML SIMPLES
========================================================================= */
function escapeHtmlSimples(texto) {
    if (!texto) return "";
    return String(texto)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

/* =========================================================================
TRATAMENTO GLOBAL DE ERROS
Captura erros não tratados e exibe feedback amigável.
========================================================================= */
window.addEventListener("error", (e) => {
    console.error("Erro não tratado:", e.error);
});

window.addEventListener("unhandledrejection", (e) => {
    console.error("Promise rejeitada:", e.reason);
});
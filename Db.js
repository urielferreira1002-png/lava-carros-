// Db.js — Camada de acesso ao Firestore/Storage
// Fonte ÚNICA de operações de banco de dados.
// Todos os outros arquivos importam funções DAQUI.
import { db, storage } from "./firebase.js";
import {
    collection,
    addDoc,
    getDocs,
    doc,
    getDoc,
    setDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    orderBy,
    onSnapshot,
    arrayUnion,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
    ref,
    uploadBytes,
    getDownloadURL,
    deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

/* ==================== STATUS DO PEDIDO ====================
Fluxo padrão (estilo Uber/iFood):
aguardando -> a_caminho -> chegou -> em_atendimento -> finalizado
(cancelado pode acontecer a partir de aguardando, a_caminho ou chegou)
"funcionarioId" e "funcionarioNome" são gravados em todo agendamento
para suportar atribuição de equipe. */
export const STATUS_PEDIDO = {
    AGUARDANDO: "aguardando",
    A_CAMINHO: "a_caminho",
    CHEGOU: "chegou",
    EM_ATENDIMENTO: "em_atendimento",
    FINALIZADO: "finalizado",
    CANCELADO: "cancelado"
};

export const STATUS_LABEL = {
    aguardando: "Aguardando confirmação",
    a_caminho: "Em deslocamento",
    chegou: "Chegou ao local",
    em_atendimento: "Em atendimento",
    finalizado: "Finalizado",
    cancelado: "Cancelado"
};

/* ==================== MÉTODOS DE AGENDAMENTO ==================== */

/**
 * Cria um novo agendamento no Firestore.
 * Gera notificação automática para o admin.
 */
export async function criarAgendamento(agendamento) {
    try {
        const docRef = await addDoc(collection(db, "agendamentos"), {
            status: STATUS_PEDIDO.AGUARDANDO,
            funcionarioId: null,
            funcionarioNome: null,
            avaliado: false,
            historicoStatus: [
                { status: STATUS_PEDIDO.AGUARDANDO, em: new Date().toISOString() }
            ],
            ...agendamento
        });
        
        await criarNotificacao({
            tipo: "novo_agendamento",
            titulo: "Novo agendamento recebido",
            mensagem: `${agendamento.nome || "Cliente"} solicitou ${agendamento.servico || "um serviço"}.`,
            agendamentoId: docRef.id,
            destinatarioCargo: "admin"
        });
        
        return docRef.id;
    } catch (error) {
        console.error("Erro ao criar agendamento no Firestore:", error);
        throw error;
    }
}

/**
 * Escuta todos os agendamentos em tempo real (usado no admin).
 */
export function escutarAgendamentos(callback) {
    const q = query(collection(db, "agendamentos"), orderBy("data", "desc"));
    return onSnapshot(q, (snapshot) => {
        const agendamentos = [];
        snapshot.forEach((doc) => {
            agendamentos.push({ id: doc.id, ...doc.data() });
        });
        callback(agendamentos);
    });
}

/**
 * Escuta apenas os agendamentos atribuídos a um funcionário específico.
 * Usado na área do funcionário — ele só vê os serviços dele.
 */
export function escutarAgendamentosPorFuncionario(funcionarioId, callback) {
    const q = query(
        collection(db, "agendamentos"),
        where("funcionarioId", "==", funcionarioId)
    );
    return onSnapshot(q, (snapshot) => {
        const lista = [];
        snapshot.forEach((doc) => lista.push({ id: doc.id, ...doc.data() }));
        lista.sort((a, b) => (a.data || "").localeCompare(b.data || ""));
        callback(lista);
    });
}

/**
 * Escuta apenas os agendamentos de um cliente específico.
 * Usado na área do cliente — ele só vê os próprios pedidos.
 */
export function escutarAgendamentosDoCliente(userId, callback) {
    const q = query(
        collection(db, "agendamentos"),
        where("userId", "==", userId),
        orderBy("data", "desc")
    );
    return onSnapshot(q, (snapshot) => {
        const lista = [];
        snapshot.forEach((doc) => lista.push({ id: doc.id, ...doc.data() }));
        callback(lista);
    });
}

/**
 * Escuta um único agendamento pelo ID.
 * Usado pelo cliente para ver o status do próprio pedido em tempo real.
 */
export function escutarAgendamentoPorId(id, callback) {
    const docRef = doc(db, "agendamentos", id);
    return onSnapshot(docRef, (snap) => {
        callback(snap.exists() ? { id: snap.id, ...snap.data() } : null);
    });
}

/**
 * Atualiza o status de um agendamento e registra no histórico.
 * Opcionalmente atribui/atualiza o funcionário responsável.
 */
export async function atualizarStatusAgendamento(id, novoStatus, opts = {}) {
    try {
        const docRef = doc(db, "agendamentos", id);
        const payload = {
            status: novoStatus,
            historicoStatus: arrayUnion({
                status: novoStatus,
                em: new Date().toISOString()
            })
        };
        
        if (opts.funcionarioId !== undefined) {
            payload.funcionarioId = opts.funcionarioId;
        }
        if (opts.funcionarioNome !== undefined) {
            payload.funcionarioNome = opts.funcionarioNome;
        }
        
        await updateDoc(docRef, payload);
    } catch (error) {
        console.error("Erro ao atualizar status do agendamento:", error);
        throw error;
    }
}

/**
 * Atribui um serviço a um funcionário e gera notificação.
 */
export async function atribuirServico(agendamentoId, funcionario) {
    const docRef = doc(db, "agendamentos", agendamentoId);
    await updateDoc(docRef, {
        funcionarioId: funcionario.id,
        funcionarioNome: funcionario.nome,
        historicoStatus: arrayUnion({
            status: "atribuido",
            em: new Date().toISOString(),
            funcionario: funcionario.nome
        })
    });
    
    await criarNotificacao({
        tipo: "servico_atribuido",
        titulo: "Novo serviço atribuído a você",
        mensagem: `Você recebeu um novo serviço.`,
        agendamentoId,
        destinatarioUid: funcionario.id
    });
}

/**
 * Atualiza dados gerais de um agendamento (nome, veículo, data, etc).
 */
export async function atualizarAgendamento(id, dadosAtualizados) {
    try {
        const docRef = doc(db, "agendamentos", id);
        await updateDoc(docRef, dadosAtualizados);
    } catch (error) {
        console.error("Erro ao atualizar agendamento:", error);
        throw error;
    }
}

/**
 * Exclui um agendamento permanentemente.
 */
export async function excluirAgendamento(id) {
    try {
        const docRef = doc(db, "agendamentos", id);
        await deleteDoc(docRef);
    } catch (error) {
        console.error("Erro ao excluir agendamento:", error);
        throw error;
    }
}

/* ==================== MÉTODOS DA GALERIA ==================== */

/**
 * Faz upload de uma foto para o Storage e registra no Firestore.
 */
export async function fazerUploadFoto(file) {
    try {
        const nomeArquivo = `${Date.now()}_${file.name}`;
        const storageRef = ref(storage, `galeria/${nomeArquivo}`);
        const snapshot = await uploadBytes(storageRef, file);
        const urlDownload = await getDownloadURL(snapshot.ref);
        
        const docRef = await addDoc(collection(db, "galeria"), {
            url: urlDownload,
            path: `galeria/${nomeArquivo}`,
            criadoEm: new Date().toISOString()
        });
        
        return { id: docRef.id, url: urlDownload };
    } catch (error) {
        console.error("Erro no upload da foto:", error);
        throw error;
    }
}

/**
 * Escuta a galeria de fotos em tempo real.
 */
export function escutarGaleria(callback) {
    const q = query(collection(db, "galeria"), orderBy("criadoEm", "desc"));
    return onSnapshot(q, (snapshot) => {
        const fotos = [];
        snapshot.forEach((doc) => {
            fotos.push({ id: doc.id, ...doc.data() });
        });
        callback(fotos);
    });
}

/**
 * Exclui uma foto do Storage e do Firestore.
 */
export async function excluirFoto(id, pathStorage) {
    try {
        const storageRef = ref(storage, pathStorage);
        await deleteObject(storageRef);
        const docRef = doc(db, "galeria", id);
        await deleteDoc(docRef);
    } catch (error) {
        console.error("Erro ao remover foto da galeria:", error);
        throw error;
    }
}

/* ==================== FUNCIONÁRIOS ==================== */

/**
 * Cria o perfil de um funcionário no Firestore.
 * Sempre nasce com cargo "funcionario" e statusFuncionario "pendente".
 */
export async function criarPerfilFuncionario(uid, dados) {
    await setDoc(doc(db, "usuarios", uid), {
        uid,
        cargo: "funcionario",
        statusFuncionario: "pendente",
        criadoEm: new Date().toISOString(),
        ...dados
    }, { merge: true });
    
    await criarNotificacao({
        tipo: "novo_funcionario",
        titulo: "Novo cadastro de funcionário pendente",
        mensagem: `${dados.nome || "Alguém"} se cadastrou e aguarda aprovação.`,
        destinatarioCargo: "admin"
    });
}

/**
 * Escuta todos os funcionários em tempo real.
 */
export function escutarFuncionarios(callback) {
    const q = query(
        collection(db, "usuarios"),
        where("cargo", "==", "funcionario")
    );
    return onSnapshot(q, (snapshot) => {
        const lista = [];
        snapshot.forEach((doc) => lista.push({ id: doc.id, ...doc.data() }));
        lista.sort((a, b) => (b.criadoEm || " ").localeCompare(a.criadoEm || " "));
        callback(lista);
    });
}

/**
 * Atualiza o status de um funcionário (aprovar/rejeitar/suspender).
 */
export async function atualizarStatusFuncionario(uid, novoStatus) {
    await updateDoc(doc(db, "usuarios", uid), {
        statusFuncionario: novoStatus
    });
    
    await criarNotificacao({
        tipo: "status_funcionario",
        titulo: "Atualização do seu cadastro",
        mensagem: `Seu cadastro foi atualizado para: ${novoStatus}.`,
        destinatarioUid: uid
    });
}

/**
 * Exclui um funcionário permanentemente.
 */
export async function excluirFuncionario(uid) {
    await deleteDoc(doc(db, "usuarios", uid));
}

/**
 * Altera o cargo de um usuário (promover a gerente, etc).
 */
export async function alterarCargoUsuario(uid, novoCargo) {
    await updateDoc(doc(db, "usuarios", uid), { cargo: novoCargo });
}

/* ==================== CLIENTES ==================== */

/**
 * Escuta todos os clientes em tempo real.
 */
export function escutarClientes(callback) {
    const q = query(
        collection(db, "usuarios"),
        where("cargo", "==", "cliente")
    );
    return onSnapshot(q, (snapshot) => {
        const lista = [];
        snapshot.forEach((doc) => lista.push({ id: doc.id, ...doc.data() }));
        callback(lista);
    });
}

/* ==================== AVALIAÇÕES ==================== */

/**
 * Cria uma avaliação de serviço.
 */
export async function criarAvaliacao(dados) {
    try {
        const docRef = await addDoc(collection(db, "avaliacoes"), {
            criadoEm: new Date().toISOString(),
            ...dados
        });
        return docRef.id;
    } catch (error) {
        console.error("Erro ao criar avaliação:", error);
        throw error;
    }
}

/**
 * Escuta todas as avaliações em tempo real.
 */
export function escutarAvaliacoes(callback) {
    const q = query(collection(db, "avaliacoes"), orderBy("criadoEm", "desc"));
    return onSnapshot(q, (snapshot) => {
        const lista = [];
        snapshot.forEach((doc) => lista.push({ id: doc.id, ...doc.data() }));
        callback(lista);
    });
}

/**
 * Exclui uma avaliação.
 */
export async function excluirAvaliacao(id) {
    await deleteDoc(doc(db, "avaliacoes", id));
}

/* ==================== LOCALIZAÇÕES (GPS/Rastreamento) ==================== */

/**
 * Atualiza a localização atual de um funcionário.
 * Usado para rastreamento em tempo real.
 */
export async function atualizarLocalizacaoFuncionario(uid, lat, lng) {
    await setDoc(doc(db, "localizacoes", uid), {
        uid,
        lat,
        lng,
        atualizadoEm: new Date().toISOString()
    }, { merge: true });
}

/**
 * Escuta a localização de um funcionário em tempo real.
 * Usado pelo cliente para ver onde o profissional está.
 */
export function escutarLocalizacaoFuncionario(uid, callback) {
    const docRef = doc(db, "localizacoes", uid);
    return onSnapshot(docRef, (snap) => {
        callback(snap.exists() ? snap.data() : null);
    });
}

/* ==================== USUÁRIOS (Geral) ==================== */

/**
 * Busca os dados de um usuário pelo UID.
 */
export async function obterUsuario(uid) {
    const snap = await getDoc(doc(db, "usuarios", uid));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

/**
 * Atualiza dados gerais de um usuário (nome, telefone, etc).
 */
export async function atualizarUsuario(uid, dados) {
    await updateDoc(doc(db, "usuarios", uid), dados);
}

/* ==================== NOTIFICAÇÕES ====================
Modelo simples baseado em coleção Firestore + onSnapshot.
Cobre o caso de uso: alertar admin/gerente/funcionário
enquanto o painel deles está aberto. */

/**
 * Cria uma notificação.
 */
export async function criarNotificacao(dados) {
    try {
        await addDoc(collection(db, "notificacoes"), {
            lida: false,
            criadoEm: new Date().toISOString(),
            ...dados
        });
    } catch (error) {
        console.error("Erro ao criar notificação:", error);
        // Notificação é best-effort: nunca deve travar o fluxo principal.
    }
}

/**
 * Escuta notificações destinadas a um cargo ou UID específico.
 */
export function escutarNotificacoes({ cargo, uid }, callback) {
    const campo = uid ? "destinatarioUid" : "destinatarioCargo";
    const valor = uid || cargo;
    const q = query(
        collection(db, "notificacoes"),
        where(campo, "==", valor),
        orderBy("criadoEm", "desc")
    );
    return onSnapshot(q, (snapshot) => {
        const lista = [];
        snapshot.forEach((doc) => lista.push({ id: doc.id, ...doc.data() }));
        callback(lista);
    });
}

/**
 * Marca uma notificação como lida.
 */
export async function marcarNotificacaoLida(id) {
    await updateDoc(doc(db, "notificacoes", id), { lida: true });
}
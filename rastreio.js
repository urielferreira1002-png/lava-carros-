// rastreio.js — Acompanhamento em Tempo Real estilo Uber
// O ADMIN/FUNCIONÁRIO escreve a posição em localizacoes/{uid}
// O CLIENTE apenas escuta (onSnapshot) — nunca escreve a posição da equipe.

import { db } from "./firebase.js";
import { doc, onSnapshot, updateDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { distanciaHaversine, estimarTempoChegada } from "./frete.js";

/**
 * Cliente: escuta um agendamento específico em tempo real, incluindo
 * status e posição da equipe (se já estiver em deslocamento).
 */
export function monitorarAgendamento(agendamentoId, callbackUI) {
    return onSnapshot(doc(db, "agendamentos", agendamentoId), (snap) => {
        if (!snap.exists()) return;
        callbackUI({ id: snap.id, ...snap.data() });
    });
}

/**
 * FUNCIONÁRIO/ADMIN: atualiza a posição do lavador para um agendamento.
 * Use isso de um painel ou geolocalização do dispositivo do lavador.
 */
export async function atualizarPosicaoEquipe(agendamentoId, lat, lon) {
    await updateDoc(doc(db, "agendamentos", agendamentoId), {
        posicaoEquipe: { lat, lon, atualizadoEm: new Date().toISOString() }
    });
}

/**
 * Dado o agendamento (com posicaoEquipe) e o destino do cliente,
 * calcula distância e ETA atualizados — usado para exibir no card de
 * acompanhamento do cliente.
 */
export function calcularDistanciaEEta(posicaoEquipe, destinoCliente) {
    if (!posicaoEquipe || !destinoCliente) return { distanciaKm: null, etaMin: null };
    const distanciaKm = distanciaHaversine(
        posicaoEquipe.lat, posicaoEquipe.lon,
        destinoCliente.lat, destinoCliente.lon
    );
    const etaMin = estimarTempoChegada(distanciaKm);
    return { distanciaKm: Math.round(distanciaKm * 10) / 10, etaMin };
}

export const ETAPAS_STATUS = [
    { id: "aguardando", label: "Aguardando", icone: "🕓" },
    { id: "confirmado", label: "Confirmado", icone: "✅" },
    { id: "deslocamento", label: "A Caminho", icone: "🚗" },
    { id: "atendimento", label: "Atendendo", icone: "🧽" },
    { id: "finalizado", label: "Finalizado", icone: "🏁" }
];

export function indiceEtapaAtual(status) {
    return ETAPAS_STATUS.findIndex((e) => e.id === status);
}
// tema.js — Sistema de Personalização Visual
// Aplica tema imediatamente, salva no localStorage (resposta instantânea)
// E no Firestore (sincroniza entre dispositivos).

import { auth, db } from "./firebase.js";
import { doc, getDoc, setDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

export const TEMAS_DISPONIVEIS = [
    { id: "preto-premium", nome: "Preto Premium", emoji: "🖤" },
    { id: "dourado", nome: "Dourado", emoji: "✨" },
    { id: "claro", nome: "Claro", emoji: "☀️" },
    { id: "escuro", nome: "Escuro", emoji: "🌙" },
    { id: "azul", nome: "Azul", emoji: "⚡" },
    { id: "vermelho", nome: "Vermelho", emoji: "🔥" },
    { id: "verde", nome: "Verde", emoji: "🟢" }
];

const TEMA_PADRAO = "preto-premium";
const COR_PADRAO = "#C8A97E";

let unsubscribeTema = null;

/** Aplica o tema + cor de destaque imediatamente no documento atual. */
export function aplicarTema(temaId, corDestaque) {
    const root = document.documentElement;
    root.setAttribute("data-theme", temaId || TEMA_PADRAO);
    if (corDestaque) {
        root.style.setProperty("--destaque-custom", corDestaque);
    }
}

/**
 * Inicializa o tema o mais cedo possível (antes mesmo de saber se há
 * usuário logado), usando o que estiver salvo localmente, para evitar
 * "flash" de tema errado ao carregar a página.
 */
export function inicializarTemaLocal() {
    const temaLocal = localStorage.getItem("lje_tema") || TEMA_PADRAO;
    const corLocal = localStorage.getItem("lje_cor") || COR_PADRAO;
    aplicarTema(temaLocal, corLocal);
    return { tema: temaLocal, cor: corLocal };
}

/**
 * Liga a sincronização em tempo real com o Firestore: assim que o
 * usuário muda o tema em qualquer dispositivo, todas as abas/páginas
 * abertas refletem a mudança automaticamente.
 */
export function sincronizarTemaComFirebase() {
    onAuthStateChanged(auth, (user) => {
        if (unsubscribeTema) {
            unsubscribeTema();
            unsubscribeTema = null;
        }
        if (!user) return;

        const ref = doc(db, "usuarios", user.uid);
        unsubscribeTema = onSnapshot(ref, (snap) => {
            if (!snap.exists()) return;
            const dados = snap.data();
            const tema = dados.preferencias?.tema || TEMA_PADRAO;
            const cor = dados.preferencias?.corDestaque || COR_PADRAO;
            aplicarTema(tema, cor);
            localStorage.setItem("lje_tema", tema);
            localStorage.setItem("lje_cor", cor);
        });
    });
}

/** Salva a escolha de tema do usuário (local + Firestore). */
export async function salvarPreferenciaTema(temaId, corDestaque) {
    aplicarTema(temaId, corDestaque);
    localStorage.setItem("lje_tema", temaId);
    if (corDestaque) localStorage.setItem("lje_cor", corDestaque);

    const user = auth.currentUser;
    if (!user) return;

    const ref = doc(db, "usuarios", user.uid);
    await setDoc(
        ref,
        {
            preferencias: {
                tema: temaId,
                corDestaque: corDestaque || COR_PADRAO
            }
        },
        { merge: true }
    );
}

/** Busca a preferência salva (uso pontual, sem precisar de listener). */
export async function carregarPreferenciaTema(uid) {
    const ref = doc(db, "usuarios", uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return { tema: TEMA_PADRAO, cor: COR_PADRAO };
    const dados = snap.data();
    return {
        tema: dados.preferencias?.tema || TEMA_PADRAO,
        cor: dados.preferencias?.corDestaque || COR_PADRAO
    };
}

// Aplica imediatamente ao importar o módulo, antes de qualquer outra lógica.
inicializarTemaLocal();
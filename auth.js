// auth.js — Autenticação, proteção de rotas e sistema de CARGOS
// Usa SEMPRE a config central de firebase.js (nunca duplique config aqui).
//
// CORREÇÃO (auditoria 2026-06): este arquivo existia em DUAS versões
// (uma importando de "./firebase-config.js", projeto express-26115;
// outra implícita em login.html com config inline duplicada, mesmo
// projeto). Agora há uma só fonte: "./firebase.js".
//
// NOVO: sistema de cargos. Todo usuário autenticado tem um documento em
// "usuarios/{uid}" com um campo "cargo": "cliente" | "funcionario" | "gerente" | "admin".
// Funcionários adicionalmente têm "statusFuncionario": "pendente" | "aprovado" | "rejeitado" | "suspenso".

import { auth, db, googleProvider } from "./firebase.js";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  signInWithPopup,
  updateEmail,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  deleteUser
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export { auth, db, googleProvider };

export const CARGOS = {
  CLIENTE: "cliente",
  FUNCIONARIO: "funcionario",
  GERENTE: "gerente",
  ADMIN: "admin"
};

export const STATUS_FUNCIONARIO = {
  PENDENTE: "pendente",
  APROVADO: "aprovado",
  REJEITADO: "rejeitado",
  SUSPENSO: "suspenso"
};

/**
 * Busca o documento de usuário (cargo, dados de perfil) no Firestore.
 * Retorna null se não existir.
 */
export async function obterPerfilUsuario(uid) {
  const snap = await getDoc(doc(db, "usuarios", uid));
  return snap.exists() ? snap.data() : null;
}

/**
 * Bloqueia páginas privadas de CLIENTE: se não houver sessão, manda para login.
 * Use no topo de qualquer página que exija usuário logado (perfil, agendamento).
 */
export function verificarAcessoPrivado(paginaLogin = "login.html") {
  return new Promise((resolve) => {
    onAuthStateChanged(auth, (user) => {
      if (!user) {
        window.location.href = paginaLogin;
      } else {
        resolve(user);
      }
    });
  });
}

/**
 * Em páginas públicas (login/cadastro): se já estiver logado, manda pro perfil.
 */
export function verificarAcessoPublico(paginaDestino = "perfil.html") {
  onAuthStateChanged(auth, (user) => {
    if (user) {
      window.location.href = paginaDestino;
    }
  });
}

/**
 * PROTEÇÃO DO PAINEL ADMIN/GERENTE.
 * Exige sessão ativa E cargo dentro de `cargosPermitidos`.
 * Se não for admin/gerente, redireciona para index.html — corrige a
 * falha de segurança em que admin.html era acessível só digitando a URL.
 * Retorna { user, perfil } via callback para a página inicializar o painel.
 */
export function protegerPainelStaff(callback, cargosPermitidos = [CARGOS.ADMIN, CARGOS.GERENTE]) {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.href = "login_adm.html";
      return;
    }
    const perfil = await obterPerfilUsuario(user.uid);
    if (!perfil || !cargosPermitidos.includes(perfil.cargo)) {
      alert("Acesso restrito. Esta conta não tem permissão de administrador.");
      await signOut(auth);
      window.location.href = "index.html";
      return;
    }
    callback({ user, perfil });
  });
}

/**
 * PROTEÇÃO DA ÁREA DO FUNCIONÁRIO.
 * Exige sessão ativa, cargo "funcionario" (ou superior) E statusFuncionario "aprovado".
 * Pendente/rejeitado/suspenso são bloqueados com mensagem específica.
 */
export function protegerAreaFuncionario(callback) {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.href = "funcionario.html";
      return;
    }
    const perfil = await obterPerfilUsuario(user.uid);

    if (!perfil || ![CARGOS.FUNCIONARIO, CARGOS.GERENTE, CARGOS.ADMIN].includes(perfil.cargo)) {
      alert("Esta conta não está cadastrada como funcionário.");
      await signOut(auth);
      window.location.href = "funcionario.html";
      return;
    }

    // Admin/gerente sempre passam. Funcionário comum precisa estar aprovado.
    if (perfil.cargo === CARGOS.FUNCIONARIO) {
      const status = perfil.statusFuncionario || STATUS_FUNCIONARIO.PENDENTE;
      if (status !== STATUS_FUNCIONARIO.APROVADO) {
        callback({ user, perfil, bloqueado: true, motivoBloqueio: status });
        return;
      }
    }

    callback({ user, perfil, bloqueado: false });
  });
}

export async function loginEmailSenha(email, senha) {
  return signInWithEmailAndPassword(auth, email, senha);
}

export async function loginGoogle() {
  return signInWithPopup(auth, googleProvider);
}

/**
 * Cadastro de CLIENTE. Sempre cria o usuário com cargo "cliente".
 * Para cadastro de FUNCIONÁRIO, use cadastrarFuncionario() em funcionarios.js.
 */
export async function cadastrarEmailSenha(email, senha, dadosExtras = {}) {
  const credencial = await createUserWithEmailAndPassword(auth, email, senha);
  await setDoc(doc(db, "usuarios", credencial.user.uid), {
    uid: credencial.user.uid,
    email,
    cargo: CARGOS.CLIENTE,
    criadoEm: new Date().toISOString(),
    ...dadosExtras
  }, { merge: true });
  return credencial;
}

export async function logout(paginaLogin = "login.html") {
  await signOut(auth);
  window.location.href = paginaLogin;
}

export async function recuperarSenha(email) {
  return sendPasswordResetEmail(auth, email);
}

/**
 * Reautentica o usuário com a senha atual antes de operações sensíveis
 * (alterar e-mail, alterar senha, excluir conta). O Firebase exige isso
 * por segurança quando o login foi feito há algum tempo.
 */
export async function reautenticar(senhaAtual) {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error("Sessão inválida.");
  const credential = EmailAuthProvider.credential(user.email, senhaAtual);
  return reauthenticateWithCredential(user, credential);
}

export async function alterarEmail(novoEmail, senhaAtual) {
  await reautenticar(senhaAtual);
  await updateEmail(auth.currentUser, novoEmail);
  await setDoc(doc(db, "usuarios", auth.currentUser.uid), { email: novoEmail }, { merge: true });
}

export async function alterarSenha(novaSenha, senhaAtual) {
  await reautenticar(senhaAtual);
  return updatePassword(auth.currentUser, novaSenha);
}

/**
 * Exclui a conta do usuário (Auth) e o documento dele no Firestore.
 * Operação irreversível — sempre confirme com o usuário antes de chamar.
 */
export async function excluirConta(senhaAtual) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sessão inválida.");
  await reautenticar(senhaAtual);
  await deleteDoc(doc(db, "usuarios", user.uid));
  await deleteUser(user);
}